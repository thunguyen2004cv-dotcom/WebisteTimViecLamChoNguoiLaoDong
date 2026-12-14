"""
Nhóm 3 & 4: Kiểm thử Luồng Đặt lịch Phỏng vấn Khép kín (TC-INTV-01..05)
và Hộp thư Chat 2 chiều & Chuông Thông báo (TC-CHAT-01..03).
"""

from __future__ import annotations

import requests
from playwright.sync_api import BrowserContext, Page, expect

from tests.conftest import API_URL, flush_mongo_sync, open_portal, quick_login_session


def test_tc_intv_01_end_to_end_schedule_and_employer_approve(clean_context: BrowserContext) -> None:
    """TC-INTV-01: Ứng viên đặt lịch mới -> PENDING -> HR VinaTech bấm Đồng ý lịch -> CONFIRMED + Thông báo."""
    cand_page = clean_context.new_page()
    quick_login_session(cand_page, "an.nguyen@gmail.com")
    open_portal(cand_page, "/index.html")

    # Ứng viên USR-CAND-1 chưa đặt lịch cho JOB-102 -> Đặt lịch mới
    cand_page.evaluate("openScheduleModal('JOB-102')")
    expect(cand_page.locator("#modal-schedule")).to_have_class("modal-backdrop open")
    cand_page.fill("#sched-date", "2026-12-20")
    cand_page.click("#modal-schedule form button[type='submit']")
    flush_mongo_sync(cand_page)

    # Kiểm tra bản ghi mới sinh ra ở trạng thái PENDING trên MongoDB
    interviews = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    created = next(
        (i for i in interviews if i["jobId"] == "JOB-102" and i["candidateUserId"] == "USR-CAND-1"),
        None,
    )
    assert created is not None, "Phải tạo bản ghi phỏng vấn mới cho JOB-102"
    assert created["status"] == "PENDING"
    new_int_id = created["id"]

    # HR VinaTech (USR-EMP-1) đăng nhập và bấm duyệt lịch
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")

    hr_page.evaluate(f"employerApproveInterview('{new_int_id}')")
    flush_mongo_sync(hr_page)

    # Kiểm tra trạng thái CONFIRMED & thông báo đẩy về cho USR-CAND-1
    interviews_after = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    approved = next(i for i in interviews_after if i["id"] == new_int_id)
    assert approved["status"] == "CONFIRMED"

    notifs = requests.get(f"{API_URL}/collections/notifications", timeout=5).json()["items"]
    assert any(
        n.get("targetRole") == "candidate"
        and n.get("targetUserId") == "USR-CAND-1"
        and n.get("jobId") == "JOB-102"
        and "được duyệt" in n.get("title", "")
        for n in notifs
    ), "Ứng viên phải nhận được thông báo lịch phỏng vấn đã được duyệt"


def test_tc_intv_02_reschedule_same_job_updates_existing_without_duplicate(app_page: Page) -> None:
    """TC-INTV-02: Đặt lại lịch trên cùng 1 tin (JOB-101) cập nhật INT-201 thay vì tạo bản ghi trùng."""
    quick_login_session(app_page, "an.nguyen@gmail.com")
    open_portal(app_page, "/index.html")

    before_items = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    before_count = len(
        [i for i in before_items if i["jobId"] == "JOB-101" and i["candidateUserId"] == "USR-CAND-1"]
    )
    assert before_count == 1

    app_page.evaluate("openScheduleModal('JOB-101')")
    app_page.fill("#sched-date", "2026-12-25")
    app_page.click("#modal-schedule form button[type='submit']")
    flush_mongo_sync(app_page)

    after_items = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    matching = [i for i in after_items if i["jobId"] == "JOB-101" and i["candidateUserId"] == "USR-CAND-1"]
    assert len(matching) == 1, "Không được sinh bản ghi phỏng vấn trùng lặp cho cùng 1 tin"
    assert matching[0]["id"] == "INT-201"
    assert matching[0]["date"] == "2026-12-25"
    assert matching[0]["status"] == "PENDING"


def test_tc_intv_03_employer_proposes_reschedule_and_candidate_accepts(clean_context: BrowserContext) -> None:
    """TC-INTV-03: HR đề xuất đổi giờ (bắt buộc nhập lời nhắn) -> RESCHEDULED -> Ứng viên đồng ý -> CONFIRMED."""
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")

    hr_page.evaluate("openRescheduleModal('INT-201')")
    expect(hr_page.locator("#modal-reschedule")).to_have_class("modal-backdrop open")

    # Thử để trống lời nhắn -> Phải báo lỗi validation và chưa đóng modal
    hr_page.fill("#resched-date", "2026-12-22")
    hr_page.fill("#resched-note", "")
    hr_page.click("#modal-reschedule form button[type='submit']")
    expect(hr_page.locator("#modal-reschedule")).to_have_class("modal-backdrop open")

    # Nhập lời nhắn hợp lệ -> Chuyển sang RESCHEDULED
    hr_page.fill("#resched-note", "Mời bạn chuyển sang ca sáng để gặp Trưởng chuyền SMT nhé.")
    hr_page.click("#modal-reschedule form button[type='submit']")
    flush_mongo_sync(hr_page)

    items_mid = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    int_mid = next(i for i in items_mid if i["id"] == "INT-201")
    assert int_mid["status"] == "RESCHEDULED"
    assert int_mid["date"] == "2026-12-22"

    # Ứng viên mở cổng ứng viên và bấm đồng ý giờ mới
    cand_page = clean_context.new_page()
    quick_login_session(cand_page, "an.nguyen@gmail.com")
    open_portal(cand_page, "/index.html")

    cand_page.evaluate("candidateAcceptReschedule('INT-201')")
    flush_mongo_sync(cand_page)

    items_final = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    int_final = next(i for i in items_final if i["id"] == "INT-201")
    assert int_final["status"] == "CONFIRMED"


def test_tc_intv_04_employer_mark_hired_and_reject_interview(app_page: Page) -> None:
    """TC-INTV-04: HR chốt Nhận việc (HIRED) cho INT-202 và Từ chối (REJECTED) cho INT-204."""
    quick_login_session(app_page, "hr@vinatech.vn")
    open_portal(app_page, "/nha-tuyen-dung/index.html")

    app_page.evaluate("employerMarkHired('INT-202')")
    flush_mongo_sync(app_page)
    app_page.evaluate("employerRejectInterview('INT-204')")
    flush_mongo_sync(app_page)

    # Kiểm tra bộ đếm trên giao diện HR và dữ liệu trong MongoDB
    expect(app_page.locator("#emp-filter-count-hired")).to_have_text("1")

    interviews = requests.get(f"{API_URL}/collections/interviews", timeout=5).json()["items"]
    st_map = {i["id"]: i["status"] for i in interviews}
    assert st_map["INT-202"] == "HIRED"
    assert st_map["INT-204"] == "REJECTED"


def test_tc_intv_05_candidate_cancel_auto_chat_and_soft_hide_keeps_hr_record(
    clean_context: BrowserContext,
) -> None:
    """TC-INTV-05: Ứng viên báo huỷ lịch -> CANCELLED + tin nhắn tự động -> Xoá khỏi DS cá nhân vẫn giữ trên bàn HR."""
    cand_page = clean_context.new_page()
    quick_login_session(cand_page, "an.nguyen@gmail.com")
    open_portal(cand_page, "/index.html")

    cand_page.evaluate("cancelCandidateInterview('INT-201')")
    flush_mongo_sync(cand_page)

    # Kiểm tra tin nhắn báo huỷ lịch sự tự động sinh trong hộp thư
    messages = requests.get(f"{API_URL}/collections/messages", timeout=5).json()["items"]
    assert any(
        m.get("jobId") == "JOB-101"
        and m.get("candidateUserId") == "USR-CAND-1"
        and "[Thông báo Huỷ lịch hẹn]" in m.get("text", "")
        for m in messages
    ), "Huỷ lịch phải tự động gửi lời nhắn [Thông báo Huỷ lịch hẹn] cho HR"

    # Ứng viên bấm xoá khỏi danh sách cá nhân -> hiddenByCandidate = True
    cand_page.evaluate("removeCandidateInterview('INT-201')")
    flush_mongo_sync(cand_page)

    cand_visible_ids = cand_page.evaluate("() => getMyCandidateInterviews().map(i => i.id)")
    assert "INT-201" not in cand_visible_ids

    # Mở Bàn làm việc HR -> HR vẫn thấy INT-201 ở trạng thái Đã huỷ hẹn (CANCELLED)
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")

    expect(hr_page.locator("#employer-interviews-tbody")).to_contain_text("Nguyễn Văn An")
    expect(hr_page.locator("#employer-interviews-tbody")).to_contain_text("Đã huỷ hẹn")


def test_tc_chat_01_two_way_messenger_and_one_click_cv_attachment(clean_context: BrowserContext) -> None:
    """TC-CHAT-01: Chat 2 chiều Ứng viên <-> HR + Đính kèm Hồ sơ CV 1-Chạm."""
    cand_page = clean_context.new_page()
    quick_login_session(cand_page, "an.nguyen@gmail.com")
    open_portal(cand_page, "/index.html")

    # Ứng viên mở khung chat nổi của JOB-101, bấm Gửi CV 1-Chạm và nhắn thêm câu hỏi
    cand_page.evaluate("openChatWithHRModal('JOB-101')")
    cand_page.evaluate("sendCandidateCVInChat()")
    flush_mongo_sync(cand_page)
    cand_page.fill("#chat-input-text", "Em có thể bắt đầu đi làm ngay tuần sau ạ!")
    cand_page.evaluate("submitCandidateChatMessage(new Event('submit'))")
    flush_mongo_sync(cand_page)

    # HR đăng nhập vào Bàn làm việc HR tab Chat và phản hồi lại ứng viên
    hr_page = clean_context.new_page()
    quick_login_session(hr_page, "hr@vinatech.vn")
    open_portal(hr_page, "/nha-tuyen-dung/index.html")
    hr_page.evaluate("switchEmployerTab('chat')")
    hr_page.evaluate("selectHrChatThread('USR-CAND-1__JOB-101')")

    expect(hr_page.locator("#hr-chat-active-messages")).to_contain_text("[Hồ sơ CV 1-Chạm]")
    expect(hr_page.locator("#hr-chat-active-messages")).to_contain_text(
        "Em có thể bắt đầu đi làm ngay tuần sau ạ!"
    )

    hr_page.fill("#hr-chat-reply-input", "Tuyệt vời An nhé, hẹn gặp em tại cổng nhà máy VinaTech!")
    hr_page.click("form.hr-messenger-input-bar button[type='submit']")
    flush_mongo_sync(hr_page)

    # Đồng bộ lại bên phía ứng viên -> thấy ngay tin phản hồi của HR
    open_portal(cand_page, "/index.html")
    cand_page.evaluate("openChatWithHRModal('JOB-101')")
    expect(cand_page.locator("#chat-messages-container")).to_contain_text(
        "Tuyệt vời An nhé, hẹn gặp em tại cổng nhà máy VinaTech!"
    )


def test_tc_chat_02_notification_click_marks_read_and_opens_target_context(app_page: Page) -> None:
    """TC-CHAT-02: Bấm vào thông báo chưa đọc (NOTIF-1) giảm số badge và mở đúng cửa sổ Chat."""
    quick_login_session(app_page, "an.nguyen@gmail.com")
    open_portal(app_page, "/index.html")

    unread_before = app_page.evaluate(
        "() => getFilteredNotificationsForRole('candidate').filter(n => n.unread).length"
    )
    assert unread_before >= 1

    app_page.evaluate("handleNotificationItemClick('NOTIF-1', 'candidate')")
    flush_mongo_sync(app_page)

    unread_after = app_page.evaluate(
        "() => getFilteredNotificationsForRole('candidate').filter(n => n.unread).length"
    )
    assert unread_after == unread_before - 1
    expect(app_page.locator("#fchat-slider")).to_have_class("fchat-slider show-conversation")
    assert app_page.locator("#chat-job-id").input_value() == "JOB-101"


def test_tc_chat_03_privacy_isolation_between_different_candidates(app_page: Page) -> None:
    """TC-CHAT-03: Tài khoản Trần Thị Mai Hương (USR-CAND-2) không nhìn thấy thông báo & tin nhắn của Nguyễn Văn An."""
    quick_login_session(app_page, "huong.tran@gmail.com")
    open_portal(app_page, "/index.html")

    huong_notifs = app_page.evaluate("() => getFilteredNotificationsForRole('candidate')")
    assert len(huong_notifs) >= 1
    for n in huong_notifs:
        assert n.get("targetUserId") in (None, "USR-CAND-2"), (
            f"Rò rỉ thông báo của người dùng khác sang USR-CAND-2: {n}"
        )

    # Mở hộp thư chat JOB-101 của USR-CAND-2 -> Không được chứa đoạn hội thoại riêng của USR-CAND-1
    app_page.evaluate("openChatWithHRModal('JOB-101')")
    chat_html = app_page.locator("#chat-messages-container").inner_text()
    assert "Nguyễn Văn An" not in chat_html
    assert "chân cầu Thăng Long" not in chat_html
