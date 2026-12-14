"""
Bước 5: Vòng lặp Điều phối QA Agent & Cơ chế Tự sửa lỗi (Agentic Feedback Loop).
Quy trình khép kín:
  Đọc mã nguồn -> Thiết kế Test Case -> Ghi pytest -> Chạy pytest -> Đọc lỗi & Coverage
  -> Tự sửa test (lặp lại đến khi đạt hoặc chạm ngưỡng max_steps) -> Đánh giá Mutation -> Xuất báo cáo.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from evaluator import AgentEvaluationReport, evaluate_agent_session
from prompts import SYSTEM_PROMPT, build_user_prompt
from providers import BaseLLMChatSession, ToolResult
from tools import ToolBox


@dataclass
class QAAgentResult:
    source_path: Path
    test_file_path: Path
    report_file_path: Path
    agent_markdown_report: str
    evaluation: AgentEvaluationReport
    steps_taken: int


class QAAgent:
    """Agent Kiểm thử Tự động vận hành theo vòng lặp Tool Use + Self-Healing."""

    def __init__(
        self,
        session: BaseLLMChatSession,
        toolbox: ToolBox,
        max_steps: int = 12,
        verbose: bool = True,
    ) -> None:
        self.session = session
        self.toolbox = toolbox
        self.max_steps = max_steps
        self.verbose = verbose

    def _log(self, message: str) -> None:
        if self.verbose:
            print(message, flush=True)

    def run(
        self,
        source_path: Path,
        test_output_path: Path,
        report_output_path: Path,
        requirement_text: str | None = None,
        target_function: str | None = None,
        run_mutation: bool = True,
    ) -> QAAgentResult:
        user_prompt = build_user_prompt(
            source_path=str(source_path),
            test_output_path=str(test_output_path),
            requirement_text=requirement_text,
            target_function=target_function,
        )
        tool_schemas = self.toolbox.get_tool_schemas()

        self._log("=" * 72)
        self._log(
            f"[QA AGENT] Khởi động | Provider: {self.session.provider_name} ({self.session.model_name})"
        )
        self._log(f"[MỤC TIÊU] Mã nguồn : {source_path}")
        self._log(f"[ĐẦU RA ] File test: {test_output_path}")
        self._log("=" * 72)

        turn = self.session.start(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=user_prompt,
            tool_schemas=tool_schemas,
        )

        step = 0
        while step < self.max_steps:
            step += 1
            if turn.text and turn.tool_calls:
                self._log(f"\n[Bước {step}] Suy luận của Agent: {turn.text}")

            # Khi LLM không gọi thêm công cụ nào nữa -> Đã hoàn tất quy trình và trả báo cáo
            if not turn.tool_calls:
                # Chốt an toàn: nếu Agent đã ghi file test nhưng quên gọi run_pytest ở lượt cuối, tự động nhắc Agent chạy
                if self.toolbox.files_written > 0 and len(self.toolbox.pytest_history) == 0:
                    self._log(
                        f"\n[Bước {step}] Nhắc Agent chạy `run_pytest` để xác thực bộ test trước khi kết thúc..."
                    )
                    auto_res = self.toolbox.run_pytest(
                        test_file_path=str(test_output_path),
                        target_source_path=str(source_path),
                    )
                    turn = self.session.submit_tool_results(
                        [ToolResult(call_id="auto_verify", name="run_pytest", output=auto_res)]
                    )
                    continue
                break

            tool_results: list[ToolResult] = []
            for tc in turn.tool_calls:
                self._log(f"  -> Gọi công cụ `{tc.name}`...")
                output = self.toolbox.execute(tc.name, tc.arguments)
                self._log_tool_summary(tc.name, output)
                tool_results.append(
                    ToolResult(call_id=tc.call_id, name=tc.name, output=output)
                )

            turn = self.session.submit_tool_results(tool_results)

        if run_mutation:
            self._log("\n[ĐÁNH GIÁ] Đang chạy AST Mutation Testing để đo khả năng săn lỗi cố ý...")

        evaluation = evaluate_agent_session(
            toolbox=self.toolbox,
            source_path=source_path,
            test_path=test_output_path,
            run_mutation=run_mutation,
        )

        final_report_md = (
            f"# Báo Cáo Kiểm Thử Tự Động (QA Agent)\n\n"
            f"- **Module kiểm thử**: `{source_path.name}`\n"
            f"- **File pytest sinh ra**: `{test_output_path.name}`\n"
            f"- **Mô hình thực thi**: `{self.session.provider_name}` / `{self.session.model_name}`\n\n"
            f"{turn.text.strip()}\n\n"
            f"{evaluation.to_markdown_section()}\n"
        )

        report_output_path.parent.mkdir(parents=True, exist_ok=True)
        report_output_path.write_text(final_report_md, encoding="utf-8")

        self._log("\n" + "=" * 72)
        self._log("[HOÀN TẤT] Kết quả tổng hợp:")
        self._log(
            f"  - Test chạy được ngay lần 1 : {'Có' if evaluation.first_run_executable else 'Không'} "
            f"(Pass lần 1: {evaluation.first_run_pass_rate_pct}%)"
        )
        self._log(f"  - Số vòng tự sửa (Feedback) : {evaluation.repair_iterations}")
        self._log(f"  - Độ bao phủ (Line Coverage): {evaluation.final_line_coverage_pct}%")
        if evaluation.mutation_enabled:
            self._log(
                f"  - Mutation Score (Săn lỗi)  : {evaluation.mutation_score_pct}% "
                f"({evaluation.mutants_killed}/{evaluation.mutants_total} mutants bị tiêu diệt)"
            )
        self._log(f"  - Đã lưu file pytest tại    : {test_output_path}")
        self._log(f"  - Đã lưu báo cáo QA tại     : {report_output_path}")
        self._log("=" * 72)

        return QAAgentResult(
            source_path=source_path,
            test_file_path=test_output_path,
            report_file_path=report_output_path,
            agent_markdown_report=final_report_md,
            evaluation=evaluation,
            steps_taken=step,
        )

    def _log_tool_summary(self, tool_name: str, output: dict) -> None:
        if not output.get("ok"):
            self._log(f"     [!] Lỗi công cụ: {output.get('error')}")
            return

        if tool_name == "read_source_file":
            funcs = [
                f.get("name") or f.get("class")
                for f in output.get("ast_outline", [])
            ]
            self._log(
                f"     [OK] Đã đọc {output.get('total_lines')} dòng | Phát hiện thực thể: {funcs}"
            )
        elif tool_name == "write_test_file":
            self._log(
                f"     [OK] Cú pháp hợp lệ! Đã lưu {output.get('detected_test_functions_count')} hàm test."
            )
        elif tool_name == "run_pytest":
            s = output.get("summary", {})
            cov = output.get("coverage", {})
            status_tag = "XANH (ALL GREEN)" if output.get("all_green") else "CÓ LỖI CẦN XỬ LÝ"
            self._log(
                f"     [Lần chạy #{output.get('attempt')} - {status_tag}] "
                f"passed={s.get('passed')}, failed={s.get('failed')}, "
                f"xfailed={s.get('xfailed')}, errors={s.get('errors')} | "
                f"Coverage={cov.get('line_coverage_percent')}% "
                f"(thiếu dòng: {cov.get('missing_lines')})"
            )
