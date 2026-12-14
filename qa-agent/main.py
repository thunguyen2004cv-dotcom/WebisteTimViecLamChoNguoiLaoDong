"""
CLI khởi chạy Prototype QA Agent (Python thuần + LLM Tool Use + Pytest Self-Healing Loop).

Ví dụ sử dụng:
  1. Chạy thử ngay luồng 5 bước (không cần API key):
     .venv\\Scripts\\python main.py --demo

  2. Chạy với LLM thật (tự nhận diện GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY trong .env):
     .venv\\Scripts\\python main.py examples/job_utils.py

  3. Kiểm thử module có gài sẵn bug để xem Agent phát hiện lỗi thật:
     .venv\\Scripts\\python main.py examples/buggy_allowance.py --provider gemini

  4. Truyền kèm User Story / Yêu cầu nghiệp vụ:
     .venv\\Scripts\\python main.py examples/job_utils.py -f calculate_shift_pay -r "Công nhân làm đủ 26 công phải được thưởng 300k"
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from agent import QAAgent
from providers import create_llm_session, load_dotenv_file
from tools import ToolBox


def _configure_utf8_console() -> None:
    """Đảm bảo hiển thị tiếng Việt chuẩn trên Windows PowerShell / CMD."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            reconfigure(encoding="utf-8", errors="replace")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="QA Agent tự động sinh pytest, chạy kiểm thử, tự sửa lỗi và đánh giá Mutation."
    )
    parser.add_argument(
        "source",
        nargs="?",
        default="examples/job_utils.py",
        help="Đường dẫn tới file Python cần kiểm thử (mặc định: examples/job_utils.py).",
    )
    parser.add_argument(
        "-f",
        "--function",
        default=None,
        help="Tên hàm cụ thể muốn tập trung kiểm thử (mặc định: toàn bộ module).",
    )
    parser.add_argument(
        "-r",
        "--requirement",
        default=None,
        help="Mô tả yêu cầu / User Story (hoặc đường dẫn file .md/.txt có tiền tố @).",
    )
    parser.add_argument(
        "-p",
        "--provider",
        choices=["auto", "gemini", "openai", "ollama", "anthropic"],
        default="auto",
        help="Nhà cung cấp LLM (mặc định: auto tự phát hiện theo biến môi trường).",
    )
    parser.add_argument(
        "-m",
        "--model",
        default=None,
        help="Tên model cụ thể (VD: gemini-3.8-flash, gemini-4-argon, gpt-4o-mini, claude-sonnet-4-20250514).",
    )
    parser.add_argument(
        "-o",
        "--output-dir",
        default="generated_tests",
        help="Thư mục lưu file pytest và báo cáo QA sinh ra (mặc định: generated_tests).",
    )
    parser.add_argument(
        "--max-steps",
        type=int,
        default=12,
        help="Số bước suy luận & tự sửa tối đa của Agent (mặc định: 12).",
    )
    parser.add_argument(
        "--no-mutate",
        action="store_true",
        help="Tắt bước đánh giá AST Mutation Testing sau khi chạy xong.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Chạy chế độ mô phỏng suy luận LLM (vẫn chạy pytest, coverage và mutation thật 100%%) không cần API key.",
    )
    return parser.parse_args()


def main() -> int:
    _configure_utf8_console()
    args = parse_args()

    agent_root = Path(__file__).resolve().parent
    load_dotenv_file(agent_root / ".env")

    source_path = Path(args.source)
    if not source_path.is_absolute():
        source_path = (agent_root / source_path).resolve()

    if not source_path.exists():
        print(f"[LỖI] Không tìm thấy file mã nguồn: {source_path}", file=sys.stderr)
        return 1

    output_dir = Path(args.output_dir)
    if not output_dir.is_absolute():
        output_dir = (agent_root / output_dir).resolve()

    test_output_path = output_dir / f"test_{source_path.stem}.py"
    report_output_path = output_dir / f"report_{source_path.stem}.md"

    requirement_text = args.requirement
    if requirement_text and requirement_text.startswith("@"):
        req_file = Path(requirement_text[1:])
        if not req_file.is_absolute():
            req_file = (agent_root / req_file).resolve()
        requirement_text = req_file.read_text(encoding="utf-8")

    try:
        session = create_llm_session(
            provider=None if args.provider == "auto" else args.provider,
            model=args.model,
            demo=args.demo,
            source_path=str(source_path),
            test_output_path=str(test_output_path),
        )
    except Exception as exc:  # noqa: BLE001
        print(f"[CẤU HÌNH LLM] {exc}", file=sys.stderr)
        return 2

    toolbox = ToolBox(workspace_root=agent_root)
    qa_agent = QAAgent(
        session=session,
        toolbox=toolbox,
        max_steps=args.max_steps,
        verbose=True,
    )

    result = qa_agent.run(
        source_path=source_path,
        test_output_path=test_output_path,
        report_output_path=report_output_path,
        requirement_text=requirement_text,
        target_function=args.function,
        run_mutation=not args.no_mutate,
    )

    return 0 if result.evaluation.final_failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
