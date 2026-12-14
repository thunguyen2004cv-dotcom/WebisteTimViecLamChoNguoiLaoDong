"""
Nhóm 5 & 6: Kiểm thử Bàn làm việc Nhà tuyển dụng (TC-EMP-01..04)
và Trung tâm Quản trị & Kiểm duyệt 3 KHÔNG (TC-ADM-01..04).
"""

from __future__ import annotations

import requests
from playwright.sync_api import BrowserContext, Page, expect

from tests.conftest import API_URL, flush_mongo_sync, open_portal, quick_login_session


def test_tc_emp_01_post_valid_job_creates_pending_listing_hidden_until_approved(
    clean_context: BrowserContext,
) -> None:
    """TC-EMP-01: HR đăng tin hợp lệ -> status='PENDING', riskFlag=None, chưa hiện trên Trang chủ."""
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")
    hr_page.evaluate("switchEmployerTab('jobs')")

    job_title = "Kỹ thuật viên Vận hành Robot Hàn Tự Động KCN"
    hr_page.fill("#emp-job-title", job_title)
    hr_page.fill("#emp-job-sal-min", "14")
    hr_page.fill("#emp-job-sal-max", "19")
    hr_page.fill("#emp-job-mst", "0108923456")
    hr_page.evaluate(
        "() => setEmployerSelectedPerks(['Bao cơm 2 bữa', 'Đóng BHXH ngay', 'Có xe đưa đón'])"
    )
    hr_page.fill(
        "#emp-job-desc",
        "Vận hành cánh tay robot hàn linh kiện điện tử chính xác, được đào tạo bài bản hưởng nguyên lương.",
    )
    hr_page.click("#emp-job-submit-btn")
    flush_mongo_sync(hr_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    created = next((j for j in jobs if j["title"] == job_title), None)
    assert created is not None
    assert created["status"] == "PENDING"
    assert created.get("riskFlag") is None

    # Khách mở trang chủ chưa thấy tin PENDING này
    guest_page = clean_context.new_page()
    open_portal(guest_page, "/index.html")
    expect(guest_page.locator("#candidate-jobs-grid")).not_to_contain_text(job_title)


def test_tc_emp_02_job_posting_form_rejects_invalid_salary_mst_and_short_desc(app_page: Page) -> None:
    """TC-EMP-02: Form đăng tin chặn Lương Max < Lương Min, MST sai chuẩn, mô tả quá ngắn."""
    quick_login_session(app_page, "hr@vinatech.vn")
    open_portal(app_page, "/nha-tuyen-dung/index.html")
    app_page.evaluate("switchEmployerTab('jobs')")

    before_count = len(requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"])

    app_page.fill("#emp-job-title", "Công nhân đóng gói kho")
    app_page.fill("#emp-job-sal-min", "18")
    app_page.fill("#emp-job-sal-max", "12")  # Max < Min
    app_page.fill("#emp-job-mst", "12345")  # MST sai chuẩn 10/13 chữ số
    app_page.fill("#emp-job-desc", "Ngắn")  # < 10 ký tự
    app_page.click("#emp-job-submit-btn")
    flush_mongo_sync(app_page)

    expect(app_page.locator("#emp-job-form-card")).to_contain_text("không được nhỏ hơn mức lương tối thiểu")
    expect(app_page.locator("#emp-job-form-card")).to_contain_text("Mã số thuế")
    after_count = len(requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"])
    assert after_count == before_count, "Không được lưu tin tuyển dụng không hợp lệ"


def test_tc_emp_03_auto_3_khong_scanner_flags_banned_keywords_on_post_and_edit(app_page: Page) -> None:
    """TC-EMP-03: Đăng mới hoặc sửa tin đã duyệt có chứa từ khóa cấm -> gắn riskFlag & ép về PENDING."""
    quick_login_session(app_page, "hr@vinatech.vn")
    open_portal(app_page, "/nha-tuyen-dung/index.html")

    # Sửa tin đang APPROVED (JOB-101) nhưng chèn từ khóa cấm "đặt cọc" và "việc nhẹ lương cao"
    app_page.evaluate("openEditEmployerJob('JOB-101')")
    app_page.fill(
        "#emp-job-desc",
        "Tuyển gấp việc nhẹ lương cao, ứng viên nộp phí đặt cọc đồng phục 300k trước khi nhận việc.",
    )
    app_page.click("#emp-job-submit-btn")
    flush_mongo_sync(app_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    edited = next(j for j in jobs if j["id"] == "JOB-101")
    assert edited["status"] == "PENDING", "Tin đã duyệt khi chèn từ khóa cấm phải bị hạ xuống PENDING"
    assert edited["riskFlag"] is not None and "3 KHÔNG" in edited["riskFlag"]


def test_tc_emp_04_view_candidate_cv_snapshot_and_export_csv_download(app_page: Page) -> None:
    """TC-EMP-04: HR xem CV Snapshot ứng viên trong modal và xuất file CSV tải về máy thành công."""
    quick_login_session(app_page, "hr@vinatech.vn")
    open_portal(app_page, "/nha-tuyen-dung/index.html")

    app_page.evaluate("viewCandidateCV('INT-201')")
    expect(app_page.locator("#modal-view-cv")).to_have_class("modal-backdrop open")
    expect(app_page.locator("#modal-cv-body")).to_contain_text("Nguyễn Văn An")
    expect(app_page.locator("#modal-cv-body")).to_contain_text("0987 654 321")
    app_page.evaluate("closeModal('modal-view-cv')")

    with app_page.expect_download() as download_info:
        app_page.evaluate("exportEmployerCandidatesCSV()")
    download = download_info.value
    assert download.suggested_filename == "Danh_Sach_Ung_Vien_ViecLamViet.csv"
    csv_text = download.path().read_text(encoding="utf-8-sig")
    assert "Nguyễn Văn An" in csv_text
    assert "INT-201" in csv_text


def test_tc_adm_01_admin_lock_and_unlock_employer_account_enforces_rbac_and_blocks_jobs(
    clean_context: BrowserContext,
) -> None:
    """TC-ADM-01: Admin khóa tài khoản USR-EMP-2 -> chặn đăng nhập & hạ các tin của công ty đó -> mở khóa khôi phục."""
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")

    # Khóa tài khoản HR Logistics Á Châu (USR-EMP-2)
    adm_page.evaluate("adminToggleUserLock('USR-EMP-2')")
    flush_mongo_sync(adm_page)

    users = requests.get(f"{API_URL}/collections/users", timeout=5).json()["items"]
    emp2 = next(u for u in users if u["id"] == "USR-EMP-2")
    assert emp2["status"] == "LOCKED"

    # Tin tuyển dụng JOB-103 của Logistics Á Châu cũng tự động bị chặn (REJECTED)
    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    job103 = next(j for j in jobs if j["id"] == "JOB-103")
    assert job103["status"] == "REJECTED"

    # Thử đăng nhập bằng hr@achau.vn -> Bị từ chối
    emp_page = clean_context.new_page()
    login_attempt = quick_login_session(emp_page, "hr@achau.vn")
    assert login_attempt["ok"] is False
    assert "khóa" in login_attempt["message"].lower()

    # Admin mở khóa lại USR-EMP-2 -> Đăng nhập thành công trở lại
    adm_page.evaluate("adminToggleUserLock('USR-EMP-2')")
    flush_mongo_sync(adm_page)

    relogin = quick_login_session(emp_page, "hr@achau.vn")
    assert relogin["ok"] is True


def test_tc_adm_02_dynamic_location_catalog_syncs_to_candidate_search_dropdown(
    clean_context: BrowserContext,
) -> None:
    """TC-ADM-02: Admin thêm khu vực mới 'Hải Dương / KCN Đại An' -> Dropdown lọc Trang chủ tự động cập nhật."""
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")

    adm_page.evaluate("switchAdminTab('catalogs')")
    adm_page.evaluate("openAdminLocationModal()")
    adm_page.fill("#adm-loc-name", "Hải Dương / KCN Đại An")
    adm_page.select_option("#adm-loc-region", "Miền Bắc")
    adm_page.fill("#adm-loc-iz", "KCN Đại An, KCN Tân Trường")
    adm_page.click("#modal-admin-location form button[type='submit']")
    flush_mongo_sync(adm_page)

    cand_page = clean_context.new_page()
    open_portal(cand_page, "/index.html")
    options_text = cand_page.locator("#search-location option").all_inner_texts()
    assert any("Hải Dương / KCN Đại An" in opt for opt in options_text)


def test_tc_adm_03_admin_approves_pending_job_and_blocks_violating_job(
    clean_context: BrowserContext,
) -> None:
    """TC-ADM-03: Admin duyệt JOB-107 (lên Trang chủ) và chặn JOB-108 (REJECTED, ẩn khỏi Trang chủ)."""
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")
    adm_page.evaluate("switchAdminTab('jobs')")

    adm_page.evaluate("adminApproveJob('JOB-107')")
    flush_mongo_sync(adm_page)
    adm_page.evaluate("adminBlockJob('JOB-108')")
    flush_mongo_sync(adm_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    job_map = {j["id"]: j for j in jobs}
    assert job_map["JOB-107"]["status"] == "APPROVED"
    assert job_map["JOB-108"]["status"] == "REJECTED"

    cand_page = clean_context.new_page()
    open_portal(cand_page, "/index.html")
    expect(cand_page.locator("#candidate-jobs-grid")).to_contain_text(
        "Kỹ thuật viên Kiểm định Chất lượng QA/QC"
    )
    expect(cand_page.locator("#candidate-jobs-grid")).not_to_contain_text(
        "gấp phong bì tại nhà"
    )


def test_tc_adm_04_verify_company_mst_and_retroactive_banned_keyword_scan(app_page: Page) -> None:
    """TC-ADM-04: Admin xác thực MST cho COMP-2 và quét hồi tố từ khóa cấm trên toàn sàn."""
    quick_login_session(app_page, "admin@vieclamviet.vn")
    open_portal(app_page, "/quan-tri-vien/index.html")

    # 1. Xác thực pháp nhân COMP-2 -> VERIFIED
    app_page.evaluate("switchAdminTab('companies')")
    app_page.evaluate("adminVerifyCompany('COMP-2', 'VERIFIED')")
    flush_mongo_sync(app_page)

    companies = requests.get(f"{API_URL}/collections/companies", timeout=5).json()["items"]
    comp2 = next(c for c in companies if c["id"] == "COMP-2")
    assert comp2["status"] == "VERIFIED"

    # 2. Thêm từ khóa cấm mới trùng với mô tả của JOB-106 ("máy ép nhựa") và bấm quét toàn sàn
    app_page.evaluate("switchAdminTab('reports')")
    app_page.evaluate("openAdminKeywordModal()")
    app_page.fill("#adm-kw-text", "máy ép nhựa")
    app_page.click("#modal-admin-keyword form button[type='submit']")
    app_page.evaluate("adminScanAllJobsForBannedKeywords()")
    flush_mongo_sync(app_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    job106 = next(j for j in jobs if j["id"] == "JOB-106")
    assert job106["status"] == "PENDING", "Quét hồi tố phải tự động chuyển tin vi phạm từ APPROVED về PENDING"
    assert job106["riskFlag"] is not None and "máy ép nhựa" in job106["riskFlag"]
