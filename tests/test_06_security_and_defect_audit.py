"""
Nhóm 8: Kiểm thử Bảo mật & Hồi quy 6 Khiếm khuyết Kỹ thuật (Security & Regression Suite).
Toàn bộ 6 lỗ hổng kỹ thuật (BUG-01 -> BUG-06) đã được vá triệt để trong mã nguồn:
- BUG-01: Chặn Nhà tuyển dụng tự kích hoạt tin đang PENDING / gắn cờ 3 KHÔNG / bị Admin chặn (REJECTED) lên APPROVED.
- BUG-02: Mã hóa mật khẩu một chiều SHA-256 có muối (salted SHA-256), loại bỏ hoàn toàn mật khẩu plaintext khỏi API & MongoDB.
- BUG-03: Chặn đặt lịch phỏng vấn và đề xuất đổi giờ vào ngày trong quá khứ (< ngày hiện tại).
- BUG-04: Chặn số âm / NaN trong công cụ tính lương bằng cảnh báo đỏ tiếng Việt & trạng thái "Chờ nhập hợp lệ".
- BUG-05: Tuần tự hóa hàng đợi đồng bộ `POST /api/sync` ở cả Client (`store.js`) và Server (`server.js`) chống ghi đè dữ liệu.
- BUG-06: Khóa chặt RBAC Mức 2 trên `POST /api/reset-seed`, yêu cầu quyền `perm_database` (chặn cả Kiểm duyệt viên giới hạn quyền).
"""

from __future__ import annotations

import requests
from playwright.sync_api import BrowserContext, Page, expect

from tests.conftest import API_URL, flush_mongo_sync, open_portal, quick_login_session


def test_defect_01_employer_cannot_self_approve_admin_blocked_or_pending_job(
    clean_context: BrowserContext,
) -> None:
    """BUG-01 (Đã vá): HR không thể tự duyệt tin đang PENDING hoặc đã bị Admin chặn (REJECTED)."""
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")
    adm_page.evaluate("adminBlockJob('JOB-101')")
    flush_mongo_sync(adm_page)

    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")
    hr_page.evaluate("switchEmployerTab('jobs')")

    # 1. Cố gắng tự mở lại tin đã bị Admin chặn (JOB-101 -> REJECTED)
    hr_page.evaluate("toggleEmployerJobPause('JOB-101')")
    # 2. Cố gắng tự duyệt tin mới đang chờ Admin duyệt (JOB-107 -> PENDING)
    hr_page.evaluate("toggleEmployerJobPause('JOB-107')")
    flush_mongo_sync(hr_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    st_map = {j["id"]: j["status"] for j in jobs}
    assert st_map["JOB-101"] == "REJECTED", "Tin bị Admin chặn phải giữ nguyên trạng thái REJECTED"
    assert st_map["JOB-107"] == "PENDING", "Tin đang chờ duyệt phải giữ nguyên trạng thái PENDING"


def test_defect_02_public_bootstrap_api_must_not_expose_plaintext_passwords() -> None:
    """BUG-02 (Đã vá): API /api/bootstrap & /api/collections/users tuyệt đối không trả mật khẩu plaintext."""
    resp = requests.get(f"{API_URL}/bootstrap", timeout=5)
    assert resp.status_code == 200
    users = resp.json()["data"]["users"]
    leaked = [u["email"] for u in users if "password" in u and u["password"]]
    assert leaked == [], f"Rò rỉ mật khẩu plaintext qua /api/bootstrap: {leaked}"

    users_col = requests.get(f"{API_URL}/collections/users", timeout=5).json()["items"]
    assert all("password" not in u for u in users_col)
    assert all(str(u.get("passwordHash", "")).startswith("sha256_v1$") for u in users_col)

    # Kiểm chứng thêm endpoint xác thực phía Backend /api/auth/login
    ok_login = requests.post(
        f"{API_URL}/auth/login",
        json={"identifier": "an.nguyen@gmail.com", "password": "ViecLam@2026"},
        timeout=5,
    )
    assert ok_login.status_code == 200 and ok_login.json()["ok"] is True
    assert "password" not in ok_login.json()["user"]

    bad_login = requests.post(
        f"{API_URL}/auth/login",
        json={"identifier": "an.nguyen@gmail.com", "password": "Wrong@123"},
        timeout=5,
    )
    assert bad_login.status_code == 401 and bad_login.json()["ok"] is False


def test_defect_03_candidate_schedule_and_hr_reschedule_must_reject_past_dates(
    clean_context: BrowserContext,
) -> None:
    """BUG-03 (Đã vá): Cả Ứng viên đặt lịch và HR đổi giờ đều từ chối ngày hẹn trong quá khứ (2020-01-01)."""
    cand_page = clean_context.new_page()
    quick_login_session(cand_page, "an.nguyen@gmail.com")
    open_portal(cand_page, "/index.html")

    cand_page.evaluate("openScheduleModal('JOB-102')")
    cand_page.fill("#sched-date", "2020-01-01")
    cand_page.click("#modal-schedule form button[type='submit']")
    flush_mongo_sync(cand_page)

    expect(cand_page.locator("#modal-schedule")).to_have_class("modal-backdrop open")
    assert cand_page.locator("#sched-date.input-invalid").count() == 1

    interviews = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    past_booking = next(
        (
            i
            for i in interviews
            if i["jobId"] == "JOB-102"
            and i["candidateUserId"] == "USR-CAND-1"
            and i["date"] == "2020-01-01"
        ),
        None,
    )
    assert past_booking is None

    # Kiểm tra phía HR đề xuất đổi giờ quá khứ
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")
    hr_page.evaluate("openRescheduleModal('INT-201')")
    hr_page.fill("#resched-date", "2020-01-01")
    hr_page.fill("#resched-note", "Đổi sang ngày quá khứ để kiểm thử")
    hr_page.click("#modal-reschedule form button[type='submit']")
    expect(hr_page.locator("#modal-reschedule")).to_have_class("modal-backdrop open")
    assert hr_page.locator("#resched-date.input-invalid").count() == 1


def test_defect_04_salary_calculator_must_reject_negative_inputs(app_page: Page) -> None:
    """BUG-04 (Đã vá): Nhập số âm vào bảng tính lương bị chặn bằng banner tiếng Việt, không sinh '+ -... đ'."""
    open_portal(app_page, "/index.html")
    app_page.evaluate("() => toggleKcnOvertimeBox(true)")
    app_page.fill("#calc-base-salary", "-5000000")
    app_page.fill("#calc-allowance", "-1000000")
    app_page.fill("#calc-ot-normal", "-10")
    app_page.fill("#calc-ot-sunday", "-5")
    app_page.evaluate("() => calculateWorkerSalary()")

    banner = app_page.locator("#salary-validation-banner")
    assert banner.is_visible()
    assert "không được là số âm" in banner.inner_text()
    assert app_page.locator("#calc-base-salary.input-invalid").count() == 1
    assert app_page.locator("#calc-net-result").inner_text() == "Chờ nhập hợp lệ"


def test_defect_05_concurrent_mongo_sync_queue_prevents_race_overwrite(app_page: Page) -> None:
    """BUG-05 (Đã vá): Gọi liên tiếp nhiều thao tác lưu trong cùng 1 mili-giây không bị ghi đè ngược."""
    quick_login_session(app_page, "admin@vieclamviet.vn")
    open_portal(app_page, "/quan-tri-vien/index.html")

    # Kích hoạt liên tiếp 3 thao tác ghi dữ liệu đồng thời trong cùng 1 lần evaluate
    app_page.evaluate(
        """() => {
            adminApproveJob('JOB-107');
            adminBlockJob('JOB-108');
            adminVerifyCompany('COMP-2', 'VERIFIED');
        }"""
    )
    flush_mongo_sync(app_page)

    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    job_map = {j["id"]: j["status"] for j in jobs}
    assert job_map["JOB-107"] == "APPROVED"
    assert job_map["JOB-108"] == "REJECTED"

    companies = requests.get(f"{API_URL}/collections/companies", timeout=5).json()["items"]
    comp2 = next(c for c in companies if c["id"] == "COMP-2")
    assert comp2["status"] == "VERIFIED"


def test_defect_06_reset_seed_api_enforces_perm_database_rbac() -> None:
    """BUG-06 (Đã vá): POST /api/reset-seed chặn Khách, Ứng viên, HR và cả Kiểm duyệt viên không có quyền perm_database."""
    for forbidden_actor in ["", "USR-CAND-1", "USR-EMP-1", "USR-ADMIN-2"]:
        resp = requests.post(
            f"{API_URL}/reset-seed",
            json={"actorUserId": forbidden_actor} if forbidden_actor else {},
            timeout=5,
        )
        assert resp.status_code == 403, f"Phải chặn actorUserId={forbidden_actor!r} với HTTP 403"

    ok_resp = requests.post(
        f"{API_URL}/reset-seed",
        json={"actorUserId": "USR-ADMIN-1"},
        timeout=5,
    )
    assert ok_resp.status_code == 200 and ok_resp.json()["ok"] is True
