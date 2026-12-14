"""
Phân hệ 1: Kiểm thử Xác thực Đa phương thức, Chống Dò Mật Khẩu, Đăng ký & Phân quyền Truy cập (AUTH & RBAC)
Tham chiếu kịch bản: TC-AUTH-01 -> TC-AUTH-11
"""

from __future__ import annotations

import pytest
import requests
from playwright.sync_api import Page

from tests.conftest import API_URL, flush_mongo_sync, open_portal


@pytest.mark.parametrize(
    "email,expected_url_part,expected_role",
    [
        ("an.nguyen@gmail.com", "/index.html", "candidate"),
        ("hr@vinatech.vn", "/nha-tuyen-dung/index.html", "employer"),
        ("admin@vieclamviet.vn", "/quan-tri-vien/index.html", "admin"),
    ],
)
def test_tc_auth_01_login_by_email_redirects_by_role(
    app_page: Page, email: str, expected_url_part: str, expected_role: str
) -> None:
    """TC-AUTH-01: Đăng nhập đúng Email & tự động điều hướng về đúng cổng theo vai trò."""
    open_portal(app_page, "/dang-nhap/index.html")
    app_page.fill("#login-id", email)
    app_page.fill("#login-password", "ViecLam@2026")
    app_page.click("#form-login button[type='submit']")

    app_page.wait_for_url(f"**{expected_url_part}", timeout=5000)
    role = app_page.evaluate("() => appState.currentUser && appState.currentUser.role")
    assert role == expected_role


def test_tc_auth_02_login_by_formatted_phone(app_page: Page) -> None:
    """TC-AUTH-02: Đăng nhập bằng Số điện thoại có khoảng trắng và dấu gạch ngang."""
    open_portal(app_page, "/dang-nhap/index.html")
    app_page.fill("#login-id", "0987-654 321")
    app_page.fill("#login-password", "ViecLam@2026")
    app_page.click("#form-login button[type='submit']")

    app_page.wait_for_url("**/index.html", timeout=5000)
    user_id = app_page.evaluate("() => appState.currentUser.id")
    assert user_id == "USR-CAND-1"


@pytest.mark.parametrize(
    "bad_password",
    [
        "",              # Rỗng
        "Ab@1",          # < 6 ký tự
        "vieclam@2026",  # Thiếu chữ HOA
        "ViecLam2026",   # Thiếu ký tự đặc biệt
        "Viec Lam@2026", # Chứa khoảng trống
    ],
)
def test_tc_auth_03_strict_password_rules_and_realtime_checklist(
    app_page: Page, bad_password: str
) -> None:
    """TC-AUTH-03: Kiểm tra 4 quy tắc mật khẩu nghiêm ngặt & checklist thời gian thực."""
    open_portal(app_page, "/dang-nhap/index.html")
    app_page.click("#tab-register-btn")
    app_page.fill("#reg-name", "Lê Văn Kiểm Thử")
    app_page.fill("#reg-phone", "0966888999")
    app_page.fill("#reg-email", "kiemthu.pw@gmail.com")
    app_page.fill("#reg-password", bad_password)
    app_page.click("#form-register button[type='submit']")

    assert app_page.locator("#reg-password.input-invalid").count() == 1
    if bad_password:
        assert app_page.locator("#reg-pw-checklist .pw-rule-item.fail").count() >= 1


def test_tc_auth_04_block_locked_account_login(app_page: Page) -> None:
    """TC-AUTH-04: Tài khoản bị khóa (status: LOCKED) bị từ chối đăng nhập."""
    open_portal(app_page, "/dang-nhap/index.html")
    app_page.fill("#login-id", "daiphat.hr@gmail.com")
    app_page.fill("#login-password", "ViecLam@2026")
    app_page.click("#form-login button[type='submit']")

    err_text = app_page.locator("#form-login .field-error-msg").first.inner_text()
    assert "khóa" in err_text.lower()
    assert app_page.evaluate("() => appState.currentUser") is None


def test_tc_auth_05_register_candidate_inherits_guest_cv_draft(app_page: Page) -> None:
    """TC-AUTH-05: Đăng ký mới tài khoản Ứng viên & tự động kế thừa bản nháp CV khách vãng lai."""
    open_portal(app_page, "/index.html")
    app_page.fill("#cv-exp", "- 3 năm đứng máy CNC chính xác tại KCN Yên Phong.")
    app_page.fill("#cv-skills", "Đọc bản vẽ cơ khí, Vận hành CNC, 5S")
    app_page.evaluate("() => saveAppState()")
    flush_mongo_sync(app_page)

    open_portal(app_page, "/dang-nhap/index.html?tab=register")
    app_page.fill("#reg-name", "Trần Quốc Bảo")
    app_page.fill("#reg-phone", "0933445566")
    app_page.fill("#reg-email", "quocbao.cnc@gmail.com")
    app_page.fill("#reg-password", "ViecLam@2026")
    app_page.fill("#reg-desired-title", "Kỹ thuật viên CNC")
    app_page.click("#form-register button[type='submit']")

    app_page.wait_for_url("**/index.html", timeout=5000)
    user = app_page.evaluate("() => appState.currentUser")
    assert user["role"] == "candidate"
    assert user["name"] == "Trần Quốc Bảo"
    assert "CNC" in user["cvProfile"]["exp"]
    assert "Vận hành CNC" in user["cvProfile"]["skills"]


def test_tc_auth_06_register_employer_creates_pending_company(app_page: Page) -> None:
    """TC-AUTH-06: Đăng ký mới tài khoản Nhà tuyển dụng tạo công ty PENDING chờ duyệt MST."""
    open_portal(app_page, "/dang-nhap/index.html?tab=register")
    app_page.click("#reg-role-emp")
    app_page.fill("#reg-name", "Nguyễn Thu Trang (HR)")
    app_page.fill("#reg-phone", "0911223344")
    app_page.fill("#reg-email", "hr@minhphu-mfg.vn")
    app_page.fill("#reg-password", "ViecLam@2026")
    app_page.fill("#reg-company-name", "Công ty TNHH Sản xuất Minh Phú")
    app_page.fill("#reg-mst", "0109887766")
    app_page.click("#form-register button[type='submit']")

    app_page.wait_for_url("**/nha-tuyen-dung/index.html", timeout=5000)
    state_check = app_page.evaluate(
        """() => {
            const u = appState.currentUser;
            const c = appState.companies.find(x => x.id === u.companyId);
            return { role: u.role, mst: u.mst, compStatus: c ? c.status : null };
        }"""
    )
    assert state_check["role"] == "employer"
    assert state_check["mst"] == "0109887766"
    assert state_check["compStatus"] == "PENDING"


def test_tc_auth_07_prevent_duplicate_email_or_phone(app_page: Page) -> None:
    """TC-AUTH-07: Chặn đăng ký trùng Email hoặc SĐT đã có trên hệ thống."""
    open_portal(app_page, "/dang-nhap/index.html?tab=register")
    app_page.fill("#reg-name", "Người Dùng Trùng")
    app_page.fill("#reg-phone", "0987654321")  # Trùng SĐT USR-CAND-1
    app_page.fill("#reg-email", "new.unique@gmail.com")
    app_page.fill("#reg-password", "ViecLam@2026")
    app_page.click("#form-register button[type='submit']")

    assert app_page.locator("#reg-phone.input-invalid").count() == 1

    app_page.fill("#reg-phone", "0955667788")
    app_page.fill("#reg-email", "an.nguyen@gmail.com")  # Trùng Email USR-CAND-1
    app_page.click("#form-register button[type='submit']")

    assert app_page.locator("#reg-email.input-invalid").count() == 1


def test_tc_auth_08_rbac_guard_blocks_guest_and_wrong_role(app_page: Page) -> None:
    """TC-AUTH-08: Chặn Khách vãng lai và Ứng viên truy cập trái phép trang HR & trang Admin."""
    # 1. Khách vãng lai vào thẳng trang Admin
    open_portal(app_page, "/quan-tri-vien/index.html")
    assert app_page.locator("#portal-rbac-guard").is_visible()
    assert not app_page.locator(".portal-layout").is_visible()

    # 2. Đăng nhập quyền Ứng viên rồi cố truy cập trang Nhà tuyển dụng
    app_page.evaluate("() => loginWithCredentials('an.nguyen@gmail.com', 'ViecLam@2026', true, false)")
    flush_mongo_sync(app_page)

    open_portal(app_page, "/nha-tuyen-dung/index.html")
    assert app_page.locator("#portal-rbac-guard").is_visible()
    assert "không có quyền truy cập" in app_page.locator("#portal-rbac-guard").inner_text()


def test_tc_auth_09_brute_force_5_failed_attempts_locks_login_button(app_page: Page) -> None:
    """TC-AUTH-09: Nhập sai mật khẩu 5 lần liên tiếp -> Tự động khóa nút Đăng nhập 30 giây chống dò mật khẩu."""
    open_portal(app_page, "/dang-nhap/index.html")
    app_page.fill("#login-id", "an.nguyen@gmail.com")

    for i in range(5):
        app_page.fill("#login-password", f"SaiMatKhau@{i + 1}")
        app_page.click("#btn-login-submit")

    lockout_banner = app_page.locator("#login-lockout-banner")
    assert lockout_banner.is_visible()
    assert "tạm khóa" in lockout_banner.inner_text().lower() or "5 lần" in lockout_banner.inner_text().lower()
    assert app_page.locator("#btn-login-submit").is_disabled() is True
    assert app_page.evaluate("() => appState.currentUser") is None


def test_tc_auth_10_employer_register_blocks_duplicate_or_suspended_mst(app_page: Page) -> None:
    """TC-AUTH-10: Chặn đăng ký Doanh nghiệp mạo danh MST đã có chủ hoặc MST đang bị đình chỉ (REJECTED)."""
    open_portal(app_page, "/dang-nhap/index.html?tab=register")
    app_page.click("#reg-role-emp")
    app_page.fill("#reg-name", "Phạm Văn Giả Danh")
    app_page.fill("#reg-phone", "0944556677")
    app_page.fill("#reg-email", "hr@giadanh-mst.vn")
    app_page.fill("#reg-password", "ViecLam@2026")
    app_page.fill("#reg-company-name", "Công ty TNHH Thử Nghiệm Trùng MST")

    # 1. Dùng MST 0108923456 đã thuộc về VinaTech -> bị chặn
    app_page.fill("#reg-mst", "0108923456")
    app_page.click("#form-register button[type='submit']")
    assert app_page.locator("#reg-mst.input-invalid").count() == 1

    # 2. Dùng MST của một pháp nhân đang bị đình chỉ (status = REJECTED) -> bị chặn
    app_page.evaluate(
        """() => {
            appState.companies.push({
                id: 'COMP-SUSPENDED-99',
                name: 'Công ty Đa cấp Bị Đình Chỉ',
                mst: '0319998887',
                license: 'Đã thu hồi do vi phạm 3 KHÔNG',
                status: 'REJECTED'
            });
            saveAppState();
        }"""
    )
    flush_mongo_sync(app_page)

    app_page.fill("#reg-mst", "0319998887")
    app_page.click("#form-register button[type='submit']")
    assert app_page.locator("#reg-mst.input-invalid").count() == 1
    assert "đình chỉ" in app_page.locator("#form-register").inner_text().lower()


def test_tc_auth_11_multi_method_auth_api_security_guards() -> None:
    """TC-AUTH-11: Kiểm tra bảo mật API OTP Gmail & Google OAuth (chặn Email lạ, tài khoản LOCKED và Admin OTP login)."""
    cfg = requests.get(f"{API_URL}/auth/config", timeout=5)
    assert cfg.status_code == 200
    cfg_json = cfg.json()
    assert cfg_json["ok"] is True
    assert isinstance(cfg_json["smtpConfigured"], bool)
    assert isinstance(cfg_json["googleOAuthConfigured"], bool)

    # 1. Email chưa đăng ký -> 404
    r_unknown = requests.post(
        f"{API_URL}/auth/send-gmail-otp",
        json={"email": "khong.ton.tai.999@gmail.com", "purpose": "login"},
        timeout=5,
    )
    assert r_unknown.status_code == 404

    # 2. Tài khoản bị khóa (daiphat.hr@gmail.com) -> 403
    r_locked = requests.post(
        f"{API_URL}/auth/send-gmail-otp",
        json={"email": "daiphat.hr@gmail.com", "purpose": "login"},
        timeout=5,
    )
    assert r_locked.status_code == 403

    # 3. Tài khoản Quản trị viên (admin@vieclamviet.vn) cố đăng nhập không mật khẩu qua OTP -> 403
    r_admin_otp = requests.post(
        f"{API_URL}/auth/send-gmail-otp",
        json={"email": "admin@vieclamviet.vn", "purpose": "login"},
        timeout=5,
    )
    assert r_admin_otp.status_code == 403

    # 4. Google OAuth thiếu token hợp lệ -> 400
    r_oauth = requests.post(f"{API_URL}/auth/google-oauth", json={}, timeout=5)
    assert r_oauth.status_code == 400
