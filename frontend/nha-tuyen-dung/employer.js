/* ==========================================================================
   NHA-TUYEN-DUNG/EMPLOYER.JS — LOGIC PHÂN HỆ DOANH NGHIỆP (VIECLAMVIET)
   ========================================================================== */

let currentEmployer = null;
let employerInterviewFilter = 'ALL';
let activeHrChatThreadKey = null;

const DEFAULT_EMPLOYER_PERKS = [
  'Bao cơm 2 bữa',
  'Đóng BHXH ngay',
  'Có xe đưa đón',
  'Thưởng chuyên cần'
];

const STANDARD_EMPLOYER_PERK_OPTIONS = [
  'Bao cơm 2 bữa',
  'Bao cơm trưa',
  'Có xe đưa đón',
  'Ký túc xá miễn phí',
  'Đóng BHXH ngay',
  'Thưởng chuyên cần',
  'Phụ cấp xăng xe & nhà trọ',
  'Không yêu cầu kinh nghiệm',
  'Nhận việc ngay',
  'Phỏng vấn ngoài giờ',
  'Lương tháng 13 + Thưởng quý',
  'Nghỉ Thứ 7 & Chủ Nhật',
  'Phụ cấp ca đêm / độc hại',
  'Khám sức khỏe & Du lịch năm'
];

let empSelectedPerks = [...DEFAULT_EMPLOYER_PERKS];
let empCustomAddedPerks = [];

function bootEmployerPortal() {
  populateDynamicCatalogsInDOM();
  currentEmployer = enforcePortalRoleAccess('employer');
  if (!currentEmployer) return;

  renderPortalHeader('Bàn làm việc Nhà tuyển dụng', 'Quản lý tin đăng, lịch phỏng vấn & hộp thư chat 2 chiều', currentEmployer);
  syncEmployerSidebarInfo();
  renderEmpPerksSelector();
  renderEmployerDashboard();

  // Mở sẵn tab nếu URL có ?tab=chat hoặc ?tab=jobs
  const params = new URLSearchParams(window.location.search);
  const requestedTab = params.get('tab');
  if (requestedTab === 'chat' || requestedTab === 'jobs' || requestedTab === 'interviews') {
    switchEmployerTab(requestedTab);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  bootEmployerPortal();

  if (typeof registerMongoHydrationCallback === 'function') {
    registerMongoHydrationCallback(() => {
      bootEmployerPortal();
    });
  }

  // Đóng menu Quyền lợi & Phụ cấp khi bấm ra ngoài hoặc nhấn phím Escape
  document.addEventListener('click', e => {
    const wrap = document.getElementById('emp-perks-multiselect-wrap');
    if (wrap && !wrap.contains(e.target)) {
      closeEmpPerksDropdown();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeEmpPerksDropdown();
    }
  });

  // Đồng bộ thời gian thực khi Ứng viên nhắn tin từ tab khác
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY || e.key === SESSION_USER_KEY) {
      appState = loadAppState();
      bootEmployerPortal();
    }
  });
});

function syncEmployerSidebarInfo() {
  if (!currentEmployer) return;
  const compEl = document.getElementById('emp-sidebar-company');
  const subEl = document.getElementById('emp-sidebar-sub');
  const hrEl = document.getElementById('emp-sidebar-hr');
  const mstInput = document.getElementById('emp-job-mst');

  if (compEl) compEl.textContent = currentEmployer.companyName;
  if (subEl) subEl.textContent = `MST ${currentEmployer.mst} · ${currentEmployer.location || ''}`;
  if (hrEl) hrEl.textContent = `Phụ trách Nhân sự: ${currentEmployer.name}`;
  if (mstInput && !document.getElementById('emp-editing-job-id')?.value) {
    mstInput.value = currentEmployer.mst;
  }

  const compRecord = appState.companies.find(c => c.mst === currentEmployer.mst || c.id === currentEmployer.companyId);
  const mstBadge = document.getElementById('emp-sidebar-mst-badge');
  if (mstBadge) {
    if (compRecord && compRecord.status !== 'VERIFIED') {
      mstBadge.className = 'badge badge-pending';
      mstBadge.textContent = 'MST chờ xác thực';
    } else {
      mstBadge.className = 'badge badge-verified';
      mstBadge.textContent = 'Đã xác thực MST';
    }
  }
}

function openEmployerAccountModal() {
  if (!currentEmployer) return;
  document.getElementById('emp-acct-company').value = currentEmployer.companyName || '';
  document.getElementById('emp-acct-mst').value = currentEmployer.mst || '';
  document.getElementById('emp-acct-name').value = currentEmployer.name || '';
  document.getElementById('emp-acct-phone').value = currentEmployer.phone || '';
  document.getElementById('emp-acct-email').value = currentEmployer.email || '';
  document.getElementById('emp-acct-password').value = '';

  const locSelect = document.getElementById('emp-acct-location');
  if (locSelect) {
    const matchOpt = [...locSelect.options].find(o => o.value === currentEmployer.location);
    locSelect.value = matchOpt ? currentEmployer.location : 'Hà Nội / KCN Bắc Thăng Long';
  }
  renderPasswordRulesChecklist('emp-acct-password', 'emp-acct-pw-checklist');

  openModal('modal-employer-account');
}

function submitEmployerAccountUpdate(e) {
  e.preventDefault();
  if (!currentEmployer) return;
  clearFormValidationErrors('modal-employer-account');

  const oldCompanyName = currentEmployer.companyName;
  const newCompany = document.getElementById('emp-acct-company').value.trim();
  const newMst = document.getElementById('emp-acct-mst').value.trim();
  const newLocation = document.getElementById('emp-acct-location').value;
  const newName = document.getElementById('emp-acct-name').value.trim();
  const newPhone = document.getElementById('emp-acct-phone').value.trim();
  const newEmail = document.getElementById('emp-acct-email').value.trim();
  const rawPassword = document.getElementById('emp-acct-password').value;

  const errors = [];
  if (!newCompany) {
    const msg = 'Vui lòng nhập Tên Pháp nhân Doanh nghiệp (không được để trống).';
    setFieldValidationError('emp-acct-company', msg);
    errors.push(msg);
  } else if (newCompany.length < 5) {
    const msg = 'Tên Pháp nhân Doanh nghiệp phải có ít nhất 5 ký tự.';
    setFieldValidationError('emp-acct-company', msg);
    errors.push(msg);
  }

  const mstCheck = validateMstVN(newMst, 'Mã số thuế (MST)');
  if (!mstCheck.valid) {
    setFieldValidationError('emp-acct-mst', mstCheck.message);
    errors.push(mstCheck.message);
  }

  if (!newName) {
    const msg = 'Vui lòng nhập Họ tên Phụ trách Nhân sự (HR).';
    setFieldValidationError('emp-acct-name', msg);
    errors.push(msg);
  } else if (newName.length < 3) {
    const msg = 'Họ tên Phụ trách Nhân sự (HR) phải có ít nhất 3 ký tự.';
    setFieldValidationError('emp-acct-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(newPhone, 'Số điện thoại Liên hệ Tuyển dụng');
  if (!phoneCheck.valid) {
    setFieldValidationError('emp-acct-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  if (newEmail) {
    const emailCheck = validateEmailVN(newEmail, 'Email Phòng Nhân sự');
    if (!emailCheck.valid) {
      setFieldValidationError('emp-acct-email', emailCheck.message);
      errors.push(emailCheck.message);
    }
  }

  if (rawPassword.length > 0) {
    const pwCheck = validatePasswordStrict(rawPassword, 'Mật khẩu mới của HR');
    if (!pwCheck.valid) {
      setFieldValidationError('emp-acct-password', pwCheck.message);
      errors.push(pwCheck.message);
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-employer-account', errors);
    return;
  }

  currentEmployer.companyName = newCompany;
  currentEmployer.mst = newMst;
  currentEmployer.location = newLocation;
  currentEmployer.name = newName;
  currentEmployer.phone = newPhone;
  currentEmployer.email = newEmail;
  if (rawPassword.length > 0) {
    setUserPasswordHash(currentEmployer, rawPassword);
  }

  // Đồng bộ vào danh sách users và currentUser
  const idx = (appState.users || []).findIndex(u => u.id === currentEmployer.id);
  if (idx !== -1) {
    appState.users[idx] = { ...appState.users[idx], ...currentEmployer };
  }
  if (appState.currentUser && appState.currentUser.id === currentEmployer.id) {
    appState.currentUser = { ...appState.currentUser, ...currentEmployer };
  }

  // Đồng bộ tên doanh nghiệp vào bảng companies, jobs và interviews của doanh nghiệp này
  const compRec = (appState.companies || []).find(c => c.id === currentEmployer.companyId || c.name === oldCompanyName);
  if (compRec) {
    compRec.name = newCompany;
    compRec.mst = newMst;
  }
  (appState.jobs || []).forEach(j => {
    if (j.employerUserId === currentEmployer.id || j.company === oldCompanyName) {
      j.company = newCompany;
      j.mst = newMst;
    }
  });
  (appState.interviews || []).forEach(i => {
    if (i.employerUserId === currentEmployer.id || i.company === oldCompanyName) {
      i.company = newCompany;
    }
  });

  saveAppState();
  closeModal('modal-employer-account');
  renderPortalHeader('Bàn làm việc Nhà tuyển dụng', 'Quản lý tin đăng, lịch phỏng vấn & hộp thư chat 2 chiều', currentEmployer);
  syncEmployerSidebarInfo();
  renderEmployerDashboard();
  showToast('Đã cập nhật Hồ sơ Doanh nghiệp & Tài khoản HR thành công!', 'success');
}

function switchEmployerTab(tab) {
  const secInterviews = document.getElementById('emp-section-interviews');
  const secChat = document.getElementById('emp-section-chat');
  const secJobs = document.getElementById('emp-section-jobs');

  if (secInterviews) secInterviews.style.display = tab === 'interviews' ? 'block' : 'none';
  if (secChat) secChat.style.display = tab === 'chat' ? 'block' : 'none';
  if (secJobs) secJobs.style.display = tab === 'jobs' ? 'block' : 'none';

  document.getElementById('emp-nav-interviews')?.classList.toggle('active', tab === 'interviews');
  document.getElementById('emp-nav-chat')?.classList.toggle('active', tab === 'chat');
  document.getElementById('emp-nav-jobs')?.classList.toggle('active', tab === 'jobs');

  if (typeof setActivePortalHeaderTab === 'function') {
    setActivePortalHeaderTab(tab);
  }

  if (tab === 'chat') {
    renderHrMessengerSection();
  }
}

function setEmployerIntFilter(st) {
  employerInterviewFilter = st;
  renderEmployerDashboard();
}

/* ==========================================================================
   XÂY DỰNG DANH SÁCH HỘI THOẠI CHAT 2 CHIỀU GIỮA HR & ỨNG VIÊN
   ========================================================================== */
function getEmployerChatThreads() {
  const companyName = currentEmployer?.companyName || 'Công ty TNHH Điện tử VinaTech';
  const myJobs = appState.jobs.filter(
    j => !currentEmployer || j.company === companyName || j.employerUserId === currentEmployer.id
  );
  const myJobIds = new Set(myJobs.map(j => j.id));

  const myInterviews = appState.interviews.filter(
    i => !currentEmployer || i.company === companyName || i.employerUserId === currentEmployer.id || myJobIds.has(i.jobId)
  );
  const myMessages = (appState.messages || []).filter(
    m => !currentEmployer || m.company === companyName || m.employerUserId === currentEmployer.id || myJobIds.has(m.jobId)
  );

  const threadMap = new Map();

  // 1. Khởi tạo hội thoại từ danh sách ứng viên đặt lịch
  myInterviews.forEach(intItem => {
    const candId = intItem.candidateUserId || 'USR-CAND-1';
    const jobId = intItem.jobId || 'JOB-101';
    const key = `${candId}__${jobId}`;
    if (!threadMap.has(key)) {
      threadMap.set(key, {
        key,
        candidateUserId: candId,
        candidateName: intItem.candidateName,
        candidatePhone: intItem.candidatePhone || '0987654321',
        jobId,
        jobTitle: intItem.jobTitle,
        company: intItem.company,
        interviewId: intItem.id,
        messages: []
      });
    }
  });

  // 2. Gộp tất cả tin nhắn 2 chiều vào đúng hội thoại của từng ứng viên theo vị trí công việc
  myMessages.forEach(msg => {
    const candId = msg.candidateUserId || 'USR-CAND-1';
    const matchedJob = appState.jobs.find(j => j.id === msg.jobId) || myJobs[0] || appState.jobs[0];
    const jobId = msg.jobId || (matchedJob ? matchedJob.id : 'JOB-101');
    const key = `${candId}__${jobId}`;

    const candName = (
      msg.candidateName ||
      (msg.senderRole === 'candidate' ? msg.senderName : '') ||
      'Nguyễn Văn An'
    ).trim();

    if (!threadMap.has(key)) {
      threadMap.set(key, {
        key,
        candidateUserId: candId,
        candidateName: candName,
        candidatePhone: msg.candidatePhone || '0987654321',
        jobId,
        jobTitle: msg.jobTitle || (matchedJob ? matchedJob.title : 'Nhân viên Lắp ráp Linh kiện Điện tử'),
        company: msg.company || (matchedJob ? matchedJob.company : companyName),
        interviewId: null,
        messages: []
      });
    }
    threadMap.get(key).messages.push(msg);
  });

  return Array.from(threadMap.values());
}

function renderHrMessengerSection() {
  const threads = getEmployerChatThreads();
  const waitingReplyCount = threads.filter(t => {
    const last = t.messages[t.messages.length - 1];
    return last && last.senderRole === 'candidate';
  }).length;

  const badgeEl = document.getElementById('emp-chat-badge');
  if (badgeEl) {
    badgeEl.textContent = waitingReplyCount > 0 ? `${waitingReplyCount} mới` : threads.length;
    badgeEl.className = waitingReplyCount > 0 ? 'badge badge-pending' : 'badge badge-sky';
  }

  const countLabel = document.getElementById('hr-thread-count-label');
  if (countLabel) countLabel.textContent = `${threads.length} ứng viên`;

  if (!activeHrChatThreadKey && threads.length > 0) {
    activeHrChatThreadKey = threads[0].key;
  } else if (activeHrChatThreadKey && !threads.some(t => t.key === activeHrChatThreadKey) && threads.length > 0) {
    activeHrChatThreadKey = threads[0].key;
  }

  const listEl = document.getElementById('hr-chat-thread-list');
  if (!listEl) return;

  if (threads.length === 0) {
    listEl.innerHTML = `
      <div style="padding:24px 16px; text-align:center; color:var(--ink-muted); font-size:13px;">
        Chưa có cuộc trò chuyện nào với ứng viên.
      </div>
    `;
    return;
  }

  listEl.innerHTML = threads
    .map(t => {
      const lastMsg = t.messages[t.messages.length - 1];
      const isUnreadFromCand = lastMsg && lastMsg.senderRole === 'candidate';
      const previewText = lastMsg
        ? `${lastMsg.senderRole === 'employer' ? 'Bạn: ' : 'Ứng viên: '}${lastMsg.text}`
        : 'Chưa có tin nhắn — Bấm để nhắn tin cho ứng viên';

      return `
        <button type="button" class="hr-thread-item ${t.key === activeHrChatThreadKey ? 'active' : ''}" onclick="selectHrChatThread('${escapeHtml(t.key)}')">
          <div class="hr-thread-top">
            <span class="hr-thread-name">Ứng viên: ${escapeHtml(t.candidateName)}</span>
            ${
              isUnreadFromCand
                ? `<span class="badge badge-pending" style="font-size:10.5px; padding:2px 7px;">Chờ trả lời</span>`
                : `<span class="badge badge-verified" style="font-size:10.5px; padding:2px 7px;">Đã phản hồi</span>`
            }
          </div>
          <div class="hr-thread-job">${escapeHtml(t.jobTitle)}</div>
          <div class="hr-thread-preview">${escapeHtml(previewText)}</div>
        </button>
      `;
    })
    .join('');

  const activeThread = threads.find(t => t.key === activeHrChatThreadKey) || threads[0];
  renderActiveHrChatThread(activeThread);
}

function selectHrChatThread(threadKey) {
  activeHrChatThreadKey = threadKey;
  renderHrMessengerSection();
}

function renderActiveHrChatThread(thread) {
  const headEl = document.getElementById('hr-chat-active-header');
  const boxEl = document.getElementById('hr-chat-active-messages');
  if (!headEl || !boxEl || !thread) return;

  const intItem = thread.interviewId ? appState.interviews.find(i => i.id === thread.interviewId) : null;
  let intStatusBadge = '';
  let quickApproveBtn = '';
  if (intItem) {
    if (intItem.status === 'PENDING' || intItem.status === 'RESCHEDULED') {
      intStatusBadge = `<span class="badge badge-pending">Lịch hẹn: Chờ duyệt (${escapeHtml(intItem.date)})</span>`;
      quickApproveBtn = `<button type="button" class="btn btn-mint btn-sm" onclick="employerApproveInterview('${intItem.id}')">✓ Đồng ý lịch</button>`;
    } else if (intItem.status === 'CONFIRMED') {
      intStatusBadge = `<span class="badge badge-verified">Đã duyệt lịch (${escapeHtml(intItem.date)})</span>`;
      quickApproveBtn = `<button type="button" class="btn btn-primary btn-sm" onclick="employerMarkHired('${intItem.id}')">🎯 Chốt Nhận việc</button>`;
    } else if (intItem.status === 'HIRED') {
      intStatusBadge = `<span class="badge badge-verified">Đã nhận việc</span>`;
    } else if (intItem.status === 'CANCELLED') {
      intStatusBadge = `<span class="badge badge-danger">Ứng viên đã huỷ lịch</span>`;
    }
  }

  headEl.innerHTML = `
    <div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <strong style="font-size:15px; color:var(--ink-navy);">Ứng viên: ${escapeHtml(thread.candidateName)}</strong>
        <span class="badge badge-sky">SĐT: ${escapeHtml(thread.candidatePhone)}</span>
        ${intStatusBadge}
      </div>
      <div style="font-size:12.5px; color:var(--ink-muted); margin-top:2px;">
        Vị trí quan tâm: <strong style="color:var(--cerulean-deep);">${escapeHtml(thread.jobTitle)}</strong>
      </div>
    </div>
    <div style="display:flex; gap:6px; flex-wrap:wrap;">
      ${quickApproveBtn}
      ${
        thread.interviewId
          ? `<button type="button" class="btn btn-soft btn-sm" onclick="viewCandidateCV('${thread.interviewId}')">📄 Xem CV đính kèm</button>`
          : ''
      }
      <button type="button" class="btn btn-outline btn-sm" onclick="contactPhoneCandidate('${escapeHtml(thread.candidateName)}', '${escapeHtml(thread.candidatePhone)}')">
        📞 Gọi điện
      </button>
    </div>
  `;

  if (thread.messages.length === 0) {
    boxEl.innerHTML = `
      <div style="text-align:center; padding:36px 16px; color:var(--ink-muted); font-size:13px;">
        Chưa có tin nhắn trao đổi với ứng viên <strong>${escapeHtml(thread.candidateName)}</strong>. Bạn có thể gửi lời nhắn đầu tiên bên dưới!
      </div>
    `;
  } else {
    boxEl.innerHTML = thread.messages
      .map(m => {
        const hasRoleInName = /\(.*\)/.test(m.senderName || '');
        const roleSuffix = hasRoleInName ? '' : m.senderRole === 'employer' ? ' (Nhân sự HR)' : ' (Ứng viên)';
        return `
        <div class="chat-bubble ${m.senderRole === 'employer' ? 'from-candidate' : 'from-employer'}">
          <div class="chat-bubble-meta">
            ${escapeHtml(m.senderName)}${roleSuffix} • ${escapeHtml(m.time)}
          </div>
          ${escapeHtml(m.text)}
        </div>
      `;
      })
      .join('');
    boxEl.scrollTop = boxEl.scrollHeight;
  }
}

function fillHrQuickReply(text) {
  const input = document.getElementById('hr-chat-reply-input');
  if (!input) return;
  input.value = text;
  input.focus();
}

function submitHrMessengerReply(e) {
  e.preventDefault();
  const threads = getEmployerChatThreads();
  const activeThread = threads.find(t => t.key === activeHrChatThreadKey) || threads[0];
  const input = document.getElementById('hr-chat-reply-input');
  const text = (input?.value || '').trim();
  if (!activeThread || !text) return;

  const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (!appState.messages) appState.messages = [];

  appState.messages.push({
    id: 'MSG-' + Math.floor(1000 + Math.random() * 9000),
    jobId: activeThread.jobId,
    jobTitle: activeThread.jobTitle,
    company: activeThread.company,
    candidateUserId: activeThread.candidateUserId,
    candidateName: activeThread.candidateName,
    candidatePhone: activeThread.candidatePhone,
    senderRole: 'employer',
    senderName: currentEmployer?.name || `HR ${activeThread.company}`,
    text,
    time: nowStr,
    readByCandidate: false
  });

  pushNotification(
    'candidate',
    `Phản hồi mới từ HR ${activeThread.company}`,
    `"${text}" (Vị trí: ${activeThread.jobTitle})`,
    { targetUserId: activeThread.candidateUserId, actionType: 'chat', jobId: activeThread.jobId }
  );

  input.value = '';
  saveAppState();
  renderPortalHeader('Bàn làm việc Nhà tuyển dụng', 'Quản lý tin đăng, lịch phỏng vấn & hộp thư chat 2 chiều', currentEmployer);
  renderHrMessengerSection();
  showToast(`Đã gửi phản hồi cho ứng viên ${activeThread.candidateName}.`, 'success');
}

function renderEmployerDashboard() {
  // Tự động khôi phục các lịch hẹn đã huỷ nếu trước đó ứng viên từng bấm xoá khỏi danh sách cá nhân
  let restoredCancelled = false;
  const deletedByEmpIds = new Set(appState.deletedByEmployerInterviewIds || []);

  if (typeof getInitialSeedState === 'function') {
    const seedInterviews = getInitialSeedState().interviews || [];
    seedInterviews.forEach(seedInt => {
      if (deletedByEmpIds.has(seedInt.id)) return;
      const exists = (appState.interviews || []).some(i => i.id === seedInt.id);
      if (!exists) {
        appState.interviews.push({
          ...seedInt,
          status: 'CANCELLED',
          hiddenByCandidate: true,
          employerNote: 'Ứng viên đã chủ động báo huỷ lịch phỏng vấn này.'
        });
        restoredCancelled = true;
      }
    });
  }

  (appState.messages || []).forEach(msg => {
    if (
      typeof msg.text === 'string' &&
      msg.text.includes('[Thông báo Huỷ lịch hẹn]') &&
      msg.jobId &&
      msg.candidateUserId
    ) {
      const exists = (appState.interviews || []).some(
        i => i.jobId === msg.jobId && i.candidateUserId === msg.candidateUserId
      );
      if (!exists) {
        const jobObj = (appState.jobs || []).find(j => j.id === msg.jobId);
        const candUser = (appState.users || []).find(u => u.id === msg.candidateUserId);
        appState.interviews.unshift({
          id: 'INT-CANC-' + Math.floor(100 + Math.random() * 900),
          candidateUserId: msg.candidateUserId,
          employerUserId: msg.employerUserId || jobObj?.employerUserId || 'USR-EMP-1',
          jobId: msg.jobId,
          jobTitle: msg.jobTitle || jobObj?.title || 'Vị trí tuyển dụng',
          company: msg.company || jobObj?.company || 'Công ty TNHH Điện tử VinaTech',
          candidateName: msg.candidateName || candUser?.name || 'Nguyễn Văn An',
          candidatePhone: msg.candidatePhone || candUser?.phone || '0987 654 321',
          date: '2026-11-15',
          slot: 'Ca Sáng (08:30 - 11:00)',
          mode: 'Phỏng vấn trực tiếp tại Nhà máy / Văn phòng',
          status: 'CANCELLED',
          hiddenByCandidate: true,
          employerNote: 'Ứng viên đã chủ động báo huỷ lịch phỏng vấn này.',
          cvSnapshot: candUser?.cvProfile || {
            name: msg.candidateName || 'Nguyễn Văn An',
            phone: msg.candidatePhone || '0987 654 321'
          }
        });
        restoredCancelled = true;
      }
    }
  });
  if (restoredCancelled) {
    saveAppState();
  }

  const myJobs = appState.jobs.filter(
    j => !currentEmployer || j.company === currentEmployer.companyName || j.employerUserId === currentEmployer.id
  );
  const myInterviews = appState.interviews.filter(
    i => !currentEmployer || i.company === currentEmployer.companyName || i.employerUserId === currentEmployer.id
  );

  const activeJobsCount = myJobs.filter(j => j.status === 'APPROVED').length;
  const pendingIntCount = myInterviews.filter(i => i.status === 'PENDING').length;
  const confirmedOnlyCount = myInterviews.filter(i => i.status === 'CONFIRMED').length;
  const confirmedOrHiredCount = myInterviews.filter(i => i.status === 'CONFIRMED' || i.status === 'HIRED').length;
  const hiredCount = myInterviews.filter(i => i.status === 'HIRED').length;
  const cancelledCount = myInterviews.filter(i => i.status === 'CANCELLED' || i.status === 'REJECTED').length;

  document.getElementById('emp-stat-active-jobs').textContent = activeJobsCount;
  document.getElementById('emp-stat-total-apps').textContent = myInterviews.length;
  document.getElementById('emp-stat-pending-interviews').textContent = pendingIntCount;
  document.getElementById('emp-stat-confirmed-interviews').textContent = confirmedOrHiredCount;
  document.getElementById('emp-menu-badge').textContent = pendingIntCount;

  // Cập nhật số đếm và trạng thái nút active trên thanh lọc ứng viên
  const cAll = document.getElementById('emp-filter-count-all');
  const cPend = document.getElementById('emp-filter-count-pending');
  const cConf = document.getElementById('emp-filter-count-confirmed');
  const cHire = document.getElementById('emp-filter-count-hired');
  const cCanc = document.getElementById('emp-filter-count-cancelled');
  if (cAll) cAll.textContent = myInterviews.length;
  if (cPend) cPend.textContent = pendingIntCount;
  if (cConf) cConf.textContent = confirmedOnlyCount;
  if (cHire) cHire.textContent = hiredCount;
  if (cCanc) cCanc.textContent = cancelledCount;

  document.querySelectorAll('#employer-int-filter-bar [data-int-filter]').forEach(btn => {
    const isCurrent = btn.getAttribute('data-int-filter') === employerInterviewFilter;
    btn.classList.toggle('active-filter', isCurrent);
    btn.classList.toggle('btn-soft', isCurrent);
    btn.classList.toggle('btn-outline', !isCurrent);
  });

  // Cập nhật Hộp thư Chat 2 chiều
  renderHrMessengerSection();

  // Render Biểu đồ phễu chuyển đổi
  const totalApps = Math.max(1, myInterviews.length);
  const confirmPct = Math.round((confirmedOrHiredCount / totalApps) * 100);
  const hiredPct = Math.max(25, Math.round(((hiredCount || 1) / totalApps) * 100));
  const funnelEl = document.getElementById('employer-funnel-bars');
  if (funnelEl) {
    funnelEl.innerHTML = `
      <div class="funnel-bar-card">
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700;">
          <span>1. Hồ sơ & Đặt lịch nhận được</span>
          <span style="color:var(--cerulean-primary);">${myInterviews.length} ứng viên (100%)</span>
        </div>
        <div class="funnel-bar-track"><div class="funnel-bar-fill" style="width:100%;"></div></div>
      </div>
      <div class="funnel-bar-card">
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700;">
          <span>2. Đã duyệt lịch phỏng vấn</span>
          <span style="color:var(--jade-trust);">${confirmedOrHiredCount} lịch (${confirmPct}%)</span>
        </div>
        <div class="funnel-bar-track"><div class="funnel-bar-fill" style="width:${confirmPct}%;"></div></div>
      </div>
      <div class="funnel-bar-card">
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700;">
          <span>3. Đạt phỏng vấn / Nhận việc</span>
          <span style="color:var(--jade-trust);">${hiredCount} nhân sự (${hiredPct}%)</span>
        </div>
        <div class="funnel-bar-track"><div class="funnel-bar-fill" style="width:${hiredPct}%;"></div></div>
      </div>
    `;
  }

  const candSearchQuery = (document.getElementById('emp-cand-search')?.value || '').trim().toLowerCase();
  const displayedInterviews = myInterviews.filter(i => {
    const matchStatus =
      employerInterviewFilter === 'ALL'
        ? true
        : employerInterviewFilter === 'CANCELLED'
        ? i.status === 'CANCELLED' || i.status === 'REJECTED'
        : i.status === employerInterviewFilter;
    const matchSearch =
      !candSearchQuery ||
      (i.candidateName || '').toLowerCase().includes(candSearchQuery) ||
      (i.candidatePhone || '').toLowerCase().includes(candSearchQuery) ||
      (i.jobTitle || '').toLowerCase().includes(candSearchQuery);
    return matchStatus && matchSearch;
  });

  const tbodyInt = document.getElementById('employer-interviews-tbody');
  if (displayedInterviews.length === 0) {
    tbodyInt.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:28px; color:var(--ink-muted);">
          Chưa có lịch hẹn phỏng vấn nào trong bộ lọc này.
        </td>
      </tr>
    `;
  } else {
    tbodyInt.innerHTML = displayedInterviews
      .map(item => {
        let statusBadge = '';
        if (item.status === 'HIRED') {
          statusBadge = `<span class="badge badge-verified">Đạt · Hẹn đi làm</span>`;
        } else if (item.status === 'PENDING') {
          statusBadge = `<span class="badge badge-pending">Chờ duyệt</span>`;
        } else if (item.status === 'CONFIRMED') {
          statusBadge = `<span class="badge badge-verified">Đã xác nhận</span>`;
        } else if (item.status === 'RESCHEDULED') {
          statusBadge = `<span class="badge badge-sky">Đã đề xuất giờ mới</span>`;
        } else if (item.status === 'CANCELLED') {
          statusBadge = `<span class="badge badge-danger">Đã huỷ hẹn</span>`;
        } else {
          statusBadge = `<span class="badge badge-danger">Đã từ chối</span>`;
        }

        const matchScore = calculateJobMatchScore(
          appState.jobs.find(j => j.id === item.jobId),
          item.cvSnapshot || {}
        );

        const isCancelledOrRejected = item.status === 'CANCELLED' || item.status === 'REJECTED';
        const hrDecisionBtnsHtml = isCancelledOrRejected
          ? `
            <div class="table-actions">
              <button type="button" class="btn btn-amber btn-sm" onclick="openRescheduleModal('${item.id}')">
                Mời đặt lại giờ
              </button>
              <button type="button" class="btn btn-mint btn-sm" onclick="employerApproveInterview('${item.id}')">
                Khôi phục lịch
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="employerDeleteInterview('${item.id}')">
                Xoá lịch huỷ
              </button>
            </div>
          `
          : `
            <div class="table-actions">
              <button type="button" class="btn btn-mint btn-sm" onclick="employerApproveInterview('${item.id}')">
                Đồng ý lịch
              </button>
              <button type="button" class="btn btn-primary btn-sm" onclick="employerMarkHired('${item.id}')">
                Chốt Nhận việc
              </button>
              <button type="button" class="btn btn-amber btn-sm" onclick="openRescheduleModal('${item.id}')">
                Đổi giờ
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="employerRejectInterview('${item.id}')">
                Từ chối
              </button>
            </div>
          `;

        return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(item.candidateName)}</div>
            <div style="font-size:12.5px; color:var(--ink-muted);">SĐT: ${escapeHtml(item.candidatePhone)} · <strong style="color:var(--cerulean-primary);">Khớp ${matchScore}% CV</strong></div>
            <div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-soft btn-sm" style="padding:4px 9px; font-size:12px;" onclick="viewCandidateCV('${item.id}')">
                Xem CV
              </button>
              <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-size:12px;" onclick="openEmployerChatModal('${item.id}')">
                Chat với Ứng viên
              </button>
              <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-size:12px;" onclick="contactPhoneCandidate('${escapeHtml(item.candidateName)}', '${escapeHtml(item.candidatePhone)}')">
                📞 Gọi điện
              </button>
            </div>
          </td>
          <td>
            <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(item.jobTitle)}</div>
            <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(item.company)}</div>
          </td>
          <td>
            <div style="font-weight:700; color:var(--cerulean-deep);">${escapeHtml(item.date)}</div>
            <div style="font-size:12.5px; color:var(--ink-body);">${escapeHtml(item.slot)}</div>
          </td>
          <td><span class="badge badge-sky">${escapeHtml(item.mode)}</span></td>
          <td>${statusBadge}</td>
          <td>
            ${hrDecisionBtnsHtml}
          </td>
        </tr>
      `;
      })
      .join('');
  }

  const tbodyJobs = document.getElementById('employer-jobs-tbody');
  if (myJobs.length === 0) {
    tbodyJobs.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:28px; color:var(--ink-muted);">
          Doanh nghiệp của bạn chưa có tin tuyển dụng nào. Hãy sử dụng biểu mẫu phía trên để đăng tin mới.
        </td>
      </tr>
    `;
  } else {
    tbodyJobs.innerHTML = myJobs
      .map(job => {
        const isCatPending =
          typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('category', job.category);
        const isLocPending =
          typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('location', job.location);

        let stHtml = '';
        let pauseBtnLabel = '';
        if (job.status === 'APPROVED') {
          stHtml = `<span class="badge badge-verified">Đang niêm yết</span>`;
          pauseBtnLabel = 'Tạm dừng tin';
        } else if (job.status === 'PAUSED') {
          stHtml = `<span class="badge badge-sky">Đang tạm dừng</span>`;
          pauseBtnLabel = 'Gửi duyệt mở lại';
        } else if (job.status === 'PENDING') {
          stHtml = `<span class="badge badge-pending">Chờ Admin duyệt</span>`;
          pauseBtnLabel = 'Đang chờ duyệt';
        } else {
          stHtml = `<span class="badge badge-danger">Đã bị Admin chặn</span>`;
          pauseBtnLabel = 'Đã bị chặn';
        }

        if (isCatPending || isLocPending) {
          const pendingParts = [];
          if (isCatPending) pendingParts.push('Ngành nghề');
          if (isLocPending) pendingParts.push('KCN');
          stHtml += `<div style="margin-top:4px; font-size:11px; color:#b45309; font-weight:700;">⏳ Kèm đề xuất ${pendingParts.join(' & ')}</div>`;
        }

        return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(job.title)}</div>
            <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(job.company)}</div>
            <div style="font-size:11.5px; color:var(--cerulean-deep); margin-top:2px;">🕒 ${escapeHtml(job.shiftType || 'Ca xoay / Hành chính')}</div>
          </td>
          <td>
            <div>
              ${escapeHtml(job.category)}
              ${isCatPending ? `<span class="badge badge-pending" style="font-size:10.5px; padding:1px 6px; margin-left:4px;">⏳ Chờ duyệt</span>` : ''}
            </div>
            <div style="font-size:12px; color:var(--ink-muted); margin-top:2px;">
              ${escapeHtml(job.location)}
              ${isLocPending ? `<span class="badge badge-pending" style="font-size:10.5px; padding:1px 6px; margin-left:4px;">⏳ Chờ duyệt</span>` : ''}
            </div>
          </td>
          <td><strong style="color:var(--jade-trust);">${job.salaryMin} – ${job.salaryMax} triệu</strong></td>
          <td><span class="badge badge-sky">MST ${escapeHtml(job.mst)}</span></td>
          <td>${stHtml}</td>
          <td>
            <div class="table-actions">
              <button type="button" class="btn btn-soft btn-sm" onclick="openEditEmployerJob('${job.id}')">
                ✏️ Sửa tin
              </button>
              <button type="button" class="btn btn-outline btn-sm" onclick="toggleEmployerJobPause('${job.id}')">
                ${pauseBtnLabel}
              </button>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');
  }
}

function employerApproveInterview(id) {
  const item = appState.interviews.find(i => i.id === id);
  if (!item) return;
  item.status = 'CONFIRMED';
  item.hiddenByCandidate = false;
  item.employerNote = `Phòng Nhân sự ${item.company} đã xác nhận lịch hẹn ngày ${item.date} (${item.slot}). Bộ phận tuyển dụng sẽ liên hệ qua số điện thoại ${item.candidatePhone} trước 15 phút.`;
  pushNotification('candidate', `Lịch hẹn đã được duyệt (${item.company})`, `Vị trí ${item.jobTitle} — Ngày ${item.date} (${item.slot}).`, {
    targetUserId: item.candidateUserId,
    actionType: 'schedule',
    jobId: item.jobId
  });
  saveAppState();
  renderEmployerDashboard();
  showToast(`Đã xác nhận lịch hẹn với ứng viên ${item.candidateName}.`, 'success');
}

function employerMarkHired(id) {
  const item = appState.interviews.find(i => i.id === id);
  if (!item) return;
  item.status = 'HIRED';
  item.hiddenByCandidate = false;
  item.employerNote = `Chúc mừng ${item.candidateName} đã ĐẠT PHỎNG VẤN tại ${item.company}! Mời bạn chuẩn bị hồ sơ nhận việc vào 08:00 sáng Thứ Hai tuần tới.`;
  pushNotification(
    'candidate',
    `Chúc mừng! Bạn đã Đạt phỏng vấn tại ${item.company}`,
    `Vị trí ${item.jobTitle}. Xem hướng dẫn nhận việc trong menu Lịch hẹn của bạn.`,
    { targetUserId: item.candidateUserId, actionType: 'schedule', jobId: item.jobId }
  );
  saveAppState();
  renderEmployerDashboard();
  showToast(`Đã chốt kết quả Đạt phỏng vấn & Nhận việc cho ${item.candidateName}.`, 'success');
}

function openRescheduleModal(id) {
  const item = appState.interviews.find(i => i.id === id);
  if (!item) return;
  const todayIso = getTodayLocalIsoDate();
  document.getElementById('resched-id').value = item.id;
  document.getElementById('resched-cand-name').textContent = item.candidateName;
  const dateEl = document.getElementById('resched-date');
  dateEl.min = todayIso;
  dateEl.value = item.date && item.date >= todayIso ? item.date : todayIso;
  openModal('modal-reschedule');
}

function submitEmployerReschedule(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-reschedule');
  const id = document.getElementById('resched-id').value;
  const item = appState.interviews.find(i => i.id === id);
  if (!item) return;

  const todayIso = getTodayLocalIsoDate();
  const dateVal = document.getElementById('resched-date').value;
  const noteVal = document.getElementById('resched-note').value.trim();
  const errors = [];
  if (!dateVal) {
    const msg = 'Vui lòng chọn Ngày phỏng vấn mới.';
    setFieldValidationError('resched-date', msg);
    errors.push(msg);
  } else if (dateVal < todayIso) {
    const msg = `Ngày phỏng vấn đề xuất không được nằm trong quá khứ (từ ngày ${todayIso} trở đi).`;
    setFieldValidationError('resched-date', msg);
    errors.push(msg);
  }
  if (!noteVal) {
    const msg = 'Vui lòng nhập Lời nhắn gửi ứng viên để giải thích lý do đổi giờ.';
    setFieldValidationError('resched-note', msg);
    errors.push(msg);
  }
  if (errors.length > 0) {
    showFormValidationBanner('modal-reschedule', errors);
    return;
  }

  item.date = dateVal;
  item.slot = document.getElementById('resched-slot').value;
  item.status = 'RESCHEDULED';
  item.hiddenByCandidate = false;
  item.employerNote = noteVal;

  pushNotification('candidate', `Đề xuất đổi giờ phỏng vấn từ ${item.company}`, `Khung giờ mới: ${item.slot} ngày ${item.date}.`, {
    targetUserId: item.candidateUserId,
    actionType: 'schedule',
    jobId: item.jobId
  });
  closeModal('modal-reschedule');
  saveAppState();
  renderEmployerDashboard();
  showToast(`Đã gửi đề xuất khung giờ mới cho ứng viên ${item.candidateName}.`, 'warning');
}

function employerRejectInterview(id) {
  const item = appState.interviews.find(i => i.id === id);
  if (!item) return;
  item.status = 'REJECTED';
  item.employerNote = 'Vị trí này đã tuyển đủ nhân sự trong đợt hiện tại. Hồ sơ của bạn được lưu cho đợt tuyển dụng kế tiếp.';
  pushNotification('candidate', `Thông báo lịch hẹn từ ${item.company}`, item.employerNote, {
    targetUserId: item.candidateUserId,
    actionType: 'schedule',
    jobId: item.jobId
  });
  saveAppState();
  renderEmployerDashboard();
  showToast(`Đã cập nhật trạng thái từ chối lịch hẹn cho ứng viên ${item.candidateName}.`, 'warning');
}

function employerDeleteInterview(id) {
  const idx = (appState.interviews || []).findIndex(i => i.id === id);
  if (idx === -1) return;
  const removed = appState.interviews[idx];
  if (!appState.deletedByEmployerInterviewIds) {
    appState.deletedByEmployerInterviewIds = [];
  }
  if (!appState.deletedByEmployerInterviewIds.includes(id)) {
    appState.deletedByEmployerInterviewIds.push(id);
  }
  appState.interviews.splice(idx, 1);
  saveAppState();
  renderEmployerDashboard();
  showToast(`Đã xoá phiếu hẹn đã huỷ của ứng viên ${removed.candidateName}.`, 'success');
}

function viewCandidateCV(interviewId) {
  const item = appState.interviews.find(i => i.id === interviewId);
  if (!item) return;
  const cv = item.cvSnapshot || {};

  document.getElementById('modal-cv-body').innerHTML = `
    <div style="border:1px solid var(--line-sky); border-radius:12px; padding:20px; background:#fff;">
      <div style="border-bottom:2px solid var(--ink-navy); padding-bottom:12px; margin-bottom:14px;">
        <div style="font-size:20px; font-weight:800; color:var(--ink-navy);">${escapeHtml(cv.name || item.candidateName)}</div>
        <div style="font-size:14px; font-weight:600; color:var(--cerulean-primary); margin-top:2px;">${escapeHtml(cv.title || item.jobTitle)}</div>
        <div style="font-size:13px; color:var(--ink-body); margin-top:6px;">Số điện thoại: <strong>${escapeHtml(cv.phone || item.candidatePhone)}</strong></div>
      </div>
      <div style="margin-bottom:14px;">
        <div style="font-size:12.5px; font-weight:700; color:var(--ink-navy); margin-bottom:4px;">Kinh nghiệm làm việc</div>
        <div style="font-size:13.5px; white-space:pre-line; color:var(--ink-body);">${escapeHtml(cv.exp || 'Đã đính kèm trong hồ sơ ứng viên.')}</div>
      </div>
      <div>
        <div style="font-size:12.5px; font-weight:700; color:var(--ink-navy); margin-bottom:4px;">Kỹ năng & Ưu điểm</div>
        <div style="font-size:13.5px; color:var(--jade-trust); font-weight:600;">${escapeHtml(cv.skills || 'Chăm chỉ, đúng giờ')}</div>
      </div>
    </div>
  `;
  openModal('modal-view-cv');
}

function openEmployerChatModal(interviewId) {
  const item = appState.interviews.find(i => i.id === interviewId);
  if (!item) return;
  activeHrChatThreadKey = `${item.candidateUserId || 'USR-CAND-1'}__${item.jobId || 'JOB-101'}`;
  switchEmployerTab('chat');
  document.getElementById('emp-section-chat')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => {
    document.getElementById('hr-chat-reply-input')?.focus();
  }, 200);
}

function renderEmployerChatBox(item) {
  const box = document.getElementById('emp-chat-messages-box');
  if (!box) return;
  const msgs = (appState.messages || []).filter(
    m =>
      m.candidateUserId === item.candidateUserId &&
      (m.jobId === item.jobId || (!m.jobId && m.company === item.company))
  );
  box.innerHTML = msgs
    .map(
      m => `
      <div class="chat-bubble ${m.senderRole === 'employer' ? 'from-candidate' : 'from-employer'}">
        <div class="chat-bubble-meta">${escapeHtml(m.senderName)} • ${escapeHtml(m.time)}</div>
        ${escapeHtml(m.text)}
      </div>
    `
    )
    .join('');
  box.scrollTop = box.scrollHeight;
}

function submitEmployerChatMsg(e) {
  e.preventDefault();
  const intId = document.getElementById('emp-chat-int-id').value;
  const item = appState.interviews.find(i => i.id === intId);
  const input = document.getElementById('emp-chat-input');
  const text = (input?.value || '').trim();
  if (!item || !text) return;

  const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (!appState.messages) appState.messages = [];
  appState.messages.push({
    id: 'MSG-' + Math.floor(1000 + Math.random() * 9000),
    jobId: item.jobId,
    jobTitle: item.jobTitle,
    company: item.company,
    employerUserId: item.employerUserId || currentEmployer?.id || 'USR-EMP-1',
    candidateUserId: item.candidateUserId || 'USR-CAND-1',
    candidateName: item.candidateName,
    candidatePhone: item.candidatePhone,
    senderRole: 'employer',
    senderName: currentEmployer?.name || `HR ${item.company}`,
    text,
    time: nowStr,
    readByCandidate: false
  });

  pushNotification('candidate', `Tin nhắn mới từ Nhân sự ${item.company}`, text, {
    targetUserId: item.candidateUserId || 'USR-CAND-1',
    actionType: 'chat',
    jobId: item.jobId
  });
  input.value = '';
  saveAppState();
  renderEmployerChatBox(item);
  renderHrMessengerSection();
  showToast('Đã gửi tin nhắn trực tiếp cho ứng viên.', 'success');
}

function contactPhoneCandidate(name, phone) {
  showToast(`Đang kết nối cuộc gọi tới ứng viên ${name} (${phone}).`, 'success');
}

function exportEmployerCandidatesCSV() {
  const myInterviews = appState.interviews.filter(
    i => !currentEmployer || i.company === currentEmployer.companyName || i.employerUserId === currentEmployer.id
  );
  const headers = ['Mã Lịch', 'Họ tên Ứng viên', 'Số điện thoại', 'Vị trí ứng tuyển', 'Ngày hẹn', 'Khung giờ', 'Hình thức', 'Trạng thái'];
  const rows = myInterviews.map(i => [
    i.id,
    i.candidateName,
    i.candidatePhone,
    i.jobTitle,
    i.date,
    i.slot,
    i.mode,
    i.status
  ]);
  downloadCSVFile('Danh_Sach_Ung_Vien_ViecLamViet.csv', headers, rows);
  showToast('Đã xuất file Excel/CSV danh sách ứng viên thành công.', 'success');
}

function getEmployerPerkMenuOptions() {
  const result = [];
  const seenLower = new Set();

  const pushUnique = val => {
    const clean = String(val || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    result.push(clean);
  };

  // 1. Đồng bộ các nhãn phúc lợi đang bật từ MongoDB (perk_tags do Admin quản lý)
  if (typeof getActivePerkTags === 'function') {
    getActivePerkTags().forEach(pt => {
      const kw = String(pt.keyword || '').trim();
      const lbl = String(pt.label || '').trim();
      const coveredInStandard = STANDARD_EMPLOYER_PERK_OPTIONS.some(std => {
        const sLow = std.toLowerCase();
        return (kw && sLow.includes(kw.toLowerCase())) || (lbl && sLow === lbl.toLowerCase());
      });
      if (!coveredInStandard && (lbl || kw)) {
        pushUnique(lbl || kw);
      }
    });
  }

  // 2. Danh sách Quyền lợi & Phụ cấp tiêu chuẩn phổ biến cho KCN / Văn phòng
  STANDARD_EMPLOYER_PERK_OPTIONS.forEach(pushUnique);

  // 3. Các phụ cấp riêng HR vừa thêm hoặc có sẵn trong tin đang chỉnh sửa
  empCustomAddedPerks.forEach(pushUnique);
  empSelectedPerks.forEach(pushUnique);

  return result;
}

function clearPerksFieldError() {
  const btn = document.getElementById('emp-perks-menu-btn');
  const group = document.getElementById('emp-perks-form-group');
  if (btn) btn.classList.remove('input-invalid');
  if (group) {
    group.querySelectorAll('.field-error-msg').forEach(n => n.remove());
  }
}

function setEmployerSelectedPerks(perksList) {
  const unique = [];
  const seen = new Set();
  (perksList || []).forEach(item => {
    const clean = String(item || '').trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      unique.push(clean);
    }
  });
  empSelectedPerks = unique;
  const hiddenInput = document.getElementById('emp-job-perks');
  if (hiddenInput) {
    hiddenInput.value = empSelectedPerks.join(', ');
  }
  if (empSelectedPerks.length > 0) {
    clearPerksFieldError();
  }
  renderEmpPerksSelector();
}

function renderEmpPerksSelector() {
  const summaryEl = document.getElementById('emp-perks-trigger-summary');
  const countEl = document.getElementById('emp-perks-count-badge');
  const listEl = document.getElementById('emp-perks-options-list');
  const chipsEl = document.getElementById('emp-perks-selected-chips');
  const hiddenInput = document.getElementById('emp-job-perks');

  if (!summaryEl || !listEl || !chipsEl) return;

  if (hiddenInput) {
    hiddenInput.value = empSelectedPerks.join(', ');
  }

  if (countEl) {
    countEl.textContent = String(empSelectedPerks.length);
  }

  if (empSelectedPerks.length === 0) {
    summaryEl.textContent = 'Bấm để chọn quyền lợi & phụ cấp đãi ngộ...';
    summaryEl.classList.add('is-placeholder');
  } else {
    const preview = empSelectedPerks.slice(0, 2).join(', ');
    const moreCount = empSelectedPerks.length - 2;
    summaryEl.textContent =
      moreCount > 0 ? `${preview} (+${moreCount} quyền lợi khác)` : preview;
    summaryEl.classList.remove('is-placeholder');
  }

  const allOptions = getEmployerPerkMenuOptions();
  const selectedLowerSet = new Set(empSelectedPerks.map(p => p.toLowerCase()));

  listEl.innerHTML = allOptions
    .map((opt, idx) => {
      const isChecked = selectedLowerSet.has(opt.toLowerCase());
      return `
        <label class="perk-option-item ${isChecked ? 'checked' : ''}">
          <input
            type="checkbox"
            ${isChecked ? 'checked' : ''}
            data-perk-idx="${idx}"
            onchange="handlePerkOptionCheckboxChange(${idx})"
          />
          <span class="perk-option-label-text">${escapeHtml(opt)}</span>
        </label>
      `;
    })
    .join('');

  chipsEl.innerHTML = empSelectedPerks
    .map(
      (perk, idx) => `
        <span class="perk-selected-chip">
          <span class="perk-selected-chip-text">✓ ${escapeHtml(perk)}</span>
          <button
            type="button"
            class="perk-chip-remove-btn"
            title="Bỏ quyền lợi này"
            onclick="removeSelectedEmployerPerkByIndex(${idx})"
          >×</button>
        </span>
      `
    )
    .join('');
}

function toggleEmpPerksDropdown(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('emp-perks-dropdown-menu');
  const btn = document.getElementById('emp-perks-menu-btn');
  if (!menu || !btn) return;
  const isOpen = menu.classList.toggle('open');
  btn.classList.toggle('open', isOpen);
  btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function closeEmpPerksDropdown() {
  const menu = document.getElementById('emp-perks-dropdown-menu');
  const btn = document.getElementById('emp-perks-menu-btn');
  if (menu) menu.classList.remove('open');
  if (btn) {
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }
}

function handlePerkOptionCheckboxChange(optionIndex) {
  const allOptions = getEmployerPerkMenuOptions();
  const targetPerk = allOptions[optionIndex];
  if (!targetPerk) return;

  const existsIdx = empSelectedPerks.findIndex(p => p.toLowerCase() === targetPerk.toLowerCase());
  if (existsIdx >= 0) {
    const next = [...empSelectedPerks];
    next.splice(existsIdx, 1);
    setEmployerSelectedPerks(next);
  } else {
    setEmployerSelectedPerks([...empSelectedPerks, targetPerk]);
  }
}

function removeSelectedEmployerPerkByIndex(idx) {
  if (idx < 0 || idx >= empSelectedPerks.length) return;
  const next = [...empSelectedPerks];
  next.splice(idx, 1);
  setEmployerSelectedPerks(next);
}

function applyDefaultEmployerPerks() {
  setEmployerSelectedPerks([...DEFAULT_EMPLOYER_PERKS]);
}

function clearAllEmployerPerks() {
  setEmployerSelectedPerks([]);
}

function handleCustomPerkKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    addCustomEmployerPerk();
  }
}

function addCustomEmployerPerk() {
  const input = document.getElementById('emp-custom-perk-input');
  if (!input) return;
  const val = input.value.trim();
  if (!val) {
    showToast('Vui lòng nhập tên quyền lợi hoặc phụ cấp muốn thêm.', 'warning');
    input.focus();
    return;
  }
  if (!empCustomAddedPerks.some(p => p.toLowerCase() === val.toLowerCase())) {
    empCustomAddedPerks.push(val);
  }
  setEmployerSelectedPerks([...empSelectedPerks, val]);
  input.value = '';
  input.focus();
}

function openEditEmployerJob(jobId) {
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  switchEmployerTab('jobs');
  document.getElementById('emp-editing-job-id').value = job.id;
  document.getElementById('emp-job-title').value = job.title || '';
  document.getElementById('emp-job-category').value = job.category || 'Lao động phổ thông / KCN';
  document.getElementById('emp-job-sal-min').value = job.salaryMin || 10;
  document.getElementById('emp-job-sal-max').value = job.salaryMax || 15;
  document.getElementById('emp-job-location').value = job.location || 'Hà Nội / KCN Bắc Thăng Long';

  const shiftEl = document.getElementById('emp-job-shift');
  if (shiftEl) {
    const matchShift = [...shiftEl.options].find(o => o.value === job.shiftType);
    shiftEl.value = matchShift ? job.shiftType : 'Ca xoay 2 ca (Sáng / Chiều)';
  }
  const shuttleEl = document.getElementById('emp-job-shuttle');
  if (shuttleEl) {
    shuttleEl.value = job.shuttleRoute || 'Có xe đưa đón miễn phí & Ký túc xá cho công nhân ở xa';
  }

  setEmployerSelectedPerks(Array.isArray(job.perks) ? job.perks : []);
  closeEmpPerksDropdown();
  document.getElementById('emp-job-mst').value = job.mst || currentEmployer?.mst || '';
  document.getElementById('emp-job-desc').value = job.desc || '';

  const formTitle = document.getElementById('emp-job-form-title');
  const submitBtn = document.getElementById('emp-job-submit-btn');
  const cancelBtn = document.getElementById('emp-job-cancel-edit-btn');
  const editBadge = document.getElementById('emp-job-edit-badge');

  if (formTitle) formTitle.textContent = `Chỉnh sửa tin tuyển dụng: ${job.title}`;
  if (submitBtn) submitBtn.textContent = '💾 Lưu cập nhật tin tuyển dụng';
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';
  if (editBadge) editBadge.style.display = 'inline-flex';

  document.getElementById('emp-job-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => {
    document.getElementById('emp-job-title')?.focus();
  }, 200);
}

function cancelEditEmployerJob() {
  const editIdEl = document.getElementById('emp-editing-job-id');
  if (editIdEl) editIdEl.value = '';
  document.getElementById('emp-job-title').value = '';
  document.getElementById('emp-job-sal-min').value = '10';
  document.getElementById('emp-job-sal-max').value = '15';
  setEmployerSelectedPerks([...DEFAULT_EMPLOYER_PERKS]);
  closeEmpPerksDropdown();
  document.getElementById('emp-job-mst').value = currentEmployer?.mst || '';

  const formTitle = document.getElementById('emp-job-form-title');
  const submitBtn = document.getElementById('emp-job-submit-btn');
  const cancelBtn = document.getElementById('emp-job-cancel-edit-btn');
  const editBadge = document.getElementById('emp-job-edit-badge');

  if (formTitle) formTitle.textContent = 'Soạn tin tuyển dụng mới';
  if (submitBtn) submitBtn.textContent = 'Gửi tin tuyển dụng chờ duyệt';
  if (cancelBtn) cancelBtn.style.display = 'none';
  if (editBadge) editBadge.style.display = 'none';
}

function handleEmployerPostJob(e) {
  e.preventDefault();
  clearFormValidationErrors('emp-job-form-card');
  closeEmpPerksDropdown();
  const editingJobId = (document.getElementById('emp-editing-job-id')?.value || '').trim();
  const title = document.getElementById('emp-job-title').value.trim();
  const category = document.getElementById('emp-job-category').value;
  const salaryMin = parseFloat(document.getElementById('emp-job-sal-min').value);
  const salaryMax = parseFloat(document.getElementById('emp-job-sal-max').value);
  const location = document.getElementById('emp-job-location').value;
  const shiftType = document.getElementById('emp-job-shift')?.value || 'Ca xoay 2 ca (Sáng / Chiều)';
  const shuttleRoute = document.getElementById('emp-job-shuttle')?.value.trim() || 'Hỗ trợ phụ cấp đi lại & nhà trọ';
  const perks =
    empSelectedPerks.length > 0
      ? [...empSelectedPerks]
      : (document.getElementById('emp-job-perks')?.value || '')
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);
  const mst = document.getElementById('emp-job-mst').value.trim();
  const desc = document.getElementById('emp-job-desc').value.trim();

  const errors = [];
  if (!title) {
    const msg = 'Vui lòng nhập Chức danh tuyển dụng (không được để trống).';
    setFieldValidationError('emp-job-title', msg);
    errors.push(msg);
  } else if (title.length < 5) {
    const msg = 'Chức danh tuyển dụng phải có ít nhất 5 ký tự rõ ràng.';
    setFieldValidationError('emp-job-title', msg);
    errors.push(msg);
  }

  if (Number.isNaN(salaryMin) || salaryMin <= 0) {
    const msg = 'Mức lương tối thiểu phải là con số lớn hơn 0 (Triệu VNĐ/tháng).';
    setFieldValidationError('emp-job-sal-min', msg);
    errors.push(msg);
  }
  if (Number.isNaN(salaryMax) || salaryMax <= 0) {
    const msg = 'Mức lương tối đa phải là con số lớn hơn 0 (Triệu VNĐ/tháng).';
    setFieldValidationError('emp-job-sal-max', msg);
    errors.push(msg);
  } else if (!Number.isNaN(salaryMin) && salaryMax < salaryMin) {
    const msg = `Mức lương tối đa (${salaryMax} triệu) không được nhỏ hơn mức lương tối thiểu (${salaryMin} triệu).`;
    setFieldValidationError('emp-job-sal-max', msg);
    errors.push(msg);
  }

  if (perks.length === 0) {
    const msg = 'Vui lòng mở menu chọn ít nhất 1 Quyền lợi & Phụ cấp cho vị trí tuyển dụng.';
    setFieldValidationError('emp-perks-menu-btn', msg);
    errors.push(msg);
  }

  const mstCheck = validateMstVN(mst, 'Mã số thuế (MST) doanh nghiệp');
  if (!mstCheck.valid) {
    setFieldValidationError('emp-job-mst', mstCheck.message);
    errors.push(mstCheck.message);
  }

  if (!desc || desc.length < 10) {
    const msg = 'Vui lòng nhập Mô tả công việc & Yêu cầu tối thiểu 10 ký tự.';
    setFieldValidationError('emp-job-desc', msg);
    errors.push(msg);
  }

  if (errors.length > 0) {
    showFormValidationBanner('emp-job-form-card', errors);
    return;
  }

  const combined = `${title} ${desc} ${perks.join(' ')}`;
  const scanRes =
    typeof scanTextAgainstBannedKeywords === 'function'
      ? scanTextAgainstBannedKeywords(combined, mst)
      : { flagged: false, riskFlag: null };
  const riskFlag = scanRes.riskFlag;

  const hasPendingCat =
    typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('category', category);
  const hasPendingLoc =
    typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('location', location);

  if (editingJobId) {
    const existingJob = appState.jobs.find(j => j.id === editingJobId);
    if (existingJob) {
      existingJob.title = title;
      existingJob.category = category;
      existingJob.salaryMin = salaryMin;
      existingJob.salaryMax = salaryMax;
      existingJob.location = location;
      existingJob.shiftType = shiftType;
      existingJob.shuttleRoute = shuttleRoute;
      existingJob.perks = perks;
      existingJob.mst = mst;
      existingJob.desc = desc;
      existingJob.riskFlag = riskFlag;
      if (riskFlag || hasPendingCat || hasPendingLoc) {
        existingJob.status = 'PENDING';
      }
      cancelEditEmployerJob();
      saveAppState();
      renderEmployerDashboard();
      showToast(
        hasPendingCat || hasPendingLoc
          ? 'Đã lưu cập nhật tin tuyển dụng và chuyển chờ Admin duyệt danh mục đề xuất mới!'
          : 'Đã lưu cập nhật tin tuyển dụng thành công!',
        'success'
      );
      return;
    }
  }

  const newJob = {
    id: 'JOB-' + Math.floor(200 + Math.random() * 700),
    employerUserId: currentEmployer?.id || 'USR-EMP-1',
    title,
    company: currentEmployer?.companyName || 'Công ty TNHH Điện tử VinaTech',
    mst,
    verifiedMst: true,
    category,
    location,
    salaryMin,
    salaryMax,
    shiftType,
    shuttleRoute,
    perks,
    desc,
    status: 'PENDING',
    riskFlag,
    iconType: 'chip'
  };

  appState.jobs.unshift(newJob);
  const extraProposalNote =
    hasPendingCat || hasPendingLoc
      ? ` (Kèm đề xuất danh mục mới: ${[hasPendingCat ? category : '', hasPendingLoc ? location : '']
          .filter(Boolean)
          .join(' / ')})`
      : '';
  pushNotification(
    'admin',
    `Tin tuyển dụng mới chờ duyệt`,
    `${newJob.company} vừa đăng tin "${newJob.title}"${extraProposalNote}.`
  );
  cancelEditEmployerJob();
  saveAppState();
  renderEmployerDashboard();

  showToast(
    hasPendingCat || hasPendingLoc
      ? 'Đã gửi tin tuyển dụng kèm đề xuất Ngành nghề / KCN mới chờ Admin duyệt!'
      : 'Đã gửi tin tuyển dụng chờ Admin duyệt.',
    'success'
  );
}

function toggleEmployerJobPause(jobId) {
  const job = appState.jobs.find(j => j.id === jobId);
  if (!job) return;

  if (job.status === 'REJECTED' || job.riskFlag) {
    showToast(
      'Tin tuyển dụng đang bị chặn hoặc gắn cờ vi phạm 3 KHÔNG. Vui lòng sửa nội dung hợp lệ và chờ Quản trị viên xét duyệt.',
      'warning'
    );
    return;
  }

  if (job.status === 'PENDING') {
    showToast(
      'Tin tuyển dụng đang chờ Quản trị viên kiểm duyệt quy chuẩn 3 KHÔNG, chưa thể tự mở niêm yết.',
      'warning'
    );
    return;
  }

  if (job.status === 'APPROVED') {
    job.status = 'PAUSED';
    showToast('Đã tạm dừng niêm yết tin tuyển dụng trên bảng tin.', 'warning');
  } else if (job.status === 'PAUSED') {
    job.status = 'PENDING';
    pushNotification(
      'admin',
      'Yêu cầu mở lại tin tuyển dụng',
      `${job.company} đề nghị duyệt mở lại tin "${job.title}".`
    );
    showToast('Đã gửi yêu cầu mở lại tin tuyển dụng chờ Admin duyệt.', 'success');
  }

  saveAppState();
  renderEmployerDashboard();
}

/* ==========================================================================
   ĐỀ XUẤT BỔ SUNG NGÀNH NGHỀ / KHU CÔNG NGHIỆP MỚI (CHỜ ADMIN DUYỆT)
   ========================================================================== */

function renderEmployerProposalHistory(type) {
  const box = document.getElementById('emp-prop-history-box');
  if (!box || !currentEmployer) return;

  const sourceList = type === 'category' ? appState.categories || [] : appState.locations || [];
  const myProposals = sourceList.filter(item => {
    if (!item.proposedByUserId && !item.proposedByCompany) return false;
    return (
      item.proposedByUserId === currentEmployer.id ||
      (currentEmployer.companyName &&
        item.proposedByCompany &&
        String(item.proposedByCompany).trim().toLowerCase() ===
          String(currentEmployer.companyName).trim().toLowerCase())
    );
  });

  if (myProposals.length === 0) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  box.style.display = 'block';
  box.innerHTML = `
    <div style="font-size:12px; font-weight:700; color:var(--ink-navy); margin-bottom:6px;">
      📋 Lịch sử đề xuất của ${escapeHtml(currentEmployer.companyName || 'doanh nghiệp')} (${myProposals.length}):
    </div>
    ${myProposals
      .map(it => {
        let badge = `<span class="badge badge-verified">✓ Đã duyệt công khai</span>`;
        if (it.approvalStatus === 'PENDING') {
          badge = `<span class="badge badge-pending">⏳ Chờ Admin duyệt</span>`;
        } else if (it.approvalStatus === 'REJECTED') {
          badge = `<span class="badge badge-danger">Đã từ chối</span>`;
        } else if (it.active === false) {
          badge = `<span class="badge badge-sky">Đang tạm ẩn</span>`;
        }
        return `
          <div class="emp-proposal-history-item">
            <span style="font-weight:600; color:var(--ink-navy);">${escapeHtml(it.icon ? it.icon + ' ' : '')}${escapeHtml(it.name)}</span>
            ${badge}
          </div>
        `;
      })
      .join('')}
  `;
}

function openEmployerProposeCatalogModal(type = 'category', targetSelectId = '') {
  clearFormValidationErrors('modal-emp-propose-catalog');
  const isCat = type === 'category';

  document.getElementById('emp-prop-type').value = isCat ? 'category' : 'location';
  document.getElementById('emp-prop-target-select').value =
    targetSelectId || (isCat ? 'emp-job-category' : 'emp-job-location');

  document.getElementById('emp-prop-modal-title').textContent = isCat
    ? '🏭 Đề xuất bổ sung Ngành nghề / Lĩnh vực mới'
    : '📍 Đề xuất bổ sung Khu vực / Khu công nghiệp mới';

  document.getElementById('emp-prop-fields-category').style.display = isCat ? 'block' : 'none';
  document.getElementById('emp-prop-fields-location').style.display = isCat ? 'none' : 'block';

  document.getElementById('emp-prop-cat-name').value = '';
  document.getElementById('emp-prop-cat-icon').value = '🏭';
  document.getElementById('emp-prop-cat-desc').value = '';
  document.getElementById('emp-prop-loc-name').value = '';
  document.getElementById('emp-prop-loc-region').value = 'Miền Bắc';
  document.getElementById('emp-prop-loc-iz').value = '';

  renderEmployerProposalHistory(isCat ? 'category' : 'location');
  openModal('modal-emp-propose-catalog');

  setTimeout(() => {
    const focusId = isCat ? 'emp-prop-cat-name' : 'emp-prop-loc-name';
    document.getElementById(focusId)?.focus();
  }, 120);
}

function submitEmployerCatalogProposal(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-emp-propose-catalog');

  const type = document.getElementById('emp-prop-type').value === 'category' ? 'category' : 'location';
  const targetSelectId = document.getElementById('emp-prop-target-select').value;

  if (typeof proposeCatalogItem !== 'function') {
    showToast('Không thể khởi tạo chức năng đề xuất danh mục.', 'warning');
    return;
  }

  if (type === 'category') {
    const name = document.getElementById('emp-prop-cat-name').value.trim();
    const icon = document.getElementById('emp-prop-cat-icon').value;
    const description = document.getElementById('emp-prop-cat-desc').value.trim();

    const res = proposeCatalogItem({
      type: 'category',
      name,
      icon,
      description,
      proposedByUserId: currentEmployer?.id,
      proposedByCompany: currentEmployer?.companyName
    });

    if (!res.ok) {
      setFieldValidationError('emp-prop-cat-name', res.message);
      showFormValidationBanner('modal-emp-propose-catalog', [res.message]);
      return;
    }

    populateDynamicCatalogsInDOM();
    const targetSel = document.getElementById(targetSelectId || 'emp-job-category');
    if (targetSel && res.item?.name) {
      targetSel.value = res.item.name;
    }
    closeModal('modal-emp-propose-catalog');
    showToast(res.message, 'success');
    return;
  }

  // type === 'location'
  const locName = document.getElementById('emp-prop-loc-name').value.trim();
  const region = document.getElementById('emp-prop-loc-region').value;
  const industrialZone = document.getElementById('emp-prop-loc-iz').value.trim();

  const res = proposeCatalogItem({
    type: 'location',
    name: locName,
    region,
    industrialZone,
    proposedByUserId: currentEmployer?.id,
    proposedByCompany: currentEmployer?.companyName
  });

  if (!res.ok) {
    setFieldValidationError('emp-prop-loc-name', res.message);
    showFormValidationBanner('modal-emp-propose-catalog', [res.message]);
    return;
  }

  populateDynamicCatalogsInDOM();
  const targetSel = document.getElementById(targetSelectId || 'emp-job-location');
  if (targetSel && res.item?.name) {
    targetSel.value = res.item.name;
  }
  closeModal('modal-emp-propose-catalog');
  showToast(res.message, 'success');
}
