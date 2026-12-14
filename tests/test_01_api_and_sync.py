"""
Phân hệ 7: Kiểm thử Backend REST API, Đồng bộ MongoDB 2 chiều (13 Collections) & Offline Fallback
Tham chiếu kịch bản: TC-API-01 -> TC-API-05
"""

from __future__ import annotations

import requests
from playwright.sync_api import Page

from tests.conftest import API_URL, BASE_URL

EXPECTED_13_COLLECTIONS = {
    "categories",
    "locations",
    "perkTags",
    "bannedKeywords",
    "rolePermissions",
    "users",
    "jobs",
    "interviews",
    "companies",
    "reports",
    "notifications",
    "messages",
    "companyReviews",
}


def test_tc_api_01_health_and_bootstrap_13_collections() -> None:
    """TC-API-01: Kiểm tra kết nối MongoDB và khởi tạo đủ 13 Collections sạch _id/__v."""
    health = requests.get(f"{API_URL}/health", timeout=5).json()
    assert health["ok"] is True
    assert health["connected"] is True
    assert health["dbName"] == "vieclamviet_db"
    assert health["collectionCount"] == 13
    assert set(health["counts"].keys()) == EXPECTED_13_COLLECTIONS

    boot = requests.get(f"{API_URL}/bootstrap", timeout=5).json()
    assert boot["ok"] is True
    data = boot["data"]
    assert set(data.keys()) == EXPECTED_13_COLLECTIONS
    assert len(data["jobs"]) == 8
    assert len(data["users"]) == 8
    assert len(data["rolePermissions"]) == 5

    # Đảm bảo đã lọc sạch trường nội bộ của MongoDB (_id, __v)
    for job in data["jobs"]:
        assert "_id" not in job
        assert "__v" not in job


def test_tc_api_02_two_way_sync_upsert_and_delete() -> None:
    """TC-API-02: Đồng bộ 2 chiều qua POST /api/sync (cập nhật, thêm mới và xóa phần tử rút khỏi mảng)."""
    boot = requests.get(f"{API_URL}/bootstrap", timeout=5).json()["data"]
    jobs = boot["jobs"]

    # Sửa tiêu đề JOB-101, xóa JOB-106 khỏi mảng, và thêm 1 tin JOB-999
    updated_jobs = [j for j in jobs if j["id"] != "JOB-106"]
    for j in updated_jobs:
        if j["id"] == "JOB-101":
            j["title"] = "Kỹ thuật viên SMT Cao Cấp (Đã Sync)"
    updated_jobs.append(
        {
            "id": "JOB-999",
            "employerUserId": "USR-EMP-1",
            "title": "Nhân viên Vận hành Robot Hàn",
            "company": "Công ty TNHH Điện tử VinaTech",
            "mst": "0108923456",
            "category": "Kỹ thuật / Cơ khí",
            "location": "Hà Nội / KCN Bắc Thăng Long",
            "salaryMin": 14,
            "salaryMax": 18,
            "status": "APPROVED",
        }
    )

    sync_res = requests.post(
        f"{API_URL}/sync",
        json={"data": {"jobs": updated_jobs}},
        timeout=5,
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["ok"] is True

    after_jobs = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    ids = {j["id"]: j for j in after_jobs}
    assert "JOB-106" not in ids
    assert "JOB-999" in ids
    assert ids["JOB-101"]["title"] == "Kỹ thuật viên SMT Cao Cấp (Đã Sync)"


def test_tc_api_03_collection_crud_and_error_codes() -> None:
    """TC-API-03: Kiểm tra REST CRUD đơn lẻ /api/collections/:key (200, 400, 404)."""
    # 1. Collection không tồn tại -> 404
    r_404 = requests.get(f"{API_URL}/collections/khong_ton_tai", timeout=5)
    assert r_404.status_code == 404

    # 2. POST thiếu trường bắt buộc 'id' -> 400
    r_400 = requests.post(
        f"{API_URL}/collections/categories",
        json={"name": "Thiếu ID"},
        timeout=5,
    )
    assert r_400.status_code == 400

    # 3. POST hợp lệ -> GET kiểm tra -> DELETE xóa bản ghi
    new_cat = {
        "id": "CAT-99",
        "name": "Điện lạnh Công nghiệp",
        "icon": "❄️",
        "description": "Bảo trì hệ thống Chiller nhà máy",
        "order": 99,
        "active": True,
    }
    r_post = requests.post(f"{API_URL}/collections/categories", json=new_cat, timeout=5)
    assert r_post.status_code == 200 and r_post.json()["ok"] is True

    items = requests.get(f"{API_URL}/collections/categories", timeout=5).json()["items"]
    assert any(c["id"] == "CAT-99" for c in items)

    r_del = requests.delete(f"{API_URL}/collections/categories/CAT-99", timeout=5)
    assert r_del.status_code == 200 and r_del.json()["ok"] is True

    items_after = requests.get(f"{API_URL}/collections/categories", timeout=5).json()["items"]
    assert not any(c["id"] == "CAT-99" for c in items_after)


def test_tc_api_04_reset_seed_restores_all_collections() -> None:
    """TC-API-04: POST /api/reset-seed kiểm tra quyền perm_database (403 nếu thiếu quyền, 200 với Super Admin)."""
    requests.delete(f"{API_URL}/collections/jobs/JOB-101", timeout=5)
    before = requests.get(f"{API_URL}/collections/jobs", timeout=5).json()["items"]
    assert len(before) == 7

    # Không truyền actorUserId hoặc truyền tài khoản không có quyền perm_database -> 403
    no_actor = requests.post(f"{API_URL}/reset-seed", json={}, timeout=5)
    assert no_actor.status_code == 403

    mod_actor = requests.post(
        f"{API_URL}/reset-seed",
        json={"actorUserId": "USR-ADMIN-2"},
        timeout=5,
    )
    assert mod_actor.status_code == 403

    # Truyền Super Admin (USR-ADMIN-1) -> 200 và khôi phục đủ 13 collections
    reset_resp = requests.post(
        f"{API_URL}/reset-seed",
        json={"actorUserId": "USR-ADMIN-1"},
        timeout=5,
    )
    assert reset_resp.status_code == 200
    reset_res = reset_resp.json()
    assert reset_res["ok"] is True
    assert reset_res["counts"]["jobs"] == 8
    assert reset_res["counts"]["rolePermissions"] == 5
    assert any(j["id"] == "JOB-101" for j in reset_res["data"]["jobs"])


def test_tc_api_05_offline_fallback_when_api_unreachable(app_page: Page) -> None:
    """TC-API-05: Khi API MongoDB ngắt kết nối, giao diện không crash và tự động dùng localStorage dự phòng."""
    # Chặn toàn bộ request tới /api/* để mô phỏng backend tắt đột ngột
    app_page.route("**/api/**", lambda route: route.abort())

    app_page.goto(f"{BASE_URL}/index.html", wait_until="domcontentloaded")
    app_page.wait_for_selector("#candidate-jobs-grid .job-card", timeout=5000)

    is_connected = app_page.evaluate("() => window.mongoConnectionStatus.connected")
    assert is_connected is False

    # Vẫn hiển thị đầy đủ 6 việc làm APPROVED từ kho dự phòng localStorage
    cards_count = app_page.locator("#candidate-jobs-grid .job-card").count()
    assert cards_count == 6

    # Thử đồng bộ thủ công khi mất kết nối -> trả về false và hiện thông báo cảnh báo nhẹ
    manual_ok = app_page.evaluate("() => syncFromMongoDB(true)")
    assert manual_ok is False
    assert app_page.locator(".toast-item.warning").count() >= 1
