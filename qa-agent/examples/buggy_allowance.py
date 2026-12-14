"""
Module ví dụ có gài sẵn 1 lỗi biên (off-by-one bug) để thử khả năng phát hiện lỗi thật của QA Agent:
Đặc tả quy định làm từ đủ 5 năm trở lên (`>= 5`) được phụ cấp thâm niên 1,000,000đ,
nhưng code lại viết nhầm `years > 5`.
"""


def calculate_seniority_allowance(years: int, base_allowance: int = 200_000) -> int:
    """
    Tính phụ cấp thâm niên hàng tháng cho công nhân:
    - `years < 0` hoặc `base_allowance < 0`: ném `ValueError`.
    - Dưới 1 năm (`years == 0`): 0 VNĐ.
    - Từ 1 đến dưới 5 năm (`1 <= years < 5`): `base_allowance * years`.
    - Từ đủ 5 năm trở lên (`years >= 5`): cố định `1_000_000` VNĐ.
    """
    if years < 0 or base_allowance < 0:
        raise ValueError("Tham số không được âm.")
    if years == 0:
        return 0
    # BUG CỐ Ý: viết '>' thay vì '>=' khiến mốc đúng 5 năm bị tính sai!
    if years > 5:
        return 1_000_000
    return base_allowance * years
