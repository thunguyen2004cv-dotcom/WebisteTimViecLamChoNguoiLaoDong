"""
Bộ Đánh giá Chất lượng QA Agent (Agent Evaluator) — bám sát 4 tiêu chí cốt lõi:
1. Tỉ lệ test sinh ra chạy được ngay (First-run Executable & First-run Pass Rate)
2. Độ bao phủ mã nguồn đạt được (Line Coverage %)
3. Khả năng phát hiện lỗi cố ý chèn vào — AST Mutation Testing (Mutation Score %)
4. Ghi nhận vòng lặp tự sửa & kiểm soát báo lỗi sai (False Positive / XFAIL tracking)
"""

from __future__ import annotations

import ast
import copy
import os
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from tools import ToolBox


@dataclass
class MutantResult:
    mutant_id: int
    lineno: int
    description: str
    killed: bool


@dataclass
class AgentEvaluationReport:
    first_run_executable: bool
    first_run_pass_rate_pct: float
    final_pass_rate_pct: float
    total_pytest_runs: int
    repair_iterations: int
    syntax_rejections: int
    final_passed: int
    final_failed: int
    final_xfailed: int
    final_line_coverage_pct: float
    missing_lines: list[int]
    mutation_enabled: bool = False
    mutants_total: int = 0
    mutants_killed: int = 0
    mutation_score_pct: float = 0.0
    survived_mutants: list[MutantResult] = field(default_factory=list)

    def to_markdown_section(self) -> str:
        first_exec_label = "Đạt (Chạy được ngay)" if self.first_run_executable else "Không (Cần sửa lỗi)"
        lines = [
            "---",
            "## Bảng Đánh Giá Hiệu Năng QA Agent (System Metrics)",
            "| Chỉ số đánh giá | Kết quả | Ghi chú chi tiết |",
            "|---|---|---|",
            f"| **1. Test sinh ra chạy được ngay (First-run)** | **{first_exec_label}** | Tỉ lệ pass ngay lần chạy đầu: `{self.first_run_pass_rate_pct}%` (Lỗi cú pháp bị chặn: `{self.syntax_rejections}`) |",
            f"| **2. Số vòng lặp tự sửa (Feedback Loop)** | **`{self.repair_iterations}` vòng sửa** | Tổng số lần gọi `pytest`: `{self.total_pytest_runs}` -> Tỉ lệ đạt cuối cùng: `{self.final_pass_rate_pct}%` (`{self.final_passed}` pass, `{self.final_xfailed}` xfail, `{self.final_failed}` fail) |",
            f"| **3. Độ bao phủ mã (Code Coverage)** | **`{self.final_line_coverage_pct}%`** | Dòng chưa phủ: `{self.missing_lines if self.missing_lines else 'Không có (100%)'}` |",
        ]

        if self.mutation_enabled:
            lines.append(
                f"| **4. Phát hiện lỗi gài cố ý (Mutation Testing)** | **`{self.mutation_score_pct}%`** (`{self.mutants_killed}/{self.mutants_total}` mutants bị tiêu diệt) | Đo khả năng bộ test bắt được lỗi khi đảo toán tử logic/số học trong mã nguồn |"
            )
            if self.survived_mutants:
                survived_desc = "; ".join(
                    f"Dòng {m.lineno} ({m.description})" for m in self.survived_mutants[:5]
                )
                lines.append("")
                lines.append(f"> **Mutant còn sống sót (gợi ý tăng cường assertion)**: {survived_desc}")
        else:
            lines.append(
                "| **4. Mutation Testing** | *(Bỏ qua)* | Chạy kèm cờ `--mutate` để kiểm tra khả năng bắt lỗi cố ý chèn vào |"
            )

        return "\n".join(lines)


def evaluate_agent_session(
    toolbox: ToolBox,
    source_path: Path,
    test_path: Path,
    run_mutation: bool = True,
    max_mutants: int = 10,
) -> AgentEvaluationReport:
    """Tổng hợp lịch sử chạy từ ToolBox và thực hiện Mutation Testing độc lập."""
    history = toolbox.pytest_history
    if not history:
        return AgentEvaluationReport(
            first_run_executable=False,
            first_run_pass_rate_pct=0.0,
            final_pass_rate_pct=0.0,
            total_pytest_runs=0,
            repair_iterations=0,
            syntax_rejections=toolbox.syntax_rejections,
            final_passed=0,
            final_failed=0,
            final_xfailed=0,
            final_line_coverage_pct=0.0,
            missing_lines=[],
        )

    first = history[0]
    first_total = first.passed + first.failed + first.xfailed + first.errors
    first_pass_rate = (
        round(((first.passed + first.xfailed) / first_total) * 100.0, 2)
        if first_total > 0
        else 0.0
    )

    last = history[-1]
    last_total = last.passed + last.failed + last.xfailed + last.errors
    final_pass_rate = (
        round(((last.passed + last.xfailed) / last_total) * 100.0, 2)
        if last_total > 0
        else 0.0
    )

    report = AgentEvaluationReport(
        first_run_executable=first.executable_immediately and toolbox.syntax_rejections == 0,
        first_run_pass_rate_pct=first_pass_rate,
        final_pass_rate_pct=final_pass_rate,
        total_pytest_runs=len(history),
        repair_iterations=max(0, len(history) - 1),
        syntax_rejections=toolbox.syntax_rejections,
        final_passed=last.passed,
        final_failed=last.failed,
        final_xfailed=last.xfailed,
        final_line_coverage_pct=last.line_coverage_pct,
        missing_lines=last.missing_lines,
    )

    # Chỉ chạy Mutation Testing khi bộ test hiện tại đang xanh (exit_code == 0)
    if run_mutation and test_path.exists() and last.exit_code == 0:
        mutants = _run_ast_mutation_testing(
            source_path=source_path,
            test_path=test_path,
            workspace_root=toolbox.workspace_root,
            max_mutants=max_mutants,
        )
        if mutants:
            killed = [m for m in mutants if m.killed]
            survived = [m for m in mutants if not m.killed]
            report.mutation_enabled = True
            report.mutants_total = len(mutants)
            report.mutants_killed = len(killed)
            report.mutation_score_pct = round((len(killed) / len(mutants)) * 100.0, 2)
            report.survived_mutants = survived

    return report


# ======================================================================
# Lightweight AST Mutation Engine (Python chuẩn, không sửa file gốc)
# ======================================================================
_CMP_MUTATIONS: list[tuple[type[ast.cmpop], type[ast.cmpop], str]] = [
    (ast.GtE, ast.Gt, "`>=` -> `>`"),
    (ast.LtE, ast.Lt, "`<=` -> `<`"),
    (ast.Gt, ast.GtE, "`>` -> `>=`"),
    (ast.Lt, ast.LtE, "`<` -> `<=`"),
    (ast.Eq, ast.NotEq, "`==` -> `!=`"),
    (ast.NotEq, ast.Eq, "`!=` -> `==`"),
]

_BINOP_MUTATIONS: list[tuple[type[ast.operator], type[ast.operator], str]] = [
    (ast.Add, ast.Sub, "`+` -> `-`"),
    (ast.Sub, ast.Add, "`-` -> `+`"),
    (ast.Mult, ast.Div, "`*` -> `/`"),
]


def _collect_mutant_trees(
    source_code: str, max_mutants: int
) -> list[tuple[int, str, str]]:
    """Sinh danh sách (lineno, mô tả đột biến, mã nguồn đã đột biến) bằng AST."""
    base_tree = ast.parse(source_code)
    indexed_nodes = list(enumerate(ast.walk(base_tree)))
    candidates: list[tuple[int, str, str]] = []

    for target_idx, node in indexed_nodes:
        if len(candidates) >= max_mutants:
            break

        # 1. Đột biến toán tử so sánh
        if isinstance(node, ast.Compare) and len(node.ops) == 1:
            op = node.ops[0]
            for src_cls, dst_cls, label in _CMP_MUTATIONS:
                if type(op) is src_cls:
                    cloned = copy.deepcopy(base_tree)
                    cloned_node = list(ast.walk(cloned))[target_idx]
                    assert isinstance(cloned_node, ast.Compare)
                    cloned_node.ops[0] = dst_cls()
                    candidates.append((node.lineno, f"Đảo so sánh {label}", ast.unparse(cloned)))
                    break

        # 2. Đột biến toán tử số học (+, -, *)
        elif isinstance(node, ast.BinOp):
            for src_cls, dst_cls, label in _BINOP_MUTATIONS:
                if type(node.op) is src_cls:
                    cloned = copy.deepcopy(base_tree)
                    cloned_node = list(ast.walk(cloned))[target_idx]
                    assert isinstance(cloned_node, ast.BinOp)
                    cloned_node.op = dst_cls()
                    candidates.append((node.lineno, f"Đảo phép tính {label}", ast.unparse(cloned)))
                    break

    return candidates


def _run_ast_mutation_testing(
    source_path: Path,
    test_path: Path,
    workspace_root: Path,
    max_mutants: int,
) -> list[MutantResult]:
    source_code = source_path.read_text(encoding="utf-8")
    mutant_specs = _collect_mutant_trees(source_code, max_mutants=max_mutants)
    results: list[MutantResult] = []

    for idx, (lineno, desc, mutated_code) in enumerate(mutant_specs, start=1):
        with tempfile.TemporaryDirectory() as tmp_dir:
            mutated_file = Path(tmp_dir) / source_path.name
            mutated_file.write_text(mutated_code, encoding="utf-8")

            env = os.environ.copy()
            # Đặt tmp_dir lên ĐẦU PYTHONPATH để pytest nạp bản mutant trước thư mục gốc
            env["PYTHONPATH"] = os.pathsep.join(
                [str(tmp_dir), str(source_path.parent), str(workspace_root)]
            )
            env["PYTHONDONTWRITEBYTECODE"] = "1"
            env["PYTHONIOENCODING"] = "utf-8"

            try:
                proc = subprocess.run(
                    [
                        sys.executable,
                        "-m",
                        "pytest",
                        str(test_path),
                        "-q",
                        "--tb=no",
                        "--no-header",
                    ],
                    cwd=str(workspace_root),
                    env=env,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=10,
                )
                killed = proc.returncode != 0
            except subprocess.TimeoutExpired:
                killed = True

            results.append(
                MutantResult(
                    mutant_id=idx,
                    lineno=lineno,
                    description=desc,
                    killed=killed,
                )
            )
    return results
