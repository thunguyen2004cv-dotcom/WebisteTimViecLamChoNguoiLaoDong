"""
Module mẫu dùng để kiểm thử QA Agent:
Các hàm nghiệp vụ tính lương ca kíp, chấm điểm mức độ phù hợp hồ sơ và kiểm tra SĐT người lao động.
"""

from __future__ import annotations

import re
from typing import Any

ATTENDANCE_BONUS = 300_000  # Thưởng chuyên cần khi đi làm từ đủ 26 ngày công trở lên


def calculate_shift_pay(
    days_worked: int,
    daily_rate: int,
    overtime_hours: float = 0.0,
    night_shift: bool = False,
) -> int:
    """
    Tính tổng thu nhập thực nhận của người lao động theo ca.

    Quy tắc:
    - `days_worked` >= 0, `daily_rate` > 0, `overtime_hours` >= 0 (vi phạm ném ValueError).
    - Làm ca đêm (`night_shift=True`) được hưởng hệ số 1.3 trên lương ngày công cơ bản.
    - Lương tăng ca = `overtime_hours` * (`daily_rate` / 8) * 1.5.
    - Đi làm từ đủ 26 ngày trở lên (`days_worked >= 26`) được cộng thưởng chuyên cần 300,000 VNĐ.
    """
    if days_worked < 0:
        raise ValueError("Số ngày làm việc không được âm.")
    if daily_rate <= 0:
        raise ValueError("Đơn giá ngày công phải lớn hơn 0.")
    if overtime_hours < 0:
        raise ValueError("Số giờ tăng ca không được âm.")

    shift_multiplier = 1.3 if night_shift else 1.0
    base_pay = days_worked * daily_rate * shift_multiplier

    hourly_rate = daily_rate / 8.0
    overtime_pay = overtime_hours * hourly_rate * 1.5

    bonus = ATTENDANCE_BONUS if days_worked >= 26 else 0
    return int(round(base_pay + overtime_pay + bonus))


def evaluate_candidate_match(
    candidate: dict[str, Any],
    required_skills: list[str],
    min_exp: int = 0,
) -> dict[str, Any]:
    """
    Chấm điểm mức độ phù hợp của hồ sơ người lao động so với tin tuyển dụng (thang 100 điểm).

    - Kỹ năng chiếm 70 điểm (so khớp không phân biệt hoa/thường). Nếu không yêu cầu kỹ năng -> trọn 70 điểm.
    - Kinh nghiệm chiếm 30 điểm. Nếu `min_exp == 0` hoặc `years_exp >= min_exp` -> trọn 30 điểm;
      ngược lại tính theo tỉ lệ `(years_exp / min_exp) * 30`.
    - Phân loại `status`:
      + `score >= 80`: `"RAT_PHU_HOP"`
      + `50 <= score < 80`: `"PHU_HOP"`
      + `score < 50`: `"CAN_DAO_TAO"`
    """
    years_exp = float(candidate.get("years_exp", 0))
    if years_exp < 0 or min_exp < 0:
        raise ValueError("Số năm kinh nghiệm không được nhỏ hơn 0.")

    cand_skills = {
        str(s).strip().lower() for s in candidate.get("skills", []) if str(s).strip()
    }
    req_normalized: list[str] = []
    for skill in required_skills:
        clean = skill.strip().lower()
        if clean and clean not in req_normalized:
            req_normalized.append(clean)

    matched = [s for s in req_normalized if s in cand_skills]

    if not req_normalized:
        skill_score = 70.0
    else:
        skill_score = (len(matched) / len(req_normalized)) * 70.0

    if min_exp == 0 or years_exp >= min_exp:
        exp_score = 30.0
    else:
        exp_score = (years_exp / min_exp) * 30.0

    total_score = round(skill_score + exp_score, 2)
    if total_score >= 80.0:
        status = "RAT_PHU_HOP"
    elif total_score >= 50.0:
        status = "PHU_HOP"
    else:
        status = "CAN_DAO_TAO"

    return {
        "score": total_score,
        "status": status,
        "matched_skills": matched,
    }


def validate_phone_vn(phone: str) -> bool:
    """
    Kiểm tra số điện thoại di động Việt Nam hợp lệ (đầu 03, 05, 07, 08, 09 gồm 10 chữ số,
    hoặc mã quốc tế +84 tương ứng; cho phép khoảng trắng và dấu gạch ngang).
    """
    cleaned = phone.strip().replace(" ", "").replace("-", "")
    if cleaned.startswith("+84"):
        cleaned = "0" + cleaned[3:]
    return bool(re.fullmatch(r"0[35789]\d{8}", cleaned))
