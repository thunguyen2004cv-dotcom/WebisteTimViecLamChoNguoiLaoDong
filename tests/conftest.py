"""
Cấu hình Pytest + Playwright cho Bộ Kiểm Thử Toàn Hệ Thống ViecLamViet v2.0.
- Tự động khởi chạy `node backend/server.js` (nếu cổng 3000 chưa mở) và dọn dẹp khi kết thúc.
- Tự động khôi phục dữ liệu mẫu gốc trên MongoDB (`POST /api/reset-seed`) trước mỗi ca kiểm thử.
- Chặn tải font ngoài (Google Fonts) để tăng tốc độ chạy E2E UI gấp 5 lần và không phụ thuộc Internet.
"""

from __future__ import annotations

import subprocess
import time
from pathlib import Path
from typing import Generator

import pytest
import requests
from playwright.sync_api import BrowserContext, Page

BASE_URL = "http://localhost:3000"
API_URL = f"{BASE_URL}/api"
PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _is_server_healthy() -> bool:
    try:
        resp = requests.get(f"{API_URL}/health", timeout=1.5)
        return resp.status_code == 200 and bool(resp.json().get("ok"))
    except Exception:  # noqa: BLE001
        return False


@pytest.fixture(scope="session", autouse=True)
def ensure_backend_server() -> Generator[str, None, None]:
    """Đảm bảo Backend Node.js + MongoDB đang chạy ở http://localhost:3000."""
    spawned_proc: subprocess.Popen[str] | None = None

    if not _is_server_healthy():
        spawned_proc = subprocess.Popen(
            ["node", "backend/server.js"],
            cwd=str(PROJECT_ROOT),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        deadline = time.time() + 15.0
        while time.time() < deadline:
            if _is_server_healthy():
                break
            time.sleep(0.3)
        else:
            out = ""
            if spawned_proc.poll() is not None and spawned_proc.stdout:
                out = spawned_proc.stdout.read()
            if spawned_proc.poll() is None:
                spawned_proc.terminate()
            raise RuntimeError(
                f"Không thể khởi động server.js tại {BASE_URL}. Log: {out}"
            )

    yield BASE_URL

    # Khôi phục dữ liệu mẫu sạch sẽ sau khi chạy xong toàn bộ suite
    try:
        requests.post(
            f"{API_URL}/reset-seed",
            json={"actorUserId": "USR-ADMIN-1"},
            timeout=5,
        )
    except Exception:  # noqa: BLE001
        pass

    if spawned_proc is not None and spawned_proc.poll() is None:
        spawned_proc.terminate()
        try:
            spawned_proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            spawned_proc.kill()


@pytest.fixture(scope="session")
def browser_type_launch_args(browser_type_launch_args: dict) -> dict:
    """Sử dụng trình duyệt Microsoft Edge nhân Chromium có sẵn trên Windows."""
    return {
        **browser_type_launch_args,
        "channel": "msedge",
        "headless": True,
    }


@pytest.fixture(autouse=True)
def reset_mongo_seed() -> None:
    """Reset toàn bộ 13 collections trong vieclamviet_db về trạng thái chuẩn trước mỗi test."""
    resp = requests.post(
        f"{API_URL}/reset-seed",
        json={"actorUserId": "USR-ADMIN-1"},
        timeout=10,
    )
    assert resp.status_code == 200 and resp.json().get("ok") is True


@pytest.fixture()
def clean_context(context: BrowserContext) -> BrowserContext:
    """Chặn Google Fonts & Google GSI để tránh độ trễ mạng ngoài khi chạy kiểm thử giao diện."""
    context.route("https://fonts.googleapis.com/**", lambda route: route.abort())
    context.route("https://fonts.gstatic.com/**", lambda route: route.abort())
    context.route("https://accounts.google.com/**", lambda route: route.abort())
    return context


@pytest.fixture()
def app_page(clean_context: BrowserContext) -> Page:
    page = clean_context.new_page()
    return page


def open_portal(page: Page, relative_path: str = "/index.html", wait_mongo: bool = True) -> None:
    """Mở trang trên hệ thống và chờ đồng bộ dữ liệu MongoDB hoàn tất."""
    url = f"{BASE_URL}{relative_path}"
    page.goto(url, wait_until="domcontentloaded")
    if wait_mongo:
        page.wait_for_function(
            "() => window.mongoConnectionStatus && window.mongoConnectionStatus.lastSyncAt !== null",
            timeout=8000,
        )


def flush_mongo_sync(page: Page) -> None:
    """Đợi tiến trình POST /api/sync bất đồng bộ từ trình duyệt ghi xong xuống MongoDB."""
    page.evaluate("() => window.lastMongoSyncPromise || Promise.resolve()")


def quick_login_session(page: Page, email: str, password: str = "ViecLam@2026") -> dict:
    """Đăng nhập nhanh qua hàm nghiệp vụ của store.js và đồng bộ xuống MongoDB."""
    open_portal(page, "/dang-nhap/index.html")
    res = page.evaluate(
        "([id, pw]) => loginWithCredentials(id, pw, true, false)",
        [email, password],
    )
    flush_mongo_sync(page)
    return res
