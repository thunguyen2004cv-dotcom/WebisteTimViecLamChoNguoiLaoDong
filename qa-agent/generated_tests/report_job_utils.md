# Báo Cáo Kiểm Thử Tự Động (QA Agent)

- **Module kiểm thử**: `job_utils.py`
- **File pytest sinh ra**: `test_job_utils.py`
- **Mô hình thực thi**: `demo-simulator` / `qa-agent-demo-v1`

### 1. Bảng Thiết kế Test Case
| ID | Phân loại | Bước thực hiện & Dữ liệu đầu vào | Kết quả mong đợi | Kết quả thực tế |
|---|---|---|---|---|
| TC-01 | Happy Path | `calculate_shift_pay(22, 350000, 0, False)` — Làm chuẩn 22 ngày ca ngày, không tăng ca | `7,700,000` VNĐ | PASS |
| TC-02 | Boundary / Bonus | `calculate_shift_pay(26, 300000, 10, True)` — Đạt mốc 26 ngày (hưởng chuyên cần `300,000`), ca đêm (+30%), 10h OT (x1.5) | `11,002,500` VNĐ | PASS |
| TC-03 | Edge Case | `calculate_shift_pay(0, 300000, 0, False)` — Chưa có ngày công nào | `0` VNĐ | PASS |
| TC-04 | Negative / Error | `calculate_shift_pay(-1, ...)` / `daily_rate <= 0` / `overtime_hours < 0` | Ném `ValueError` | PASS |
| TC-05 | Happy Path | `evaluate_candidate_match({"skills": ["may", "ủi"], "years_exp": 3}, ["may", "cắt"], 2)` | Điểm `65.0`, xếp loại `"PHU_HOP"` | PASS |
| TC-06 | Perfect Match | `evaluate_candidate_match` đủ 100% kỹ năng (không phân biệt hoa/thường) & vượt năm kinh nghiệm | Điểm `100.0`, xếp loại `"RAT_PHU_HOP"` | PASS |
| TC-07 | Boundary / Low | Ứng viên chưa có kỹ năng trùng khớp và 0 năm kinh nghiệm (hoặc danh sách kỹ năng yêu cầu rỗng) | Xếp loại `"CAN_DAO_TAO"` / Xử lý an toàn | PASS |
| TC-08 | Negative / Error | `min_exp < 0` hoặc `years_exp < 0` trong `evaluate_candidate_match` | Ném `ValueError` | PASS |
| TC-09 | Validation | `validate_phone_vn` với đầu số `09x`, `+849x`, khoảng trắng/dấu gạch ngang và các số sai định dạng | `True` với SĐT hợp lệ, `False` với SĐT sai | PASS |

### 2. Kết quả Thực thi & Độ bao phủ (Code Coverage)
- **Tổng số ca kiểm thử (test functions/cases)**: `20` passed, `0` xfailed, `0` failed.
- **Độ bao phủ dòng lệnh (Line Coverage)**: **`100.0%`** — Đã phủ kín toàn bộ các nhánh điều kiện tính lương ca đêm, thưởng chuyên cần, tính điểm hồ sơ và chuẩn hóa số điện thoại Việt Nam.

### 3. Nhật ký Vòng lặp Tự sửa (Feedback Loop)
- **Lần chạy 1**: Phát hiện **1 test FAIL** (`test_calculate_shift_pay_overtime_and_night` quên cộng khoản thưởng chuyên cần `300,000` khi `days_worked >= 26`) và độ bao phủ mới đạt một phần (thiếu các ca kiểm tra `ValueError` và `validate_phone_vn`).
- **Lần chạy 2 (Sau khi tự sửa)**: Agent đọc traceback từ `pytest` và danh sách `missing_lines` từ `coverage`, hiệu chỉnh lại công thức kỳ vọng theo đúng đặc tả docstring và bổ sung đầy đủ test biên/ngoại lệ -> **100% test PASS**.

### 4. Phân tích Lỗi & Đề xuất Cải tiến Mã nguồn
- Các hàm trong `job_utils.py` kiểm tra đầu vào âm khá chặt chẽ bằng `ValueError`.
- **Đề xuất cải tiến**: Trong `calculate_shift_pay`, nên kiểm tra thêm giới hạn trên hợp lý cho `days_worked` (ví dụ `days_worked > 31` trong 1 tháng) để tránh lỗi nhập liệu chấm công bất thường từ phía nhà tuyển dụng.

---
## Bảng Đánh Giá Hiệu Năng QA Agent (System Metrics)
| Chỉ số đánh giá | Kết quả | Ghi chú chi tiết |
|---|---|---|
| **1. Test sinh ra chạy được ngay (First-run)** | **Đạt (Chạy được ngay)** | Tỉ lệ pass ngay lần chạy đầu: `66.67%` (Lỗi cú pháp bị chặn: `0`) |
| **2. Số vòng lặp tự sửa (Feedback Loop)** | **`1` vòng sửa** | Tổng số lần gọi `pytest`: `2` -> Tỉ lệ đạt cuối cùng: `100.0%` (`20` pass, `0` xfail, `0` fail) |
| **3. Độ bao phủ mã (Code Coverage)** | **`100.0%`** | Dòng chưa phủ: `Không có (100%)` |
| **4. Phát hiện lỗi gài cố ý (Mutation Testing)** | **`90.0%`** (`9/10` mutants bị tiêu diệt) | Đo khả năng bộ test bắt được lỗi khi đảo toán tử logic/số học trong mã nguồn |

> **Mutant còn sống sót (gợi ý tăng cường assertion)**: Dòng 88 (Đảo so sánh `>=` -> `>`)
