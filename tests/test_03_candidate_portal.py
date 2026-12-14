"""
Phân hệ 2: Kiểm thử Cổng Tìm Việc, Tính Lương & Hồ Sơ CV 1-Chạm (CAND)
Tham chiếu kịch bản: TC-CAND-01 -> TC-CAND-07
"""

from __future__ import annotations

from playwright.sync_api import Page

from tests.conftest import flush_mongo_sync, open_portal, quick_login_session


def test_tc_cand_01_only_approved_jobs_displayed_on_home(app_page: Page) -> None:
    """TC-CAND-01: Chỉ hiển thị 6 tin APPROVED trên bảng tin, ẩn hoàn toàn tin PENDING & tin vi phạm."""
    open_portal(app_page, "/index.html")
    cards = app_page.locator("#candidate-jobs-grid .job-card")
    assert cards.count() == 6

    all_titles = app_page.locator("#candidate-jobs-grid").inner_text()
    assert "Kỹ thuật viên Vận hành Dây chuyền SMT" in all_titles
    # JOB-107 (PENDING) và JOB-108 (PENDING + vi phạm 3 KHÔNG) không được lộ ra trang chủ
    assert "Mới đăng" not in all_titles
    assert "gấp phong bì tại nhà" not in all_titles


def test_tc_cand_02_multi_criteria_search_and_reset(app_page: Page) -> None:
    """TC-CAND-02: Tìm kiếm & lọc kết hợp Khu vực + Nhãn phúc lợi + Từ khóa, sau đó Xóa bộ lọc."""
    open_portal(app_page, "/index.html")
    app_page.select_option("#search-location", "Hà Nội / KCN Bắc Thăng Long")
    app_page.locator("#perk-filter-pills button", has_text="Có xe đưa đón").click()
    app_page.fill("#search-keyword", "SMT")

    cards = app_page.locator("#candidate-jobs-grid .job-card")
    assert cards.count() == 1
    assert "SMT" in cards.first.inner_text()

    app_page.evaluate("() => resetFilters()")
    assert app_page.locator("#candidate-jobs-grid .job-card").count() == 6


def test_tc_cand_03_save_and_unsave_favorite_job(app_page: Page) -> None:
    """TC-CAND-03: Lưu và bỏ lưu tin tuyển dụng yêu thích đồng bộ với tài khoản ứng viên."""
    quick_login_session(app_page, "an.nguyen@gmail.com")
    open_portal(app_page, "/index.html")

    # Ban đầu USR-CAND-1 lưu ['JOB-101', 'JOB-104'], chưa lưu JOB-103
    app_page.evaluate("() => toggleSaveJob('JOB-103')")
    flush_mongo_sync(app_page)
    saved_after_add = app_page.evaluate("() => getActiveSavedJobIds()")
    assert "JOB-103" in saved_after_add

    # Bấm lần 2 để gỡ khỏi danh sách lưu
    app_page.evaluate("() => toggleSaveJob('JOB-103')")
    flush_mongo_sync(app_page)
    saved_after_remove = app_page.evaluate("() => getActiveSavedJobIds()")
    assert "JOB-103" not in saved_after_remove


def test_tc_cand_04_worker_salary_calculator_accuracy(app_page: Page) -> None:
    """TC-CAND-04: Công cụ tính lương GROSS <-> NET chuẩn Pháp luật 2026 (5 bậc), 2025 (7 bậc) & Tăng ca KCN."""
    open_portal(app_page, "/index.html")

    # 1. Chế độ KCN (Lương đóng BHXH 5.2M + Phụ cấp 1.3M + 20h OT ngày thường + 8h OT Chủ nhật)
    app_page.evaluate("() => toggleKcnOvertimeBox(true)")
    app_page.fill("#calc-base-salary", "5200000")
    app_page.fill("#calc-dependents", "0")
    app_page.fill("#calc-allowance", "1300000")
    app_page.fill("#calc-ot-normal", "20")
    app_page.fill("#calc-ot-sunday", "8")
    app_page.fill("#calc-ot-holiday", "0")
    app_page.evaluate("() => calculateWorkerSalary()")

    # BHXH 10.5% = 546,000; OT = 1,150,000; Phụ cấp = 1,300,000; Thực nhận = 7,104,000
    assert "546.000" in app_page.locator("#sum-ins-display").inner_text()
    assert "2.450.000" in app_page.locator("#sum-kcn-extra-badge").inner_text()
    assert "7.104.000" in app_page.locator("#calc-net-result").inner_text()

    # 2. So sánh biểu thuế 5 bậc (2026, giảm trừ 15.5M) và 7 bậc (2025, giảm trừ 11M) với lương GROSS 25M
    app_page.fill("#calc-allowance", "0")
    app_page.fill("#calc-ot-normal", "0")
    app_page.fill("#calc-ot-sunday", "0")
    app_page.fill("#calc-base-salary", "25000000")
    app_page.evaluate("() => setSalaryRegime('2026')")
    assert app_page.locator("#tbody-tax-brackets tr").count() == 5
    assert "343.750" in app_page.locator("#sum-tax-display").inner_text()
    assert "22.031.250" in app_page.locator("#calc-net-result").inner_text()

    app_page.evaluate("() => setSalaryRegime('2025')")
    assert app_page.locator("#tbody-tax-brackets tr").count() == 7
    assert "956.250" in app_page.locator("#sum-tax-display").inner_text()

    # 3. Quy đổi ngược NET -> GROSS (Mục tiêu NET 20,000,000 đ theo chuẩn 2026)
    app_page.evaluate("() => setSalaryRegime('2026')")
    app_page.evaluate("() => setSalaryDirection('NET_TO_GROSS')")
    app_page.fill("#calc-base-salary", "20000000")
    app_page.evaluate("() => calculateWorkerSalary()")
    assert "20.000.000" in app_page.locator("#calc-net-result").inner_text()
    assert "22.610.997" in app_page.locator("#sum-gross-display").inner_text()


def test_tc_cand_05_cv_builder_live_preview_and_match_score_boost(app_page: Page) -> None:
    """TC-CAND-05: Lưu Hồ sơ CV 1-Chạm & tự động tăng điểm % Phù hợp trên thẻ việc làm tương ứng."""
    quick_login_session(app_page, "an.nguyen@gmail.com")
    open_portal(app_page, "/index.html")

    score_before = app_page.evaluate(
        "() => calculateJobMatchScore(appState.jobs.find(j => j.id === 'JOB-103'), getActiveCVProfile())"
    )

    app_page.fill("#cv-name", "Nguyễn Văn An")
    app_page.fill("#cv-phone", "0987654321")
    app_page.fill("#cv-title", "Nhân viên Kho vận & Xuất nhập")
    app_page.select_option("#cv-location", "Bình Dương / KCN VSIP")
    app_page.fill("#cv-skills", "Quản lý kho, Xe nâng, Excel, Kiểm kê")
    app_page.evaluate("() => saveCandidateCV()")
    flush_mongo_sync(app_page)

    assert app_page.locator("#preview-cv-title").inner_text() == "Nhân viên Kho vận & Xuất nhập"
    score_after = app_page.evaluate(
        "() => calculateJobMatchScore(appState.jobs.find(j => j.id === 'JOB-103'), getActiveCVProfile())"
    )
    assert score_after > score_before
    assert score_after >= 95


def test_tc_cand_06_guest_auth_gate_blocks_protected_actions_and_links_to_auth(app_page: Page) -> None:
    """TC-CAND-06: Khách vãng lai bấm Đặt lịch / Báo cáo -> Chặn mở modal nghiệp vụ, bật Cổng yêu cầu đăng nhập."""
    from playwright.sync_api import expect

    open_portal(app_page, "/index.html")
    app_page.evaluate("() => openScheduleModal('JOB-102')")

    expect(app_page.locator("#modal-auth-required")).to_have_class("modal-backdrop open")
    assert app_page.locator("#modal-schedule.open").count() == 0

    login_link = app_page.locator("#modal-auth-required a", has_text="Đăng nhập")
    register_link = app_page.locator("#modal-auth-required a", has_text="Đăng ký ngay")
    assert login_link.count() == 1
    assert register_link.count() == 1

    login_link.click()
    app_page.wait_for_url("**/dang-nhap/index.html", timeout=5000)


def test_tc_cand_07_company_review_and_violation_report_validation(app_page: Page) -> None:
    """TC-CAND-07: Đánh giá 1★–5★ (chống spam trùng công ty) & Báo cáo vi phạm 3 KHÔNG (>=15 ký tự, chống gửi lặp)."""
    quick_login_session(app_page, "an.nguyen@gmail.com")
    open_portal(app_page, "/index.html")

    # 1. Mở chi tiết JOB-101 và gửi đánh giá 5 sao mới
    app_page.evaluate("() => openJobDetailModal('JOB-101')")
    app_page.select_option("#new-review-rating", "5")
    app_page.fill("#new-review-text", "Nhà máy sạch đẹp, xe đưa đón đúng giờ!")
    app_page.locator("#detail-modal-body form button[type='submit']").click()
    flush_mongo_sync(app_page)

    assert "Nhà máy sạch đẹp, xe đưa đón đúng giờ!" in app_page.locator("#detail-modal-body").inner_text()
    rev_count_first = app_page.evaluate("() => appState.companyReviews.length")

    # Gửi lại lần 2 cho cùng công ty VinaTech -> cập nhật tại chỗ, không sinh rác trùng lặp
    app_page.select_option("#new-review-rating", "4")
    app_page.fill("#new-review-text", "Cập nhật: cơm ca ngon, tăng ca đều đặn!")
    app_page.locator("#detail-modal-body form button[type='submit']").click()
    flush_mongo_sync(app_page)
    rev_count_second = app_page.evaluate("() => appState.companyReviews.length")
    assert rev_count_second == rev_count_first
    app_page.evaluate("() => closeModal('modal-job-detail')")

    # 2. Báo cáo vi phạm: nhập < 15 ký tự phải bị chặn, >= 15 ký tự tạo bản ghi REP-xxx OPEN
    app_page.evaluate("() => openReportModal('JOB-102')")
    app_page.fill("#report-detail", "Quá ngắn")
    app_page.locator("#modal-report form button[type='submit']").click()
    assert app_page.locator("#report-detail.input-invalid").count() == 1

    app_page.fill("#report-detail", "Phát hiện đối tượng mạo danh thu phí giữ chỗ 200k qua Zalo.")
    app_page.locator("#modal-report form button[type='submit']").click()
    flush_mongo_sync(app_page)

    rep_count_after_first = app_page.evaluate("() => appState.reports.length")
    latest_rep = app_page.evaluate("() => appState.reports[0]")
    assert latest_rep["status"] == "OPEN"
    assert "200k" in latest_rep["detail"]

    # Thử gửi báo cáo lần 2 cho cùng JOB-102 bởi cùng ứng viên -> bị chặn chống spam trùng lặp
    app_page.evaluate("() => openReportModal('JOB-102')")
    app_page.fill("#report-detail", "Cố tình gửi lặp lại báo cáo lần thứ hai cho cùng một tin đăng.")
    app_page.locator("#modal-report form button[type='submit']").click()
    flush_mongo_sync(app_page)

    assert app_page.locator("#modal-report.open").count() == 1
    assert "không gửi trùng lặp" in app_page.locator("#modal-report").inner_text()
    assert app_page.evaluate("() => appState.reports.length") == rep_count_after_first


def test_tc_cand_08_competitor_employer_blocked_from_reviews_reports_and_booking(app_page: Page) -> None:
    """TC-CAND-08: Tài khoản Doanh nghiệp bị chặn đặt lịch ứng tuyển, đánh giá ảo và báo cáo 3 KHÔNG đối thủ."""
    quick_login_session(app_page, "hr@vinatech.vn")
    open_portal(app_page, "/index.html")

    app_page.evaluate("() => openScheduleModal('JOB-103')")
    assert app_page.locator("#modal-schedule.open").count() == 0

    app_page.evaluate("() => openReportModal('JOB-103')")
    assert app_page.locator("#modal-report.open").count() == 0

    app_page.evaluate("() => openJobDetailModal('JOB-103')")
    assert app_page.locator("#new-review-text").count() == 0
