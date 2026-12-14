"""
Bước 3: Cung cấp công cụ (Tools) cho QA Agent.
Bao gồm:
- read_source_file: Đọc mã nguồn kèm số dòng & tóm tắt chữ ký hàm bằng AST
- write_test_file: Kiểm tra cú pháp Python & ghi file pytest
- run_pytest: Thực thi pytest + đo Code Coverage chi tiết (dòng đã phủ / chưa phủ)
- inspect_file: Đọc lại file test hoặc file bất kỳ trong dự án để rà soát lỗi
"""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class PytestRunRecord:
    """Lưu lịch sử từng lần Agent gọi run_pytest để phục vụ bước Đánh giá Agent."""

    attempt: int
    exit_code: int
    passed: int
    failed: int
    xfailed: int
    errors: int
    executable_immediately: bool
    line_coverage_pct: float
    missing_lines: list[int]
    raw_output: str


@dataclass
class ToolBox:
    """Quản lý tập công cụ cung cấp cho LLM Agent và ghi nhận lịch sử thực thi."""

    workspace_root: Path
    pytest_history: list[PytestRunRecord] = field(default_factory=list)
    files_written: int = 0
    syntax_rejections: int = 0

    def _resolve_safe_path(self, raw_path: str) -> Path:
        path = Path(raw_path)
        if not path.is_absolute():
            path = (self.workspace_root / path).resolve()
        else:
            path = path.resolve()
        return path

    # ------------------------------------------------------------------
    # Định nghĩa JSON Schema chuẩn cho Tool Use (tương thích mọi LLM)
    # ------------------------------------------------------------------
    @staticmethod
    def get_tool_schemas() -> list[dict[str, Any]]:
        return [
            {
                "name": "read_source_file",
                "description": (
                    "Đọc nội dung file mã nguồn Python cần kiểm thử kèm số thứ tự dòng "
                    "và danh sách tóm tắt các hàm/lớp phân tích bằng AST."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "file_path": {
                            "type": "string",
                            "description": "Đường dẫn tới file mã nguồn Python (.py).",
                        }
                    },
                    "required": ["file_path"],
                },
            },
            {
                "name": "write_test_file",
                "description": (
                    "Ghi nội dung unit test (pytest) vào file test đầu ra. "
                    "Công cụ tự động kiểm tra cú pháp Python (ast.parse) trước khi lưu."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "test_file_path": {
                            "type": "string",
                            "description": "Đường dẫn file test cần ghi (phải có tiền tố test_ hoặc hậu tố _test.py).",
                        },
                        "content": {
                            "type": "string",
                            "description": "Toàn bộ mã nguồn Python của file pytest.",
                        },
                    },
                    "required": ["test_file_path", "content"],
                },
            },
            {
                "name": "run_pytest",
                "description": (
                    "Chạy pytest trên file test đã tạo, thu thập kết quả pass/fail/error, "
                    "traceback chi tiết và độ bao phủ mã nguồn (Code Coverage + dòng còn thiếu)."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "test_file_path": {
                            "type": "string",
                            "description": "Đường dẫn tới file pytest cần chạy.",
                        },
                        "target_source_path": {
                            "type": "string",
                            "description": "Đường dẫn tới file mã nguồn gốc đang được kiểm thử để đo coverage.",
                        },
                    },
                    "required": ["test_file_path", "target_source_path"],
                },
            },
            {
                "name": "inspect_file",
                "description": "Đọc nội dung của file test hiện tại hoặc file phụ trợ để kiểm tra lại code.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "file_path": {
                            "type": "string",
                            "description": "Đường dẫn file cần đọc.",
                        }
                    },
                    "required": ["file_path"],
                },
            },
        ]

    # ------------------------------------------------------------------
    # Bộ điều phối thực thi công cụ
    # ------------------------------------------------------------------
    def execute(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        dispatch = {
            "read_source_file": self.read_source_file,
            "write_test_file": self.write_test_file,
            "run_pytest": self.run_pytest,
            "inspect_file": self.inspect_file,
        }
        handler = dispatch.get(tool_name)
        if not handler:
            return {"ok": False, "error": f"Không tồn tại công cụ '{tool_name}'."}
        try:
            return handler(**arguments)
        except TypeError as exc:
            return {"ok": False, "error": f"Sai tham số gọi '{tool_name}': {exc}"}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"Lỗi khi thực thi '{tool_name}': {exc}"}

    # ------------------------------------------------------------------
    # Chi tiết từng Tool
    # ------------------------------------------------------------------
    def read_source_file(self, file_path: str) -> dict[str, Any]:
        target = self._resolve_safe_path(file_path)
        if not target.exists() or not target.is_file():
            return {"ok": False, "error": f"Không tìm thấy file: {target}"}

        source = target.read_text(encoding="utf-8")
        numbered_lines = "\n".join(
            f"{idx:4d} | {line}" for idx, line in enumerate(source.splitlines(), start=1)
        )

        functions_summary: list[dict[str, Any]] = []
        try:
            tree = ast.parse(source, filename=str(target))
            for node in tree.body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    args = [a.arg for a in node.args.args]
                    functions_summary.append(
                        {
                            "name": node.name,
                            "args": args,
                            "lineno": node.lineno,
                            "end_lineno": getattr(node, "end_lineno", node.lineno),
                            "docstring": ast.get_docstring(node) or "",
                        }
                    )
                elif isinstance(node, ast.ClassDef):
                    methods = [
                        n.name
                        for n in node.body
                        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
                    ]
                    functions_summary.append(
                        {
                            "class": node.name,
                            "methods": methods,
                            "lineno": node.lineno,
                            "docstring": ast.get_docstring(node) or "",
                        }
                    )
        except SyntaxError as exc:
            functions_summary.append({"syntax_warning": str(exc)})

        return {
            "ok": True,
            "file_path": str(target),
            "module_import_name": target.stem,
            "total_lines": len(source.splitlines()),
            "ast_outline": functions_summary,
            "numbered_source": numbered_lines,
        }

    def write_test_file(self, test_file_path: str, content: str) -> dict[str, Any]:
        target = self._resolve_safe_path(test_file_path)
        if not (target.name.startswith("test_") or target.name.endswith("_test.py")):
            return {
                "ok": False,
                "error": (
                    f"Tên file test '{target.name}' không hợp lệ. "
                    "Phải bắt đầu bằng 'test_' hoặc kết thúc bằng '_test.py'."
                ),
            }

        # Kiểm tra cú pháp Python ngay lập tức trước khi ghi xuống đĩa
        try:
            ast.parse(content, filename=str(target))
        except SyntaxError as exc:
            self.syntax_rejections += 1
            return {
                "ok": False,
                "error": f"SyntaxError ở dòng {exc.lineno}, cột {exc.offset}: {exc.msg}",
                "problematic_line": (exc.text or "").strip(),
                "hint": "Hãy sửa lỗi cú pháp Python và gọi lại write_test_file.",
            }

        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        self.files_written += 1

        test_funcs = [
            line.strip()
            for line in content.splitlines()
            if line.strip().startswith("def test_")
        ]
        return {
            "ok": True,
            "test_file_path": str(target),
            "bytes_written": len(content.encode("utf-8")),
            "detected_test_functions_count": len(test_funcs),
            "message": "Đã lưu file pytest hợp lệ. Hãy gọi run_pytest để thực thi kiểm thử.",
        }

    def run_pytest(self, test_file_path: str, target_source_path: str) -> dict[str, Any]:
        test_path = self._resolve_safe_path(test_file_path)
        src_path = self._resolve_safe_path(target_source_path)

        if not test_path.exists():
            return {"ok": False, "error": f"Chưa tồn tại file test: {test_path}"}
        if not src_path.exists():
            return {"ok": False, "error": f"Không tìm thấy file mã nguồn: {src_path}"}

        module_name = src_path.stem
        env = os.environ.copy()
        extra_paths = [str(src_path.parent), str(self.workspace_root)]
        if env.get("PYTHONPATH"):
            extra_paths.append(env["PYTHONPATH"])
        env["PYTHONPATH"] = os.pathsep.join(extra_paths)
        env["PYTHONIOENCODING"] = "utf-8"

        with tempfile.TemporaryDirectory() as tmp_dir:
            cov_json_path = Path(tmp_dir) / "coverage.json"
            cov_data_path = Path(tmp_dir) / ".coverage"
            env["COVERAGE_FILE"] = str(cov_data_path)

            cmd = [
                sys.executable,
                "-m",
                "pytest",
                str(test_path),
                "-v",
                "--tb=short",
                "--color=no",
                f"--cov={module_name}",
                f"--cov-report=json:{cov_json_path}",
            ]

            proc = subprocess.run(
                cmd,
                cwd=str(self.workspace_root),
                env=env,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=30,
            )

            combined_output = (proc.stdout + "\n" + proc.stderr).strip()
            counts = _parse_pytest_summary(combined_output)

            line_cov = 0.0
            missing_lines: list[int] = []
            covered_lines: list[int] = []

            if cov_json_path.exists():
                try:
                    cov_data = json.loads(cov_json_path.read_text(encoding="utf-8"))
                    for recorded_file, file_metrics in cov_data.get("files", {}).items():
                        if Path(recorded_file).resolve() == src_path.resolve() or Path(
                            recorded_file
                        ).name == src_path.name:
                            summary = file_metrics.get("summary", {})
                            line_cov = round(float(summary.get("percent_covered", 0.0)), 2)
                            missing_lines = file_metrics.get("missing_lines", [])
                            covered_lines = file_metrics.get("executed_lines", [])
                            break
                except Exception:  # noqa: BLE001
                    pass

        total_collected = counts["passed"] + counts["failed"] + counts["xfailed"]
        executable_immediately = counts["errors"] == 0 and total_collected > 0

        record = PytestRunRecord(
            attempt=len(self.pytest_history) + 1,
            exit_code=proc.returncode,
            passed=counts["passed"],
            failed=counts["failed"],
            xfailed=counts["xfailed"],
            errors=counts["errors"],
            executable_immediately=executable_immediately,
            line_coverage_pct=line_cov,
            missing_lines=missing_lines,
            raw_output=combined_output,
        )
        self.pytest_history.append(record)

        # Giới hạn độ dài output trả về cho LLM để tiết kiệm context nhưng giữ trọn lỗi
        truncated_output = (
            combined_output
            if len(combined_output) <= 6000
            else combined_output[:3000] + "\n...[đã rút gọn]...\n" + combined_output[-3000:]
        )

        return {
            "ok": True,
            "attempt": record.attempt,
            "exit_code": proc.returncode,
            "all_green": proc.returncode == 0,
            "summary": counts,
            "coverage": {
                "line_coverage_percent": line_cov,
                "covered_lines_count": len(covered_lines),
                "missing_lines": missing_lines,
            },
            "pytest_output": truncated_output,
        }

    def inspect_file(self, file_path: str) -> dict[str, Any]:
        target = self._resolve_safe_path(file_path)
        if not target.exists() or not target.is_file():
            return {"ok": False, "error": f"Không tìm thấy file: {target}"}
        text = target.read_text(encoding="utf-8")
        numbered = "\n".join(
            f"{i:4d} | {line}" for i, line in enumerate(text.splitlines(), start=1)
        )
        return {"ok": True, "file_path": str(target), "content": numbered}


def _parse_pytest_summary(output: str) -> dict[str, int]:
    """Trích xuất số lượng passed / failed / xfailed / error từ dòng tổng kết pytest."""
    counts = {"passed": 0, "failed": 0, "xfailed": 0, "errors": 0, "skipped": 0}
    patterns = {
        "passed": r"(\d+)\s+passed",
        "failed": r"(\d+)\s+failed",
        "xfailed": r"(\d+)\s+xfailed",
        "errors": r"(\d+)\s+errors?",
        "skipped": r"(\d+)\s+skipped",
    }
    for key, pattern in patterns.items():
        matches = re.findall(pattern, output)
        if matches:
            counts[key] = int(matches[-1])
    return counts
