/* ==========================================================================
   CANDIDATE.JS — LOGIC TRANG CHỦ TÌM VIỆC (/INDEX.HTML)
   Phân tách rõ ràng 2 chế độ:
   1. Khách vãng lai (Chưa đăng nhập):
      - Header góc phải chỉ hiển thị nút Đăng nhập & Đăng ký gọn gàng.
      - Tự do tìm kiếm, lọc việc làm, xem chi tiết công ty, tính lương & gõ thử CV.
      - Khi bấm Đặt lịch phỏng vấn, Chat HR, Lưu việc hoặc Lưu CV sẽ yêu cầu đăng nhập
        tài khoản Người lao động (hỗ trợ Đăng nhập 1-Chạm tiếp tục ngay thao tác).
   2. Người lao động (Đã đăng nhập tài khoản ứng viên):
      - Header góc phải chỉ hiển thị Biểu tượng Chuông thông báo (🔔) + Menu nhỏ sổ xuống
        bên phải (gồm Thông tin tài khoản, Đăng xuất & Danh sách Lịch hẹn của riêng mình).
      - Đồng bộ riêng biệt: Hồ sơ CV, Việc đã lưu, Lịch phỏng vấn và Hộp thư Chat 2 chiều với HR.
   ========================================================================== */

let selectedCategory = 'ALL';
let selectedPerkFilter = 'ALL';
let pendingGuestAction = null;

document.addEventListener('DOMContentLoaded', () => {
  populateDynamicCatalogsInDOM();
  renderDynamicCategoryAndPerkPills();
  renderHeaderAuthArea();
  syncBannerReportButtonByRole();
  syncCVFormFromUser();
  renderCandidateJobs();
  calculateWorkerSalary();
  initCandidateHeaderScrollSpy();
  renderFloatingChatWidget();

  if (typeof registerMongoHydrationCallback === 'function') {
    registerMongoHydrationCallback(() => {
      populateDynamicCatalogsInDOM();
      renderDynamicCategoryAndPerkPills();
      renderHeaderAuthArea();
      syncBannerReportButtonByRole();
      syncCVFormFromUser();
      renderCandidateJobs();
      renderFloatingChatWidget();
    });
  }

  // Tự động đồng bộ thời gian thực khi HR trả lời tin nhắn hoặc duyệt lịch ở tab khác
  window.addEventListener('storage', () => {
    appState = loadAppState();
    populateDynamicCatalogsInDOM();
    renderDynamicCategoryAndPerkPills();
    renderHeaderAuthArea();
    syncBannerReportButtonByRole();
    syncCVFormFromUser();
    renderCandidateJobs();
    renderFloatingChatWidget();
    const openChatJobId = document.getElementById('chat-job-id')?.value;
    if (openChatJobId && document.getElementById('floating-chat-widget')?.classList.contains('open')) {
      const job = appState.jobs.find(j => j.id === openChatJobId) || appState.jobs[0];
      if (job) renderChatMessages(job);
    }
  });
});

function renderDynamicCategoryAndPerkPills() {
  const catWrap = document.getElementById('category-pills');
  if (catWrap) {
    const activeCats = typeof getActiveCategories === 'function' ? getActiveCategories() : appState.categories || [];
    if (selectedCategory !== 'ALL' && !activeCats.some(c => c.name === selectedCategory)) {
      selectedCategory = 'ALL';
    }
    const catBtns = [
      `<button type="button" class="category-pill ${selectedCategory === 'ALL' ? 'active' : ''}" data-cat="ALL" onclick="selectCategory(this.dataset.cat, this)">Tất cả ngành nghề</button>`,
      ...activeCats.map(cat => {
        const isAct = selectedCategory === cat.name;
        const labelText = cat.icon ? `${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}` : escapeHtml(cat.name);
        return `<button type="button" class="category-pill ${isAct ? 'active' : ''}" data-cat="${escapeHtml(cat.name)}" onclick="selectCategory(this.dataset.cat, this)">${labelText}</button>`;
      })
    ];
    catWrap.innerHTML = catBtns.join('');
  }

  const perkWrap = document.getElementById('perk-filter-pills');
  if (perkWrap) {
    const activePerks = typeof getActivePerkTags === 'function' ? getActivePerkTags() : appState.perkTags || [];
    const savedCount = getActiveSavedJobIds().length;
    if (
      selectedPerkFilter !== 'ALL' &&
      selectedPerkFilter !== 'SAVED' &&
      !activePerks.some(p => p.keyword === selectedPerkFilter)
    ) {
      selectedPerkFilter = 'ALL';
    }
    const perkBtns = [
      `<span style="font-size:12.5px; font-weight:700; color:var(--ink-muted); margin-right:4px;">Lọc nhanh:</span>`,
      `<button type="button" class="perk-filter-chip ${selectedPerkFilter === 'ALL' ? 'active' : ''}" data-perk="ALL" onclick="selectPerkFilter(this.dataset.perk, this)">Tất cả điều kiện</button>`,
      `<button type="button" class="perk-filter-chip ${selectedPerkFilter === 'SAVED' ? 'active' : ''}" data-perk="SAVED" onclick="selectPerkFilter(this.dataset.perk, this)">Đã lưu (<span id="saved-jobs-count">${savedCount}</span>)</button>`,
      ...activePerks.map(p => {
        const isAct = selectedPerkFilter === p.keyword;
        return `<button type="button" class="perk-filter-chip ${isAct ? 'active' : ''}" data-perk="${escapeHtml(p.keyword)}" onclick="selectPerkFilter(this.dataset.perk, this)">${escapeHtml(p.label)}</button>`;
      })
    ];
    perkWrap.innerHTML = perkBtns.join('');
  }
}

function isLoggedCandidate() {
  return Boolean(appState.currentUser && appState.currentUser.role === 'candidate');
}

function isEmployerUser() {
  return Boolean(appState.currentUser && appState.currentUser.role === 'employer');
}

function isAdminUser() {
  return Boolean(appState.currentUser && appState.currentUser.role === 'admin');
}

function isLoggedChatUser() {
  return isLoggedCandidate() || isEmployerUser();
}

function isOwnEmployerJob(job) {
  if (!isEmployerUser() || !job) return false;
  const u = appState.currentUser;
  return Boolean(
    (u.id && job.employerUserId && u.id === job.employerUserId) ||
    (u.companyName && job.company && u.companyName === job.company)
  );
}

function syncBannerReportButtonByRole() {
  const btn = document.getElementById('banner-report-3k-btn');
  if (!btn) return;
  btn.style.whiteSpace = 'normal';
  btn.style.textAlign = 'center';
  btn.style.maxWidth = '100%';

  if (isEmployerUser()) {
    btn.className = 'btn btn-outline';
    btn.style.opacity = '0.82';
    btn.textContent = '🔒 Báo cáo (Chỉ dành cho Ứng viên)';
    btn.title = 'Tài khoản Doanh nghiệp không được gửi báo cáo vi phạm đối với tin tuyển dụng khác';
    return;
  }

  if (isAdminUser()) {
    btn.className = 'btn btn-soft';
    btn.style.opacity = '1';
    btn.textContent = '🛡️ Xử lý Khiếu nại 3 KHÔNG';
    btn.title = 'Đi tới Trung tâm Quản trị để xử lý khiếu nại trực tiếp';
    return;
  }

  btn.className = 'btn btn-danger-soft';
  btn.style.opacity = '1';
  btn.textContent = 'Báo cáo tin vi phạm 3 KHÔNG';
  btn.title = 'Gửi báo cáo vi phạm quy chuẩn 3 KHÔNG (Dành cho Người lao động đã đăng nhập)';
}

function getActiveSavedJobIds() {
  if (isLoggedCandidate()) {
    if (!Array.isArray(appState.currentUser.savedJobIds)) {
      appState.currentUser.savedJobIds = [];
    }
    return appState.currentUser.savedJobIds;
  }
  return [];
}

function syncCurrentUserToUsersList() {
  if (!appState.currentUser) return;
  const idx = (appState.users || []).findIndex(u => u.id === appState.currentUser.id);
  if (idx !== -1) {
    appState.users[idx] = appState.currentUser;
  }
}

/* ==========================================================================
   YÊU CẦU ĐĂNG NHẬP KHI KHÁCH VÃNG LAI BẤM CHỨC NĂNG CÁ NHÂN
   & CHẶN TÀI KHOẢN DOANH NGHIỆP / ADMIN THỰC HIỆN THAO TÁC CỦA ỨNG VIÊN
   ========================================================================== */

function requireCandidateLogin(title, desc, resumeCallback, actionLabel = 'Tính năng này') {
  if (isLoggedCandidate()) {
    if (typeof resumeCallback === 'function') resumeCallback();
    return true;
  }

  if (isEmployerUser()) {
    showToast(
      `Chức năng "${actionLabel}" chỉ dành cho tài khoản Người lao động (tài khoản Doanh nghiệp không được phép thực hiện để đảm bảo minh bạch, chống cạnh tranh không lành mạnh).`,
      'warning'
    );
    return false;
  }

  if (isAdminUser()) {
    showToast(
      `Chức năng "${actionLabel}" chỉ dành cho tài khoản Người lao động. Quản trị viên vui lòng thao tác kiểm duyệt tại Trung tâm Quản trị.`,
      'warning'
    );
    return false;
  }

  pendingGuestAction = typeof resumeCallback === 'function' ? resumeCallback : null;
  const titleEl = document.getElementById('auth-req-modal-title');
  const descEl = document.getElementById('auth-req-modal-desc');
  if (titleEl) titleEl.textContent = title || 'Cần đăng nhập tài khoản Người lao động';
  if (descEl) {
    descEl.innerHTML =
      desc ||
      'Bạn đang xem trang ở chế độ <strong>Khách vãng lai</strong>. Vui lòng đăng nhập tài khoản Người lao động để sử dụng tính năng này.';
  }
  openModal('modal-auth-required');
  return false;
}

/* ==========================================================================
   THANH ĐIỀU HƯỚNG & SCROLL SPY CHUẨN XÁC
   ========================================================================== */

let lockedNavSection = null;
let lockedNavTimer = null;

function setActiveNavSection(activeId) {
  const desktopLinks = document.querySelectorAll('#desktop-nav-links a[data-section]');
  const mobileLinks = document.querySelectorAll('#mobile-nav-links a[data-section]');

  desktopLinks.forEach(a => {
    a.classList.toggle('active', a.getAttribute('data-section') === activeId);
  });
  mobileLinks.forEach(a => {
    a.classList.toggle('active', a.getAttribute('data-section') === activeId);
  });
}

function lockNavToSection(targetId, durationMs = 850) {
  if (!targetId) return;
  lockedNavSection = targetId;
  setActiveNavSection(targetId);
  if (lockedNavTimer) clearTimeout(lockedNavTimer);
  lockedNavTimer = setTimeout(() => {
    lockedNavSection = null;
  }, durationMs);
}

function initCandidateHeaderScrollSpy() {
  const sectionIds = ['jobs-section', 'cv-builder-section', 'salary-calc-section', 'commitment-section'];
  const allNavLinks = document.querySelectorAll('#desktop-nav-links a[data-section], #mobile-nav-links a[data-section]');

  allNavLinks.forEach(a => {
    a.addEventListener('click', () => {
      const target = a.getAttribute('data-section');
      if (target) {
        lockNavToSection(target, 900);
      }
    });
  });

  // Nếu người dùng tự lăn chuột hoặc vuốt tay thì mở khóa ngay để thanh cuộn bám theo vị trí thực tế
  const clearManualLock = () => {
    if (lockedNavSection) {
      lockedNavSection = null;
      if (lockedNavTimer) {
        clearTimeout(lockedNavTimer);
        lockedNavTimer = null;
      }
    }
  };
  window.addEventListener('wheel', clearManualLock, { passive: true });
  window.addEventListener('touchmove', clearManualLock, { passive: true });

  const updateActiveNavOnScroll = () => {
    if (lockedNavSection) {
      setActiveNavSection(lockedNavSection);
      return;
    }

    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800;
    const docHeight = document.documentElement.scrollHeight || 0;

    // Đường chuẩn kích hoạt mục đang xem nằm ở khoảng 32% chiều cao màn hình từ trên xuống
    const triggerLine = Math.max(170, Math.min(310, Math.round(viewportHeight * 0.32)));

    let activeId = 'jobs-section';
    for (const id of sectionIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= triggerLine) {
        activeId = id;
      }
    }

    // Khi người dùng cuộn sát đáy trang (còn dưới 12px) và mục Cam kết 3 KHÔNG đã hiển thị quá nửa màn hình
    const commitEl = document.getElementById('commitment-section');
    if (
      commitEl &&
      docHeight > viewportHeight &&
      scrollY + viewportHeight >= docHeight - 12 &&
      commitEl.getBoundingClientRect().top <= viewportHeight * 0.55
    ) {
      activeId = 'commitment-section';
    }

    setActiveNavSection(activeId);
  };

  window.addEventListener('scroll', updateActiveNavOnScroll, { passive: true });
  window.addEventListener('resize', updateActiveNavOnScroll, { passive: true });

  // Nếu mở trang kèm hash (#salary-calc-section, #cv-builder-section, #commitment-section)
  const initialHash = (window.location.hash || '').replace('#', '');
  if (sectionIds.includes(initialHash)) {
    lockNavToSection(initialHash, 900);
  } else {
    updateActiveNavOnScroll();
  }
}

/* ==========================================================================
   MENU NHỎ BÊN PHẢI SỔ XUỐNG (DÀNH CHO TÀI KHOẢN NGƯỜI LAO ĐỘNG)
   ========================================================================== */

function getMyCandidateInterviews() {
  if (!isLoggedCandidate()) return [];
  return (appState.interviews || []).filter(
    i => i.candidateUserId === appState.currentUser.id && !i.hiddenByCandidate
  );
}

function buildScheduleDropdownHtml(user) {
  const myInterviews = getMyCandidateInterviews();

  const itemsHtml =
    myInterviews.length === 0
      ? `<div style="padding:20px 14px; text-align:center; color:var(--ink-muted); font-size:13px;">
           Bạn chưa có lịch hẹn phỏng vấn nào.<br/>Hãy chọn một công việc phù hợp và bấm <strong>"Đặt lịch phỏng vấn"</strong>.
         </div>`
      : myInterviews
          .map(item => {
            let badgeHtml = '';
            let cardClass = '';
            let extraActionHtml = '';

            if (item.status === 'HIRED') {
              badgeHtml = `<span class="badge badge-verified">Đạt · Nhận việc</span>`;
              cardClass = 'status-confirmed';
            } else if (item.status === 'CONFIRMED') {
              badgeHtml = `<span class="badge badge-verified">Đã xác nhận</span>`;
              cardClass = 'status-confirmed';
            } else if (item.status === 'PENDING') {
              badgeHtml = `<span class="badge badge-pending">Chờ duyệt</span>`;
              cardClass = 'status-pending';
            } else if (item.status === 'RESCHEDULED') {
              badgeHtml = `<span class="badge badge-sky">Đổi giờ hẹn</span>`;
              cardClass = 'status-rescheduled';
              extraActionHtml = `
                <button type="button" class="btn btn-mint btn-sm" style="padding:4px 9px; font-size:11.5px;" onclick="candidateAcceptReschedule('${item.id}')">
                  Đồng ý giờ mới
                </button>
              `;
            } else if (item.status === 'CANCELLED') {
              badgeHtml = `<span class="badge badge-danger">Đã huỷ hẹn</span>`;
              cardClass = 'status-rejected';
            } else {
              badgeHtml = `<span class="badge badge-danger">Từ chối</span>`;
              cardClass = 'status-rejected';
            }

            const isCancelledOrRejected = item.status === 'CANCELLED' || item.status === 'REJECTED';
            const actionButtonsHtml = isCancelledOrRejected
              ? `
                <button type="button" class="btn btn-primary btn-sm" style="padding:4px 9px; font-size:11.5px;" onclick="closeScheduleDropdown(); openScheduleModal('${item.jobId}')">
                  Đặt lại lịch
                </button>
                <button type="button" class="btn btn-soft btn-sm" style="padding:4px 9px; font-size:11.5px;" onclick="closeScheduleDropdown(); openChatWithHRModal('${item.jobId}')">
                  ${isEmployerUser() ? 'Chat với Ứng viên' : 'Chat với HR'}
                </button>
                <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-size:11.5px; color:var(--crimson-alert); border-color:#fecdd3; background:#fff1f2;" onclick="removeCandidateInterview('${item.id}')" title="Xoá hẳn phiếu hẹn này khỏi danh sách">
                  Xoá khỏi danh sách
                </button>
              `
              : `
                ${extraActionHtml}
                <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-size:11.5px;" onclick="closeScheduleDropdown(); openScheduleModal('${item.jobId}')">
                  Đổi giờ hẹn
                </button>
                <button type="button" class="btn btn-soft btn-sm" style="padding:4px 9px; font-size:11.5px;" onclick="closeScheduleDropdown(); openChatWithHRModal('${item.jobId}')">
                  ${isEmployerUser() ? 'Chat với Ứng viên' : 'Chat với HR'}
                </button>
                ${
                  item.status !== 'HIRED'
                    ? `<button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-size:11.5px; color:var(--crimson-alert); border-color:#fecdd3; background:#fff1f2;" onclick="cancelCandidateInterview('${item.id}')" title="Huỷ lịch phỏng vấn này và báo cho HR">
                         Huỷ lịch
                       </button>`
                    : ''
                }
              `;

            return `
            <div class="dropdown-sched-item ${cardClass}">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                <div style="min-width:0; flex:1;">
                  <div style="font-size:13.5px; font-weight:700; color:var(--ink-navy); line-height:1.3;">${escapeHtml(item.jobTitle)}</div>
                  <div style="font-size:12px; color:var(--ink-muted); font-weight:600;">${escapeHtml(item.company)}</div>
                </div>
                ${badgeHtml}
              </div>

              <div style="font-size:12px; color:var(--ink-body); background:var(--sky-canvas); padding:6px 9px; border-radius:8px; border:1px solid var(--line-hairline);">
                <div><strong>Thời gian:</strong> ${escapeHtml(item.date)} · ${escapeHtml(item.slot)}</div>
                <div><strong>Hình thức:</strong> ${escapeHtml(item.mode)}</div>
              </div>

              <div style="font-size:12px; color:var(--ink-navy); background:var(--sky-wash); padding:6px 9px; border-radius:8px;">
                <strong>${item.status === 'CANCELLED' ? 'Trạng thái:' : 'HR nhắn:'}</strong> ${escapeHtml(item.employerNote)}
              </div>

              <div style="display:flex; justify-content:flex-end; align-items:center; gap:6px; margin-top:2px; flex-wrap:wrap;">
                ${actionButtonsHtml}
              </div>
            </div>
          `;
          })
          .join('');

  return `
    <div class="schedule-dropdown-wrap" id="schedule-dropdown-wrap">
      <button type="button" class="schedule-dropdown-btn" id="schedule-dropdown-btn" onclick="toggleScheduleDropdown(event)" title="Mở danh sách Phiếu hẹn phỏng vấn của bạn">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
        <span class="sched-btn-label">Lịch hẹn</span>
        <span class="schedule-count-pill" id="nav-schedule-count">${myInterviews.length}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      <div class="schedule-dropdown-panel" id="schedule-dropdown-panel">
        <div class="schedule-dropdown-header">
          <div>
            <div style="font-size:13.5px; font-weight:800; color:var(--ink-navy);">📅 Phiếu hẹn phỏng vấn của tôi</div>
            <div style="font-size:11.5px; color:var(--jade-trust); font-weight:600;">Ứng viên: ${escapeHtml(user.name)} &bull; SĐT: ${escapeHtml(user.phone || 'Chưa cập nhật')}</div>
          </div>
          <span class="badge badge-sky">${myInterviews.length} lịch</span>
        </div>
        <div class="schedule-dropdown-body" id="candidate-schedule-list">
          ${itemsHtml}
        </div>
        <div class="schedule-dropdown-footer">
          <button type="button" class="btn btn-outline btn-sm" style="padding:5px 10px; font-size:12px;" onclick="closeScheduleDropdown(); scrollToId('cv-builder-section')">
            Cập nhật CV đính kèm
          </button>
          <button type="button" class="btn btn-soft btn-sm" style="padding:5px 10px; font-size:12px;" onclick="closeScheduleDropdown(); scrollToId('jobs-section')">
            + Đặt thêm lịch phỏng vấn
          </button>
        </div>
      </div>
    </div>
  `;
}

function buildCandidateAccountDropdownHtml(user) {
  const avatarText = typeof getCandidateAvatarBadge === 'function' ? getCandidateAvatarBadge(user.name) : 'AN';
  const savedCount = getActiveSavedJobIds().length;

  return `
    <div class="cand-account-wrap" id="cand-account-wrap">
      <button type="button" class="cand-account-btn" id="cand-account-dropdown-btn" onclick="toggleCandidateAccountDropdown(event)" title="Menu Tài khoản cá nhân: ${escapeHtml(user.name)}">
        <span class="cand-avatar-circle">${escapeHtml(avatarText)}</span>
        <span class="cand-account-name">${escapeHtml(user.name)}</span>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      <div class="cand-account-dropdown-panel" id="cand-account-dropdown-panel">
        <div class="cand-acct-panel-head">
          <div class="cand-avatar-circle lg">${escapeHtml(avatarText)}</div>
          <div style="min-width:0; flex:1;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <div style="font-size:14px; font-weight:800; color:var(--ink-navy); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(user.name)}</div>
              <span class="badge badge-verified" style="font-size:10.5px; padding:2px 8px;">Người lao động</span>
            </div>
            <div style="font-size:11.5px; color:var(--ink-body); margin-top:2px;">SĐT: <strong>${escapeHtml(user.phone || 'Chưa cập nhật')}</strong></div>
            <div style="font-size:11px; color:var(--jade-trust); font-weight:600; margin-top:1px;">📍 ${escapeHtml(user.location || 'Hà Nội / KCN Bắc Thăng Long')}</div>
          </div>
        </div>

        <div class="cand-acct-menu-body">
          <button type="button" class="cand-acct-menu-item" onclick="closeCandidateAccountDropdown(); openCandidateAccountModal()">
            <span class="cand-acct-item-left">
              <span class="cand-acct-item-icon">👤</span>
              <span>Thông tin tài khoản cá nhân</span>
            </span>
            <span style="font-size:11px; color:var(--ink-muted);">Cài đặt →</span>
          </button>

          <button type="button" class="cand-acct-menu-item" onclick="closeCandidateAccountDropdown(); scrollToId('cv-builder-section')">
            <span class="cand-acct-item-left">
              <span class="cand-acct-item-icon">📄</span>
              <span>Hồ sơ CV 1-Chạm của tôi</span>
            </span>
            <span class="badge badge-sky" style="font-size:10.5px; padding:2px 8px;">Đồng bộ</span>
          </button>

          <button type="button" class="cand-acct-menu-item" onclick="closeCandidateAccountDropdown(); jumpToSavedJobsFromMenu()">
            <span class="cand-acct-item-left">
              <span class="cand-acct-item-icon">❤️</span>
              <span>Việc làm đã lưu (${savedCount})</span>
            </span>
            <span class="schedule-count-pill" style="background:var(--cerulean-primary);">${savedCount}</span>
          </button>

          <div style="height:1px; background:var(--line-hairline); margin:3px 0;"></div>

          <button type="button" class="cand-acct-menu-item danger" onclick="logoutCurrentUser(false)">
            <span class="cand-acct-item-left">
              <span class="cand-acct-item-icon" style="background:#ffe4e6; color:var(--crimson-alert);">🚪</span>
              <span>Đăng xuất</span>
            </span>
            <span style="font-size:11px; font-weight:700;">Thoát</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function toggleScheduleDropdown(e) {
  if (e) e.stopPropagation();
  document.querySelectorAll('.notif-dropdown-panel.open').forEach(p => p.classList.remove('open'));
  closeCandidateAccountDropdown();
  if (typeof closePortalAccountDropdown === 'function') closePortalAccountDropdown();
  const panel = document.getElementById('schedule-dropdown-panel');
  const btn = document.getElementById('schedule-dropdown-btn');
  if (!panel) return;
  const isOpen = panel.classList.toggle('open');
  if (btn) btn.classList.toggle('active', isOpen);
}

function openScheduleDropdown() {
  closeCandidateAccountDropdown();
  if (typeof closePortalAccountDropdown === 'function') closePortalAccountDropdown();
  const panel = document.getElementById('schedule-dropdown-panel');
  const btn = document.getElementById('schedule-dropdown-btn');
  if (panel) panel.classList.add('open');
  if (btn) btn.classList.add('active');
}

function closeScheduleDropdown() {
  const panel = document.getElementById('schedule-dropdown-panel');
  const btn = document.getElementById('schedule-dropdown-btn');
  if (panel) panel.classList.remove('open');
  if (btn) btn.classList.remove('active');
}

function toggleCandidateAccountDropdown(e) {
  if (e) e.stopPropagation();
  document.querySelectorAll('.notif-dropdown-panel.open').forEach(p => p.classList.remove('open'));
  closeScheduleDropdown();
  const panel = document.getElementById('cand-account-dropdown-panel');
  const btn = document.getElementById('cand-account-dropdown-btn');
  if (!panel) return;
  const isOpen = panel.classList.toggle('open');
  if (btn) btn.classList.toggle('active', isOpen);
}

function closeCandidateAccountDropdown() {
  const panel = document.getElementById('cand-account-dropdown-panel');
  const btn = document.getElementById('cand-account-dropdown-btn');
  if (panel) panel.classList.remove('open');
  if (btn) btn.classList.remove('active');
}

function switchCandidateAccountDirect(userId) {
  const targetUser = (appState.users || []).find(u => u.id === userId && u.role === 'candidate');
  if (!targetUser) return;
  if (targetUser.status === 'LOCKED') {
    showToast('Tài khoản này đang bị khóa.', 'warning');
    return;
  }
  appState.currentUser = targetUser;
  saveAppState();
  closeCandidateAccountDropdown();
  renderHeaderAuthArea();
  syncCVFormFromUser();
  renderCandidateJobs();
  showToast(`Đã chuyển sang tài khoản Người lao động: ${targetUser.name}`, 'success');
}

function jumpToSavedJobsFromMenu() {
  const savedChip = document.querySelector('#perk-filter-pills .perk-filter-chip[onclick*="SAVED"]');
  selectPerkFilter('SAVED', savedChip);
  scrollToId('jobs-section');
}

function openCandidateAccountModal() {
  if (!isLoggedCandidate()) return;
  const user = appState.currentUser;
  const avatarText = typeof getCandidateAvatarBadge === 'function' ? getCandidateAvatarBadge(user.name) : 'AN';

  const avatarEl = document.getElementById('acct-modal-avatar');
  const dispNameEl = document.getElementById('acct-modal-display-name');
  const dispIdEl = document.getElementById('acct-modal-display-id');
  if (avatarEl) avatarEl.textContent = avatarText;
  if (dispNameEl) dispNameEl.textContent = user.name;
  if (dispIdEl) dispIdEl.textContent = `Mã tài khoản: ${user.id} • Đã xác thực Người lao động`;

  document.getElementById('acct-edit-name').value = user.name || '';
  document.getElementById('acct-edit-phone').value = user.phone || '';
  document.getElementById('acct-edit-email').value = user.email || '';
  const locSelect = document.getElementById('acct-edit-location');
  if (locSelect && user.location) {
    locSelect.value = user.location;
  }
  document.getElementById('acct-edit-password').value = '';
  renderPasswordRulesChecklist('acct-edit-password', 'acct-cand-pw-checklist');

  openModal('modal-candidate-account');
}

function saveCandidateAccountProfile(e) {
  e.preventDefault();
  if (!isLoggedCandidate()) return;
  clearFormValidationErrors('modal-candidate-account');

  const newName = document.getElementById('acct-edit-name').value.trim();
  const newPhone = document.getElementById('acct-edit-phone').value.trim();
  const newEmail = document.getElementById('acct-edit-email').value.trim();
  const newLocation = document.getElementById('acct-edit-location').value;
  const rawPass = document.getElementById('acct-edit-password').value;

  const errors = [];
  if (!newName) {
    const msg = 'Vui lòng nhập Họ và tên người lao động (không được để trống).';
    setFieldValidationError('acct-edit-name', msg);
    errors.push(msg);
  } else if (newName.length < 3) {
    const msg = 'Họ và tên phải có ít nhất 3 ký tự.';
    setFieldValidationError('acct-edit-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(newPhone, 'Số điện thoại đăng nhập');
  if (!phoneCheck.valid) {
    setFieldValidationError('acct-edit-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  if (newEmail) {
    const emailCheck = validateEmailVN(newEmail, 'Địa chỉ Email');
    if (!emailCheck.valid) {
      setFieldValidationError('acct-edit-email', emailCheck.message);
      errors.push(emailCheck.message);
    }
  }

  if (rawPass.length > 0) {
    const pwCheck = validatePasswordStrict(rawPass, 'Mật khẩu mới');
    if (!pwCheck.valid) {
      setFieldValidationError('acct-edit-password', pwCheck.message);
      errors.push(pwCheck.message);
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-candidate-account', errors);
    return;
  }

  appState.currentUser.name = newName;
  appState.currentUser.phone = newPhone;
  appState.currentUser.email = newEmail;
  appState.currentUser.location = newLocation;
  if (rawPass.length > 0) {
    setUserPasswordHash(appState.currentUser, rawPass);
  }

  if (appState.currentUser.cvProfile) {
    appState.currentUser.cvProfile.name = newName;
    appState.currentUser.cvProfile.phone = newPhone;
    appState.currentUser.cvProfile.location = newLocation;
  }

  syncCurrentUserToUsersList();
  saveAppState();
  closeModal('modal-candidate-account');

  renderHeaderAuthArea();
  syncCVFormFromUser();
  renderCandidateJobs();
  showToast('Đã cập nhật thông tin tài khoản cá nhân thành công!', 'success');
}

document.addEventListener('click', e => {
  if (!e.target.closest('.schedule-dropdown-wrap')) {
    closeScheduleDropdown();
  }
  if (!e.target.closest('.cand-account-wrap')) {
    closeCandidateAccountDropdown();
  }
});

function renderHeaderAuthArea() {
  syncBannerReportButtonByRole();
  const authArea = document.getElementById('header-auth-area');
  if (!authArea) return;

  const user = appState.currentUser;

  if (!user) {
    // Chế độ Khách vãng lai (chưa đăng nhập): Chỉ hiển thị gọn nút Đăng nhập & Đăng ký ở góc phải
    authArea.innerHTML = `
      <a href="./dang-nhap/index.html" class="btn btn-outline btn-sm">Đăng nhập</a>
      <a href="./dang-nhap/index.html?tab=register" class="btn btn-primary btn-sm">Đăng ký</a>
    `;
    return;
  }

  if (user.role === 'candidate') {
    // Phương án 1: [ 🔔 Chuông ] + [ 📅 Lịch hẹn (3) ] + [ (AN) Nguyễn Văn An ▾ ]
    authArea.innerHTML = `
      ${getNotificationBellHtml('candidate')}
      ${buildScheduleDropdownHtml(user)}
      ${buildCandidateAccountDropdownHtml(user)}
    `;
    return;
  }

  if (user.role === 'employer' || user.role === 'admin') {
    authArea.innerHTML = `
      ${getNotificationBellHtml(user.role)}
      ${buildRoleAccountDropdownHtml(user, false)}
    `;
    return;
  }
}

function renderCandidateSchedules() {
  renderHeaderAuthArea();
}

function getActiveCVProfile() {
  if (isLoggedCandidate()) {
    if (!appState.currentUser.cvProfile) {
      appState.currentUser.cvProfile = {
        name: appState.currentUser.name || '',
        phone: appState.currentUser.phone || '',
        title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
        location: appState.currentUser.location || 'Hà Nội / KCN Bắc Thăng Long',
        exp: '- Kinh nghiệm làm việc thực tế tại doanh nghiệp và khu công nghiệp.\n- Tác phong chuyên nghiệp, tuân thủ quy định.',
        skills: 'Giao tiếp tốt, Quản lý công việc, Làm việc nhóm',
        edu: 'Tốt nghiệp THPT / Cao đẳng'
      };
    }
    return appState.currentUser.cvProfile;
  }
  return (
    appState.guestCVProfile || {
      name: '',
      phone: '',
      title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
      location: 'Hà Nội / KCN Bắc Thăng Long',
      exp: '- Chăm chỉ, sức khỏe tốt, sẵn sàng tiếp thu công việc mới tại nhà máy.\n- Luôn đi làm đúng giờ, tuân thủ quy định an toàn lao động 5S.',
      skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Làm việc nhóm, An toàn lao động 5S',
      edu: 'Tốt nghiệp THPT / Trung cấp Nghề'
    }
  );
}

function scrollToId(id) {
  const validSections = ['jobs-section', 'cv-builder-section', 'salary-calc-section', 'commitment-section'];
  if (validSections.includes(id)) {
    lockNavToSection(id, 900);
  }
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function handleSearchKeywordKeydown(e) {
  if (e && e.key === 'Enter') {
    e.preventDefault();
    renderCandidateJobs();
    scrollToId('jobs-section');
  }
}

function selectCategory(cat, btnEl) {
  selectedCategory = cat;
  document.querySelectorAll('#category-pills .category-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderCandidateJobs();
}

function selectPerkFilter(perk, btnEl) {
  if (perk === 'SAVED' && !isLoggedCandidate()) {
    requireCandidateLogin(
      'Đăng nhập để xem Việc làm đã lưu',
      'Danh sách việc làm yêu thích được lưu riêng cho từng tài khoản <strong>Người lao động</strong>. Vui lòng đăng nhập để xem và quản lý việc làm đã lưu của bạn.',
      () => selectPerkFilter('SAVED', btnEl),
      'Xem việc làm đã lưu'
    );
    return;
  }

  selectedPerkFilter = perk;
  document.querySelectorAll('#perk-filter-pills .perk-filter-chip').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderCandidateJobs();
}

function toggleSaveJob(jobId) {
  if (!isLoggedCandidate()) {
    requireCandidateLogin(
      'Đăng nhập để Lưu việc làm yêu thích',
      'Vui lòng đăng nhập tài khoản <strong>Người lao động</strong> để lưu công việc này vào danh sách việc làm cá nhân của bạn.',
      () => toggleSaveJob(jobId),
      'Lưu việc làm yêu thích'
    );
    return;
  }

  const savedIds = getActiveSavedJobIds();
  const idx = savedIds.indexOf(jobId);
  if (idx === -1) {
    savedIds.push(jobId);
    showToast('Đã lưu việc làm vào danh sách yêu thích của bạn.', 'success');
  } else {
    savedIds.splice(idx, 1);
    showToast('Đã bỏ lưu việc làm.', 'warning');
  }
  syncCurrentUserToUsersList();
  saveAppState();
  renderHeaderAuthArea();
  renderCandidateJobs();
}

function renderCandidateJobs() {
  const keyword = (document.getElementById('search-keyword')?.value || '').trim().toLowerCase();
  const location = document.getElementById('search-location')?.value || 'ALL';
  const minSalary = parseFloat(document.getElementById('search-salary')?.value || '0');
  const savedIds = getActiveSavedJobIds();
  const myInterviews = getMyCandidateInterviews();

  const savedCounterEl = document.getElementById('saved-jobs-count');
  if (savedCounterEl) savedCounterEl.textContent = savedIds.length;

  const approvedJobs = appState.jobs.filter(j => j.status === 'APPROVED');

  const filtered = approvedJobs.filter(job => {
    const matchKw =
      !keyword ||
      job.title.toLowerCase().includes(keyword) ||
      job.company.toLowerCase().includes(keyword) ||
      job.location.toLowerCase().includes(keyword);
    const matchLoc = location === 'ALL' || job.location === location;
    const matchSal = job.salaryMax >= minSalary;
    const matchCat = selectedCategory === 'ALL' || job.category === selectedCategory;

    let matchPerk = true;
    if (selectedPerkFilter === 'SAVED') {
      matchPerk = savedIds.includes(job.id);
    } else if (selectedPerkFilter !== 'ALL') {
      const perksJoined = (job.perks || []).join(' ').toLowerCase();
      matchPerk = perksJoined.includes(selectedPerkFilter.toLowerCase());
    }

    return matchKw && matchLoc && matchSal && matchCat && matchPerk;
  });

  document.getElementById('job-result-counter').textContent = `${filtered.length} vị trí đã xác thực MST`;

  const grid = document.getElementById('candidate-jobs-grid');
  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column:1/-1; background:#fff; padding:32px; border-radius:16px; text-align:center; border:1px solid var(--line-sky);">
        <p style="font-size:16px; font-weight:700; color:var(--ink-navy);">Chưa có vị trí nào khớp với điều kiện lọc</p>
        <p style="font-size:13.5px; color:var(--ink-muted); margin:6px 0 14px;">Bạn có thể mở rộng khu vực hoặc đặt lại bộ lọc để xem toàn bộ việc làm.</p>
        <button type="button" class="btn btn-soft btn-sm" onclick="resetFilters()">Xem toàn bộ việc làm</button>
      </div>
    `;
    return;
  }

  const activeCV = getActiveCVProfile();

  grid.innerHTML = filtered
    .map(job => {
      const svgIcon = COMPANY_SVGS[job.iconType] || COMPANY_SVGS.chip;
      const perksHtml = (job.perks || [])
        .map(p => `<span class="job-perk-badge">${escapeHtml(p)}</span>`)
        .join('');
      const matchScore = calculateJobMatchScore(job, activeCV);
      const isSaved = savedIds.includes(job.id);
      const revStats = getCompanyRatingStats(job.company);
      const ratingBadgeLabel =
        revStats.count > 0
          ? `★ ${revStats.avgText} (${revStats.count} đánh giá)`
          : '★ Mới · Đánh giá công ty';
      const existingInt = myInterviews.find(
        i => i.jobId === job.id && i.status !== 'CANCELLED' && i.status !== 'REJECTED'
      );

      let saveBtnHtml = '';
      if (!isEmployerUser() && !isAdminUser()) {
        saveBtnHtml = `
          <button type="button" class="btn-save-job ${isSaved ? 'saved' : ''}" onclick="toggleSaveJob('${job.id}')" title="Lưu việc làm">
            ${isSaved ? '♥ Đã lưu' : '♡ Lưu'}
          </button>
        `;
      }

      let leftFooterExtraHtml = '';
      let scheduleBtnHtml = '';

      if (isEmployerUser()) {
        const ownJob = isOwnEmployerJob(job);
        if (ownJob) {
          leftFooterExtraHtml = `
            <button type="button" class="btn btn-soft btn-sm" onclick="openChatWithHRModal('${job.id}')">
              Chat với Ứng viên
            </button>
          `;
          scheduleBtnHtml = `
            <a href="./nha-tuyen-dung/index.html" class="btn btn-outline btn-sm">
              Quản lý tin (HR)
            </a>
          `;
        } else {
          scheduleBtnHtml = `
            <span class="badge badge-sky" style="font-size:11.5px; padding:5px 10px;" title="Tài khoản Doanh nghiệp chỉ xem thông tin niêm yết của đơn vị khác">
              Chế độ xem Doanh nghiệp
            </span>
          `;
        }
      } else if (isAdminUser()) {
        leftFooterExtraHtml = `
          <a href="./quan-tri-vien/index.html?tab=jobs" class="btn-report-flag" style="color:var(--cerulean-deep); text-decoration:none;">
            🛡️ Kiểm duyệt
          </a>
        `;
        scheduleBtnHtml = `
          <a href="./quan-tri-vien/index.html?tab=jobs" class="btn btn-soft btn-sm">
            Quản lý ở Admin
          </a>
        `;
      } else {
        leftFooterExtraHtml = `
          <button type="button" class="btn btn-soft btn-sm" onclick="openChatWithHRModal('${job.id}')">
            Chat HR
          </button>
          <button type="button" class="btn-report-flag" onclick="openReportModal('${job.id}')">
            Báo cáo
          </button>
        `;
        scheduleBtnHtml = existingInt
          ? `<button type="button" class="btn btn-mint btn-sm" onclick="openScheduleDropdown(); window.scrollTo({top:0, behavior:'smooth'})" title="Bạn đã đặt lịch phỏng vấn cho vị trí này">
               ✓ Đã đặt lịch (Xem lịch)
             </button>`
          : `<button type="button" class="btn btn-primary btn-sm" onclick="openScheduleModal('${job.id}')">
               Đặt lịch phỏng vấn
             </button>`;
      }

      return `
      <article class="job-card">
        <div>
          <div class="job-ticket-header">
            <div class="job-company-line">
              <span>${escapeHtml(job.company)}</span>
              <span class="badge badge-verified">MST ${escapeHtml(job.mst)}</span>
              <span class="job-match-pill">Phù hợp ${matchScore}% CV</span>
            </div>
            <span class="job-salary-highlight">${job.salaryMin} – ${job.salaryMax} triệu/tháng</span>
          </div>

          <div class="job-ticket-body">
            <div class="job-card-top">
              <div class="company-vector-logo">${svgIcon}</div>
              <div style="min-width:0; flex:1;">
                <h3 class="job-title" style="cursor:pointer;" onclick="openJobDetailModal('${job.id}')">${escapeHtml(job.title)}</h3>
                <div class="job-meta-list" style="margin-top:8px; margin-bottom:0;">
                  <span class="job-meta-tag">Khu vực: ${escapeHtml(job.location)}</span>
                  <span class="job-meta-tag">Ngành: ${escapeHtml(job.category)}</span>
                  <button type="button" class="job-meta-tag job-rating-btn" onclick="openJobDetailModal('${job.id}', true)" title="Bấm để xem hoặc gửi đánh giá thực tế về doanh nghiệp">
                    ${ratingBadgeLabel}
                  </button>
                </div>
              </div>
              ${saveBtnHtml}
            </div>

            <p style="font-size:13.5px; color:var(--ink-body); margin-bottom:12px;">
              ${escapeHtml(job.desc)}
            </p>

            <div class="job-perks-list">${perksHtml}</div>
          </div>
        </div>

        <div class="job-card-footer">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="openJobDetailModal('${job.id}')">
              Chi tiết
            </button>
            ${leftFooterExtraHtml}
          </div>
          ${scheduleBtnHtml}
        </div>
      </article>
    `;
    })
    .join('');
}

function resetFilters() {
  document.getElementById('search-keyword').value = '';
  document.getElementById('search-location').value = 'ALL';
  document.getElementById('search-salary').value = '0';
  selectedPerkFilter = 'ALL';
  document.querySelectorAll('#perk-filter-pills .perk-filter-chip').forEach((b, i) => b.classList.toggle('active', i === 0));
  selectCategory('ALL', document.querySelector('#category-pills .category-pill'));
}

/* ==========================================================================
   MODAL XEM CHI TIẾT VIỆC LÀM & ĐÁNH GIÁ THỰC TẾ DOANH NGHIỆP
   ========================================================================== */

function getCompanyRatingStats(companyName) {
  const reviews = (appState.companyReviews || []).filter(r => r.company === companyName);
  if (reviews.length === 0) {
    return { count: 0, avg: 0, avgText: '0.0' };
  }
  const total = reviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0);
  const avg = total / reviews.length;
  return {
    count: reviews.length,
    avg,
    avgText: avg.toFixed(1)
  };
}

function openJobDetailModal(jobId, focusReviews = false) {
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  const matchScore = calculateJobMatchScore(job, getActiveCVProfile());
  const reviews = (appState.companyReviews || []).filter(r => r.company === job.company);
  const revStats = getCompanyRatingStats(job.company);
  const myExistingRev = isLoggedCandidate()
    ? reviews.find(
        r =>
          r.authorUserId === appState.currentUser.id ||
          String(r.author || '').startsWith(`${appState.currentUser.name} (`)
      )
    : null;
  const defaultRatingVal = myExistingRev ? Number(myExistingRev.rating) || 5 : 5;
  const defaultCommentVal = myExistingRev ? myExistingRev.comment || '' : '';

  const reviewsHtml =
    reviews.length === 0
      ? `<div style="font-size:13px; color:var(--ink-muted);">Chưa có đánh giá nào cho doanh nghiệp này. Hãy là người đầu tiên chia sẻ trải nghiệm thực tế!</div>`
      : reviews
          .map(
            r => `
          <div style="background:var(--surface-white); border:1px solid var(--line-sky); border-radius:10px; padding:10px 12px; margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; font-size:12.5px;">
              <strong style="color:var(--ink-navy);">${escapeHtml(r.author)}</strong>
              <span style="color:#d97706; font-weight:700;">${'★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}${'☆'.repeat(5 - Math.max(1, Math.min(5, Number(r.rating) || 5)))} (${escapeHtml(r.date)})</span>
            </div>
            <div style="font-size:13px; color:var(--ink-body); margin-top:4px;">${escapeHtml(r.comment)}</div>
          </div>
        `
          )
          .join('');

  document.getElementById('detail-modal-title').textContent = job.title;
  document.getElementById('detail-modal-body').innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; padding-bottom:14px; border-bottom:1px solid var(--line-hairline); margin-bottom:14px;">
      <div>
        <div style="font-size:15.5px; font-weight:700; color:var(--ink-navy);">${escapeHtml(job.company)}</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
          <span class="badge badge-verified">Đã xác thực MST ${escapeHtml(job.mst)}</span>
          <span class="job-match-pill">Độ khớp hồ sơ CV: ${matchScore}%</span>
        </div>
      </div>
      <div class="job-salary-highlight" style="font-size:16px;">${job.salaryMin} – ${job.salaryMax} triệu/tháng</div>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; background:var(--sky-canvas); padding:12px 14px; border-radius:12px; border:1px solid var(--line-sky); margin-bottom:14px; font-size:13px;">
      <div><strong>Khu vực:</strong> ${escapeHtml(job.location)}</div>
      <div><strong>Ca làm việc:</strong> ${escapeHtml(job.shiftType || 'Giờ hành chính / Ca xoay')}</div>
      <div style="grid-column:1/-1;"><strong>Xe đưa đón & KTX:</strong> ${escapeHtml(job.shuttleRoute || 'Hỗ trợ phụ cấp đi lại & nhà trọ')}</div>
    </div>

    <div style="margin-bottom:14px;">
      <div style="font-weight:700; font-size:14px; color:var(--ink-navy); margin-bottom:4px;">Mô tả công việc</div>
      <p style="font-size:13.5px; color:var(--ink-body);">${escapeHtml(job.desc)}</p>
    </div>

    <div style="margin-bottom:14px;">
      <div style="font-weight:700; font-size:14px; color:var(--ink-navy); margin-bottom:4px;">Yêu cầu ứng viên</div>
      <p style="font-size:13.5px; color:var(--ink-body);">${escapeHtml(job.requirements || 'Chăm chỉ, sức khỏe tốt, có CCCD gốc nhận việc ngay.')}</p>
    </div>

    <div style="margin-bottom:16px;">
      <div style="font-weight:700; font-size:14px; color:var(--ink-navy); margin-bottom:6px;">Quyền lợi & Phụ cấp niêm yết</div>
      <div class="job-perks-list">
        ${(job.perks || []).map(p => `<span class="job-perk-badge">${escapeHtml(p)}</span>`).join('')}
      </div>
    </div>

    <div id="detail-reviews-box" style="background:var(--sky-canvas); border:1px solid var(--line-sky); border-radius:12px; padding:14px; transition:box-shadow 0.25s ease, border-color 0.25s ease;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <div style="font-weight:700; font-size:14px; color:var(--ink-navy);">
          Đánh giá thực tế từ người lao động (${reviews.length})
        </div>
        ${
          revStats.count > 0
            ? `<span style="font-size:12.5px; font-weight:800; color:#b45309; background:#fffbeb; border:1px solid #fde68a; padding:2px 9px; border-radius:99px;">★ Trung bình ${revStats.avgText}/5.0</span>`
            : ''
        }
      </div>
      ${reviewsHtml}

      ${
        isEmployerUser()
          ? `<div style="margin-top:10px; padding:9px 12px; border-radius:10px; background:#fffbeb; border:1px solid #fde68a; font-size:12.5px; color:#92400e;">
               🔒 Chỉ tài khoản <strong>Người lao động</strong> mới được gửi đánh giá doanh nghiệp (ngăn chặn đánh giá ảo giữa các đơn vị tuyển dụng).
             </div>`
          : isAdminUser()
          ? `<div style="margin-top:10px; padding:9px 12px; border-radius:10px; background:var(--sky-wash); border:1px solid var(--line-sky); font-size:12.5px; color:var(--ink-navy);">
               🛡️ Quản trị viên có thể kiểm duyệt hoặc gỡ đánh giá tại <a href="./quan-tri-vien/index.html?tab=reviews" style="color:var(--cerulean-primary); font-weight:700;">Trung tâm Quản trị</a>.
             </div>`
          : `<form id="company-review-form" novalidate onsubmit="submitCompanyReview(event, '${job.id}')" style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap; align-items:flex-start;">
               <select id="new-review-rating" class="form-control" style="width:auto; min-width:142px; flex:0 0 auto;" aria-label="Chọn số sao đánh giá">
                 <option value="5" ${defaultRatingVal === 5 ? 'selected' : ''}>★★★★★ (5 sao - Rất tốt)</option>
                 <option value="4" ${defaultRatingVal === 4 ? 'selected' : ''}>★★★★☆ (4 sao - Hài lòng)</option>
                 <option value="3" ${defaultRatingVal === 3 ? 'selected' : ''}>★★★☆☆ (3 sao - Bình thường)</option>
                 <option value="2" ${defaultRatingVal === 2 ? 'selected' : ''}>★★☆☆☆ (2 sao - Chưa tốt)</option>
                 <option value="1" ${defaultRatingVal === 1 ? 'selected' : ''}>★☆☆☆☆ (1 sao - Cảnh báo)</option>
               </select>
               <input type="text" id="new-review-text" class="form-control" style="flex:1 1 200px; min-width:0;" value="${escapeHtml(defaultCommentVal)}" placeholder="Chia sẻ trải nghiệm thực tế của bạn (tối thiểu 8 ký tự)..." maxlength="400" />
               <button type="submit" class="btn btn-soft btn-sm" style="flex-shrink:0;">${myExistingRev ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</button>
             </form>`
      }
    </div>
  `;

  if (isEmployerUser()) {
    const ownJob = isOwnEmployerJob(job);
    document.getElementById('detail-modal-footer').innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" onclick="openJobSalaryCalc('${job.id}')">Tính lương thực nhận</button>
      ${
        ownJob
          ? `<button type="button" class="btn btn-soft btn-sm" onclick="closeModal('modal-job-detail'); openChatWithHRModal('${job.id}')">Chat với Ứng viên</button>
             <a href="./nha-tuyen-dung/index.html" class="btn btn-primary btn-sm">Quản lý ở Bàn HR</a>`
          : `<button type="button" class="btn btn-outline btn-sm" onclick="closeModal('modal-job-detail')">Đóng</button>`
      }
    `;
  } else if (isAdminUser()) {
    document.getElementById('detail-modal-footer').innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" onclick="openJobSalaryCalc('${job.id}')">Tính lương thực nhận</button>
      <a href="./quan-tri-vien/index.html?tab=jobs" class="btn btn-primary btn-sm">🛡️ Kiểm duyệt tin ở Admin</a>
    `;
  } else {
    document.getElementById('detail-modal-footer').innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" onclick="openJobSalaryCalc('${job.id}')">Tính lương thực nhận</button>
      <button type="button" class="btn btn-soft btn-sm" onclick="closeModal('modal-job-detail'); openChatWithHRModal('${job.id}')">Nhắn tin HR</button>
      <button type="button" class="btn btn-primary btn-sm" onclick="closeModal('modal-job-detail'); openScheduleModal('${job.id}')">Đặt lịch phỏng vấn ngay</button>
    `;
  }

  openModal('modal-job-detail');

  if (focusReviews) {
    setTimeout(() => {
      const revBox = document.getElementById('detail-reviews-box');
      if (revBox) {
        revBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        revBox.style.borderColor = '#f59e0b';
        revBox.style.boxShadow = '0 0 0 3px rgba(245, 158, 11, 0.18)';
      }
    }, 80);
  }
}

function submitCompanyReview(e, jobId) {
  e.preventDefault();
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  if (!isLoggedCandidate()) {
    closeModal('modal-job-detail');
    requireCandidateLogin(
      'Đăng nhập để gửi Đánh giá doanh nghiệp',
      'Để đảm bảo mọi đánh giá trên ViecLamViet đều minh bạch từ người lao động thực tế, vui lòng đăng nhập tài khoản trước khi gửi nhận xét.',
      () => openJobDetailModal(jobId, true),
      'Gửi đánh giá doanh nghiệp'
    );
    return;
  }

  clearFormValidationErrors('company-review-form');
  const textEl = document.getElementById('new-review-text');
  const text = (textEl?.value || '').trim();
  const ratingRaw = parseInt(document.getElementById('new-review-rating')?.value || '5', 10);
  const rating = Number.isFinite(ratingRaw) ? Math.min(5, Math.max(1, ratingRaw)) : 5;

  if (!text || text.length < 8) {
    const msg = 'Vui lòng nhập nhận xét thực tế tối thiểu 8 ký tự để giúp người lao động khác tham khảo.';
    setFieldValidationError('new-review-text', msg);
    showToast(msg, 'warning');
    return;
  }

  const user = appState.currentUser;
  if (!appState.companyReviews) appState.companyReviews = [];

  const existingRev = appState.companyReviews.find(
    r =>
      r.company === job.company &&
      (r.authorUserId === user.id || String(r.author || '').startsWith(`${user.name} (`))
  );

  if (existingRev) {
    existingRev.authorUserId = user.id;
    existingRev.author = `${user.name} (Người lao động xác thực)`;
    existingRev.rating = rating;
    existingRev.comment = text;
    existingRev.date = 'Vừa cập nhật';
  } else {
    appState.companyReviews.unshift({
      id: 'REV-' + Math.floor(100 + Math.random() * 900),
      company: job.company,
      authorUserId: user.id,
      author: `${user.name} (Người lao động xác thực)`,
      rating,
      comment: text,
      date: 'Hôm nay'
    });
  }

  const updatedStats = getCompanyRatingStats(job.company);
  job.reviewCount = updatedStats.count;
  job.rating = Number(updatedStats.avgText);

  pushNotification(
    'admin',
    rating <= 2
      ? `⚠️ Đánh giá cảnh báo (${rating}★) về ${job.company}`
      : `Đánh giá doanh nghiệp mới (${rating}★): ${job.company}`,
    `${user.name}: "${text.slice(0, 90)}"`
  );

  saveAppState();
  openJobDetailModal(jobId, true);
  renderCandidateJobs();
  showToast(
    existingRev
      ? `Đã cập nhật đánh giá (${rating}★) của bạn về ${job.company}!`
      : `Cảm ơn bạn đã gửi đánh giá thực tế (${rating}★) về ${job.company}!`,
    'success'
  );
}

/* ==========================================================================
   KHUNG CHAT NỔI GÓC DƯỚI BÊN PHẢI MÀN HÌNH (FLOATING HR MESSENGER WIDGET)
   - Màn hình 1: Danh sách các cuộc hội thoại thực tế + Ô tìm kiếm nhanh
   - Màn hình 2: Bấm vào 1 cuộc hội thoại sẽ trượt sang giao diện trò chuyện 2 chiều
                 (Có thanh ngữ cảnh lương + Nút Gửi CV 1-Chạm + Nút Đặt lịch PV)
   ========================================================================== */

function getCompanyShortAvatar(companyName) {
  const words = String(companyName || 'HR')
    .replace(/Công ty|TNHH|Cổ phần|Tập đoàn|Trung tâm/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return 'HR';
}

function getCandidateChatThreads() {
  if (!isLoggedChatUser()) return { activeThreads: [], totalUnreadMessages: 0 };
  const userId = appState.currentUser.id;
  const approvedJobs = (appState.jobs || []).filter(j => j.status === 'APPROVED');

  // NẾU ĐANG ĐĂNG NHẬP BẰNG TÀI KHOẢN HR (DOANH NGHIỆP): HIỂN THỊ DANH SÁCH ỨNG VIÊN CHAT VỚI DOANH NGHIỆP
  if (isEmployerUser()) {
    const companyName = appState.currentUser.companyName || 'Công ty TNHH Điện tử VinaTech';
    const myJobs = (appState.jobs || []).filter(
      j => j.company === companyName || j.employerUserId === userId
    );
    const myJobIds = new Set(myJobs.map(j => j.id));

    const threadMap = new Map();

    // 1. Lấy các ứng viên đã đặt lịch phỏng vấn
    (appState.interviews || [])
      .filter(i => i.company === companyName || i.employerUserId === userId || myJobIds.has(i.jobId))
      .forEach(intItem => {
        const candId = intItem.candidateUserId || 'USR-CAND-1';
        const job = appState.jobs.find(j => j.id === intItem.jobId) || myJobs[0] || approvedJobs[0];
        if (!job) return;
        const key = `${candId}__${job.id}`;
        if (!threadMap.has(key)) {
          threadMap.set(key, {
            key,
            isEmployerView: true,
            candidateUserId: candId,
            candidateName: intItem.candidateName || 'Nguyễn Văn An',
            candidatePhone: intItem.candidatePhone || '0987 654 321',
            jobId: job.id,
            jobTitle: job.title,
            company: job.company,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            location: job.location,
            messages: [],
            unreadCount: 0
          });
        }
      });

    // 2. Gộp tin nhắn của các ứng viên
    (appState.messages || [])
      .filter(m => m.company === companyName || m.employerUserId === userId || myJobIds.has(m.jobId))
      .forEach(msg => {
        const candId = msg.candidateUserId || 'USR-CAND-1';
        const job = appState.jobs.find(j => j.id === msg.jobId) || myJobs[0] || approvedJobs[0];
        if (!job) return;
        const key = `${candId}__${job.id}`;
        if (!threadMap.has(key)) {
          threadMap.set(key, {
            key,
            isEmployerView: true,
            candidateUserId: candId,
            candidateName: msg.candidateName || (msg.senderRole === 'candidate' ? msg.senderName : 'Nguyễn Văn An'),
            candidatePhone: msg.candidatePhone || '0987 654 321',
            jobId: job.id,
            jobTitle: job.title,
            company: job.company,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            location: job.location,
            messages: [],
            unreadCount: 0
          });
        }
        const entry = threadMap.get(key);
        entry.messages.push(msg);
      });

    const activeThreads = [...threadMap.values()].map(t => {
      const lastMsg = t.messages[t.messages.length - 1];
      if (lastMsg && lastMsg.senderRole === 'candidate' && lastMsg.readByEmployer !== true) {
        t.unreadCount = 1;
      }
      return t;
    }).sort((a, b) => b.unreadCount - a.unreadCount || b.messages.length - a.messages.length);

    const totalUnreadMessages = activeThreads.reduce((sum, t) => sum + t.unreadCount, 0);
    return { activeThreads, totalUnreadMessages };
  }

  const threadMap = new Map();

  // 1. Lấy các cuộc hội thoại thực tế đã có tin nhắn (Dành cho Ứng viên)
  (appState.messages || [])
    .filter(m => m.candidateUserId === userId)
    .forEach(msg => {
      const job = approvedJobs.find(j => j.id === msg.jobId) || appState.jobs.find(j => j.id === msg.jobId) || approvedJobs[0];
      if (!job) return;
      if (!threadMap.has(job.id)) {
        threadMap.set(job.id, {
          jobId: job.id,
          jobTitle: job.title,
          company: job.company,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          location: job.location,
          messages: [],
          unreadCount: 0
        });
      }
      const entry = threadMap.get(job.id);
      entry.messages.push(msg);
      if (msg.senderRole === 'employer' && msg.readByCandidate === false) {
        entry.unreadCount += 1;
      }
    });

  // 2. Bổ sung các vị trí mà ứng viên đã đặt lịch phỏng vấn thực tế để tiện trao đổi với HR
  getMyCandidateInterviews().forEach(intItem => {
    const job = approvedJobs.find(j => j.id === intItem.jobId) || appState.jobs.find(j => j.id === intItem.jobId);
    if (job && !threadMap.has(job.id)) {
      threadMap.set(job.id, {
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        location: job.location,
        messages: [],
        unreadCount: 0
      });
    }
  });

  const activeThreads = [...threadMap.values()].sort((a, b) => {
    if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
    return b.messages.length - a.messages.length;
  });

  const totalUnreadMessages = activeThreads.reduce((sum, t) => sum + t.unreadCount, 0);

  return { activeThreads, totalUnreadMessages };
}

function markThreadAsReadByCandidate(jobId, targetCandId = null) {
  if (!isLoggedChatUser() || !jobId) return;
  const userId = appState.currentUser.id;
  let changed = false;

  if (isEmployerUser()) {
    (appState.messages || []).forEach(msg => {
      if (
        msg.jobId === jobId &&
        (!targetCandId || msg.candidateUserId === targetCandId) &&
        msg.senderRole === 'candidate' &&
        msg.readByEmployer !== true
      ) {
        msg.readByEmployer = true;
        changed = true;
      }
    });
  } else {
    (appState.messages || []).forEach(msg => {
      if (msg.candidateUserId === userId && msg.jobId === jobId && msg.senderRole === 'employer' && msg.readByCandidate === false) {
        msg.readByCandidate = true;
        changed = true;
      }
    });
  }

  (appState.notifications || []).forEach(notif => {
    if (notif.targetUserId === userId && notif.actionType === 'chat' && notif.jobId === jobId && notif.unread) {
      notif.unread = false;
      changed = true;
    }
  });

  if (changed) {
    saveAppState();
    renderHeaderAuthArea();
  }
}

function jumpToJobsFromFloatingChat() {
  toggleFloatingChatWidget(false);
  scrollToPageSection('jobs-section');
}

function clearFloatingChatSearch() {
  const searchInput = document.getElementById('fchat-search-input');
  if (searchInput) {
    searchInput.value = '';
    renderFloatingChatWidget();
    searchInput.focus();
  }
}

function renderFloatingChatWidget() {
  const badgeEl = document.getElementById('fchat-launcher-badge');
  const launcherTextEl = document.getElementById('fchat-launcher-text');
  const listTitleEl = document.getElementById('fchat-list-title');
  const searchInputEl = document.getElementById('fchat-search-input');
  const listContainer = document.getElementById('fchat-threads-container');
  const listSubEl = document.getElementById('fchat-list-subtitle');
  if (!listContainer) return;

  const empMode = isEmployerUser();
  if (launcherTextEl) {
    launcherTextEl.textContent = empMode ? 'Chat với Ứng viên' : 'Chat với HR';
  }
  if (listTitleEl) {
    listTitleEl.textContent = empMode ? '💬 Hộp thư Chat với Ứng viên' : '💬 Hộp thư Chat với HR';
  }
  if (searchInputEl) {
    searchInputEl.placeholder = empMode
      ? '🔍 Tìm tên ứng viên, số điện thoại, vị trí...'
      : '🔍 Tìm tên công ty, vị trí trao đổi...';
  }

  // Chế độ Khách (Chưa đăng nhập) hoặc Admin: Ẩn hoàn toàn badge trên nút góc phải để nút gọn sạch
  if (!isLoggedChatUser()) {
    if (badgeEl) {
      badgeEl.style.display = 'none';
      badgeEl.textContent = '0';
    }
    if (listSubEl) {
      listSubEl.textContent = '● Đăng nhập để nhắn tin trực tiếp với HR';
    }
    listContainer.innerHTML = `
      <div class="fchat-empty-state">
        <div style="font-size:22px;">💬</div>
        <div style="font-size:12.5px; font-weight:700; color:var(--ink-navy);">Hộp thư Chat trực tiếp với Nhân sự</div>
        <div style="font-size:11.5px; color:var(--ink-muted); line-height:1.45;">
          Vui lòng đăng nhập tài khoản để xem các cuộc trò chuyện và nhận phản hồi từ Phòng Nhân sự (HR).
        </div>
      </div>
    `;
    return;
  }

  const { activeThreads, totalUnreadMessages } = getCandidateChatThreads();

  // Badge trên nút mở rộng chỉ hiện khi có tin nhắn MỚI CHƯA ĐỌC
  if (badgeEl) {
    if (totalUnreadMessages > 0) {
      badgeEl.textContent = String(totalUnreadMessages);
      badgeEl.style.display = 'inline-flex';
    } else {
      badgeEl.textContent = '0';
      badgeEl.style.display = 'none';
    }
  }

  if (listSubEl) {
    listSubEl.textContent =
      totalUnreadMessages > 0
        ? `● Bạn có ${totalUnreadMessages} tin nhắn mới từ ${empMode ? 'Ứng viên' : 'HR'}`
        : `● ${activeThreads.length} cuộc trò chuyện với ${empMode ? 'Ứng viên' : 'HR'}`;
  }

  const searchQuery = (searchInputEl?.value || '').trim().toLowerCase();
  const filteredThreads = searchQuery
    ? activeThreads.filter(t => {
        const lastMsgText = t.messages[t.messages.length - 1]?.text || '';
        const nameTarget = empMode ? `${t.candidateName} ${t.candidatePhone}` : t.company;
        return (
          nameTarget.toLowerCase().includes(searchQuery) ||
          t.jobTitle.toLowerCase().includes(searchQuery) ||
          lastMsgText.toLowerCase().includes(searchQuery)
        );
      })
    : activeThreads;

  if (activeThreads.length === 0) {
    listContainer.innerHTML = `
      <div class="fchat-empty-state">
        <div style="font-size:24px;">📭</div>
        <div style="font-size:12.5px; font-weight:800; color:var(--ink-navy);">Chưa có cuộc trò chuyện nào</div>
        <div style="font-size:11.5px; color:var(--ink-muted); line-height:1.45;">
          ${
            empMode
              ? 'Khi ứng viên nhắn tin hoặc đặt lịch phỏng vấn với doanh nghiệp của bạn, cuộc trò chuyện sẽ hiển thị tại đây.'
              : 'Hãy chọn một vị trí việc làm phù hợp trên bảng tin và bấm nút <strong>"Chat HR"</strong> hoặc <strong>"Đặt lịch PV"</strong> để bắt đầu trao đổi!'
          }
        </div>
        <button type="button" class="fchat-empty-btn" onclick="jumpToJobsFromFloatingChat()">
          🔍 ${empMode ? 'Xem bảng tin việc làm' : 'Xem việc làm & Bấm Chat HR'}
        </button>
      </div>
    `;
    return;
  }

  if (filteredThreads.length === 0) {
    listContainer.innerHTML = `
      <div class="fchat-empty-state">
        <div style="font-size:12px; font-weight:700; color:var(--ink-navy);">Không tìm thấy cuộc trò chuyện phù hợp</div>
        <div style="font-size:11.5px; color:var(--ink-muted);">Không có kết quả nào khớp từ khóa "${escapeHtml(searchQuery)}".</div>
        <button type="button" class="fchat-empty-btn" onclick="clearFloatingChatSearch()">Xóa bộ lọc tìm kiếm</button>
      </div>
    `;
    return;
  }

  const threadsHtml = filteredThreads
    .map(t => {
      const lastMsg = t.messages[t.messages.length - 1];
      const timeText = lastMsg ? lastMsg.time : 'Mới';
      const isUnread = t.unreadCount > 0;

      if (empMode) {
        const previewText = lastMsg
          ? `${lastMsg.senderRole === 'employer' ? 'Bạn: ' : 'Ứng viên: '}${lastMsg.text}`
          : 'Đã đặt lịch phỏng vấn — Bấm để nhắn tin cho ứng viên';
        const avatarTxt = typeof getCandidateAvatarBadge === 'function' ? getCandidateAvatarBadge(t.candidateName) : 'UV';

        return `
          <button type="button" class="fchat-thread-card ${isUnread ? 'unread' : ''}" onclick="openChatWithHRModal('${t.jobId}', '${t.candidateUserId}')">
            <span class="fchat-thread-avatar">
              ${escapeHtml(avatarTxt)}
              <span class="online-dot"></span>
            </span>
            <span class="fchat-thread-info">
              <span class="fchat-thread-top">
                <span class="fchat-thread-company">Ứng viên — ${escapeHtml(t.candidateName)}</span>
                <span class="fchat-thread-meta-right">
                  ${isUnread ? `<span class="fchat-unread-pill">${t.unreadCount} mới</span>` : ''}
                  <span class="fchat-thread-time">${escapeHtml(timeText)}</span>
                </span>
              </span>
              <span class="fchat-thread-job">${escapeHtml(t.jobTitle)}</span>
              <span class="fchat-thread-preview">${escapeHtml(previewText)}</span>
            </span>
          </button>
        `;
      }

      const previewText = lastMsg
        ? `${lastMsg.senderRole === 'candidate' ? 'Bạn: ' : 'HR: '}${lastMsg.text}`
        : 'Đã kết nối lịch phỏng vấn — Bấm để nhắn tin với HR';
      const avatarTxt = getCompanyShortAvatar(t.company);

      return `
        <button type="button" class="fchat-thread-card ${isUnread ? 'unread' : ''}" onclick="openChatWithHRModal('${t.jobId}')">
          <span class="fchat-thread-avatar">
            ${escapeHtml(avatarTxt)}
            <span class="online-dot"></span>
          </span>
          <span class="fchat-thread-info">
            <span class="fchat-thread-top">
              <span class="fchat-thread-company">HR — ${escapeHtml(t.company)}</span>
              <span class="fchat-thread-meta-right">
                ${isUnread ? `<span class="fchat-unread-pill">${t.unreadCount} mới</span>` : ''}
                <span class="fchat-thread-time">${escapeHtml(timeText)}</span>
              </span>
            </span>
            <span class="fchat-thread-job">${escapeHtml(t.jobTitle)}</span>
            <span class="fchat-thread-preview">${escapeHtml(previewText)}</span>
          </span>
        </button>
      `;
    })
    .join('');

  listContainer.innerHTML = `
    <div class="fchat-section-label">
      <span>${empMode ? 'Danh sách Ứng viên' : 'Cuộc trò chuyện của bạn'} (${filteredThreads.length})</span>
      ${totalUnreadMessages > 0 ? `<span style="color:#ef4444;">${totalUnreadMessages} chưa đọc</span>` : ''}
    </div>
    ${threadsHtml}
  `;
}

function toggleFloatingChatWidget(forceOpen) {
  const widget = document.getElementById('floating-chat-widget');
  const box = document.getElementById('floating-chat-box');
  if (!widget) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !widget.classList.contains('open');
  widget.classList.toggle('open', shouldOpen);
  if (box) box.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');
  if (shouldOpen) {
    renderFloatingChatWidget();
  }
}

function handleFloatingChatLauncherClick() {
  if (isAdminUser()) {
    showToast('Hộp thư Chat ứng tuyển chỉ dành cho Người lao động và Phòng Nhân sự (HR).', 'warning');
    return;
  }
  if (!isLoggedChatUser()) {
    requireCandidateLogin(
      'Đăng nhập để mở Hộp thư Chat với HR',
      'Khung trò chuyện trực tiếp với Phòng Nhân sự (HR) của các doanh nghiệp dành cho tài khoản đã đăng nhập. Vui lòng đăng nhập hoặc tạo tài khoản mới để bắt đầu trò chuyện ngay.',
      () => {
        toggleFloatingChatWidget(true);
        backToFloatingChatList();
      },
      'Hộp thư Chat với HR'
    );
    return;
  }
  toggleFloatingChatWidget(true);
  backToFloatingChatList();
}

function backToFloatingChatList() {
  renderFloatingChatWidget();
  const slider = document.getElementById('fchat-slider');
  if (slider) slider.classList.remove('show-conversation');
}

function openChatWithHRModal(jobId, targetCandId = null) {
  const job = appState.jobs.find(j => j.id === jobId) || appState.jobs[0];
  if (!job) return;

  if (isAdminUser()) {
    showToast('Hộp thư Chat ứng tuyển chỉ dành cho Người lao động và Phòng Nhân sự (HR).', 'warning');
    return;
  }

  if (isEmployerUser() && !isOwnEmployerJob(job)) {
    showToast('Tài khoản Doanh nghiệp chỉ xem và phản hồi tin nhắn ứng viên thuộc tin tuyển dụng của đơn vị mình.', 'warning');
    return;
  }

  if (!isLoggedChatUser()) {
    requireCandidateLogin(
      `Đăng nhập để Chat với Nhân sự ${job.company}`,
      `Tin nhắn trao đổi với Phòng Nhân sự về vị trí <strong>${escapeHtml(job.title)}</strong> được lưu riêng trong hộp thư cá nhân của bạn để HR phản hồi. Vui lòng đăng nhập tài khoản Người lao động.`,
      () => openChatWithHRModal(job.id),
      'Chat với Nhân sự'
    );
    return;
  }

  const empMode = isEmployerUser();
  let resolvedCandId = targetCandId;
  let resolvedCandName = 'Nguyễn Văn An';
  let resolvedCandPhone = '0987 654 321';

  if (empMode) {
    const matchedInt = (appState.interviews || []).find(
      i => i.jobId === job.id && (!resolvedCandId || i.candidateUserId === resolvedCandId)
    );
    const matchedMsg = (appState.messages || []).find(
      m => m.jobId === job.id && (!resolvedCandId || m.candidateUserId === resolvedCandId)
    );
    resolvedCandId = resolvedCandId || matchedInt?.candidateUserId || matchedMsg?.candidateUserId || 'USR-CAND-1';
    const candUserObj = (appState.users || []).find(u => u.id === resolvedCandId);
    resolvedCandName = matchedInt?.candidateName || matchedMsg?.candidateName || candUserObj?.name || 'Nguyễn Văn An';
    resolvedCandPhone = matchedInt?.candidatePhone || matchedMsg?.candidatePhone || candUserObj?.phone || '0987 654 321';
  }

  markThreadAsReadByCandidate(job.id, resolvedCandId);

  document.getElementById('chat-job-id').value = job.id;
  const candIdInput = document.getElementById('chat-cand-id');
  if (candIdInput) candIdInput.value = resolvedCandId || '';

  const titleEl = document.getElementById('chat-modal-title');
  const subEl = document.getElementById('fchat-conv-subtitle');
  const salaryTagEl = document.getElementById('fchat-job-salary-tag');
  const contextActionsEl = document.getElementById('fchat-context-actions');
  const quickChipsEl = document.getElementById('fchat-quick-chips');
  const chatInputEl = document.getElementById('chat-input-text');

  if (empMode) {
    if (titleEl) titleEl.textContent = `Ứng viên — ${resolvedCandName}`;
    if (subEl) subEl.textContent = `● SĐT: ${resolvedCandPhone} · ${job.title}`;
    if (salaryTagEl) {
      salaryTagEl.textContent = `💼 ${job.title}`;
    }
    if (contextActionsEl) {
      contextActionsEl.innerHTML = `
        <a href="./nha-tuyen-dung/index.html?tab=chat" class="fchat-context-btn primary" style="text-decoration:none;">🏢 Quản lý ở Bàn HR</a>
      `;
    }
    if (quickChipsEl) {
      quickChipsEl.innerHTML = `
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Chào bạn, phòng Nhân sự đã nhận tin nhắn và xác nhận lịch hẹn của bạn nhé!')">+ Xác nhận lịch</button>
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Xe công ty đón lúc 07:10 sáng tại điểm hẹn, bạn có mặt trước 5 phút nhé!')">+ Điểm đón xe</button>
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Mời bạn mang CCCD gốc đến cổng nhà máy gặp phòng Nhân sự nhé!')">+ Giấy tờ PV</button>
      `;
    }
    if (chatInputEl) {
      chatInputEl.placeholder = `Nhập tin nhắn gửi ứng viên ${resolvedCandName}...`;
    }
  } else {
    if (titleEl) titleEl.textContent = `HR — ${job.company}`;
    if (subEl) subEl.textContent = `● ${job.title}`;
    if (salaryTagEl) {
      const shortLoc = String(job.location || '').split('/')[0].trim();
      salaryTagEl.textContent = `💰 ${job.salaryMin}–${job.salaryMax} triệu · ${shortLoc}`;
    }
    if (contextActionsEl) {
      contextActionsEl.innerHTML = `
        <button type="button" class="fchat-context-btn" onclick="sendCandidateCVInChat()" title="Đính kèm & gửi Hồ sơ CV 1-Chạm vào cuộc trò chuyện">📎 Gửi CV</button>
        <button type="button" class="fchat-context-btn primary" onclick="openScheduleFromFloatingChat()" title="Đặt lịch phỏng vấn vị trí này">📅 Đặt lịch</button>
      `;
    }
    if (quickChipsEl) {
      quickChipsEl.innerHTML = `
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Cho em hỏi công ty có xe đưa đón hoặc ký túc xá không ạ?')">Xe đưa đón / KTX?</button>
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Em đi phỏng vấn cần chuẩn bị giấy tờ gì ạ?')">Giấy tờ PV?</button>
        <button type="button" class="fchat-chip" onclick="sendQuickChatMsg('Vị trí này có nhận người mới chưa có kinh nghiệm không ạ?')">Cần kinh nghiệm?</button>
      `;
    }
    if (chatInputEl) {
      chatInputEl.placeholder = 'Nhập tin nhắn gửi HR...';
    }
  }

  renderFloatingChatWidget();
  renderChatMessages(job);
  toggleFloatingChatWidget(true);

  const slider = document.getElementById('fchat-slider');
  if (slider) slider.classList.add('show-conversation');

  setTimeout(() => {
    document.getElementById('chat-input-text')?.focus();
  }, 220);
}
const openChatWithEmployer = openChatWithHRModal;

function sendCandidateCVInChat() {
  if (!isLoggedCandidate()) return;
  const jobId = document.getElementById('chat-job-id')?.value;
  const job = appState.jobs.find(j => j.id === jobId) || appState.jobs[0];
  if (!job) return;

  const user = appState.currentUser;
  const cv = getActiveCVProfile();
  const candName = cv.name || user.name || 'Ứng viên';
  const candPhone = cv.phone || user.phone || '0987 654 321';
  const candTitle = cv.title || job.title;
  const candSkills = cv.skills || 'Chăm chỉ, đúng giờ, sẵn sàng nhận việc';

  const cvMessageText = `📄 [Hồ sơ CV 1-Chạm] ${candName} — SĐT: ${candPhone} | Vị trí: ${candTitle} | Kỹ năng: ${candSkills}. Nhờ Phòng Nhân sự xem xét hồ sơ giúp em ạ!`;

  const input = document.getElementById('chat-input-text');
  if (input) {
    input.value = cvMessageText;
    submitCandidateChatMessage(new Event('submit'));
  }
}

function openScheduleFromFloatingChat() {
  const jobId = document.getElementById('chat-job-id')?.value;
  if (!jobId) return;
  openScheduleModal(jobId);
}

function renderChatMessages(job) {
  const box = document.getElementById('chat-messages-container');
  if (!box) return;

  const empMode = isEmployerUser();
  const activeCandId = empMode
    ? document.getElementById('chat-cand-id')?.value || 'USR-CAND-1'
    : isLoggedCandidate()
    ? appState.currentUser.id
    : null;
  if (!activeCandId) return;

  const msgs = (appState.messages || []).filter(
    m =>
      m.candidateUserId === activeCandId &&
      (m.jobId === job.id || (!m.jobId && m.company === job.company))
  );

  if (msgs.length === 0) {
    if (empMode) {
      const candObj = (appState.users || []).find(u => u.id === activeCandId);
      const candName = candObj?.name || 'Ứng viên';
      box.innerHTML = `
        <div class="chat-bubble from-employer">
          <div class="chat-bubble-meta">Hộp thư HR • Trực tuyến</div>
          Chưa có tin nhắn với ứng viên <strong>${escapeHtml(candName)}</strong> cho vị trí <strong>${escapeHtml(job.title)}</strong>. Bạn có thể gửi lời nhắn đầu tiên cho ứng viên ở bên dưới!
        </div>
      `;
    } else {
      box.innerHTML = `
        <div class="chat-bubble from-employer">
          <div class="chat-bubble-meta">Phòng Nhân sự ${escapeHtml(job.company)} • Trực tuyến</div>
          Chào <strong>${escapeHtml(appState.currentUser.name)}</strong>! Phòng Nhân sự ${escapeHtml(job.company)} sẵn sàng giải đáp thắc mắc của bạn về vị trí <strong>${escapeHtml(job.title)}</strong>. Bạn có thể bấm <strong>"📎 Gửi CV"</strong> hoặc đặt câu hỏi bên dưới nhé!
        </div>
      `;
    }
    return;
  }

  box.innerHTML = msgs
    .map(m => {
      const isMyBubble = empMode ? m.senderRole === 'employer' : m.senderRole === 'candidate';
      return `
      <div class="chat-bubble ${isMyBubble ? 'from-candidate' : 'from-employer'}">
        <div class="chat-bubble-meta">${escapeHtml(m.senderName)} • ${escapeHtml(m.time)}</div>
        ${escapeHtml(m.text)}
      </div>
    `;
    })
    .join('');

  box.scrollTop = box.scrollHeight;
}

function sendQuickChatMsg(text) {
  const input = document.getElementById('chat-input-text');
  if (input) {
    input.value = text;
    submitCandidateChatMessage(new Event('submit'));
  }
}

function submitCandidateChatMessage(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!isLoggedChatUser()) return;

  const jobId = document.getElementById('chat-job-id').value;
  const job = appState.jobs.find(j => j.id === jobId) || appState.jobs[0];
  const input = document.getElementById('chat-input-text');
  const text = (input?.value || '').trim();
  if (!text || !job) return;

  const user = appState.currentUser;
  const cv = getActiveCVProfile();
  const empMode = isEmployerUser();

  if (!appState.messages) appState.messages = [];

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (empMode) {
    const targetCandId = document.getElementById('chat-cand-id')?.value || 'USR-CAND-1';
    const candObj = (appState.users || []).find(u => u.id === targetCandId);
    const candName = candObj?.name || 'Nguyễn Văn An';
    const candPhone = candObj?.phone || '0987 654 321';

    appState.messages.push({
      id: 'MSG-' + Math.floor(1000 + Math.random() * 9000),
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      employerUserId: user.id,
      candidateUserId: targetCandId,
      candidateName: candName,
      candidatePhone: candPhone,
      senderRole: 'employer',
      senderName: user.name || `HR ${job.company}`,
      text,
      time: timeStr,
      readByCandidate: false,
      readByEmployer: true
    });

    pushNotification(
      'candidate',
      `Phản hồi mới từ HR ${job.company}`,
      `"${text}" — Vị trí ${job.title}`,
      { targetUserId: targetCandId, actionType: 'chat', jobId: job.id }
    );

    input.value = '';
    saveAppState();
    renderFloatingChatWidget();
    renderChatMessages(job);
    showToast(`Đã gửi tin nhắn tới ứng viên ${candName}.`, 'success');
    return;
  }

  appState.messages.push({
    id: 'MSG-' + Math.floor(1000 + Math.random() * 9000),
    jobId: job.id,
    jobTitle: job.title,
    company: job.company,
    employerUserId: job.employerUserId || 'USR-EMP-1',
    candidateUserId: user.id,
    candidateName: user.name || cv.name,
    candidatePhone: user.phone || cv.phone,
    senderRole: 'candidate',
    senderName: user.name || cv.name,
    text,
    time: timeStr,
    readByCandidate: true
  });

  pushNotification(
    'employer',
    `Tin nhắn mới từ ứng viên ${user.name}`,
    `"${text}" — Vị trí ${job.title}`,
    { targetUserId: job.employerUserId || 'USR-EMP-1', actionType: 'chat', jobId: job.id }
  );

  input.value = '';
  saveAppState();
  renderFloatingChatWidget();
  renderChatMessages(job);
  showToast('Đã gửi tin nhắn tới Hộp thư Nhân sự (HR).', 'success');
}

/* ==========================================================================
   CÔNG CỤ TÍNH LƯƠNG GROSS ↔ NET, THUẾ TNCN & TIỀN TĂNG CA CHUẨN PHÁP LUẬT
   - Hỗ trợ 2 kỳ quy định: 01/07/2025 - 31/12/2025 (7 bậc thuế) & Từ 01/01/2026 (5 bậc thuế)
   - Quy đổi 2 chiều chính xác đến từng đồng: GROSS → NET và NET → GROSS
   - Tích hợp tính Phụ cấp & Tiền tăng ca KCN (150%, 200%, 300% - miễn thuế phần chênh lệch)
   - Kiểm tra dữ liệu đầu vào nghiêm ngặt bằng tiếng Việt (chặn số âm, chữ rỗng, sai định dạng)
   ========================================================================== */

const SALARY_REGIMES = {
  '2026': {
    id: '2026',
    label: 'Từ 01/01/2026 (Mới nhất)',
    badgeText: 'Chuẩn NĐ 293/2025, NQ 110/2025 & Luật 109/2025/QH15',
    captionText: 'Áp dụng quy định từ 01/01/2026 (Biểu thuế 5 bậc • Giảm trừ bản thân 15,5 triệu • Lương cơ sở 2,53 triệu)',
    baseSalaryStatutory: 2530000, // Nghị định 161/2026/NĐ-CP
    personalDeduction: 15500000, // Nghị quyết 110/2025/UBTVQH15
    dependentDeduction: 6200000, // Nghị quyết 110/2025/UBTVQH15
    regionalMinWages: {
      I: 5310000,
      II: 4730000,
      III: 4140000,
      IV: 3700000
    }, // Nghị định 293/2025/NĐ-CP
    minWageDocName: 'Nghị định 293/2025/NĐ-CP',
    legalHtml: `
      <p>Áp dụng <strong>mức lương cơ sở mới nhất 2.530.000đ/tháng</strong> có hiệu lực từ ngày 01/07/2026 (Theo <strong>Nghị định số 161/2026/NĐ-CP</strong> của Chính phủ).</p>
      <p>Áp dụng <button type="button" class="salary-inline-doc-link" onclick="scrollToRegionExplanation()">mức lương tối thiểu vùng</button> mới nhất có hiệu lực từ ngày 01/01/2026 (Theo <strong>Nghị định số 293/2025/NĐ-CP</strong> của Chính phủ).</p>
      <p>Áp dụng mức <strong>giảm trừ gia cảnh mới nhất 15,5 triệu đồng/tháng</strong> (186 triệu đồng/năm) với người nộp thuế và <strong>6,2 triệu đồng/tháng</strong> với mỗi người phụ thuộc (Căn cứ vào <strong>Điều 1 Nghị quyết số 110/2025/UBTVQH15</strong> của Ủy ban Thường vụ Quốc hội).</p>
      <p>Căn cứ <strong>Luật Thuế thu nhập cá nhân số 109/2025/QH15, biểu thuế mới</strong> giảm từ 7 xuống <strong>5 bậc</strong> có hiệu lực thi hành từ ngày 01/07/2026. Tuy nhiên, luật chỉ rõ <em>"Các quy định liên quan đến thu nhập từ kinh doanh, từ tiền lương, tiền công của cá nhân cư trú áp dụng từ kỳ tính thuế năm 2026"</em>, nghĩa là phương pháp tính 5 bậc thuế sẽ <strong>áp dụng với thu nhập từ tiền lương, tiền công của cá nhân cư trú từ 01/01/2026</strong>.</p>
      <p>Tiền lương làm thêm giờ (tăng ca 150%, 200%, 300%) tính theo <strong>Điều 98 Bộ luật Lao động số 45/2019/QH14</strong>; phần chênh lệch trả cao hơn lương ngày thường được <strong>miễn thuế TNCN</strong> theo <strong>Khoản 1 Điều 4 Luật Thuế TNCN</strong>.</p>
    `,
    taxBrackets: [
      { label: 'Đến 10 triệu VNĐ', min: 0, max: 10000000, rate: 0.05 },
      { label: 'Trên 10 triệu VNĐ đến 30 triệu VNĐ', min: 10000000, max: 30000000, rate: 0.1 },
      { label: 'Trên 30 triệu VNĐ đến 60 triệu VNĐ', min: 30000000, max: 60000000, rate: 0.2 },
      { label: 'Trên 60 triệu VNĐ đến 100 triệu VNĐ', min: 60000000, max: 100000000, rate: 0.3 },
      { label: 'Trên 100 triệu VNĐ', min: 100000000, max: Infinity, rate: 0.35 }
    ]
  },
  '2025': {
    id: '2025',
    label: 'Từ 01/07/2025 - 31/12/2025',
    badgeText: 'Quy định kỳ 2025 (NĐ 73/2024, NĐ 74/2024 & NQ 954/2020)',
    captionText: 'Áp dụng quy định 01/07/2025 - 31/12/2025 (Biểu thuế 7 bậc • Giảm trừ bản thân 11 triệu • Lương cơ sở 2,34 triệu)',
    baseSalaryStatutory: 2340000, // Nghị định 73/2024/NĐ-CP
    personalDeduction: 11000000, // Nghị quyết 954/2020/UBTVQH14
    dependentDeduction: 4400000, // Nghị quyết 954/2020/UBTVQH14
    regionalMinWages: {
      I: 4960000,
      II: 4410000,
      III: 3860000,
      IV: 3450000
    }, // Nghị định 74/2024/NĐ-CP
    minWageDocName: 'Nghị định 74/2024/NĐ-CP',
    legalHtml: `
      <p>Áp dụng <strong>mức lương cơ sở 2.340.000đ/tháng</strong> giai đoạn đến hết 30/06/2026 (Theo <strong>Nghị định số 73/2024/NĐ-CP</strong> của Chính phủ).</p>
      <p>Áp dụng <button type="button" class="salary-inline-doc-link" onclick="scrollToRegionExplanation()">mức lương tối thiểu vùng</button> giai đoạn 2025 (Theo <strong>Nghị định số 74/2024/NĐ-CP</strong> của Chính phủ: Vùng I: 4.960.000đ; Vùng II: 4.410.000đ; Vùng III: 3.860.000đ; Vùng IV: 3.450.000đ).</p>
      <p>Áp dụng mức <strong>giảm trừ gia cảnh 11,0 triệu đồng/tháng</strong> (132 triệu đồng/năm) với người nộp thuế và <strong>4,4 triệu đồng/tháng</strong> với mỗi người phụ thuộc (Căn cứ <strong>Nghị quyết số 954/2020/UBTVQH14</strong> của Ủy ban Thường vụ Quốc hội).</p>
      <p>Áp dụng <strong>biểu thuế thu nhập cá nhân lũy tiến từng phần 7 bậc</strong> (5%, 10%, 15%, 20%, 25%, 30%, 35%) đối với thu nhập từ tiền lương, tiền công theo <strong>Luật Thuế TNCN số 04/2007/QH12</strong> (sửa đổi, bổ sung bởi <strong>Luật số 26/2012/QH13</strong>).</p>
      <p>Tiền lương làm thêm giờ (tăng ca 150%, 200%, 300%) tính theo <strong>Điều 98 Bộ luật Lao động số 45/2019/QH14</strong>; miễn thuế TNCN phần chênh lệch tăng ca theo <strong>Khoản 1 Điều 4 Luật Thuế TNCN</strong>.</p>
    `,
    taxBrackets: [
      { label: 'Đến 5 triệu VNĐ', min: 0, max: 5000000, rate: 0.05 },
      { label: 'Trên 5 triệu VNĐ đến 10 triệu VNĐ', min: 5000000, max: 10000000, rate: 0.1 },
      { label: 'Trên 10 triệu VNĐ đến 18 triệu VNĐ', min: 10000000, max: 18000000, rate: 0.15 },
      { label: 'Trên 18 triệu VNĐ đến 32 triệu VNĐ', min: 18000000, max: 32000000, rate: 0.2 },
      { label: 'Trên 32 triệu VNĐ đến 52 triệu VNĐ', min: 32000000, max: 52000000, rate: 0.25 },
      { label: 'Trên 52 triệu VNĐ đến 80 triệu VNĐ', min: 52000000, max: 80000000, rate: 0.3 },
      { label: 'Trên 80 triệu VNĐ', min: 80000000, max: Infinity, rate: 0.35 }
    ]
  }
};

let salaryCalcState = {
  regimeKey: '2026',
  direction: 'GROSS_TO_NET', // 'GROSS_TO_NET' | 'NET_TO_GROSS'
  insMode: 'OFFICIAL', // 'OFFICIAL' | 'CUSTOM'
  region: 'I', // 'I' | 'II' | 'III' | 'IV'
  kcnOpen: false,
  lastComputedResult: null
};

function formatVND(amount) {
  return Math.round(amount).toLocaleString('vi-VN') + ' đ';
}

function formatNumberPlain(amount) {
  return Math.round(amount).toLocaleString('vi-VN');
}

function setSalaryRegime(regimeKey) {
  if (!SALARY_REGIMES[regimeKey]) return;
  salaryCalcState.regimeKey = regimeKey;

  document.getElementById('regime-btn-2025')?.classList.toggle('active', regimeKey === '2025');
  document.getElementById('regime-btn-2026')?.classList.toggle('active', regimeKey === '2026');

  const reg = SALARY_REGIMES[regimeKey];
  const legalBox = document.getElementById('salary-legal-citations');
  if (legalBox) legalBox.innerHTML = reg.legalHtml;

  const headerBadge = document.getElementById('salary-header-law-badge');
  if (headerBadge) headerBadge.textContent = reg.badgeText;

  const baseWageEl = document.getElementById('stat-base-wage');
  const perDedEl = document.getElementById('stat-personal-deduct');
  const depDedEl = document.getElementById('stat-dep-deduct');
  if (baseWageEl) baseWageEl.textContent = formatNumberPlain(reg.baseSalaryStatutory) + 'đ';
  if (perDedEl) perDedEl.textContent = formatNumberPlain(reg.personalDeduction) + 'đ';
  if (depDedEl) depDedEl.textContent = formatNumberPlain(reg.dependentDeduction) + 'đ';

  // Cập nhật nhãn mức lương tối thiểu vùng trên 4 nút Vùng I-IV
  ['I', 'II', 'III', 'IV'].forEach(rKey => {
    const chipValEl = document.getElementById(`reg-val-${rKey}`);
    if (chipValEl) {
      chipValEl.textContent = (reg.regionalMinWages[rKey] / 1000000).toFixed(2).replace('.', ',') + 'tr';
    }
  });

  updateRegionStatDisplay();
  calculateWorkerSalary();
}

function updateRegionStatDisplay() {
  const reg = SALARY_REGIMES[salaryCalcState.regimeKey];
  const regMin = reg.regionalMinWages[salaryCalcState.region] || reg.regionalMinWages.I;
  const statRegEl = document.getElementById('stat-region-min');
  if (statRegEl) {
    statRegEl.textContent = `${formatNumberPlain(regMin)}đ (Vùng ${salaryCalcState.region})`;
  }
}

function setSalaryDirection(direction, scrollToResults = false) {
  if (direction !== 'GROSS_TO_NET' && direction !== 'NET_TO_GROSS') return;
  salaryCalcState.direction = direction;

  const isG2N = direction === 'GROSS_TO_NET';
  document.getElementById('dir-tab-g2n')?.classList.toggle('active', isG2N);
  document.getElementById('dir-tab-n2g')?.classList.toggle('active', !isG2N);
  document.getElementById('btn-action-g2n')?.classList.toggle('active', isG2N);
  document.getElementById('btn-action-n2g')?.classList.toggle('active', !isG2N);

  const incomeLabel = document.getElementById('calc-income-label');
  if (incomeLabel) {
    incomeLabel.textContent = isG2N
      ? 'Thu nhập Lương GROSS (VNĐ/tháng):'
      : 'Mức Lương NET thực nhận mong muốn (VNĐ/tháng):';
  }

  calculateWorkerSalary();
  if (scrollToResults && !document.getElementById('salary-validation-banner')?.offsetParent) {
    document.getElementById('salary-results-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function swapSalaryDirectionFromResult() {
  const last = salaryCalcState.lastComputedResult;
  const incomeInput = document.getElementById('calc-base-salary');
  if (!last || !incomeInput) {
    setSalaryDirection(salaryCalcState.direction === 'GROSS_TO_NET' ? 'NET_TO_GROSS' : 'GROSS_TO_NET');
    return;
  }

  if (salaryCalcState.direction === 'GROSS_TO_NET') {
    incomeInput.value = Math.round(last.netSalary);
    setSalaryDirection('NET_TO_GROSS');
    showToast(`Đã đảo sang chiều NET → GROSS với mức thực nhận ${formatVND(last.netSalary)}.`, 'success');
  } else {
    incomeInput.value = Math.round(last.grossSalary);
    setSalaryDirection('GROSS_TO_NET');
    showToast(`Đã đảo sang chiều GROSS → NET với mức lương gộp ${formatVND(last.grossSalary)}.`, 'success');
  }
}

function setInsuranceBaseMode(mode) {
  salaryCalcState.insMode = mode === 'CUSTOM' ? 'CUSTOM' : 'OFFICIAL';
  const officialRadio = document.getElementById('ins-mode-official');
  const customRadio = document.getElementById('ins-mode-custom');
  const customInput = document.getElementById('calc-custom-ins');

  if (officialRadio) officialRadio.checked = salaryCalcState.insMode === 'OFFICIAL';
  if (customRadio) customRadio.checked = salaryCalcState.insMode === 'CUSTOM';
  if (customInput) {
    customInput.disabled = salaryCalcState.insMode !== 'CUSTOM';
    if (salaryCalcState.insMode === 'CUSTOM' && (!customInput.value || Number(customInput.value) <= 0)) {
      const reg = SALARY_REGIMES[salaryCalcState.regimeKey];
      customInput.value = reg.regionalMinWages[salaryCalcState.region];
    }
  }
  calculateWorkerSalary();
}

function setSalaryRegion(regionKey) {
  if (!['I', 'II', 'III', 'IV'].includes(regionKey)) return;
  salaryCalcState.region = regionKey;

  const mapIdx = { I: 1, II: 2, III: 3, IV: 4 };
  [1, 2, 3, 4].forEach(idx => {
    const chip = document.getElementById(`region-chip-${idx}`);
    if (chip) {
      const active = mapIdx[regionKey] === idx;
      chip.classList.toggle('active', active);
      const radio = chip.querySelector('input[type="radio"]');
      if (radio) radio.checked = active;
    }
  });

  updateRegionStatDisplay();
  calculateWorkerSalary();
}

function toggleKcnOvertimeBox(forceState) {
  salaryCalcState.kcnOpen = typeof forceState === 'boolean' ? forceState : !salaryCalcState.kcnOpen;
  const body = document.getElementById('salary-kcn-body');
  const btn = document.getElementById('salary-kcn-toggle-btn');
  const label = document.getElementById('kcn-toggle-label');

  if (body) body.style.display = salaryCalcState.kcnOpen ? 'block' : 'none';
  if (btn) btn.setAttribute('aria-expanded', String(salaryCalcState.kcnOpen));
  if (label) label.textContent = salaryCalcState.kcnOpen ? '− Thu gọn bảng tính tăng ca' : '+ Mở bảng tính tăng ca';
}

function scrollToRegionExplanation() {
  const target = document.getElementById('salary-region-note');
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.add('pulse-highlight');
  setTimeout(() => target.classList.remove('pulse-highlight'), 2400);
}

function toggleSalaryFaq(btnEl) {
  const item = btnEl?.closest('.salary-faq-item');
  if (!item) return;
  const willOpen = !item.classList.contains('open');
  item.classList.toggle('open', willOpen);
  btnEl.setAttribute('aria-expanded', String(willOpen));
  const chevron = btnEl.querySelector('.faq-chevron');
  if (chevron) chevron.innerHTML = willOpen ? '&minus;' : '+';
}

function computeGrossToNet(grossInput, params) {
  const grossSalary = Math.max(0, Math.round(grossInput));
  const regime = SALARY_REGIMES[params.regimeKey] || SALARY_REGIMES['2026'];
  const minWageRegion = regime.regionalMinWages[params.region] || regime.regionalMinWages.I;

  const insSalaryRaw = params.insMode === 'CUSTOM' ? Math.max(0, params.customInsSalary) : grossSalary;
  const capBhxhBhyt = 20 * regime.baseSalaryStatutory;
  const capBhtn = 20 * minWageRegion;

  const bhxhBhytBase = Math.min(insSalaryRaw, capBhxhBhyt);
  const bhtnBase = Math.min(insSalaryRaw, capBhtn);

  // Khấu trừ bảo hiểm người lao động (10.5%)
  const empBhxh = Math.round(bhxhBhytBase * 0.08);
  const empBhyt = Math.round(bhxhBhytBase * 0.015);
  const empBhtn = Math.round(bhtnBase * 0.01);
  const empTotalIns = empBhxh + empBhyt + empBhtn;

  // Phụ cấp & Tiền tăng ca KCN (nếu có nhập)
  const allowance = Math.max(0, Math.round(params.allowance || 0));
  const otNormal = Math.max(0, params.otNormal || 0);
  const otSunday = Math.max(0, params.otSunday || 0);
  const otHoliday = Math.max(0, params.otHoliday || 0);

  const hourlyRate = grossSalary / 208;
  // Theo Khoản 1 Điều 4 Luật Thuế TNCN: phần 100% lương giờ gốc chịu thuế, phần chênh lệch (50%, 100%, 200%) miễn thuế TNCN
  const otBaseTaxable = Math.round(hourlyRate * (otNormal + otSunday + otHoliday));
  const otExemptPremium = Math.round(hourlyRate * (0.5 * otNormal + 1.0 * otSunday + 2.0 * otHoliday));
  const otTotalPay = otBaseTaxable + otExemptPremium;

  // Thu nhập trước thuế (tính trên thu nhập chịu thuế trừ bảo hiểm bắt buộc)
  const incomeBeforeTax = Math.max(0, grossSalary + otBaseTaxable - empTotalIns);
  const personalDeduction = regime.personalDeduction;
  const dependentDeduction = params.dependents * regime.dependentDeduction;
  const taxableIncome = Math.max(0, incomeBeforeTax - personalDeduction - dependentDeduction);

  // Tính thuế TNCN lũy tiến từng phần theo bậc của kỳ đang chọn
  let totalTax = 0;
  const bracketDetails = regime.taxBrackets.map(b => {
    const taxedInBracket = taxableIncome > b.min ? Math.min(taxableIncome, b.max) - b.min : 0;
    const taxInBracket = Math.round(taxedInBracket * b.rate);
    totalTax += taxInBracket;
    return {
      label: b.label,
      ratePercent: Math.round(b.rate * 100) + '%',
      taxedAmount: taxedInBracket,
      taxAmount: taxInBracket
    };
  });

  // Lương NET thực nhận
  const coreNetWithoutKcn = Math.max(0, grossSalary - empTotalIns - totalTax);
  const netSalary = Math.max(0, grossSalary + otTotalPay + allowance - empTotalIns - totalTax);

  // Chi phí người sử dụng lao động trả (21.5% bảo hiểm)
  const erBhxh = Math.round(bhxhBhytBase * 0.17);
  const erBhtnld = Math.round(bhxhBhytBase * 0.005);
  const erBhyt = Math.round(bhxhBhytBase * 0.03);
  const erBhtn = Math.round(bhtnBase * 0.01);
  const erTotalIns = erBhxh + erBhtnld + erBhyt + erBhtn;
  const erExtraKcn = allowance + otTotalPay;
  const erTotalCost = grossSalary + erTotalIns + erExtraKcn;

  return {
    regime,
    grossSalary,
    insSalaryRaw,
    minWageRegion,
    capBhxhBhyt,
    capBhtn,
    empBhxh,
    empBhyt,
    empBhtn,
    empTotalIns,
    allowance,
    otNormal,
    otSunday,
    otHoliday,
    otBaseTaxable,
    otExemptPremium,
    otTotalPay,
    incomeBeforeTax,
    personalDeduction,
    dependentDeduction,
    taxableIncome,
    bracketDetails,
    totalTax,
    coreNetWithoutKcn,
    netSalary,
    erBhxh,
    erBhtnld,
    erBhyt,
    erBhtn,
    erTotalIns,
    erExtraKcn,
    erTotalCost
  };
}

function solveNetToGross(targetNetInput, params) {
  const targetNet = Math.max(0, Math.round(targetNetInput));
  const zeroCheck = computeGrossToNet(0, params);
  if (targetNet <= zeroCheck.netSalary) {
    return zeroCheck;
  }

  let low = 0;
  let high = Math.max(targetNet * 2 + 50000000, 100000000);
  while (computeGrossToNet(high, params).netSalary < targetNet && high < 50000000000) {
    high *= 2;
  }

  for (let i = 0; i < 64; i++) {
    const mid = Math.floor((low + high) / 2);
    const res = computeGrossToNet(mid, params);
    if (res.netSalary < targetNet) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  let bestResult = computeGrossToNet(low, params);
  let bestDiff = Math.abs(bestResult.netSalary - targetNet);
  for (let g = Math.max(0, low - 5); g <= low + 5; g++) {
    const candidate = computeGrossToNet(g, params);
    const diff = Math.abs(candidate.netSalary - targetNet);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestResult = candidate;
    }
  }
  return bestResult;
}

function validateSalaryCalculatorInputs() {
  clearFormValidationErrors('salary-calc-section');
  const errBanner = document.getElementById('salary-validation-banner');
  if (errBanner) {
    errBanner.style.display = 'none';
    errBanner.innerHTML = '';
  }

  const errors = [];
  const rawIncomeStr = (document.getElementById('calc-base-salary')?.value ?? '').trim();
  const rawDepStr = (document.getElementById('calc-dependents')?.value ?? '0').trim();
  const rawCustomInsStr = (document.getElementById('calc-custom-ins')?.value ?? '0').trim();
  const rawAllowStr = (document.getElementById('calc-allowance')?.value ?? '0').trim();
  const rawOtNormStr = (document.getElementById('calc-ot-normal')?.value ?? '0').trim();
  const rawOtSunStr = (document.getElementById('calc-ot-sunday')?.value ?? '0').trim();
  const rawOtHolStr = (document.getElementById('calc-ot-holiday')?.value ?? '0').trim();

  const incomeVal = Number(rawIncomeStr);
  if (rawIncomeStr === '' || Number.isNaN(incomeVal)) {
    const msg = 'Vui lòng nhập mức Thu nhập hợp lệ bằng số (ví dụ: 15000000).';
    setFieldValidationError('calc-base-salary', msg);
    errors.push(msg);
  } else if (incomeVal < 0) {
    const msg = `Mức thu nhập không được là số âm (bạn đang nhập ${formatVND(incomeVal)}). Vui lòng nhập số từ 0 trở lên.`;
    setFieldValidationError('calc-base-salary', msg);
    errors.push(msg);
  } else if (incomeVal > 10000000000) {
    const msg = 'Mức thu nhập vượt quá giới hạn tính toán (tối đa 10.000.000.000 VNĐ/tháng).';
    setFieldValidationError('calc-base-salary', msg);
    errors.push(msg);
  }

  const depVal = rawDepStr === '' ? 0 : Number(rawDepStr);
  if (Number.isNaN(depVal) || depVal < 0) {
    const msg = 'Số người phụ thuộc không được là số âm. Vui lòng nhập từ 0 người trở lên.';
    setFieldValidationError('calc-dependents', msg);
    errors.push(msg);
  } else if (!Number.isInteger(depVal)) {
    const msg = 'Số người phụ thuộc phải là số nguyên (ví dụ: 0, 1, 2 người).';
    setFieldValidationError('calc-dependents', msg);
    errors.push(msg);
  } else if (depVal > 30) {
    const msg = 'Số người phụ thuộc tối đa trên bảng tính là 30 người.';
    setFieldValidationError('calc-dependents', msg);
    errors.push(msg);
  }

  let customInsVal = 0;
  if (salaryCalcState.insMode === 'CUSTOM') {
    customInsVal = Number(rawCustomInsStr);
    if (rawCustomInsStr === '' || Number.isNaN(customInsVal) || customInsVal < 0) {
      const msg = 'Mức lương đóng bảo hiểm tùy chỉnh không được để trống hoặc nhập số âm.';
      setFieldValidationError('calc-custom-ins', msg);
      errors.push(msg);
    }
  }

  const allowVal = rawAllowStr === '' ? 0 : Number(rawAllowStr);
  if (Number.isNaN(allowVal) || allowVal < 0) {
    const msg = 'Tiền phụ cấp không được là số âm. Vui lòng nhập từ 0 đ trở lên.';
    setFieldValidationError('calc-allowance', msg);
    errors.push(msg);
  }

  const otNormVal = rawOtNormStr === '' ? 0 : Number(rawOtNormStr);
  if (Number.isNaN(otNormVal) || otNormVal < 0 || otNormVal > 300) {
    const msg =
      otNormVal < 0
        ? 'Số giờ tăng ca ngày thường không được là số âm.'
        : 'Số giờ tăng ca ngày thường không hợp lệ (tối đa 300 giờ/tháng).';
    setFieldValidationError('calc-ot-normal', msg);
    errors.push(msg);
  }

  const otSunVal = rawOtSunStr === '' ? 0 : Number(rawOtSunStr);
  if (Number.isNaN(otSunVal) || otSunVal < 0 || otSunVal > 200) {
    const msg =
      otSunVal < 0
        ? 'Số giờ tăng ca ngày nghỉ không được là số âm.'
        : 'Số giờ tăng ca ngày nghỉ không hợp lệ (tối đa 200 giờ/tháng).';
    setFieldValidationError('calc-ot-sunday', msg);
    errors.push(msg);
  }

  const otHolVal = rawOtHolStr === '' ? 0 : Number(rawOtHolStr);
  if (Number.isNaN(otHolVal) || otHolVal < 0 || otHolVal > 200) {
    const msg =
      otHolVal < 0
        ? 'Số giờ tăng ca Lễ/Tết không được là số âm.'
        : 'Số giờ tăng ca Lễ/Tết không hợp lệ (tối đa 200 giờ/tháng).';
    setFieldValidationError('calc-ot-holiday', msg);
    errors.push(msg);
  }

  if (errors.length > 0 && errBanner) {
    errBanner.style.display = 'block';
    errBanner.innerHTML = `
      <div style="margin-bottom:4px;">⚠️ <strong>Không thể tính lương do thông tin nhập chưa hợp lệ:</strong></div>
      <ul style="margin:0 0 0 18px; list-style:disc; font-weight:500;">
        ${errors.map(e => `<li>${escapeHtml(e)}</li>`).join('')}
      </ul>
    `;
  }

  return {
    valid: errors.length === 0,
    incomeVal: Math.max(0, incomeVal || 0),
    depVal: Math.max(0, Math.trunc(depVal || 0)),
    customInsVal: Math.max(0, customInsVal || 0),
    allowVal: Math.max(0, allowVal || 0),
    otNormVal: Math.max(0, otNormVal || 0),
    otSunVal: Math.max(0, otSunVal || 0),
    otHolVal: Math.max(0, otHolVal || 0)
  };
}

function calculateWorkerSalary() {
  const check = validateSalaryCalculatorInputs();
  const regime = SALARY_REGIMES[salaryCalcState.regimeKey] || SALARY_REGIMES['2026'];
  const incomeHintEl = document.getElementById('calc-income-hint');
  const depHintEl = document.getElementById('calc-dep-hint');

  if (!check.valid) {
    if (incomeHintEl) incomeHintEl.textContent = 'Vui lòng sửa lại ô báo đỏ phía trên để xem bảng tính.';
    const netEl = document.getElementById('calc-net-result');
    if (netEl) netEl.textContent = 'Chờ nhập hợp lệ';
    return;
  }

  if (incomeHintEl) {
    const modePrefix = salaryCalcState.direction === 'GROSS_TO_NET' ? 'Lương GROSS đang nhập' : 'Lương NET mong muốn';
    incomeHintEl.textContent = `${modePrefix}: ${formatNumberPlain(check.incomeVal)} VNĐ/tháng`;
  }
  if (depHintEl) {
    depHintEl.textContent = `Giảm trừ gia cảnh người phụ thuộc: ${formatNumberPlain(check.depVal * regime.dependentDeduction)} đ/tháng`;
  }

  const params = {
    regimeKey: salaryCalcState.regimeKey,
    insMode: salaryCalcState.insMode,
    customInsSalary: check.customInsVal,
    region: salaryCalcState.region,
    dependents: check.depVal,
    allowance: check.allowVal,
    otNormal: check.otNormVal,
    otSunday: check.otSunVal,
    otHoliday: check.otHolVal
  };

  const res =
    salaryCalcState.direction === 'GROSS_TO_NET'
      ? computeGrossToNet(check.incomeVal, params)
      : solveNetToGross(check.incomeVal, params);

  salaryCalcState.lastComputedResult = res;

  // Cảnh báo pháp lý tham khảo nếu mức đóng BHXH dương nhưng thấp hơn lương tối thiểu vùng
  const advisoryEl = document.getElementById('salary-minwage-advisory');
  if (advisoryEl) {
    if (res.insSalaryRaw > 0 && res.insSalaryRaw < res.minWageRegion) {
      advisoryEl.style.display = 'block';
      advisoryEl.innerHTML = `
        <strong>Lưu ý mức lương tối thiểu vùng:</strong> Mức lương tính đóng BHXH hiện tại (<strong>${formatVND(res.insSalaryRaw)}</strong>) đang thấp hơn Mức lương tối thiểu <strong>Vùng ${salaryCalcState.region} (${formatVND(res.minWageRegion)})</strong> theo <strong>${escapeHtml(regime.minWageDocName)}</strong>. Đối với người lao động làm việc đủ thời giờ bình thường, doanh nghiệp không được trả thấp hơn mức tối thiểu vùng này.
      `;
    } else {
      advisoryEl.style.display = 'none';
      advisoryEl.innerHTML = '';
    }
  }

  // Cập nhật Banner Tóm tắt
  const modePill = document.getElementById('result-mode-pill');
  const regimeCap = document.getElementById('result-regime-caption');
  const sumGross = document.getElementById('sum-gross-display');
  const sumIns = document.getElementById('sum-ins-display');
  const sumTax = document.getElementById('sum-tax-display');
  const sumNet = document.getElementById('calc-net-result');
  const sumNetLabel = document.getElementById('sum-net-label');
  const extraKcnBadge = document.getElementById('sum-kcn-extra-badge');

  if (modePill) {
    modePill.innerHTML =
      salaryCalcState.direction === 'GROSS_TO_NET'
        ? 'Kết quả quy đổi: GROSS &rarr; NET'
        : 'Kết quả quy đổi ngược: NET &rarr; GROSS';
  }
  if (regimeCap) regimeCap.textContent = regime.captionText;
  if (sumGross) sumGross.textContent = formatVND(res.grossSalary);
  if (sumIns) sumIns.textContent = '- ' + formatVND(res.empTotalIns);
  if (sumTax) sumTax.textContent = '- ' + formatVND(res.totalTax);
  if (sumNet) sumNet.textContent = formatVND(res.netSalary);
  if (sumNetLabel) {
    sumNetLabel.textContent =
      salaryCalcState.direction === 'NET_TO_GROSS'
        ? 'Lương NET thực nhận (Mục tiêu)'
        : 'Lương NET thực nhận về tay';
  }

  const hasKcnExtras = res.allowance > 0 || res.otTotalPay > 0;
  if (extraKcnBadge) {
    if (hasKcnExtras) {
      extraKcnBadge.style.display = 'inline-block';
      extraKcnBadge.textContent = `Đã cộng ${formatVND(res.allowance + res.otTotalPay)} phụ cấp & tăng ca`;
    } else {
      extraKcnBadge.style.display = 'none';
      extraKcnBadge.textContent = '';
    }
  }

  // Render Bảng 1: Diễn giải chi tiết (VNĐ)
  const detailTbody = document.getElementById('tbody-salary-detail');
  if (detailTbody) {
    const kcnRowsHtml = hasKcnExtras
      ? `
        <tr>
          <td class="label-col">Tiền tăng ca chịu thuế (100% đơn giá giờ gốc)</td>
          <td class="val-col">+ ${formatNumberPlain(res.otBaseTaxable)}</td>
        </tr>
        <tr>
          <td class="label-col">Phần chênh lệch tăng ca miễn thuế TNCN (50% / 100% / 200%)</td>
          <td class="val-col" style="color:var(--jade-trust); font-weight:700;">+ ${formatNumberPlain(res.otExemptPremium)}</td>
        </tr>
        <tr>
          <td class="label-col">Phụ cấp ăn ca, xăng xe, nhà trọ (Không tính BHXH)</td>
          <td class="val-col" style="color:var(--cerulean-deep); font-weight:700;">+ ${formatNumberPlain(res.allowance)}</td>
        </tr>
      `
      : '';

    const netFormulaSub = hasKcnExtras
      ? '(Thu nhập trước thuế - Thuế TNCN + Phụ cấp & Chênh lệch tăng ca miễn thuế)'
      : '(Thu nhập trước thuế - Thuế thu nhập cá nhân)';

    detailTbody.innerHTML = `
      <tr class="row-highlight">
        <td class="label-col">Lương GROSS</td>
        <td class="val-col">${formatNumberPlain(res.grossSalary)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm xã hội (8%)</td>
        <td class="val-col">- ${formatNumberPlain(res.empBhxh)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm y tế (1.5%)</td>
        <td class="val-col">- ${formatNumberPlain(res.empBhyt)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm thất nghiệp (1%)</td>
        <td class="val-col">- ${formatNumberPlain(res.empBhtn)}</td>
      </tr>
      <tr class="row-highlight">
        <td class="label-col">Thu nhập trước thuế</td>
        <td class="val-col">${formatNumberPlain(res.incomeBeforeTax)}</td>
      </tr>
      <tr>
        <td class="label-col">Giảm trừ gia cảnh bản thân</td>
        <td class="val-col">- ${formatNumberPlain(res.personalDeduction)}</td>
      </tr>
      <tr>
        <td class="label-col">Giảm trừ gia cảnh người phụ thuộc (${check.depVal} người)</td>
        <td class="val-col">- ${formatNumberPlain(res.dependentDeduction)}</td>
      </tr>
      <tr class="row-highlight">
        <td class="label-col">Thu nhập chịu thuế</td>
        <td class="val-col">${formatNumberPlain(res.taxableIncome)}</td>
      </tr>
      <tr>
        <td class="label-col">Thuế thu nhập cá nhân (*)</td>
        <td class="val-col">- ${formatNumberPlain(res.totalTax)}</td>
      </tr>
      ${kcnRowsHtml}
      <tr class="row-net-final">
        <td class="label-col">
          Lương NET<br>
          <span style="font-size:12px; font-weight:500; color:#475569;">${netFormulaSub}</span>
        </td>
        <td class="val-col">${formatNumberPlain(res.netSalary)}</td>
      </tr>
    `;
  }

  // Render Bảng 2: (*) Chi tiết thuế thu nhập cá nhân (VNĐ)
  const taxTbody = document.getElementById('tbody-tax-brackets');
  if (taxTbody) {
    taxTbody.innerHTML = res.bracketDetails
      .map(
        b => `
        <tr class="${b.taxAmount > 0 ? 'active-tax-bracket' : ''}">
          <td style="text-align:left;">${escapeHtml(b.label)}</td>
          <td style="text-align:right;">${b.ratePercent}</td>
          <td style="text-align:right; font-variant-numeric:tabular-nums;">${formatNumberPlain(b.taxedAmount)}</td>
          <td style="text-align:right; font-variant-numeric:tabular-nums;">${formatNumberPlain(b.taxAmount)}</td>
        </tr>
      `
      )
      .join('');
  }

  // Render Bảng 3: Người sử dụng lao động trả (VNĐ)
  const erTbody = document.getElementById('tbody-employer-cost');
  if (erTbody) {
    const erKcnRow = hasKcnExtras
      ? `
        <tr>
          <td class="label-col">Phụ cấp &amp; Tiền tăng ca chi trả cho người lao động</td>
          <td class="val-col">${formatNumberPlain(res.erExtraKcn)}</td>
        </tr>
      `
      : '';

    erTbody.innerHTML = `
      <tr>
        <td class="label-col">Lương GROSS</td>
        <td class="val-col">${formatNumberPlain(res.grossSalary)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm xã hội (17%)</td>
        <td class="val-col">${formatNumberPlain(res.erBhxh)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm Tai nạn lao động - Bệnh nghề nghiệp (0.5%)</td>
        <td class="val-col">${formatNumberPlain(res.erBhtnld)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm y tế (3%)</td>
        <td class="val-col">${formatNumberPlain(res.erBhyt)}</td>
      </tr>
      <tr>
        <td class="label-col">Bảo hiểm thất nghiệp (1%)</td>
        <td class="val-col">${formatNumberPlain(res.erBhtn)}</td>
      </tr>
      ${erKcnRow}
      <tr class="row-highlight">
        <td class="label-col">Tổng cộng</td>
        <td class="val-col">${formatNumberPlain(res.erTotalCost)}</td>
      </tr>
    `;
  }
}

function applySalaryPreset(base, allow = 0, otNorm = 0, otSun = 0, extraOpts = {}) {
  const incomeEl = document.getElementById('calc-base-salary');
  const allowEl = document.getElementById('calc-allowance');
  const otNormEl = document.getElementById('calc-ot-normal');
  const otSunEl = document.getElementById('calc-ot-sunday');
  const otHolEl = document.getElementById('calc-ot-holiday');
  const depEl = document.getElementById('calc-dependents');

  if (incomeEl) incomeEl.value = base;
  if (allowEl) allowEl.value = allow || 0;
  if (otNormEl) otNormEl.value = otNorm || 0;
  if (otSunEl) otSunEl.value = otSun || 0;
  if (otHolEl) otHolEl.value = extraOpts.otHoliday || 0;
  if (depEl && typeof extraOpts.dependents === 'number') {
    depEl.value = extraOpts.dependents;
  }

  setInsuranceBaseMode('OFFICIAL');
  if (extraOpts.region) {
    setSalaryRegion(extraOpts.region);
  }
  if (extraOpts.openKcn || allow > 0 || otNorm > 0 || otSun > 0) {
    toggleKcnOvertimeBox(true);
  } else {
    toggleKcnOvertimeBox(false);
  }

  const targetMode = extraOpts.mode || 'GROSS_TO_NET';
  setSalaryDirection(targetMode);
  showToast('Đã áp dụng mức lương mẫu vào công cụ quy đổi.', 'success');
}

function openJobSalaryCalc(jobId) {
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;
  closeModal('modal-job-detail');

  // Ước tính mức lương GROSS trung bình từ khoảng lương niêm yết của vị trí tuyển dụng
  const avgGrossVnd = Math.round(((job.salaryMin + job.salaryMax) / 2) * 1000000);
  const locText = (job.location || '').toLowerCase();
  let inferredRegion = 'I';
  if (locText.includes('đà nẵng') || locText.includes('bắc giang') || locText.includes('cần thơ')) {
    inferredRegion = 'II';
  }

  applySalaryPreset(avgGrossVnd, 0, 0, 0, {
    mode: 'GROSS_TO_NET',
    dependents: 0,
    region: inferredRegion,
    openKcn: false
  });
  scrollToId('salary-calc-section');
}

/* ==========================================================================
   BỘ TẠO CV 1-CHẠM (LIVE PREVIEW & PHÂN BIỆT KHÁCH VÃNG LAI / NGƯỜI LAO ĐỘNG)
   ========================================================================== */

function renderCVStatusBanner() {
  const bannerEl = document.getElementById('cv-account-status-banner');
  if (!bannerEl) return;

  if (isLoggedCandidate()) {
    const u = appState.currentUser;
    bannerEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#ecfdf5; border:1px solid #a7f3d0; padding:11px 16px; border-radius:12px; font-size:13px; color:#065f46;">
        <div>
          <strong>✓ Đang đồng bộ với tài khoản Người lao động: ${escapeHtml(u.name)}</strong> (SĐT: ${escapeHtml(u.phone)}) — Hồ sơ CV này sẽ tự động đính kèm khi bạn Đặt lịch phỏng vấn.
        </div>
        <span class="badge badge-verified">Đã xác thực tài khoản</span>
      </div>
    `;
  } else if (isEmployerUser() || isAdminUser()) {
    const roleText = isEmployerUser() ? 'Nhà tuyển dụng (HR)' : 'Quản trị viên';
    bannerEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:var(--sky-wash); border:1px solid var(--line-sky); padding:11px 16px; border-radius:12px; font-size:13px; color:var(--ink-navy);">
        <div>
          <strong>Chế độ xem trước (${roleText}):</strong> Tờ khai Hồ sơ CV 1-Chạm chỉ lưu trữ chính thức trên tài khoản <strong>Người lao động</strong>.
        </div>
        <span class="badge badge-sky">Chỉ xem mẫu</span>
      </div>
    `;
  } else {
    bannerEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:var(--sky-wash); border:1px solid var(--line-sky); padding:11px 16px; border-radius:12px; font-size:13px; color:var(--ink-navy);">
        <div>
          <strong>Chế độ Khách vãng lai (Dùng thử tờ khai CV):</strong> Bạn có thể tự nhập thông tin bên dưới để xem trước mẫu CV, hoặc đăng nhập để lưu hồ sơ chính thức.
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" style="padding:5px 10px; font-size:12px; background:#fff;" onclick="fillSampleGuestCV()">
            Điền dữ liệu mẫu thử nghiệm
          </button>
          <a href="./dang-nhap/index.html" class="btn btn-primary btn-sm" style="padding:5px 10px; font-size:12px;">
            Đăng nhập lưu CV
          </a>
        </div>
      </div>
    `;
  }
}

function fillSampleGuestCV() {
  document.getElementById('cv-name').value = 'Lê Văn Bình';
  document.getElementById('cv-phone').value = '0968 123 456';
  document.getElementById('cv-title').value = 'Kỹ thuật viên Lắp ráp / Vận hành máy';
  document.getElementById('cv-location').value = 'Hà Nội / KCN Bắc Thăng Long';
  document.getElementById('cv-exp').value =
    '- 2 năm làm công nhân vận hành dây chuyền lắp ráp linh kiện điện tử tại KCN.\n- Đi làm chuyên cần, sẵn sàng làm theo ca và tăng ca.';
  document.getElementById('cv-skills').value = 'Chăm chỉ đúng giờ, Sức khỏe tốt, Đọc bản vẽ cơ bản, An toàn lao động 5S';
  document.getElementById('cv-edu').value = 'Tốt nghiệp THPT & Trung cấp Nghề Kỹ thuật';
  updateCVPreview();
  showToast('Đã điền dữ liệu mẫu vào tờ khai CV.', 'success');
}

function syncCVFormFromUser() {
  renderCVStatusBanner();
  const cv = getActiveCVProfile();
  document.getElementById('cv-name').value = cv.name || '';
  document.getElementById('cv-phone').value = cv.phone || '';
  document.getElementById('cv-title').value = cv.title || '';

  const locSelect = document.getElementById('cv-location');
  if (locSelect) {
    const matchingOpt = [...locSelect.options].find(o => o.value === cv.location);
    locSelect.value = matchingOpt ? cv.location : 'Hà Nội / KCN Bắc Thăng Long';
  }

  document.getElementById('cv-exp').value = cv.exp || '';
  document.getElementById('cv-skills').value = cv.skills || '';
  document.getElementById('cv-edu').value = cv.edu || '';
  updateCVPreview();
}

function updateCVPreview() {
  const rawName = (document.getElementById('cv-name')?.value || '').trim();
  const rawPhone = (document.getElementById('cv-phone')?.value || '').trim();
  const title = document.getElementById('cv-title')?.value || 'Lao động kỹ thuật / Sản xuất';
  const location = document.getElementById('cv-location')?.value || 'Hà Nội / KCN Bắc Thăng Long';
  const exp = document.getElementById('cv-exp')?.value || '';
  const skillsRaw = document.getElementById('cv-skills')?.value || '';
  const edu = document.getElementById('cv-edu')?.value || '';

  const displayName = rawName || (isLoggedCandidate() ? appState.currentUser.name : 'Họ và tên ứng viên (Chưa nhập)');
  const displayPhone = rawPhone || (isLoggedCandidate() ? (appState.currentUser.phone || 'Chưa nhập số điện thoại') : 'Chưa nhập số điện thoại');

  document.getElementById('preview-cv-name').textContent = displayName;
  document.getElementById('preview-cv-phone').textContent = displayPhone;
  document.getElementById('preview-cv-title').textContent = title;
  document.getElementById('preview-cv-location').textContent = location;
  document.getElementById('preview-cv-exp').textContent = exp;
  document.getElementById('preview-cv-edu').textContent = edu;

  const skillsArr = skillsRaw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  document.getElementById('preview-cv-skills').innerHTML = skillsArr
    .map(s => `<span class="cv-skill-tag">${escapeHtml(s)}</span>`)
    .join('');

  const updatedProfile = { name: rawName, phone: rawPhone, title, location, exp, skills: skillsRaw, edu };
  if (isLoggedCandidate()) {
    appState.currentUser.cvProfile = {
      ...updatedProfile,
      name: rawName || appState.currentUser.name,
      phone: rawPhone || appState.currentUser.phone
    };
  } else {
    appState.guestCVProfile = updatedProfile;
  }

  renderCandidateJobs();
}

function appendCVExp(sentence) {
  const expEl = document.getElementById('cv-exp');
  expEl.value = (expEl.value.trim() ? expEl.value.trim() + '\n' : '') + '- ' + sentence;
  updateCVPreview();
  showToast('Đã chèn thêm dòng kinh nghiệm vào hồ sơ.', 'success');
}

function addCVSkill(skill) {
  const skEl = document.getElementById('cv-skills');
  const current = skEl.value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (!current.includes(skill)) {
    current.push(skill);
    skEl.value = current.join(', ');
    updateCVPreview();
    showToast(`Đã thêm kỹ năng "${skill}".`, 'success');
  }
}

function saveCandidateCV() {
  clearFormValidationErrors('cv-builder-section');
  const rawName = (document.getElementById('cv-name')?.value || '').trim();
  const rawPhone = (document.getElementById('cv-phone')?.value || '').trim();
  const rawTitle = (document.getElementById('cv-title')?.value || '').trim();

  const errors = [];
  if (!rawName) {
    const msg = 'Vui lòng nhập Họ và tên trong Hồ sơ CV 1-Chạm (không được để trống).';
    setFieldValidationError('cv-name', msg);
    errors.push(msg);
  } else if (rawName.length < 3) {
    const msg = 'Họ và tên trong Hồ sơ CV phải có ít nhất 3 ký tự.';
    setFieldValidationError('cv-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(rawPhone, 'Số điện thoại trong CV');
  if (!phoneCheck.valid) {
    setFieldValidationError('cv-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  if (!rawTitle) {
    const msg = 'Vui lòng nhập Vị trí công việc mong muốn trong CV.';
    setFieldValidationError('cv-title', msg);
    errors.push(msg);
  }

  if (errors.length > 0) {
    showToast(errors[0], 'warning');
    return;
  }

  updateCVPreview();
  if (!isLoggedCandidate()) {
    saveAppState();
    requireCandidateLogin(
      'Đăng nhập để Lưu hồ sơ CV 1-Chạm',
      'Bản nháp CV bạn vừa nhập đã được giữ lại tạm thời. Vui lòng đăng nhập hoặc đăng ký tài khoản <strong>Người lao động</strong> để lưu chính thức hồ sơ CV này và dùng để Đặt lịch phỏng vấn.',
      () => {
        saveCandidateCV();
      },
      'Lưu hồ sơ CV 1-Chạm'
    );
    return;
  }

  if (appState.currentUser.cvProfile.name) {
    appState.currentUser.name = appState.currentUser.cvProfile.name;
  }
  if (appState.currentUser.cvProfile.phone) {
    appState.currentUser.phone = appState.currentUser.cvProfile.phone;
  }
  syncCurrentUserToUsersList();
  saveAppState();
  renderHeaderAuthArea();
  renderCVStatusBanner();
  showToast('Đã lưu hồ sơ CV vào tài khoản Người lao động và cập nhật điểm % phù hợp.', 'success');
}

/* ==========================================================================
   ĐẶT LỊCH ỨNG TUYỂN & CẬP NHẬT MENU LỊCH HẸN BÊN PHẢI
   ========================================================================== */

function openScheduleModal(jobId) {
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  if (!isLoggedCandidate()) {
    requireCandidateLogin(
      `Đăng nhập để Đặt lịch phỏng vấn`,
      `Để đặt lịch phỏng vấn vị trí <strong>${escapeHtml(job.title)}</strong> tại <strong>${escapeHtml(job.company)}</strong> và theo dõi trạng thái duyệt lịch ở menu góc phải, vui lòng đăng nhập tài khoản Người lao động.`,
      () => openScheduleModal(job.id),
      'Đặt lịch phỏng vấn'
    );
    return;
  }

  document.getElementById('sched-job-id').value = job.id;
  document.getElementById('sched-job-title-display').textContent = job.title;
  document.getElementById('sched-job-company-display').textContent = `${job.company} — Lương: ${job.salaryMin} – ${job.salaryMax} triệu/tháng`;

  const cv = getActiveCVProfile();
  const existingInt = getMyCandidateInterviews().find(i => i.jobId === job.id);

  document.getElementById('sched-cand-name').value = cv.name || appState.currentUser.name || '';
  document.getElementById('sched-cand-phone').value = cv.phone || appState.currentUser.phone || '';

  const todayIso = getTodayLocalIsoDate();
  const schedDateInput = document.getElementById('sched-date');
  schedDateInput.min = todayIso;

  if (existingInt && existingInt.date >= todayIso) {
    schedDateInput.value = existingInt.date;
  } else {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 2);
    const y = tomorrow.getFullYear();
    const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const d = String(tomorrow.getDate()).padStart(2, '0');
    schedDateInput.value = `${y}-${m}-${d}`;
  }

  openModal('modal-schedule');
}

function submitCandidateSchedule(e) {
  e.preventDefault();
  if (!isLoggedCandidate()) return;
  clearFormValidationErrors('modal-schedule');

  const jobId = document.getElementById('sched-job-id').value;
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  const candidateName = document.getElementById('sched-cand-name').value.trim();
  const candidatePhone = document.getElementById('sched-cand-phone').value.trim();
  const date = document.getElementById('sched-date').value;
  const slot = document.querySelector('input[name="sched-slot"]:checked')?.value || 'Ca Sáng (08:30 - 11:00)';
  const mode = document.querySelector('input[name="sched-mode"]:checked')?.value || 'Phỏng vấn trực tuyến (Online)';

  const errors = [];
  if (!candidateName) {
    const msg = 'Vui lòng nhập Họ và tên ứng viên đặt lịch (không được để trống).';
    setFieldValidationError('sched-cand-name', msg);
    errors.push(msg);
  } else if (candidateName.length < 3) {
    const msg = 'Họ và tên ứng viên phải có ít nhất 3 ký tự.';
    setFieldValidationError('sched-cand-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(candidatePhone, 'Số điện thoại nhận lịch');
  if (!phoneCheck.valid) {
    setFieldValidationError('sched-cand-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  const todayIso = getTodayLocalIsoDate();
  if (!date) {
    const msg = 'Vui lòng chọn Ngày phỏng vấn mong muốn.';
    setFieldValidationError('sched-date', msg);
    errors.push(msg);
  } else if (date < todayIso) {
    const msg = `Ngày phỏng vấn không được nằm trong quá khứ (vui lòng chọn từ ngày ${todayIso} trở đi).`;
    setFieldValidationError('sched-date', msg);
    errors.push(msg);
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-schedule', errors);
    return;
  }

  const candId = appState.currentUser.id;
  const existingInt = (appState.interviews || []).find(i => i.jobId === job.id && i.candidateUserId === candId);

  if (existingInt) {
    existingInt.candidateName = candidateName;
    existingInt.candidatePhone = candidatePhone;
    existingInt.date = date;
    existingInt.slot = slot;
    existingInt.mode = mode;
    existingInt.status = 'PENDING';
    existingInt.hiddenByCandidate = false;
    existingInt.employerNote = `Ứng viên vừa cập nhật lại lịch hẹn sang ${slot} ngày ${date}. Đang chờ HR xác nhận.`;
    existingInt.cvSnapshot = { ...getActiveCVProfile(), name: candidateName, phone: candidatePhone };

    pushNotification(
      'employer',
      `Ứng viên cập nhật giờ hẹn: ${candidateName}`,
      `Đổi sang ${slot} ngày ${date} cho vị trí ${job.title}.`,
      { targetUserId: job.employerUserId || 'USR-EMP-1', actionType: 'schedule', jobId: job.id }
    );
    showToast('Đã cập nhật lại khung giờ phỏng vấn. Xem tại menu Lịch hẹn góc phải.', 'success');
  } else {
    const newInterview = {
      id: 'INT-' + Math.floor(100 + Math.random() * 900),
      candidateUserId: candId,
      employerUserId: job.employerUserId || 'USR-EMP-1',
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      candidateName,
      candidatePhone,
      date,
      slot,
      mode,
      status: 'PENDING',
      employerNote: 'Lịch hẹn đã gửi tới phòng Nhân sự. Vui lòng chờ doanh nghiệp xác nhận.',
      cvSnapshot: { ...getActiveCVProfile(), name: candidateName, phone: candidatePhone }
    };

    appState.interviews.unshift(newInterview);
    pushNotification(
      'employer',
      `Lịch phỏng vấn mới: ${candidateName}`,
      `Ứng viên đăng ký khung giờ ${slot} ngày ${date} cho vị trí ${job.title}.`,
      { targetUserId: job.employerUserId || 'USR-EMP-1', actionType: 'schedule', jobId: job.id }
    );
    showToast('Đã đặt lịch phỏng vấn thành công! Xem trạng thái ở menu Lịch hẹn góc phải.', 'success');
  }

  closeModal('modal-schedule');
  saveAppState();
  renderHeaderAuthArea();
  renderCandidateJobs();
  openScheduleDropdown();
}

function candidateAcceptReschedule(interviewId) {
  const item = appState.interviews.find(i => i.id === interviewId);
  if (!item) return;
  item.status = 'CONFIRMED';
  item.employerNote = 'Ứng viên đã đồng ý khung giờ mới do doanh nghiệp đề xuất.';
  pushNotification('employer', 'Ứng viên đồng ý giờ hẹn mới', `${item.candidateName} đã xác nhận lịch phỏng vấn mới.`, {
    targetUserId: item.employerUserId || 'USR-EMP-1',
    actionType: 'schedule',
    jobId: item.jobId
  });
  saveAppState();
  renderHeaderAuthArea();
  openScheduleDropdown();
  showToast('Đã xác nhận đồng ý khung giờ phỏng vấn mới.', 'success');
}

function cancelCandidateInterview(interviewId) {
  const item = (appState.interviews || []).find(i => i.id === interviewId);
  if (!item) return;

  item.status = 'CANCELLED';
  item.employerNote =
    'Bạn đã chủ động huỷ lịch hẹn này. Bạn có thể bấm "Đặt lại lịch" bất cứ lúc nào hoặc "Xoá khỏi danh sách".';

  // Báo thông báo ngay cho HR để tránh chờ phỏng vấn
  pushNotification(
    'employer',
    `Ứng viên báo huỷ lịch hẹn: ${item.candidateName}`,
    `Ứng viên vừa báo huỷ lịch phỏng vấn ngày ${item.date} (${item.slot}) vị trí ${item.jobTitle}.`,
    {
      targetUserId: item.employerUserId || 'USR-EMP-1',
      actionType: 'schedule',
      jobId: item.jobId
    }
  );

  // Tự động ghi nhận lời nhắn lịch sự vào Hộp thư Chat để HR nắm bắt
  if (!appState.messages) appState.messages = [];
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  appState.messages.push({
    id: 'MSG-' + Math.floor(1000 + Math.random() * 9000),
    jobId: item.jobId,
    jobTitle: item.jobTitle,
    company: item.company,
    employerUserId: item.employerUserId || 'USR-EMP-1',
    candidateUserId: item.candidateUserId,
    candidateName: item.candidateName,
    candidatePhone: item.candidatePhone,
    senderRole: 'candidate',
    senderName: item.candidateName,
    text: `📅 [Thông báo Huỷ lịch hẹn] Em xin phép tạm huỷ lịch phỏng vấn ngày ${item.date} (${item.slot}) vị trí ${item.jobTitle}. Mong phòng Nhân sự thông cảm ạ!`,
    time: timeStr,
    readByCandidate: true,
    readByEmployer: false
  });

  saveAppState();
  renderHeaderAuthArea();
  renderCandidateJobs();
  renderFloatingChatWidget();
  openScheduleDropdown();
  showToast(
    'Đã chuyển trạng thái sang "Đã huỷ hẹn" và gửi thông báo cho HR. Bạn có thể Đặt lại lịch hoặc Xoá khỏi danh sách.',
    'warning'
  );
}

function removeCandidateInterview(interviewId) {
  const item = (appState.interviews || []).find(i => i.id === interviewId);
  if (!item) return;

  // Ẩn khỏi danh sách của ứng viên nhưng vẫn lưu trạng thái CANCELLED bên Bàn làm việc HR để HR theo dõi
  item.status = 'CANCELLED';
  item.hiddenByCandidate = true;

  saveAppState();
  renderHeaderAuthArea();
  renderCandidateJobs();
  openScheduleDropdown();
  showToast(`Đã xoá phiếu hẹn "${item.jobTitle}" khỏi danh sách Lịch hẹn của bạn.`, 'success');
}

/* ==========================================================================
   BÁO CÁO TIN VI PHẠM 3 KHÔNG (CHỈ DÀNH CHO TÀI KHOẢN NGƯỜI LAO ĐỘNG XÁC THỰC)
   - Khách vãng lai: Yêu cầu đăng nhập tài khoản Người lao động (chống spam ẩn danh)
   - Tài khoản Doanh nghiệp (employer): Chặn tuyệt đối (chống đối thủ chơi xấu)
   - Tài khoản Quản trị (admin): Điều hướng sang Trung tâm Quản trị xử lý trực tiếp
   ========================================================================== */

function openReportModal(jobId = '') {
  if (isAdminUser()) {
    window.location.href = './quan-tri-vien/index.html?tab=reports';
    return false;
  }

  if (isEmployerUser()) {
    showToast(
      'Tài khoản Doanh nghiệp không được phép gửi báo cáo vi phạm đối với tin tuyển dụng khác (cơ chế bảo vệ minh bạch chỉ dành cho Người lao động).',
      'warning'
    );
    return false;
  }

  if (!isLoggedCandidate()) {
    requireCandidateLogin(
      'Đăng nhập tài khoản Người lao động để Báo cáo',
      'Để chống báo cáo ảo ẩn danh và giúp Ban Kiểm duyệt đối chứng thông tin trong vòng 2 giờ làm việc, chỉ tài khoản <strong>Người lao động đã đăng nhập</strong> mới có quyền gửi báo cáo vi phạm 3 KHÔNG.',
      () => openReportModal(jobId),
      'Báo cáo tin vi phạm 3 KHÔNG'
    );
    return false;
  }

  clearFormValidationErrors('modal-report');
  const user = appState.currentUser;

  const verifiedBox = document.getElementById('report-verified-candidate-box');
  if (verifiedBox) {
    verifiedBox.innerHTML = `
      <div style="font-weight:700; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <span>🛡️ Người phản ánh: ${escapeHtml(user.name)} (${escapeHtml(user.id)})</span>
        <span>Số điện thoại đối chứng: <strong>${escapeHtml(user.phone || 'Đã xác thực')}</strong></span>
      </div>
      <div style="font-size:11.5px; margin-top:3px; color:#047857;">
        Thông tin cá nhân của bạn được Ban Kiểm duyệt bảo mật tuyệt đối với nhà tuyển dụng bị phản ánh.
      </div>
    `;
  }

  const selectEl = document.getElementById('report-job-select');
  const listedJobs = (appState.jobs || []).filter(j => j.status === 'APPROVED' || j.id === jobId);
  if (selectEl) {
    const options = [
      `<option value="">-- Chọn tin tuyển dụng / doanh nghiệp cần phản ánh --</option>`,
      ...listedJobs.map(
        j =>
          `<option value="${escapeHtml(j.id)}">${escapeHtml(j.title)} — ${escapeHtml(j.company)} (MST: ${escapeHtml(j.mst || 'Chưa rõ')})</option>`
      )
    ];
    selectEl.innerHTML = options.join('');
    selectEl.value = jobId && listedJobs.some(j => j.id === jobId) ? jobId : '';
  }

  const detailEl = document.getElementById('report-detail');
  if (detailEl) {
    detailEl.value = '';
  }

  openModal('modal-report');
  return true;
}

function submitCandidateReport(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-report');

  if (!isLoggedCandidate()) {
    closeModal('modal-report');
    openReportModal();
    return;
  }

  const user = appState.currentUser;
  const selectEl = document.getElementById('report-job-select');
  const jobId = (selectEl?.value || '').trim();
  const job = (appState.jobs || []).find(j => j.id === jobId);
  const reasonVal = document.getElementById('report-reason')?.value || 'Vi phạm quy chuẩn 3 KHÔNG';
  const detailVal = (document.getElementById('report-detail')?.value || '').trim();

  const errors = [];
  if (!job) {
    const msg = 'Vui lòng chọn cụ thể Tin tuyển dụng / Doanh nghiệp bạn muốn phản ánh vi phạm.';
    setFieldValidationError('report-job-select', msg);
    errors.push(msg);
  }

  if (!detailVal) {
    const msg = 'Vui lòng nhập Chi tiết sự việc thực tế để Ban Kiểm duyệt đối chứng (không được để trống).';
    setFieldValidationError('report-detail', msg);
    errors.push(msg);
  } else if (detailVal.length < 15) {
    const msg = 'Chi tiết sự việc cần mô tả rõ ràng ít nhất 15 ký tự (thời điểm, người trao đổi hoặc khoản phí bị yêu cầu).';
    setFieldValidationError('report-detail', msg);
    errors.push(msg);
  }

  if (job) {
    const duplicateOpenReport = (appState.reports || []).find(
      r =>
        r.status === 'OPEN' &&
        (r.reporterUserId === user.id || (user.phone && String(r.reporter || '').includes(user.phone))) &&
        (r.jobId === job.id || (!r.jobId && r.targetCompany === job.company))
    );
    if (duplicateOpenReport) {
      const dupMsg = `Bạn đã gửi báo cáo cho "${job.title} — ${job.company}" (Mã: ${duplicateOpenReport.id}) và Ban Kiểm duyệt đang xác minh. Vui lòng không gửi trùng lặp.`;
      errors.push(dupMsg);
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-report', errors);
    return;
  }

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} hôm nay`;

  if (!appState.reports) appState.reports = [];
  appState.reports.unshift({
    id: 'REP-' + Math.floor(100 + Math.random() * 900),
    time: timeStr,
    reporterUserId: user.id,
    reporterRole: 'candidate',
    reporter: `${user.name} (${user.phone ? 'SĐT: ' + user.phone : 'Email: ' + user.email})`,
    jobId: job.id,
    jobTitle: job.title,
    targetCompany: job.company,
    reason: reasonVal,
    detail: detailVal,
    status: 'OPEN'
  });

  pushNotification(
    'admin',
    `Báo cáo 3 KHÔNG từ ứng viên ${user.name}`,
    `Phản ánh tin "${job.title}" (${job.company}): ${reasonVal}`
  );
  closeModal('modal-report');
  saveAppState();
  showToast('Đã gửi báo cáo xác thực tới Ban Kiểm duyệt ViecLamViet (Xử lý trong 2 giờ làm việc).', 'warning');
}

function selectRadioCard(labelEl) {
  const parent = labelEl.parentElement;
  if (parent) {
    parent.querySelectorAll('.radio-card-label').forEach(l => l.classList.remove('selected'));
  }
  labelEl.classList.add('selected');
}
