"""Bộ unit test hoàn chỉnh sau khi QA Agent tự sửa lỗi & tối ưu Coverage."""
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
