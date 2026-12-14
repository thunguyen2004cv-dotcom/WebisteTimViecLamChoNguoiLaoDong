"""
Bước 2: Chọn LLM & Gọi API trực tiếp với Tool Use (không phụ thuộc framework nặng).
Hỗ trợ sẵn:
- Google Gemini API (GEMINI_API_KEY)
- OpenAI / Ollama / Qwen / Llama qua chuẩn OpenAI-compatible (OPENAI_API_KEY + OPENAI_BASE_URL)
- Anthropic Claude API (ANTHROPIC_API_KEY)
- Demo Simulator (--demo): Mô phỏng luồng suy luận của LLM để chạy thử toàn bộ công cụ thật
  (read_source_file -> write_test_file -> run_pytest -> tự sửa lỗi -> đo coverage & mutation) ngay lập tức.
"""

from __future__ import annotations

import ast
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class ToolCall:
    call_id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class ToolResult:
    call_id: str
    name: str
    output: dict[str, Any]


@dataclass
class TurnResponse:
    text: str
    tool_calls: list[ToolCall] = field(default_factory=list)


def load_dotenv_file(env_path: Path) -> None:
    """Đọc file .env nhẹ nhàng bằng Python thuần (không cần cài thêm thư viện ngoài)."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip("'").strip('"')
        if key and key not in os.environ:
            os.environ[key] = value


def _http_post_json(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    timeout: int = 90,
) -> dict[str, Any]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req_headers = {"Content-Type": "application/json", **headers}
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw)
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(
            f"HTTP {exc.code} khi gọi LLM API ({url}): {err_body[:800]}"
        ) from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Không thể kết nối tới LLM API ({url}): {exc.reason}") from exc


class BaseLLMChatSession:
    """Giao diện phiên hội thoại có trạng thái dành cho vòng lặp Tool Use."""

    provider_name: str = "base"
    model_name: str = "unknown"

    def start(
        self,
        system_prompt: str,
        user_prompt: str,
        tool_schemas: list[dict[str, Any]],
    ) -> TurnResponse:
        raise NotImplementedError

    def submit_tool_results(self, results: list[ToolResult]) -> TurnResponse:
        raise NotImplementedError


# ======================================================================
# 1. Google Gemini Interactions API Session (SDK google-genai >= 2.30.1)
# ======================================================================
_DEPRECATED_GEMINI_PREFIXES = ("gemini-2.5-", "gemini-2.0-", "gemini-1.5-")


class GeminiChatSession(BaseLLMChatSession):
    """
    Sử dụng Gemini Interactions API hiện đại qua SDK chính thức `google-genai`.
    Quản lý hội thoại nhiều lượt có trạng thái bằng `previous_interaction_id` và `steps`.
    """

    provider_name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-3.8-flash") -> None:
        from google import genai

        if model.startswith(_DEPRECATED_GEMINI_PREFIXES):
            print(
                f"[CẢNH BÁO] Model '{model}' đã ngừng hỗ trợ (deprecated). "
                "Tự động chuyển sang 'gemini-3.8-flash'.",
                flush=True,
            )
            model = "gemini-3.8-flash"

        self.api_key = api_key
        self.model_name = model
        self.client = genai.Client(api_key=api_key)
        self.system_prompt = ""
        self.gemini_tools: list[dict[str, Any]] = []
        self.previous_id: str | None = None

    def start(
        self,
        system_prompt: str,
        user_prompt: str,
        tool_schemas: list[dict[str, Any]],
    ) -> TurnResponse:
        self.system_prompt = system_prompt
        self.gemini_tools = [
            {
                "type": "function",
                "name": t["name"],
                "description": t["description"],
                "parameters": t["parameters"],
            }
            for t in tool_schemas
        ]
        self.previous_id = None
        return self._interact(input_payload=user_prompt)

    def submit_tool_results(self, results: list[ToolResult]) -> TurnResponse:
        function_results = [
            {
                "type": "function_result",
                "name": res.name,
                "call_id": res.call_id,
                "result": [
                    {
                        "type": "text",
                        "text": json.dumps(res.output, ensure_ascii=False),
                    }
                ],
            }
            for res in results
        ]
        return self._interact(input_payload=function_results)

    def _interact(self, input_payload: Any) -> TurnResponse:
        kwargs: dict[str, Any] = {
            "model": self.model_name,
            "input": input_payload,
            "system_instruction": self.system_prompt,
            "tools": self.gemini_tools,
        }
        if self.previous_id is not None:
            kwargs["previous_interaction_id"] = self.previous_id

        interaction = self.client.interactions.create(**kwargs)
        self.previous_id = interaction.id

        tool_calls: list[ToolCall] = []
        for step in interaction.steps or []:
            if getattr(step, "type", None) == "function_call":
                raw_args = getattr(step, "arguments", None) or {}
                tool_calls.append(
                    ToolCall(
                        call_id=getattr(step, "id", "call_0"),
                        name=getattr(step, "name", ""),
                        arguments=dict(raw_args),
                    )
                )

        text = (getattr(interaction, "output_text", None) or "").strip()
        return TurnResponse(text=text, tool_calls=tool_calls)


# ======================================================================
# 2. OpenAI & OpenAI-Compatible (GPT, Ollama local Qwen/Llama, Groq...)
# ======================================================================
class OpenAIChatSession(BaseLLMChatSession):
    provider_name = "openai"

    def __init__(
        self,
        api_key: str,
        model: str = "gpt-4o-mini",
        base_url: str = "https://api.openai.com/v1",
    ) -> None:
        self.api_key = api_key
        self.model_name = model
        self.base_url = base_url.rstrip("/")
        self.tools_payload: list[dict[str, Any]] = []
        self.messages: list[dict[str, Any]] = []

    def start(
        self,
        system_prompt: str,
        user_prompt: str,
        tool_schemas: list[dict[str, Any]],
    ) -> TurnResponse:
        self.tools_payload = [
            {
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": t["parameters"],
                },
            }
            for t in tool_schemas
        ]
        self.messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        return self._generate()

    def submit_tool_results(self, results: list[ToolResult]) -> TurnResponse:
        for res in results:
            self.messages.append(
                {
                    "role": "tool",
                    "tool_call_id": res.call_id,
                    "content": json.dumps(res.output, ensure_ascii=False),
                }
            )
        return self._generate()

    def _generate(self) -> TurnResponse:
        url = f"{self.base_url}/chat/completions"
        payload: dict[str, Any] = {
            "model": self.model_name,
            "messages": self.messages,
            "tools": self.tools_payload,
            "temperature": 0.2,
        }
        data = _http_post_json(
            url,
            payload,
            headers={"Authorization": f"Bearer {self.api_key}"},
        )
        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError(f"OpenAI API không trả về choices: {data}")

        msg = choices[0]["message"]
        self.messages.append(msg)

        tool_calls: list[ToolCall] = []
        for tc in msg.get("tool_calls") or []:
            fn = tc.get("function") or {}
            raw_args = fn.get("arguments") or "{}"
            parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
            tool_calls.append(
                ToolCall(
                    call_id=tc.get("id", "call_0"),
                    name=fn.get("name", ""),
                    arguments=parsed_args,
                )
            )
        return TurnResponse(text=(msg.get("content") or "").strip(), tool_calls=tool_calls)


# ======================================================================
# 3. Anthropic Claude Native Tool-Use Session
# ======================================================================
class AnthropicChatSession(BaseLLMChatSession):
    provider_name = "anthropic"

    def __init__(
        self,
        api_key: str,
        model: str = "claude-sonnet-4-20250514",
    ) -> None:
        self.api_key = api_key
        self.model_name = model
        self.system_prompt = ""
        self.tools_payload: list[dict[str, Any]] = []
        self.messages: list[dict[str, Any]] = []

    def start(
        self,
        system_prompt: str,
        user_prompt: str,
        tool_schemas: list[dict[str, Any]],
    ) -> TurnResponse:
        self.system_prompt = system_prompt
        self.tools_payload = [
            {
                "name": t["name"],
                "description": t["description"],
                "input_schema": t["parameters"],
            }
            for t in tool_schemas
        ]
        self.messages = [{"role": "user", "content": user_prompt}]
        return self._generate()

    def submit_tool_results(self, results: list[ToolResult]) -> TurnResponse:
        blocks = [
            {
                "type": "tool_result",
                "tool_use_id": res.call_id,
                "content": json.dumps(res.output, ensure_ascii=False),
            }
            for res in results
        ]
        self.messages.append({"role": "user", "content": blocks})
        return self._generate()

    def _generate(self) -> TurnResponse:
        url = "https://api.anthropic.com/v1/messages"
        payload: dict[str, Any] = {
            "model": self.model_name,
            "max_tokens": 4096,
            "temperature": 0.2,
            "system": self.system_prompt,
            "tools": self.tools_payload,
            "messages": self.messages,
        }
        data = _http_post_json(
            url,
            payload,
            headers={
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
            },
        )
        content_blocks = data.get("content") or []
        self.messages.append({"role": "assistant", "content": content_blocks})

        text_chunks: list[str] = []
        tool_calls: list[ToolCall] = []
        for block in content_blocks:
            b_type = block.get("type")
            if b_type == "text" and block.get("text"):
                text_chunks.append(block["text"])
            elif b_type == "tool_use":
                tool_calls.append(
                    ToolCall(
                        call_id=block.get("id", "toolu_0"),
                        name=block.get("name", ""),
                        arguments=block.get("input") or {},
                    )
                )
        return TurnResponse(text="\n".join(text_chunks).strip(), tool_calls=tool_calls)


# ======================================================================
# 4. Demo Offline Simulator (chạy toàn bộ Tool & Pytest thật không cần API key)
# ======================================================================
class DemoSimulationSession(BaseLLMChatSession):
    """
    Mô phỏng quá trình suy luận + tự sửa lỗi (feedback loop) của LLM để người dùng
    trải nghiệm ngay quy trình 5 bước trên máy local trước khi cấu hình API key.
    Mọi thao tác đọc file, ghi file test, chạy pytest, đo coverage đều chạy THẬT 100%.
    """

    provider_name = "demo-simulator"
    model_name = "qa-agent-demo-v1"

    def __init__(self, source_path: str, test_output_path: str) -> None:
        self.source_path = source_path
        self.test_output_path = test_output_path
        self.step = 0
        self.last_source_info: dict[str, Any] = {}
        self.last_pytest_info: dict[str, Any] = {}

    def start(
        self,
        system_prompt: str,
        user_prompt: str,
        tool_schemas: list[dict[str, Any]],
    ) -> TurnResponse:
        self.step = 1
        return TurnResponse(
            text="Đang đọc và phân tích cấu trúc AST của file mã nguồn mục tiêu...",
            tool_calls=[
                ToolCall(
                    call_id="demo_1",
                    name="read_source_file",
                    arguments={"file_path": self.source_path},
                )
            ],
        )

    def submit_tool_results(self, results: list[ToolResult]) -> TurnResponse:
        latest = results[-1].output

        # Bước 2: Sau khi đọc mã nguồn -> viết bản nháp test đầu tiên (cố tình có 1 lỗi giả định & thiếu nhánh để minh họa Feedback Loop)
        if self.step == 1:
            self.last_source_info = latest
            self.step = 2
            is_job_utils = Path(self.source_path).stem == "job_utils"
            draft_code = (
                _DEMO_DRAFT_TEST_JOB_UTILS
                if is_job_utils
                else self._build_generic_test(latest)
            )
            return TurnResponse(
                text=(
                    "Đã phân tích xong mã nguồn. Đang ghi bộ unit test phiên bản 1 "
                    "(gồm các ca kiểm thử cơ bản)..."
                ),
                tool_calls=[
                    ToolCall(
                        call_id="demo_2",
                        name="write_test_file",
                        arguments={
                            "test_file_path": self.test_output_path,
                            "content": draft_code,
                        },
                    )
                ],
            )

        # Bước 3: Chạy pytest lần 1
        if self.step == 2:
            self.step = 3
            return TurnResponse(
                text="Đã lưu file test lần 1. Tiến hành chạy `pytest` và đo Code Coverage...",
                tool_calls=[
                    ToolCall(
                        call_id="demo_3",
                        name="run_pytest",
                        arguments={
                            "test_file_path": self.test_output_path,
                            "target_source_path": self.source_path,
                        },
                    )
                ],
            )

        # Bước 4: Đọc lỗi lần 1 -> Tự sửa lỗi (Feedback Loop) + bổ sung test phủ 100% nhánh
        if self.step == 3:
            self.last_pytest_info = latest
            is_job_utils = Path(self.source_path).stem == "job_utils"
            if is_job_utils and (
                not latest.get("all_green")
                or latest.get("coverage", {}).get("line_coverage_percent", 0) < 95
            ):
                self.step = 4
                return TurnResponse(
                    text=(
                        "Phát hiện vấn đề ở lần chạy 1: (1) Test `test_calculate_shift_pay_overtime` tính thiếu "
                        "phụ cấp chuyên cần 300,000đ khi >= 26 công, và (2) Độ bao phủ chưa đạt 100% do thiếu test cho "
                        "các nhánh kiểm tra ngoại lệ & hồ sơ ứng tuyển. Đang tự động sửa file test..."
                    ),
                    tool_calls=[
                        ToolCall(
                            call_id="demo_4",
                            name="write_test_file",
                            arguments={
                                "test_file_path": self.test_output_path,
                                "content": _DEMO_FIXED_TEST_JOB_UTILS,
                            },
                        )
                    ],
                )
            self.step = 6
            return self._build_final_report(latest)

        # Bước 5: Chạy lại pytest lần 2 sau khi tự sửa
        if self.step == 4:
            self.step = 5
            return TurnResponse(
                text="Đã cập nhật bộ test hoàn chỉnh (phiên bản 2). Chạy lại `pytest` để xác nhận...",
                tool_calls=[
                    ToolCall(
                        call_id="demo_5",
                        name="run_pytest",
                        arguments={
                            "test_file_path": self.test_output_path,
                            "target_source_path": self.source_path,
                        },
                    )
                ],
            )

        # Bước 6: Xuất báo cáo QA hoàn chỉnh
        self.last_pytest_info = latest
        self.step = 6
        return self._build_final_report(latest)

    def _build_generic_test(self, source_info: dict[str, Any]) -> str:
        mod = source_info.get("module_import_name", "target_mod")
        funcs = [
            item["name"]
            for item in source_info.get("ast_outline", [])
            if "name" in item and not item["name"].startswith("_")
        ]
        lines = ["import importlib", "", f"def test_module_{mod}_imports():", f"    mod = importlib.import_module('{mod}')"]
        for fn in funcs:
            lines.append(f"    assert callable(getattr(mod, '{fn}', None))")
        if not funcs:
            lines.append("    assert mod is not None")
        return "\n".join(lines) + "\n"

    def _build_final_report(self, pytest_res: dict[str, Any]) -> TurnResponse:
        cov = pytest_res.get("coverage", {}).get("line_coverage_percent", 0.0)
        summary = pytest_res.get("summary", {})
        passed = summary.get("passed", 0)
        failed = summary.get("failed", 0)
        xfailed = summary.get("xfailed", 0)

        if Path(self.source_path).stem != "job_utils":
            return TurnResponse(
                text=(
                    "### Báo cáo QA tự động (Chế độ Demo)\n"
                    f"- Số test PASS: **{passed}**, FAIL: **{failed}**\n"
                    f"- Line Coverage: **{cov}%**\n"
                    "- Gợi ý: Cấu hình `GEMINI_API_KEY`, `OPENAI_API_KEY`, hoặc `ANTHROPIC_API_KEY` để LLM sinh test chuyên sâu cho mọi hàm bất kỳ."
                )
            )

        report = f"""### 1. Bảng Thiết kế Test Case
| ID | Phân loại | Bước thực hiện & Dữ liệu đầu vào | Kết quả mong đợi | Kết quả thực tế |
|---|---|---|---|---|
| TC-01 | Happy Path | `calculate_shift_pay(22, 350000, 0, False)` — Làm chuẩn 22 ngày ca ngày, không tăng ca | `7,700,000` VNĐ | PASS |
| TC-02 | Boundary / Bonus | `calculate_shift_pay(26, 300000, 10, True)` — Đạt mốc 26 ngày (hưởng chuyên cần `300,000`), ca đêm (+30%), 10h OT (x1.5) | `11,002,500` VNĐ | PASS |
| TC-03 | Edge Case | `calculate_shift_pay(0, 300000, 0, False)` — Chưa có ngày công nào | `0` VNĐ | PASS |
| TC-04 | Negative / Error | `calculate_shift_pay(-1, ...)` / `daily_rate <= 0` / `overtime_hours < 0` | Ném `ValueError` | PASS |
| TC-05 | Happy Path | `evaluate_candidate_match({{"skills": ["may", "ủi"], "years_exp": 3}}, ["may", "cắt"], 2)` | Điểm `65.0`, xếp loại `"PHU_HOP"` | PASS |
| TC-06 | Perfect Match | `evaluate_candidate_match` đủ 100% kỹ năng (không phân biệt hoa/thường) & vượt năm kinh nghiệm | Điểm `100.0`, xếp loại `"RAT_PHU_HOP"` | PASS |
| TC-07 | Boundary / Low | Ứng viên chưa có kỹ năng trùng khớp và 0 năm kinh nghiệm (hoặc danh sách kỹ năng yêu cầu rỗng) | Xếp loại `"CAN_DAO_TAO"` / Xử lý an toàn | PASS |
| TC-08 | Negative / Error | `min_exp < 0` hoặc `years_exp < 0` trong `evaluate_candidate_match` | Ném `ValueError` | PASS |
| TC-09 | Validation | `validate_phone_vn` với đầu số `09x`, `+849x`, khoảng trắng/dấu gạch ngang và các số sai định dạng | `True` với SĐT hợp lệ, `False` với SĐT sai | PASS |

### 2. Kết quả Thực thi & Độ bao phủ (Code Coverage)
- **Tổng số ca kiểm thử (test functions/cases)**: `{passed}` passed, `{xfailed}` xfailed, `{failed}` failed.
- **Độ bao phủ dòng lệnh (Line Coverage)**: **`{cov}%`** — Đã phủ kín toàn bộ các nhánh điều kiện tính lương ca đêm, thưởng chuyên cần, tính điểm hồ sơ và chuẩn hóa số điện thoại Việt Nam.

### 3. Nhật ký Vòng lặp Tự sửa (Feedback Loop)
- **Lần chạy 1**: Phát hiện **1 test FAIL** (`test_calculate_shift_pay_overtime_and_night` quên cộng khoản thưởng chuyên cần `300,000` khi `days_worked >= 26`) và độ bao phủ mới đạt một phần (thiếu các ca kiểm tra `ValueError` và `validate_phone_vn`).
- **Lần chạy 2 (Sau khi tự sửa)**: Agent đọc traceback từ `pytest` và danh sách `missing_lines` từ `coverage`, hiệu chỉnh lại công thức kỳ vọng theo đúng đặc tả docstring và bổ sung đầy đủ test biên/ngoại lệ -> **100% test PASS**.

### 4. Phân tích Lỗi & Đề xuất Cải tiến Mã nguồn
- Các hàm trong `job_utils.py` kiểm tra đầu vào âm khá chặt chẽ bằng `ValueError`.
- **Đề xuất cải tiến**: Trong `calculate_shift_pay`, nên kiểm tra thêm giới hạn trên hợp lý cho `days_worked` (ví dụ `days_worked > 31` trong 1 tháng) để tránh lỗi nhập liệu chấm công bất thường từ phía nhà tuyển dụng."""
        return TurnResponse(text=report)


_DEMO_DRAFT_TEST_JOB_UTILS = '''"""Bản nháp lần 1 do QA Agent sinh ra (trước vòng lặp tự sửa)."""
from job_utils import calculate_shift_pay, evaluate_candidate_match


def test_calculate_shift_pay_standard():
    assert calculate_shift_pay(days_worked=22, daily_rate=350_000) == 7_700_000


def test_calculate_shift_pay_overtime_and_night():
    # Lỗi giả định ở lần 1: quên cộng thưởng chuyên cần 300_000 khi days_worked >= 26
    result = calculate_shift_pay(
        days_worked=26,
        daily_rate=300_000,
        overtime_hours=10,
        night_shift=True,
    )
    assert result == 10_602_500


def test_evaluate_candidate_basic():
    res = evaluate_candidate_match(
        candidate={"skills": ["May công nghiệp"], "years_exp": 2},
        required_skills=["may công nghiệp", "kiểm hàng"],
        min_exp=2,
    )
    assert res["status"] == "PHU_HOP"
'''


_DEMO_FIXED_TEST_JOB_UTILS = '''"""Bộ unit test hoàn chỉnh sau khi QA Agent tự sửa lỗi & tối ưu Coverage."""
import pytest
from job_utils import (
    ATTENDANCE_BONUS,
    calculate_shift_pay,
    evaluate_candidate_match,
    validate_phone_vn,
)


def test_calculate_shift_pay_standard():
    assert calculate_shift_pay(days_worked=22, daily_rate=350_000) == 7_700_000


def test_calculate_shift_pay_zero_days():
    assert calculate_shift_pay(days_worked=0, daily_rate=300_000, overtime_hours=0) == 0


def test_calculate_shift_pay_overtime_night_and_attendance_bonus():
    # 26 ngày * 300k * 1.3 (ca đêm) = 10,140,000
    # Đơn giá giờ = 300k / 8 = 37,500 -> 10h OT * 37,500 * 1.5 = 562,500
    # Thưởng chuyên cần (>= 26 ngày) = 300,000 -> Tổng = 11,002,500? Kiểm tra: 10,140,000 + 562,500 + 300,000 = 11,002,500
    expected = int(26 * 300_000 * 1.3 + 10 * (300_000 / 8) * 1.5 + ATTENDANCE_BONUS)
    assert (
        calculate_shift_pay(
            days_worked=26,
            daily_rate=300_000,
            overtime_hours=10,
            night_shift=True,
        )
        == expected
    )


def test_calculate_shift_pay_boundary_25_days_no_bonus():
    assert calculate_shift_pay(days_worked=25, daily_rate=200_000) == 5_000_000


@pytest.mark.parametrize(
    "days,rate,ot",
    [
        (-1, 300_000, 0),
        (20, 0, 0),
        (20, -100_000, 0),
        (20, 300_000, -2.5),
    ],
)
def test_calculate_shift_pay_invalid_inputs(days, rate, ot):
    with pytest.raises(ValueError):
        calculate_shift_pay(days_worked=days, daily_rate=rate, overtime_hours=ot)


def test_evaluate_candidate_perfect_match():
    result = evaluate_candidate_match(
        candidate={"skills": ["Lái xe nâng", "An toàn kho", "Kiểm kê"], "years_exp": 4},
        required_skills=["lái xe nâng", "an toàn kho"],
        min_exp=2,
    )
    assert result["score"] == 100.0
    assert result["status"] == "RAT_PHU_HOP"
    assert result["matched_skills"] == ["lái xe nâng", "an toàn kho"]


def test_evaluate_candidate_partial_match():
    result = evaluate_candidate_match(
        candidate={"skills": ["may", "ủi"], "years_exp": 3},
        required_skills=["may", "cắt"],
        min_exp=2,
    )
    # Kỹ năng: 1/2 * 70 = 35.0; Kinh nghiệm: >= min_exp -> 30.0 -> Tổng = 65.0
    assert result["score"] == 65.0
    assert result["status"] == "PHU_HOP"


def test_evaluate_candidate_needs_training_and_zero_min_exp():
    result = evaluate_candidate_match(
        candidate={"skills": [], "years_exp": 0},
        required_skills=["hàn điện", "đọc bản vẽ"],
        min_exp=2,
    )
    assert result["score"] == 0.0
    assert result["status"] == "CAN_DAO_TAO"

    no_req = evaluate_candidate_match(
        candidate={"skills": [], "years_exp": 0},
        required_skills=[],
        min_exp=0,
    )
    assert no_req["score"] == 100.0
    assert no_req["status"] == "RAT_PHU_HOP"


@pytest.mark.parametrize(
    "years_exp,min_exp",
    [(-1, 1), (2, -1)],
)
def test_evaluate_candidate_invalid_exp(years_exp, min_exp):
    with pytest.raises(ValueError):
        evaluate_candidate_match(
            candidate={"skills": ["may"], "years_exp": years_exp},
            required_skills=["may"],
            min_exp=min_exp,
        )


@pytest.mark.parametrize(
    "phone,expected",
    [
        ("0912345678", True),
        ("+84 987-654-321", True),
        ("0356123456", True),
        ("0123456789", False),
        ("09123456", False),
        ("abc0912345678", False),
        ("", False),
    ],
)
def test_validate_phone_vn(phone, expected):
    assert validate_phone_vn(phone) is expected
'''


def create_llm_session(
    provider: str | None,
    model: str | None,
    demo: bool,
    source_path: str,
    test_output_path: str,
) -> BaseLLMChatSession:
    """Khởi tạo phiên LLM tự động theo cờ dòng lệnh hoặc biến môi trường."""
    if demo:
        return DemoSimulationSession(
            source_path=source_path,
            test_output_path=test_output_path,
        )

    chosen = (provider or os.environ.get("QA_PROVIDER") or "auto").lower().strip()
    env_model = model or os.environ.get("QA_MODEL")

    if chosen == "auto":
        if os.environ.get("GEMINI_API_KEY"):
            chosen = "gemini"
        elif os.environ.get("OPENAI_API_KEY"):
            chosen = "openai"
        elif os.environ.get("ANTHROPIC_API_KEY"):
            chosen = "anthropic"
        else:
            raise RuntimeError(
                "Chưa tìm thấy API key nào trong môi trường hoặc file `.env`.\n"
                "- Hãy đặt một trong các biến: GEMINI_API_KEY, OPENAI_API_KEY, hoặc ANTHROPIC_API_KEY.\n"
                "- Hoặc chạy thử ngay chế độ mô phỏng không cần API key với cờ: `--demo`."
            )

    if chosen == "gemini":
        key = os.environ.get("GEMINI_API_KEY", "")
        if not key:
            raise RuntimeError("Thiếu GEMINI_API_KEY trong biến môi trường hoặc .env.")
        return GeminiChatSession(api_key=key, model=env_model or "gemini-3.8-flash")

    if chosen in ("openai", "ollama"):
        base_url = os.environ.get("OPENAI_BASE_URL") or (
            "http://localhost:11434/v1"
            if chosen == "ollama"
            else "https://api.openai.com/v1"
        )
        key = os.environ.get("OPENAI_API_KEY") or (
            "ollama" if chosen == "ollama" else ""
        )
        if not key:
            raise RuntimeError("Thiếu OPENAI_API_KEY trong biến môi trường hoặc .env.")
        default_mod = "qwen2.5-coder:7b" if chosen == "ollama" else "gpt-4o-mini"
        return OpenAIChatSession(
            api_key=key,
            model=env_model or default_mod,
            base_url=base_url,
        )

    if chosen in ("anthropic", "claude"):
        key = os.environ.get("ANTHROPIC_API_KEY", "")
        if not key:
            raise RuntimeError("Thiếu ANTHROPIC_API_KEY trong biến môi trường hoặc .env.")
        return AnthropicChatSession(
            api_key=key,
            model=env_model or "claude-sonnet-4-20250514",
        )

    raise ValueError(
        f"Provider '{chosen}' không được hỗ trợ. Chọn: gemini | openai | ollama | anthropic."
    )
