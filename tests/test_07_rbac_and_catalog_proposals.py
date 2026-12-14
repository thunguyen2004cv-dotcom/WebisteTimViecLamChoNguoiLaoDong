"""
Nhóm 9: Kiểm thử Phân quyền RBAC Mức 2 (role_permissions), Đề xuất Ngành nghề / KCN từ HR
và Ràng buộc Pháp lý MST / 3 KHÔNG khi Duyệt Tin Tuyển Dụng.
Tham chiếu kịch bản: TC-RBAC-01, TC-RBAC-02, TC-PROP-01, TC-ADM-05
"""

from __future__ import annotations

import requests
from playwright.sync_api import BrowserContext, Page, expect

from tests.conftest import API_URL, flush_mongo_sync, open_portal, quick_login_session


def test_tc_rbac_01_moderator_limited_permissions_vs_super_admin(app_page: Page) -> None:
    """TC-RBAC-01: Kiểm duyệt viên (ROLE-MOD-JOBS, 3/8 quyền) bị khóa quản lý User/MST/DB nhưng duyệt được tin hợp lệ."""
    quick_login_session(app_page, "moderator@vieclamviet.vn")
    open_portal(app_page, "/quan-tri-vien/index.html")

    # Hiển thị thông báo giới hạn quyền 3/8 và ẩn nút Khôi phục dữ liệu mẫu
    expect(app_page.locator("#adm-rbac-limited-notice")).to_be_visible()
    assert not app_page.locator("#adm-reset-seed-btn").is_visible()

    # Cố tình gọi hàm khóa tài khoản hoặc xác thực MST ngoài thẩm quyền -> bị chặn
    app_page.evaluate("() => adminToggleUserLock('USR-EMP-2')")
    app_page.evaluate("() => adminVerifyCompany('COMP-2', 'VERIFIED')")
    flush_mongo_sync(app_page)

    users = requests.get(f"{API_URL}/collections/users", timeout=5).json()["items"]
    emp2 = next(u for u in users if u["id"] == "USR-EMP-2")
    assert emp2["status"] == "ACTIVE"

    companies = requests.get(f"{API_URL}/collections/companies", timeout=5).json()["items"]
    comp2 = next(c for c in companies if c["id"] == "COMP-2")
    assert comp2["status"] == "PENDING"

    # Thao tác nằm trong quyền perm_jobs (duyệt JOB-107 của VinaTech đã xác thực MST) -> thành công
    app_page.evaluate("() => adminApproveJob('JOB-107')")
    flush_mongo_sync(app_page)
    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    job107 = next(j for j in jobs if j["id"] == "JOB-107")
    assert job107["status"] == "APPROVED"


def test_tc_rbac_02_super_admin_updates_role_permissions_matrix_synced_to_mongo(
    clean_context: BrowserContext,
) -> None:
    """TC-RBAC-02: Super Admin cấp thêm quyền perm_companies trên Ma trận RBAC -> Đồng bộ MongoDB & mở khóa cho Moderator."""
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")
    adm_page.evaluate("() => switchAdminTab('rbac')")

    adm_page.evaluate("() => toggleMatrixRolePermission('ROLE-MOD-JOBS', 'perm_companies', true)")
    flush_mongo_sync(adm_page)

    roles = requests.get(f"{API_URL}/collections/rolePermissions", timeout=5).json()["items"]
    mod_role = next(r for r in roles if r["id"] == "ROLE-MOD-JOBS")
    assert "perm_companies" in mod_role["permissions"]

    # Kiểm duyệt viên đăng nhập trên phiên mới -> thực hiện xác thực MST COMP-2 thành công
    mod_page = clean_context.new_page()
    quick_login_session(mod_page, "moderator@vieclamviet.vn")
    open_portal(mod_page, "/quan-tri-vien/index.html")
    mod_page.evaluate("() => adminVerifyCompany('COMP-2', 'VERIFIED')")
    flush_mongo_sync(mod_page)

    companies = requests.get(f"{API_URL}/collections/companies", timeout=5).json()["items"]
    comp2 = next(c for c in companies if c["id"] == "COMP-2")
    assert comp2["status"] == "VERIFIED"


def test_tc_prop_01_employer_proposes_category_and_location_until_admin_approves(
    clean_context: BrowserContext,
) -> None:
    """TC-PROP-01: HR đề xuất Ngành & KCN mới -> PENDING (ẩn công khai, HR chọn ngay được) -> Admin duyệt mở công khai."""
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")
    hr_page.evaluate("() => switchEmployerTab('jobs')")

    # 1. HR đề xuất Ngành nghề mới
    new_cat_name = "Dệt may & Da giày Xuất khẩu"
    hr_page.evaluate("() => openEmployerProposeCatalogModal('category', 'emp-job-category')")
    hr_page.fill("#emp-prop-cat-name", new_cat_name)
    hr_page.fill("#emp-prop-cat-desc", "Công nhân may công nghiệp, cắt vải xuất khẩu")
    hr_page.click("#emp-prop-submit-btn")
    flush_mongo_sync(hr_page)
    assert hr_page.locator("#emp-job-category").input_value() == new_cat_name

    # 2. HR đề xuất Khu công nghiệp mới (chưa có trong 7 KCN gốc của seedData)
    new_loc_name = "Đồng Nai / KCN Amata Biên Hòa"
    hr_page.evaluate("() => openEmployerProposeCatalogModal('location', 'emp-job-location')")
    hr_page.fill("#emp-prop-loc-name", new_loc_name)
    hr_page.select_option("#emp-prop-loc-region", "Miền Nam")
    hr_page.fill("#emp-prop-loc-iz", "KCN Amata, TP. Biên Hòa, Đồng Nai")
    hr_page.click("#emp-prop-submit-btn")
    flush_mongo_sync(hr_page)
    assert hr_page.locator("#emp-job-location").input_value() == new_loc_name

    cats = requests.get(f"{API_URL}/collections/categories", timeout=5).json()["items"]
    locs = requests.get(f"{API_URL}/collections/locations", timeout=5).json()["items"]
    prop_cat = next(c for c in cats if c["name"] == new_cat_name)
    prop_loc = next(l for l in locs if l["name"] == new_loc_name)
    assert prop_cat["approvalStatus"] == "PENDING" and prop_cat["active"] is False
    assert prop_loc["approvalStatus"] == "PENDING" and prop_loc["active"] is False

    # 3. Khách vãng lai trên Trang chủ chưa thấy mục PENDING chưa kiểm duyệt
    guest_page = clean_context.new_page()
    open_portal(guest_page, "/index.html")
    guest_locs_before = guest_page.locator("#search-location option").all_inner_texts()
    assert not any(new_loc_name in opt for opt in guest_locs_before)
    expect(guest_page.locator("#category-pills")).not_to_contain_text(new_cat_name)

    # 4. Super Admin duyệt mở cả 2 đề xuất
    adm_page = clean_context.new_page()
    quick_login_session(adm_page, "admin@vieclamviet.vn")
    open_portal(adm_page, "/quan-tri-vien/index.html")
    adm_page.evaluate("() => switchAdminTab('catalogs')")
    adm_page.evaluate(f"() => adminApproveCatalogProposal('category', '{prop_cat['id']}')")
    adm_page.evaluate(f"() => adminApproveCatalogProposal('location', '{prop_loc['id']}')")
    flush_mongo_sync(adm_page)

    # 5. Trang chủ cập nhật ngay cả Ngành nghề và KCN mới lên bộ lọc công khai
    open_portal(guest_page, "/index.html")
    guest_locs_after = guest_page.locator("#search-location option").all_inner_texts()
    assert any(new_loc_name in opt for opt in guest_locs_after)
    expect(guest_page.locator("#category-pills")).to_contain_text(new_cat_name)


def test_tc_adm_05_job_approval_blocks_unverified_mst_and_3khong_and_auto_pauses_on_mst_reject(
    app_page: Page,
) -> None:
    """TC-ADM-05: Chặn duyệt tin vi phạm 3 KHÔNG hoặc chưa xác thực MST; đình chỉ MST tự động tạm ẩn (PAUSED) tin đang đăng."""
    quick_login_session(app_page, "admin@vieclamviet.vn")
    open_portal(app_page, "/quan-tri-vien/index.html")

    # 1. Cố bấm duyệt JOB-108 (đang có cờ vi phạm 3 KHÔNG) -> Bị chặn giữ nguyên PENDING
    app_page.evaluate("() => adminApproveJob('JOB-108')")
    flush_mongo_sync(app_page)
    jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    assert next(j for j in jobs if j["id"] == "JOB-108")["status"] == "PENDING"

    # 2. Tin sạch nhưng doanh nghiệp COMP-2 chưa xác thực MST (PENDING) -> Chưa cho niêm yết cho tới khi VERIFIED
    app_page.evaluate(
        """() => {
            appState.jobs.push({
                id: 'JOB-PENDING-MST',
                title: 'Công nhân Cơ khí Chính xác Hòa Phát Mới',
                company: 'Công ty TNHH Cơ khí Chính xác Hòa Phát Mới',
                mst: '3709988112',
                category: 'Kỹ thuật / Cơ khí',
                location: 'Bình Dương / KCN VSIP',
                salaryMin: 10,
                salaryMax: 14,
                status: 'PENDING',
                riskFlag: null
            });
            saveAppState();
        }"""
    )
    flush_mongo_sync(app_page)

    app_page.evaluate("() => adminApproveJob('JOB-PENDING-MST')")
    flush_mongo_sync(app_page)
    jobs_mid = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    assert next(j for j in jobs_mid if j["id"] == "JOB-PENDING-MST")["status"] == "PENDING"

    # Sau khi xác thực MST COMP-2 -> Duyệt tin thành công
    app_page.evaluate("() => adminVerifyCompany('COMP-2', 'VERIFIED')")
    app_page.evaluate("() => adminApproveJob('JOB-PENDING-MST')")
    flush_mongo_sync(app_page)
    jobs_verified = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    assert next(j for j in jobs_verified if j["id"] == "JOB-PENDING-MST")["status"] == "APPROVED"

    # 3. Đình chỉ MST của COMP-4 (Logistics Á Châu) -> Tự động hạ JOB-103 đang APPROVED xuống PAUSED
    app_page.evaluate("() => adminVerifyCompany('COMP-4', 'REJECTED')")
    flush_mongo_sync(app_page)
    jobs_after_reject = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    assert next(j for j in jobs_after_reject if j["id"] == "JOB-103")["status"] == "PAUSED"
