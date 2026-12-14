/* ==========================================================================
   QUAN-TRI-VIEN/ADMIN.JS — LOGIC PHÂN HỆ QUẢN TRỊ VIÊN VIECLAMVIET
   Quản lý toàn bộ 13 Collections MongoDB (vieclamviet_db) & Phân quyền RBAC
   ========================================================================== */

let currentAdmin = null;
let currentAdminTab = 'users';
let currentCatalogSubtab = 'categories';
let currentReviewSubtab = 'interviews';
let currentReportSubtab = 'reports';

let adminJobStatusFilter = 'ALL';
let adminCompanyStatusFilter = 'ALL';
let adminInterviewStatusFilter = 'ALL';

const ADMIN_TAB_ORDER = ['users', 'rbac', 'catalogs', 'jobs', 'companies', 'reviews', 'reports'];
const ADMIN_TAB_PERM_MAP = {
  users: 'perm_users',
  rbac: 'perm_rbac',
  catalogs: 'perm_catalogs',
  jobs: 'perm_jobs',
  companies: 'perm_companies',
  reviews: 'perm_reviews',
  reports: 'perm_reports'
};

function requireAdminPermission(permKey, actionDesc = 'thao tác này') {
  const activeUser = currentAdmin || appState.currentUser;
  if (hasAdminPermission(permKey, activeUser)) return true;
  const roleObj = getUserRbacRole(activeUser);
  const roleTitle = roleObj ? roleObj.name : 'Nhân sự Quản trị';
  showToast(
    `Tài khoản hiện tại (${roleTitle}) bị giới hạn quyền — không được phép ${actionDesc}. Hãy đăng nhập Super Admin (admin@vieclamviet.vn) để dùng toàn quyền.`,
    'warning'
  );
  return false;
}

function switchToSuperAdminLogin() {
  appState.currentUser = null;
  localStorage.removeItem(SESSION_USER_KEY);
  saveAppState({ skipMongoSync: true });
  window.location.href = '../dang-nhap/index.html?prefill=admin@vieclamviet.vn';
}

function getFirstPermittedAdminTab(adminUser) {
  for (const t of ADMIN_TAB_ORDER) {
    if (hasAdminPermission(ADMIN_TAB_PERM_MAP[t], adminUser)) {
      return t;
    }
  }
  return 'users';
}

function applyAdminSidebarRbacState() {
  const activeUser = currentAdmin || appState.currentUser;
  if (!activeUser) return;

  const roleObj = getUserRbacRole(activeUser);
  const effPerms = getUserEffectivePermissions(activeUser);
  const totalPerms = ADMIN_PERMISSION_LIST.length;

  const badgeEl = document.getElementById('adm-sidebar-role-badge');
  if (badgeEl) {
    badgeEl.textContent = roleObj ? roleObj.name : 'Hệ thống Quản trị Tập trung';
    badgeEl.className = `badge ${roleObj && roleObj.badgeClass ? roleObj.badgeClass : 'badge-verified'}`;
  }

  const subEl = document.getElementById('adm-sidebar-perm-summary');
  if (subEl) {
    const customNote = Array.isArray(activeUser.customPermissions) && activeUser.id !== 'USR-ADMIN-1' ? ' (Tùy biến)' : '';
    subEl.innerHTML = `Quyền hiệu lực: <strong>${effPerms.length}/${totalPerms} quyền</strong>${customNote} &bull; DB: <code>vieclamviet_db</code>`;
  }

  const resetBtn = document.getElementById('adm-reset-seed-btn');
  if (resetBtn) {
    resetBtn.style.display = hasAdminPermission('perm_database', activeUser) ? '' : 'none';
  }

  const bannerUserActions = document.getElementById('adm-banner-user-actions');
  if (bannerUserActions) {
    bannerUserActions.style.display = hasAdminPermission('perm_users', activeUser) ? 'flex' : 'none';
  }

  const limitedNotice = document.getElementById('adm-rbac-limited-notice');
  const limitedText = document.getElementById('adm-rbac-limited-text');
  if (limitedNotice && limitedText) {
    const isLimited = effPerms.length < totalPerms && activeUser.id !== 'USR-ADMIN-1';
    limitedNotice.style.display = isLimited ? 'flex' : 'none';
    if (isLimited) {
      limitedText.innerHTML = `🔍 Bạn đang đăng nhập tài khoản <strong>${escapeHtml(activeUser.name)}</strong> thuộc nhóm <strong>${escapeHtml(roleObj ? roleObj.name : 'Giới hạn quyền')} (${effPerms.length}/${totalPerms} quyền)</strong> — các mục có biểu tượng 🔒 đang bị khóa theo phân quyền RBAC. Để toàn quyền quản trị &amp; phân quyền, hãy chuyển sang <strong>Super Admin (<code>admin@vieclamviet.vn</code>)</strong>.`;
    }
  }

  ADMIN_TAB_ORDER.forEach(t => {
    const navBtn = document.getElementById(`adm-nav-${t}`);
    if (!navBtn) return;
    const allowed = hasAdminPermission(ADMIN_TAB_PERM_MAP[t], activeUser);
    navBtn.classList.toggle('is-locked-perm', !allowed);
    const labelSpan = navBtn.querySelector('span:first-child');
    if (labelSpan) {
      const cleanText = labelSpan.textContent.replace(/^🔒\s*/, '');
      labelSpan.textContent = allowed ? cleanText : `🔒 ${cleanText}`;
    }
  });
}

let adminUrlTabConsumed = false;

function bootAdminPortal() {
  populateDynamicCatalogsInDOM();
  currentAdmin = enforcePortalRoleAccess('admin');
  if (!currentAdmin) return;

  if (!adminUrlTabConsumed) {
    adminUrlTabConsumed = true;
    const urlParams = new URLSearchParams(window.location.search);
    const reqTab = urlParams.get('tab');
    if (reqTab && ADMIN_TAB_ORDER.includes(reqTab)) {
      currentAdminTab = reqTab;
    }
  }

  const neededPerm = ADMIN_TAB_PERM_MAP[currentAdminTab];
  if (neededPerm && !hasAdminPermission(neededPerm, currentAdmin)) {
    currentAdminTab = getFirstPermittedAdminTab(currentAdmin);
  }
  window.currentActivePortalTab = currentAdminTab;

  renderPortalHeader('Trung tâm Quản trị & Kiểm duyệt', 'Quản lý MongoDB, Phân quyền RBAC, MST & Tiêu chuẩn 3 KHÔNG', currentAdmin);
  document.getElementById('adm-sidebar-name').textContent = currentAdmin.name;

  applyAdminSidebarRbacState();
  ADMIN_TAB_ORDER.forEach(t => {
    const sec = document.getElementById(`adm-section-${t}`);
    const nav = document.getElementById(`adm-nav-${t}`);
    if (sec) sec.style.display = t === currentAdminTab ? 'block' : 'none';
    if (nav) nav.classList.toggle('active', t === currentAdminTab);
  });

  updateMongoBannerUI(window.mongoConnectionStatus);
  renderAdminPortal();
}

document.addEventListener('DOMContentLoaded', () => {
  bootAdminPortal();

  window.onMongoStatusChanged = status => {
    updateMongoBannerUI(status);
  };

  if (typeof registerMongoHydrationCallback === 'function') {
    registerMongoHydrationCallback(() => {
      bootAdminPortal();
    });
  }

  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY || e.key === SESSION_USER_KEY) {
      appState = loadAppState();
      bootAdminPortal();
    }
  });
});

function updateMongoBannerUI(status) {
  const card = document.getElementById('adm-mongo-banner');
  const pill = document.getElementById('adm-mongo-status-pill');
  const text = document.getElementById('adm-mongo-status-text');
  const meta = document.getElementById('adm-mongo-meta-text');
  if (!card || !pill || !text || !meta) return;

  const isConn = Boolean(status && status.connected);
  if (isConn) {
    card.classList.remove('offline');
    pill.classList.remove('offline');
    text.textContent = `Đã kết nối MongoDB (Database: ${status.dbName || 'vieclamviet_db'})`;
    const totalDocs = Object.values(status.counts || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
    const colCount = status.collectionCount || 13;
    meta.innerHTML = `<strong>${colCount} Collections</strong> (${totalDocs} bản ghi) · Lần đồng bộ gần nhất: <strong>${status.lastSyncAt || 'Vừa xong'}</strong>`;
  } else {
    card.classList.add('offline');
    pill.classList.add('offline');
    text.textContent = '🟡 Đang dùng dữ liệu LocalStorage (Chưa nối MongoDB API)';
    meta.innerHTML = `Khởi động server Node.js: <code>node server.js</code> để đồng bộ tới <code>mongodb://localhost:27017/vieclamviet_db</code>`;
  }
}

/* ==========================================================================
   CHUYỂN TAB CHÍNH & TIỂU MỤC (SUB-TABS)
   ========================================================================== */

function switchAdminTab(tab) {
  const reqPerm = ADMIN_TAB_PERM_MAP[tab];
  if (reqPerm && !hasAdminPermission(reqPerm, currentAdmin || appState.currentUser)) {
    const permDef = ADMIN_PERMISSION_LIST.find(p => p.key === reqPerm);
    requireAdminPermission(reqPerm, `truy cập phân hệ "${permDef ? permDef.label : tab}"`);
    return;
  }

  currentAdminTab = tab;
  ADMIN_TAB_ORDER.forEach(t => {
    const sec = document.getElementById(`adm-section-${t}`);
    const nav = document.getElementById(`adm-nav-${t}`);
    if (sec) sec.style.display = t === tab ? 'block' : 'none';
    if (nav) nav.classList.toggle('active', t === tab);
  });

  if (typeof setActivePortalHeaderTab === 'function') {
    setActivePortalHeaderTab(tab);
  }

  renderAdminPortal();
}

function switchAdminCatalogSubtab(subtab) {
  currentCatalogSubtab = subtab;
  const subtabs = ['categories', 'locations', 'perks'];
  subtabs.forEach(s => {
    const p = document.getElementById(`adm-subpanel-${s}`);
    const b = document.getElementById(`adm-subtab-${s === 'categories' ? 'cat' : s === 'locations' ? 'loc' : 'perk'}-btn`);
    if (p) p.style.display = s === subtab ? 'block' : 'none';
    if (b) b.classList.toggle('active', s === subtab);
  });

  const actionBtn = document.getElementById('adm-cat-action-btn');
  if (actionBtn) {
    if (subtab === 'categories') {
      actionBtn.textContent = '+ Thêm ngành nghề mới';
      actionBtn.onclick = () => openAdminCategoryModal();
    } else if (subtab === 'locations') {
      actionBtn.textContent = '+ Thêm khu vực & KCN mới';
      actionBtn.onclick = () => openAdminLocationModal();
    } else {
      actionBtn.textContent = '+ Thêm nhãn phúc lợi';
      actionBtn.onclick = () => openAdminPerkTagModal();
    }
  }

  renderAdminCatalogsTable();
}

function switchAdminReviewSubtab(subtab) {
  currentReviewSubtab = subtab;
  document.getElementById('adm-subpanel-interviews').style.display = subtab === 'interviews' ? 'block' : 'none';
  document.getElementById('adm-subpanel-reviews').style.display = subtab === 'reviews' ? 'block' : 'none';
  document.getElementById('adm-subtab-int-btn').classList.toggle('active', subtab === 'interviews');
  document.getElementById('adm-subtab-rev-btn').classList.toggle('active', subtab === 'reviews');
  renderAdminReviewsSection();
}

function switchAdminReportSubtab(subtab) {
  currentReportSubtab = subtab;
  document.getElementById('adm-subpanel-reports').style.display = subtab === 'reports' ? 'block' : 'none';
  document.getElementById('adm-subpanel-keywords').style.display = subtab === 'keywords' ? 'block' : 'none';
  document.getElementById('adm-subtab-rep-btn').classList.toggle('active', subtab === 'reports');
  document.getElementById('adm-subtab-kw-btn').classList.toggle('active', subtab === 'keywords');
  renderAdminReportsSection();
}

/* ==========================================================================
   RENDER TỔNG HỢP GIAO DIỆN ADMIN
   ========================================================================== */

function renderAdminPortal() {
  const usersList = appState.users || [];
  const categoriesList = appState.categories || [];
  const locationsList = appState.locations || [];
  const perksList = appState.perkTags || [];
  const keywordsList = appState.bannedKeywords || [];
  const jobsList = appState.jobs || [];
  const compsList = appState.companies || [];
  const interviewsList = appState.interviews || [];
  const reviewsList = appState.companyReviews || [];
  const reportsList = appState.reports || [];

  const activeJobs = jobsList.filter(j => j.status === 'APPROVED').length;
  const pendingJobs = jobsList.filter(j => j.status === 'PENDING').length;
  const riskJobs = jobsList.filter(j => Boolean(j.riskFlag)).length;
  const verifiedCorps = compsList.filter(c => c.status === 'VERIFIED').length;
  const pendingCorps = compsList.filter(c => c.status === 'PENDING').length;
  const openReports = reportsList.filter(r => r.status === 'OPEN').length;

  const candCount = usersList.filter(u => u.role === 'candidate').length;
  const empCount = usersList.filter(u => u.role === 'employer').length;
  const lockedCount = usersList.filter(u => u.status === 'LOCKED').length;

  const pendingCatsCount = categoriesList.filter(c => c.approvalStatus === 'PENDING').length;
  const pendingLocsCount = locationsList.filter(l => l.approvalStatus === 'PENDING').length;
  const totalPendingCatalogs = pendingCatsCount + pendingLocsCount;

  // Thống kê thẻ đầu trang
  document.getElementById('adm-stat-total-users').textContent = usersList.length;
  document.getElementById('adm-stat-users-sub').textContent = `${candCount} Ứng viên · ${empCount} HR · ${lockedCount} Đã khóa`;
  document.getElementById('adm-stat-catalogs').textContent = `${categoriesList.length + locationsList.length}`;
  document.getElementById('adm-stat-catalogs-sub').textContent =
    totalPendingCatalogs > 0
      ? `${categoriesList.length} Ngành · ${locationsList.length} KCN · ⏳ ${totalPendingCatalogs} Chờ duyệt`
      : `${categoriesList.length} Ngành · ${locationsList.length} Khu vực · ${perksList.length} Phúc lợi`;
  document.getElementById('adm-stat-active-jobs').textContent = activeJobs;
  document.getElementById('adm-stat-jobs-sub').textContent = `${pendingJobs} Chờ duyệt · ${riskJobs} Cảnh báo 3K`;
  document.getElementById('adm-stat-interviews').textContent = `${interviewsList.length}`;
  document.getElementById('adm-stat-reviews-sub').textContent = `${interviewsList.length} Lịch hẹn · ${reviewsList.length} Đánh giá`;

  // Badge sidebar
  document.getElementById('adm-badge-users').textContent = usersList.length;
  const rbacBadgeEl = document.getElementById('adm-badge-rbac');
  if (rbacBadgeEl) rbacBadgeEl.textContent = getAllRbacRoles().length;
  const catBadgeEl = document.getElementById('adm-badge-catalogs');
  if (catBadgeEl) {
    if (totalPendingCatalogs > 0) {
      catBadgeEl.textContent = `⏳ ${totalPendingCatalogs}`;
      catBadgeEl.style.background = '#fef3c7';
      catBadgeEl.style.color = '#b45309';
    } else {
      catBadgeEl.textContent = categoriesList.length;
      catBadgeEl.style.background = '';
      catBadgeEl.style.color = '';
    }
  }
  document.getElementById('adm-badge-jobs').textContent = pendingJobs;
  document.getElementById('adm-badge-companies').textContent = pendingCorps;
  document.getElementById('adm-badge-reviews').textContent = interviewsList.length;
  document.getElementById('adm-badge-reports').textContent = openReports;

  // Badge subtabs
  document.getElementById('adm-count-categories').textContent =
    pendingCatsCount > 0 ? `${categoriesList.length} · ${pendingCatsCount} chờ duyệt` : categoriesList.length;
  document.getElementById('adm-count-locations').textContent =
    pendingLocsCount > 0 ? `${locationsList.length} · ${pendingLocsCount} chờ duyệt` : locationsList.length;
  document.getElementById('adm-count-perks').textContent = perksList.length;
  document.getElementById('adm-count-interviews').textContent = interviewsList.length;
  document.getElementById('adm-count-reviews').textContent = reviewsList.length;
  document.getElementById('adm-count-reports').textContent = openReports;
  document.getElementById('adm-count-keywords').textContent = keywordsList.length;

  // Banner thông báo đề xuất Danh mục từ Doanh nghiệp
  const pendingCatalogBanner = document.getElementById('adm-catalog-pending-banner');
  if (pendingCatalogBanner) {
    if (totalPendingCatalogs > 0) {
      pendingCatalogBanner.style.display = 'flex';
      pendingCatalogBanner.className = 'adm-catalog-pending-banner';
      pendingCatalogBanner.innerHTML = `
        <div style="flex:1; min-width:220px;">
          <strong>⏳ Có ${totalPendingCatalogs} đề xuất Danh mục mới từ Doanh nghiệp đang chờ xét duyệt</strong>
          <div style="font-size:12px; margin-top:2px;">
            Bao gồm <strong>${pendingCatsCount}</strong> Ngành nghề và <strong>${pendingLocsCount}</strong> Khu vực/KCN. Khi bấm <strong>Duyệt mở</strong>, danh mục sẽ tự động đồng bộ lên bộ lọc Trang chủ cho ứng viên.
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${
            pendingCatsCount > 0
              ? `<button type="button" class="btn btn-amber btn-sm" onclick="switchAdminCatalogSubtab('categories')">Xem ${pendingCatsCount} Ngành chờ duyệt</button>`
              : ''
          }
          ${
            pendingLocsCount > 0
              ? `<button type="button" class="btn btn-amber btn-sm" onclick="switchAdminCatalogSubtab('locations')">Xem ${pendingLocsCount} KCN chờ duyệt</button>`
              : ''
          }
        </div>
      `;
    } else {
      pendingCatalogBanner.style.display = 'none';
      pendingCatalogBanner.innerHTML = '';
    }
  }

  applyAdminSidebarRbacState();

  // Render các bảng
  renderAdminUsersTable();
  renderAdminRbacSection();
  renderAdminCatalogsTable();
  renderAdminJobsTable();
  renderAdminCompaniesTable();
  renderAdminReviewsSection();
  renderAdminReportsSection();
}

/* ==========================================================================
   1. BẢNG QUẢN LÝ TÀI KHOẢN NGƯỜI DÙNG (USERS)
   ========================================================================== */

function renderAdminUsersTable() {
  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody) return;

  const kw = (document.getElementById('adm-user-search')?.value || '').trim().toLowerCase();
  const roleFilter = document.getElementById('adm-user-role-filter')?.value || 'ALL';
  const statusFilter = document.getElementById('adm-user-status-filter')?.value || 'ALL';

  const filtered = (appState.users || []).filter(u => {
    const uStatus = u.status || 'ACTIVE';
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    const matchStatus = statusFilter === 'ALL' || uStatus === statusFilter;
    const searchStr = `${u.id} ${u.name} ${u.email} ${u.phone} ${u.companyName || ''} ${u.mst || ''}`.toLowerCase();
    const matchKw = !kw || searchStr.includes(kw);
    return matchRole && matchStatus && matchKw;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--ink-muted);">Không tìm thấy tài khoản người dùng nào khớp với bộ lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(u => {
      const uStatus = u.status || 'ACTIVE';
      let roleBadge = '';
      let orgDetail = '';
      let activityText = '';

      if (u.role === 'candidate') {
        roleBadge = `<span class="badge badge-sky">Ứng viên tìm việc</span>`;
        orgDetail = `Khu vực: ${escapeHtml(u.location || u.cvProfile?.location || 'Việt Nam')}`;
        const intCount = (appState.interviews || []).filter(i => i.candidateUserId === u.id).length;
        activityText = `${intCount} lịch phỏng vấn · Đã có CV 1-Chạm`;
      } else if (u.role === 'employer') {
        roleBadge = `<span class="badge badge-verified">Nhà tuyển dụng</span>`;
        orgDetail = `${escapeHtml(u.companyName || 'Doanh nghiệp')} (MST: ${escapeHtml(u.mst || 'Chưa có')})`;
        const jobCount = (appState.jobs || []).filter(j => j.employerUserId === u.id || j.company === u.companyName).length;
        activityText = `${jobCount} tin tuyển dụng đã đăng`;
      } else {
        const rbacRole = getUserRbacRole(u);
        const effPerms = getUserEffectivePermissions(u);
        const bClass = rbacRole && rbacRole.badgeClass ? rbacRole.badgeClass : 'badge-pending';
        roleBadge = `<span class="badge ${bClass}">${escapeHtml(rbacRole ? rbacRole.name : 'Quản trị viên')}</span>`;
        const customTag = Array.isArray(u.customPermissions) && u.id !== 'USR-ADMIN-1' ? ' · <em>Quyền tùy biến riêng</em>' : '';
        orgDetail = `Cổng Quản trị Admin${customTag}`;
        activityText = `Được cấp ${effPerms.length}/${ADMIN_PERMISSION_LIST.length} quyền hệ thống`;
      }

      const statusBadge =
        uStatus === 'LOCKED'
          ? `<span class="badge badge-danger">Đã bị khóa</span>`
          : `<span class="badge badge-verified">Đang hoạt động</span>`;

      const assignBtnHtml =
        u.id === 'USR-ADMIN-1'
          ? `<span class="badge badge-verified" title="Tài khoản Super Admin gốc được bảo vệ cố định">🛡️ Gốc tối cao</span>`
          : `<button type="button" class="btn btn-soft btn-sm" onclick="openAdminAssignRoleModal('${u.id}')">🛡️ Phân quyền</button>`;

      const lockBtnHtml =
        u.id === 'USR-ADMIN-1'
          ? ''
          : uStatus === 'LOCKED'
            ? `<button type="button" class="btn btn-mint btn-sm" onclick="adminToggleUserLock('${u.id}')">Mở khóa</button>`
            : `<button type="button" class="btn btn-amber btn-sm" onclick="adminToggleUserLock('${u.id}')">Khóa TK</button>`;

      const deleteBtnHtml =
        u.id === 'USR-ADMIN-1'
          ? ''
          : `<button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteUser('${u.id}')">Xóa</button>`;

      return `
      <tr>
        <td>
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(u.name)}</div>
          <div style="font-size:12.5px; color:var(--ink-body);">Email: <strong>${escapeHtml(u.email)}</strong> · SĐT: ${escapeHtml(u.phone)}</div>
          <div style="font-size:11.5px; color:var(--ink-muted);">Mã TK: ${escapeHtml(u.id)} · Bảo mật: <code>Đã mã hóa SHA-256</code></div>
        </td>
        <td>
          <div>${roleBadge}</div>
          <div style="font-size:12.5px; color:var(--ink-body); margin-top:4px;">${orgDetail}</div>
        </td>
        <td>
          <div style="font-size:13px; color:var(--ink-navy); font-weight:600;">${activityText}</div>
          <div style="font-size:11.5px; color:var(--ink-muted);">Ngày tạo: ${escapeHtml(u.createdAt || '2026-10-01')}</div>
        </td>
        <td>${statusBadge}</td>
        <td>
          <div class="table-actions">
            ${assignBtnHtml}
            <button type="button" class="btn btn-outline btn-sm" onclick="openAdminUserModal('${u.id}')">
              Sửa / Cấp MK
            </button>
            ${lockBtnHtml}
            ${deleteBtnHtml}
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function populateRbacAdminRoleSelect(selectId, selectedId = 'ROLE-MOD-JOBS') {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const adminRoles = getAllRbacRoles().filter(r => r.baseRole === 'admin');
  sel.innerHTML = adminRoles
    .map(r => {
      const pCount = r.id === 'ROLE-SUPER-ADMIN' ? ADMIN_PERMISSION_LIST.length : (r.permissions || []).length;
      return `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${pCount}/${ADMIN_PERMISSION_LIST.length} quyền)</option>`;
    })
    .join('');
  if (selectedId && adminRoles.some(r => r.id === selectedId)) {
    sel.value = selectedId;
  }
}

function toggleAdminUserRoleFields() {
  const role = document.getElementById('adm-user-role').value;
  document.getElementById('adm-user-emp-fields').style.display = role === 'employer' ? 'block' : 'none';
  const rbacFields = document.getElementById('adm-user-rbac-fields');
  if (rbacFields) {
    rbacFields.style.display = role === 'admin' ? 'block' : 'none';
  }
}

function openAdminUserModal(editUserId = null) {
  if (!requireAdminPermission('perm_users', 'quản lý tài khoản người dùng')) return;
  populateDynamicCatalogsInDOM();
  populateRbacAdminRoleSelect('adm-user-rbac-role', 'ROLE-MOD-JOBS');
  const idInput = document.getElementById('adm-edit-user-id');
  const titleEl = document.getElementById('adm-user-modal-title');
  const roleSel = document.getElementById('adm-user-role');
  const rbacSel = document.getElementById('adm-user-rbac-role');
  clearFormValidationErrors('modal-admin-user');

  if (!editUserId) {
    idInput.value = '';
    titleEl.textContent = 'Tạo tài khoản người dùng mới';
    roleSel.disabled = false;
    roleSel.value = 'candidate';
    if (rbacSel) rbacSel.disabled = false;
    document.getElementById('adm-user-status').disabled = false;
    document.getElementById('adm-user-status').value = 'ACTIVE';
    document.getElementById('adm-user-name').value = '';
    document.getElementById('adm-user-phone').value = '';
    document.getElementById('adm-user-email').value = '';
    document.getElementById('adm-user-password').value = 'ViecLam@2026';
    document.getElementById('adm-user-company').value = '';
    document.getElementById('adm-user-mst').value = '';
    toggleAdminUserRoleFields();
    renderPasswordRulesChecklist('adm-user-password', 'adm-user-pw-checklist');
    openModal('modal-admin-user');
    return;
  }

  const user = appState.users.find(u => u.id === editUserId);
  if (!user) return;

  const isRootSuper = user.id === 'USR-ADMIN-1';
  idInput.value = user.id;
  titleEl.textContent = `Chỉnh sửa tài khoản: ${user.name}`;
  roleSel.value = user.role;
  roleSel.disabled = isRootSuper;
  document.getElementById('adm-user-status').value = user.status || 'ACTIVE';
  document.getElementById('adm-user-status').disabled = isRootSuper;
  if (rbacSel) {
    populateRbacAdminRoleSelect('adm-user-rbac-role', user.rbacRoleId || 'ROLE-SUPER-ADMIN');
    rbacSel.disabled = isRootSuper;
  }
  document.getElementById('adm-user-name').value = user.name || '';
  document.getElementById('adm-user-phone').value = user.phone || '';
  document.getElementById('adm-user-email').value = user.email || '';
  const pwInput = document.getElementById('adm-user-password');
  pwInput.value = '';
  pwInput.placeholder = 'Để trống nếu giữ nguyên mật khẩu hiện tại';
  document.getElementById('adm-user-company').value = user.companyName || '';
  document.getElementById('adm-user-mst').value = user.mst || '';
  if (user.location) {
    document.getElementById('adm-user-location').value = user.location;
  }
  toggleAdminUserRoleFields();
  renderPasswordRulesChecklist('adm-user-password', 'adm-user-pw-checklist');
  openModal('modal-admin-user');
}

function submitAdminUserForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_users', 'lưu thông tin tài khoản')) return;
  clearFormValidationErrors('modal-admin-user');
  const editId = document.getElementById('adm-edit-user-id').value;
  const role = editId === 'USR-ADMIN-1' ? 'admin' : document.getElementById('adm-user-role').value;
  const status = editId === 'USR-ADMIN-1' ? 'ACTIVE' : document.getElementById('adm-user-status').value;
  const selectedRbacRole = document.getElementById('adm-user-rbac-role')?.value || 'ROLE-MOD-JOBS';
  const name = document.getElementById('adm-user-name').value.trim();
  const phone = document.getElementById('adm-user-phone').value.trim();
  const email = document.getElementById('adm-user-email').value.trim();
  const password = document.getElementById('adm-user-password').value;
  const companyName = document.getElementById('adm-user-company').value.trim();
  const mst = document.getElementById('adm-user-mst').value.trim();
  const location = document.getElementById('adm-user-location').value;

  if (role === 'admin' && editId !== 'USR-ADMIN-1' && !hasAdminPermission('perm_rbac', currentAdmin)) {
    showToast('Cần có quyền "Phân quyền & Vai trò (RBAC)" để cấp vai trò Quản trị viên.', 'warning');
    return;
  }

  const errors = [];
  if (!name) {
    const msg = 'Vui lòng nhập Họ và tên người dùng (không được để trống).';
    setFieldValidationError('adm-user-name', msg);
    errors.push(msg);
  } else if (name.length < 3) {
    const msg = 'Họ và tên người dùng phải có ít nhất 3 ký tự.';
    setFieldValidationError('adm-user-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(phone, 'Số điện thoại');
  if (!phoneCheck.valid) {
    setFieldValidationError('adm-user-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  const emailCheck = validateEmailVN(email, 'Địa chỉ Email đăng nhập');
  if (!emailCheck.valid) {
    setFieldValidationError('adm-user-email', emailCheck.message);
    errors.push(emailCheck.message);
  }

  if (!editId || password.length > 0) {
    const pwCheck = validatePasswordStrict(password, 'Mật khẩu cấp phát');
    if (!pwCheck.valid) {
      setFieldValidationError('adm-user-password', pwCheck.message);
      errors.push(pwCheck.message);
    }
  }

  if (role === 'employer') {
    if (!companyName || companyName.length < 5) {
      const msg = 'Vui lòng nhập Tên doanh nghiệp tối thiểu 5 ký tự.';
      setFieldValidationError('adm-user-company', msg);
      errors.push(msg);
    }
    const mstCheck = validateMstVN(mst, 'Mã số thuế (MST)');
    if (!mstCheck.valid) {
      setFieldValidationError('adm-user-mst', mstCheck.message);
      errors.push(mstCheck.message);
    }
  }

  const cleanEmailLower = email.toLowerCase();
  const cleanPhoneDigits = phone.replace(/[\s.-]+/g, '');
  const dupEmailUser = (appState.users || []).find(
    u => u.id !== editId && String(u.email || '').toLowerCase() === cleanEmailLower
  );
  if (dupEmailUser) {
    const msg = `Email "${email}" đã được sử dụng bởi tài khoản "${dupEmailUser.name}".`;
    setFieldValidationError('adm-user-email', msg);
    errors.push(msg);
  }
  const dupPhoneUser = (appState.users || []).find(
    u => u.id !== editId && String(u.phone || '').replace(/[\s.-]+/g, '') === cleanPhoneDigits
  );
  if (dupPhoneUser) {
    const msg = `Số điện thoại "${phone}" đã được sử dụng bởi tài khoản "${dupPhoneUser.name}".`;
    setFieldValidationError('adm-user-phone', msg);
    errors.push(msg);
  }
  if (role === 'employer' && mst) {
    const cleanMstVal = mst.replace(/\s+/g, '');
    const dupMstUser = (appState.users || []).find(
      u => u.id !== editId && u.role === 'employer' && String(u.mst || '').replace(/\s+/g, '') === cleanMstVal
    );
    if (dupMstUser) {
      const msg = `Mã số thuế "${cleanMstVal}" đã gắn với doanh nghiệp "${dupMstUser.companyName || dupMstUser.name}".`;
      setFieldValidationError('adm-user-mst', msg);
      errors.push(msg);
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-admin-user', errors);
    return;
  }

  const resolvedRbacRoleId =
    editId === 'USR-ADMIN-1'
      ? 'ROLE-SUPER-ADMIN'
      : role === 'admin'
        ? selectedRbacRole
        : role === 'employer'
          ? 'ROLE-EMPLOYER'
          : 'ROLE-CANDIDATE';

  if (editId) {
    const user = appState.users.find(u => u.id === editId);
    if (!user) return;
    user.role = role;
    user.rbacRoleId = resolvedRbacRoleId;
    if (role !== 'admin') {
      delete user.customPermissions;
    }
    user.status = status;
    user.name = name;
    user.phone = phone;
    user.email = email;
    if (password.length > 0) {
      setUserPasswordHash(user, password);
    }
    user.location = location;
    if (role === 'employer') {
      user.companyName = companyName;
      user.mst = mst;
    }
    saveAppState();
    closeModal('modal-admin-user');
    renderAdminPortal();
    showToast(`Đã cập nhật tài khoản "${name}".`, 'success');
    return;
  }

  const exists = appState.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (exists) {
    setFieldValidationError('adm-user-email', `Email "${email}" đã tồn tại trên hệ thống.`);
    showToast('Email này đã tồn tại trên hệ thống.', 'warning');
    return;
  }

  const prefix = role === 'candidate' ? 'USR-CAND-' : role === 'employer' ? 'USR-EMP-' : 'USR-ADM-';
  const newUserId = prefix + Math.floor(100 + Math.random() * 900);
  const newUser = {
    id: newUserId,
    role,
    rbacRoleId: resolvedRbacRoleId,
    name,
    email,
    phone,
    passwordHash: hashUserPassword(newUserId, password),
    status,
    createdAt: new Date().toISOString().split('T')[0],
    location
  };

  if (role === 'candidate') {
    newUser.cvProfile = {
      name,
      phone,
      title: 'Nhân viên Kỹ thuật / Sản xuất',
      location,
      exp: '- Chăm chỉ, sức khỏe tốt, sẵn sàng nhận việc ngay.',
      skills: 'Chăm chỉ đúng giờ, Làm việc nhóm, Sức khỏe tốt',
      edu: 'Tốt nghiệp THPT / Trung cấp Nghề'
    };
  } else if (role === 'employer') {
    newUser.companyId = 'COMP-' + Math.floor(100 + Math.random() * 900);
    newUser.companyName = companyName;
    newUser.mst = mst;
  }

  appState.users.unshift(newUser);
  saveAppState();
  closeModal('modal-admin-user');
  renderAdminPortal();
  showToast(`Đã tạo tài khoản mới cho "${name}" (${role}).`, 'success');
}

function adminToggleUserLock(userId) {
  if (!requireAdminPermission('perm_users', 'khóa/mở khóa tài khoản')) return;
  if (userId === 'USR-ADMIN-1') return;
  const user = appState.users.find(u => u.id === userId);
  if (!user) return;
  user.status = user.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
  if (user.role === 'employer' && user.status === 'LOCKED') {
    appState.jobs.forEach(j => {
      if (j.employerUserId === user.id || j.company === user.companyName) {
        j.status = 'REJECTED';
      }
    });
  }
  saveAppState();
  renderAdminPortal();
  showToast(user.status === 'LOCKED' ? `Đã khóa tài khoản "${user.name}".` : `Đã mở khóa tài khoản "${user.name}".`, user.status === 'LOCKED' ? 'warning' : 'success');
}

function adminDeleteUser(userId) {
  if (!requireAdminPermission('perm_users', 'xóa tài khoản')) return;
  if (userId === 'USR-ADMIN-1') return;
  const idx = appState.users.findIndex(u => u.id === userId);
  if (idx === -1) return;
  const removed = appState.users[idx];
  appState.users.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa tài khoản "${removed.name}" khỏi hệ thống.`, 'warning');
}

function exportAdminUsersCSV() {
  if (!requireAdminPermission('perm_users', 'xuất báo cáo danh sách tài khoản')) return;
  const headers = ['Mã TK', 'Họ và tên', 'Vai trò', 'Nhóm quyền RBAC', 'Email', 'Số điện thoại', 'Đơn vị / Khu vực', 'Trạng thái', 'Ngày tạo'];
  const rows = (appState.users || []).map(u => {
    const rbacObj = getUserRbacRole(u);
    return [
      u.id,
      u.name,
      u.role === 'candidate' ? 'Ứng viên' : u.role === 'employer' ? 'Nhà tuyển dụng' : 'Quản trị viên',
      rbacObj ? rbacObj.name : u.role,
      u.email,
      u.phone,
      u.companyName || u.location || 'Việt Nam',
      u.status || 'ACTIVE',
      u.createdAt || '2026-10-01'
    ];
  });
  downloadCSVFile('Danh_Sach_Tai_Khoan_ViecLamViet.csv', headers, rows);
  showToast('Đã xuất file Excel/CSV danh sách tài khoản & phân quyền.', 'success');
}

/* ==========================================================================
   1B. PHÂN HỆ PHÂN QUYỀN & MA TRẬN VAI TRÒ RBAC (MONGODB role_permissions)
   ========================================================================== */

function renderAdminRbacSection() {
  const gridEl = document.getElementById('admin-rbac-roles-grid');
  const matrixWrap = document.getElementById('admin-rbac-matrix-wrap');
  if (!gridEl || !matrixWrap) return;

  const roles = getAllRbacRoles();
  const users = appState.users || [];

  gridEl.innerHTML = roles
    .map(role => {
      const assignedCount = users.filter(u => {
        const resolved = getUserRbacRole(u);
        return resolved && resolved.id === role.id;
      }).length;

      const isSuper = role.id === 'ROLE-SUPER-ADMIN';
      const isAdminRole = role.baseRole === 'admin';
      const perms = isSuper ? ADMIN_PERMISSION_LIST.map(p => p.key) : role.permissions || [];

      let pillsHtml = '';
      if (isAdminRole) {
        if (perms.length === 0) {
          pillsHtml = `<span class="rbac-perm-pill is-portal">Chưa cấp quyền nào</span>`;
        } else {
          pillsHtml = perms
            .map(pk => {
              const def = ADMIN_PERMISSION_LIST.find(x => x.key === pk);
              return `<span class="rbac-perm-pill">✓ ${escapeHtml(def ? def.shortLabel : pk)}</span>`;
            })
            .join('');
        }
      } else if (role.baseRole === 'employer') {
        pillsHtml = `
          <span class="rbac-perm-pill is-portal">Đăng tin tuyển dụng</span>
          <span class="rbac-perm-pill is-portal">Duyệt lịch phỏng vấn</span>
          <span class="rbac-perm-pill is-portal">Chat 2 chiều với ứng viên</span>
        `;
      } else {
        pillsHtml = `
          <span class="rbac-perm-pill is-portal">Tạo CV 1-Chạm</span>
          <span class="rbac-perm-pill is-portal">Đặt lịch phỏng vấn</span>
          <span class="rbac-perm-pill is-portal">Tính lương &amp; Báo cáo 3 KHÔNG</span>
        `;
      }

      const actionsHtml = isSuper
        ? `<span style="font-size:12px; color:var(--jade-trust); font-weight:700;">🔒 Nhóm quyền gốc hệ thống (8/8 quyền)</span>`
        : !isAdminRole
          ? `<span style="font-size:12px; color:var(--ink-muted); font-weight:600;">Vai trò nền tảng cổng ${role.baseRole === 'employer' ? 'Doanh nghiệp' : 'Người lao động'}</span>`
          : `
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminRoleModal('${role.id}')">✏️ Chỉnh sửa quyền</button>
              ${
                !role.isSystem
                  ? `<button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteRole('${role.id}')">Xóa nhóm</button>`
                  : ''
              }
            </div>
          `;

      return `
        <div class="rbac-role-card ${isSuper ? 'is-super' : ''}">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
              <span class="badge ${escapeHtml(role.badgeClass || 'badge-sky')}">${escapeHtml(role.name)}</span>
              <span class="badge badge-sky" style="flex-shrink:0;">${assignedCount} tài khoản</span>
            </div>
            <div style="font-size:11.5px; color:var(--ink-muted); margin-bottom:6px;">Mã nhóm: <code>${escapeHtml(role.id)}</code></div>
            <div style="font-size:12.5px; color:var(--ink-body); line-height:1.45;">${escapeHtml(role.description || '')}</div>
            <div class="rbac-perm-pills">${pillsHtml}</div>
          </div>
          <div style="padding-top:10px; border-top:1px solid var(--line-hairline); display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            ${actionsHtml}
          </div>
        </div>
      `;
    })
    .join('');

  // Render Ma trận phân quyền cho các nhóm Admin
  const adminRoles = roles.filter(r => r.baseRole === 'admin');
  const thCols = adminRoles
    .map(
      r => `
      <th class="rbac-matrix-check-cell">
        <div style="font-weight:800; color:var(--ink-navy);">${escapeHtml(r.name)}</div>
        <div style="font-size:11px; font-weight:600; color:var(--ink-muted); margin-top:2px;">
          ${r.id === 'ROLE-SUPER-ADMIN' ? '8/8 quyền (Cố định)' : `${(r.permissions || []).length}/${ADMIN_PERMISSION_LIST.length} quyền`}
        </div>
      </th>
    `
    )
    .join('');

  const bodyRows = ADMIN_PERMISSION_LIST.map(perm => {
    const cells = adminRoles
      .map(role => {
        const isSuper = role.id === 'ROLE-SUPER-ADMIN';
        const checked = isSuper || (role.permissions || []).includes(perm.key);
        return `
          <td class="rbac-matrix-check-cell">
            <input
              type="checkbox"
              class="rbac-matrix-checkbox"
              ${checked ? 'checked' : ''}
              ${isSuper ? 'disabled title="Super Admin luôn giữ toàn quyền"' : ''}
              onchange="toggleMatrixRolePermission('${role.id}', '${perm.key}', this.checked)"
              aria-label="${escapeHtml(role.name)} - ${escapeHtml(perm.label)}"
            />
          </td>
        `;
      })
      .join('');

    return `
      <tr>
        <td style="min-width:250px;">
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(perm.label)}</div>
          <div style="font-size:12px; color:var(--ink-muted); margin-top:2px;">${escapeHtml(perm.desc)}</div>
        </td>
        ${cells}
      </tr>
    `;
  }).join('');

  matrixWrap.innerHTML = `
    <table class="data-table rbac-matrix-table">
      <thead>
        <tr>
          <th>Chức năng / Quyền hạn nghiệp vụ</th>
          ${thCols}
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>
  `;
}

function toggleMatrixRolePermission(roleId, permKey, isChecked) {
  if (!requireAdminPermission('perm_rbac', 'thay đổi ma trận phân quyền')) {
    renderAdminRbacSection();
    return;
  }
  if (roleId === 'ROLE-SUPER-ADMIN') return;
  if (!Array.isArray(appState.rolePermissions) || appState.rolePermissions.length === 0) {
    appState.rolePermissions = getDefaultRolePermissionsSeed();
  }
  const role = appState.rolePermissions.find(r => r.id === roleId);
  if (!role) return;

  const permSet = new Set(Array.isArray(role.permissions) ? role.permissions : []);
  if (isChecked) permSet.add(permKey);
  else permSet.delete(permKey);
  role.permissions = Array.from(permSet);

  saveAppState();
  renderAdminPortal();
  const permDef = ADMIN_PERMISSION_LIST.find(p => p.key === permKey);
  showToast(
    `Đã ${isChecked ? 'cấp' : 'thu hồi'} quyền "${permDef ? permDef.shortLabel : permKey}" cho nhóm "${role.name}" (Đã lưu MongoDB).`,
    'success'
  );
}

function renderPermissionsChecklistHtml(containerId, inputClass, selectedKeys = [], disabledAll = false) {
  const box = document.getElementById(containerId);
  if (!box) return;
  const selSet = new Set(selectedKeys);
  box.innerHTML = ADMIN_PERMISSION_LIST.map(perm => {
    const checked = selSet.has(perm.key);
    return `
      <label class="rbac-perm-check-item ${disabledAll ? 'is-disabled' : ''}">
        <input
          type="checkbox"
          class="${inputClass}"
          value="${escapeHtml(perm.key)}"
          ${checked ? 'checked' : ''}
          ${disabledAll ? 'disabled' : ''}
        />
        <div>
          <div style="font-size:12.5px; font-weight:700; color:var(--ink-navy); line-height:1.3;">${escapeHtml(perm.label)}</div>
          <div style="font-size:11.5px; color:var(--ink-muted); margin-top:2px; line-height:1.35;">${escapeHtml(perm.desc)}</div>
        </div>
      </label>
    `;
  }).join('');
}

function setAllRoleModalPermissions(checked) {
  document.querySelectorAll('.adm-role-perm-cb').forEach(cb => {
    if (!cb.disabled) cb.checked = Boolean(checked);
  });
}

function openAdminRoleModal(roleId = null) {
  if (!requireAdminPermission('perm_rbac', 'tạo hoặc chỉnh sửa nhóm quyền')) return;
  clearFormValidationErrors('modal-admin-role');
  const idInput = document.getElementById('adm-role-edit-id');
  const titleEl = document.getElementById('adm-role-modal-title');

  if (!roleId) {
    idInput.value = '';
    titleEl.textContent = 'Tạo nhóm quyền Quản trị mới';
    document.getElementById('adm-role-name').value = '';
    document.getElementById('adm-role-badge').value = 'badge-sky';
    document.getElementById('adm-role-desc').value = '';
    renderPermissionsChecklistHtml('adm-role-perms-checklist', 'adm-role-perm-cb', ['perm_jobs', 'perm_reviews']);
    openModal('modal-admin-role');
    return;
  }

  const role = getAllRbacRoles().find(r => r.id === roleId);
  if (!role || role.id === 'ROLE-SUPER-ADMIN') return;
  idInput.value = role.id;
  titleEl.textContent = `Chỉnh sửa nhóm quyền: ${role.name}`;
  document.getElementById('adm-role-name').value = role.name || '';
  document.getElementById('adm-role-badge').value = role.badgeClass || 'badge-sky';
  document.getElementById('adm-role-desc').value = role.description || '';
  renderPermissionsChecklistHtml('adm-role-perms-checklist', 'adm-role-perm-cb', role.permissions || []);
  openModal('modal-admin-role');
}

function submitAdminRoleForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_rbac', 'lưu nhóm quyền')) return;
  clearFormValidationErrors('modal-admin-role');

  const editId = document.getElementById('adm-role-edit-id').value;
  const name = document.getElementById('adm-role-name').value.trim();
  const badgeClass = document.getElementById('adm-role-badge').value;
  const description = document.getElementById('adm-role-desc').value.trim();
  const pickedPerms = Array.from(document.querySelectorAll('.adm-role-perm-cb:checked')).map(cb => cb.value);

  const errors = [];
  if (!name || name.length < 3) {
    const msg = 'Vui lòng nhập Tên nhóm vai trò tối thiểu 3 ký tự.';
    setFieldValidationError('adm-role-name', msg);
    errors.push(msg);
  }
  if (pickedPerms.length === 0) {
    errors.push('Vui lòng tích chọn ít nhất 1 quyền cho nhóm vai trò quản trị này.');
  }
  if (errors.length > 0) {
    showFormValidationBanner('modal-admin-role', errors);
    return;
  }

  if (!Array.isArray(appState.rolePermissions) || appState.rolePermissions.length === 0) {
    appState.rolePermissions = getDefaultRolePermissionsSeed();
  }

  if (editId) {
    const role = appState.rolePermissions.find(r => r.id === editId);
    if (role && role.id !== 'ROLE-SUPER-ADMIN') {
      role.name = name;
      role.badgeClass = badgeClass;
      role.description = description || `Nhóm phân quyền vận hành (${pickedPerms.length} quyền).`;
      role.permissions = pickedPerms;
      showToast(`Đã cập nhật nhóm quyền "${name}" lên MongoDB.`, 'success');
    }
  } else {
    const newRoleId = 'ROLE-CUSTOM-' + Math.floor(100 + Math.random() * 900);
    appState.rolePermissions.splice(appState.rolePermissions.length - 2, 0, {
      id: newRoleId,
      name,
      baseRole: 'admin',
      isSystem: false,
      badgeClass,
      description: description || `Nhóm phân quyền quản trị tùy chỉnh (${pickedPerms.length} quyền).`,
      permissions: pickedPerms
    });
    showToast(`Đã tạo nhóm quyền mới "${name}" và lưu vào MongoDB.`, 'success');
  }

  saveAppState();
  closeModal('modal-admin-role');
  renderAdminPortal();
}

function adminDeleteRole(roleId) {
  if (!requireAdminPermission('perm_rbac', 'xóa nhóm quyền')) return;
  if (!Array.isArray(appState.rolePermissions)) return;
  const role = appState.rolePermissions.find(r => r.id === roleId);
  if (!role || role.isSystem) {
    showToast('Không thể xóa nhóm quyền mặc định gốc của hệ thống.', 'warning');
    return;
  }

  appState.rolePermissions = appState.rolePermissions.filter(r => r.id !== roleId);
  (appState.users || []).forEach(u => {
    if (u.rbacRoleId === roleId) {
      u.rbacRoleId = 'ROLE-MOD-JOBS';
    }
  });

  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa nhóm quyền "${role.name}" khỏi MongoDB.`, 'warning');
}

// Modal Phân quyền trực tiếp cho từng Tài khoản
function openAdminAssignRoleModal(userId) {
  if (!requireAdminPermission('perm_rbac', 'phân quyền tài khoản')) return;
  const user = (appState.users || []).find(u => u.id === userId);
  if (!user || user.id === 'USR-ADMIN-1') return;

  clearFormValidationErrors('modal-admin-assign-role');
  document.getElementById('adm-assign-user-id').value = user.id;
  document.getElementById('adm-assign-modal-title').textContent = `Phân quyền: ${user.name}`;
  document.getElementById('adm-assign-modal-sub').textContent = `Mã TK: ${user.id} • Email: ${user.email}`;

  document.getElementById('adm-assign-base-role').value = user.role || 'candidate';
  populateRbacAdminRoleSelect('adm-assign-rbac-role', user.rbacRoleId || 'ROLE-MOD-JOBS');

  document.getElementById('adm-assign-company').value = user.companyName || '';
  document.getElementById('adm-assign-mst').value = user.mst || '';

  const hasCustom = user.role === 'admin' && Array.isArray(user.customPermissions);
  const customToggle = document.getElementById('adm-assign-use-custom');
  customToggle.checked = hasCustom;

  onAssignBaseRoleChange(hasCustom ? user.customPermissions : null);
  openModal('modal-admin-assign-role');
}

function onAssignBaseRoleChange(initialCustomPerms = null) {
  const baseRole = document.getElementById('adm-assign-base-role').value;
  const rbacGroup = document.getElementById('adm-assign-rbac-group');
  const empBox = document.getElementById('adm-assign-emp-box');
  const adminPermsBox = document.getElementById('adm-assign-admin-perms-box');
  const nonAdminNote = document.getElementById('adm-assign-nonadmin-note');

  rbacGroup.style.display = baseRole === 'admin' ? 'block' : 'none';
  empBox.style.display = baseRole === 'employer' ? 'block' : 'none';
  adminPermsBox.style.display = baseRole === 'admin' ? 'block' : 'none';
  nonAdminNote.style.display = baseRole === 'admin' ? 'none' : 'block';

  if (baseRole === 'employer') {
    nonAdminNote.innerHTML = `
      <strong>Phạm vi quyền Nhà tuyển dụng (HR):</strong> Được phép truy cập <code>/nha-tuyen-dung/index.html</code> để đăng tin tuyển dụng, xem CV 1-Chạm, duyệt lịch phỏng vấn và chat trực tiếp với ứng viên. Tự động chặn truy cập Cổng Admin.
    `;
  } else if (baseRole === 'candidate') {
    nonAdminNote.innerHTML = `
      <strong>Phạm vi quyền Ứng viên tìm việc:</strong> Sử dụng Trang chủ để tạo hồ sơ CV 1-Chạm, ứng tuyển &amp; đặt lịch phỏng vấn, tính lương Gross-Net và gửi báo cáo vi phạm 3 KHÔNG. Tự động chặn truy cập Cổng HR &amp; Admin.
    `;
  } else {
    onAssignRbacRoleChange(initialCustomPerms);
  }
}

function onAssignRbacRoleChange(explicitPerms = null) {
  const selectedRoleId = document.getElementById('adm-assign-rbac-role').value;
  const customToggle = document.getElementById('adm-assign-use-custom');
  const isSuper = selectedRoleId === 'ROLE-SUPER-ADMIN';

  if (isSuper) {
    customToggle.checked = false;
    customToggle.disabled = true;
    renderPermissionsChecklistHtml(
      'adm-assign-perms-checklist',
      'adm-assign-perm-cb',
      ADMIN_PERMISSION_LIST.map(p => p.key),
      true
    );
    return;
  }

  customToggle.disabled = false;
  const roleObj = getAllRbacRoles().find(r => r.id === selectedRoleId);
  const permsToShow = Array.isArray(explicitPerms) ? explicitPerms : roleObj ? roleObj.permissions || [] : [];
  renderPermissionsChecklistHtml('adm-assign-perms-checklist', 'adm-assign-perm-cb', permsToShow, !customToggle.checked);
}

function toggleAssignCustomPermsMode() {
  const useCustom = document.getElementById('adm-assign-use-custom').checked;
  const currentChecked = Array.from(document.querySelectorAll('.adm-assign-perm-cb:checked')).map(cb => cb.value);
  if (useCustom) {
    renderPermissionsChecklistHtml('adm-assign-perms-checklist', 'adm-assign-perm-cb', currentChecked, false);
  } else {
    onAssignRbacRoleChange(null);
  }
}

function submitAdminAssignRoleForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_rbac', 'lưu phân quyền tài khoản')) return;
  clearFormValidationErrors('modal-admin-assign-role');

  const userId = document.getElementById('adm-assign-user-id').value;
  const user = (appState.users || []).find(u => u.id === userId);
  if (!user || user.id === 'USR-ADMIN-1') return;

  const baseRole = document.getElementById('adm-assign-base-role').value;
  const rbacRoleId = document.getElementById('adm-assign-rbac-role').value;
  const useCustom = document.getElementById('adm-assign-use-custom').checked;
  const companyName = document.getElementById('adm-assign-company').value.trim();
  const mst = document.getElementById('adm-assign-mst').value.trim();

  const errors = [];
  if (baseRole === 'employer') {
    if (!companyName || companyName.length < 5) {
      const msg = 'Vui lòng nhập Tên doanh nghiệp tối thiểu 5 ký tự khi cấp quyền Nhà tuyển dụng.';
      setFieldValidationError('adm-assign-company', msg);
      errors.push(msg);
    }
    const mstCheck = validateMstVN(mst, 'Mã số thuế (MST)');
    if (!mstCheck.valid) {
      setFieldValidationError('adm-assign-mst', mstCheck.message);
      errors.push(mstCheck.message);
    }
  }

  let customPerms = null;
  if (baseRole === 'admin' && rbacRoleId !== 'ROLE-SUPER-ADMIN' && useCustom) {
    customPerms = Array.from(document.querySelectorAll('.adm-assign-perm-cb:checked')).map(cb => cb.value);
    if (customPerms.length === 0) {
      errors.push('Vui lòng tích chọn ít nhất 1 quyền khi bật chế độ tùy biến quyền cá nhân.');
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-admin-assign-role', errors);
    return;
  }

  user.role = baseRole;
  if (baseRole === 'admin') {
    user.rbacRoleId = rbacRoleId;
    if (customPerms) {
      user.customPermissions = customPerms;
    } else {
      delete user.customPermissions;
    }
  } else if (baseRole === 'employer') {
    user.rbacRoleId = 'ROLE-EMPLOYER';
    user.companyName = companyName;
    user.mst = mst;
    if (!user.companyId) user.companyId = 'COMP-' + Math.floor(100 + Math.random() * 900);
    delete user.customPermissions;
  } else {
    user.rbacRoleId = 'ROLE-CANDIDATE';
    delete user.customPermissions;
  }

  if (appState.currentUser && appState.currentUser.id === user.id) {
    appState.currentUser = user;
    currentAdmin = user;
  }

  saveAppState();
  closeModal('modal-admin-assign-role');
  bootAdminPortal();
  const assignedRoleObj = getUserRbacRole(user);
  showToast(`Đã cập nhật phân quyền "${assignedRoleObj ? assignedRoleObj.name : baseRole}" cho "${user.name}" (Đã lưu MongoDB).`, 'success');
}

/* ==========================================================================
   2. BẢNG QUẢN LÝ DANH MỤC: NGÀNH NGHỀ, KHU VỰC KCN & PHÚC LỢI (ITEMS 1 & 2)
   ========================================================================== */

function renderAdminCatalogsTable() {
  const jobs = appState.jobs || [];

  // 1. Categories (ưu tiên đưa các đề xuất PENDING từ Doanh nghiệp lên đầu bảng)
  const catTbody = document.getElementById('admin-categories-tbody');
  if (catTbody) {
    const cats = [...(appState.categories || [])].sort((a, b) => {
      const aPend = a.approvalStatus === 'PENDING' ? 0 : 1;
      const bPend = b.approvalStatus === 'PENDING' ? 0 : 1;
      if (aPend !== bPend) return aPend - bPend;
      return (a.order || 99) - (b.order || 99);
    });
    catTbody.innerHTML = cats
      .map(cat => {
        const jobCount = jobs.filter(j => j.category === cat.name).length;
        const isPending = cat.approvalStatus === 'PENDING';
        const isRejected = cat.approvalStatus === 'REJECTED';
        const isActive = cat.active !== false && !isPending && !isRejected;

        let statusBadge = '';
        if (isPending) {
          statusBadge = `<span class="badge badge-pending">⏳ Chờ Admin duyệt</span>`;
        } else if (isRejected) {
          statusBadge = `<span class="badge badge-danger">Đã từ chối đề xuất</span>`;
        } else if (isActive) {
          statusBadge = `<span class="badge badge-verified">Đang hiển thị</span>`;
        } else {
          statusBadge = `<span class="badge badge-inactive">Tạm ẩn</span>`;
        }

        const proposerMeta = cat.proposedByCompany
          ? `<div class="adm-proposer-meta">🏢 Đề xuất từ: ${escapeHtml(cat.proposedByCompany)}${
              cat.proposedAt ? ` (${escapeHtml(cat.proposedAt)})` : ''
            }</div>`
          : '';

        const actionBtnsHtml = isPending
          ? `
            <div class="table-actions">
              <button type="button" class="btn btn-mint btn-sm" onclick="adminApproveCatalogProposal('category', '${cat.id}')">✓ Duyệt mở</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminCategoryModal('${cat.id}')">Sửa &amp; Duyệt</button>
              <button type="button" class="btn btn-amber btn-sm" onclick="adminRejectCatalogProposal('category', '${cat.id}')">Từ chối</button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteCategory('${cat.id}')">Xóa</button>
            </div>
          `
          : `
            <div class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminCategoryModal('${cat.id}')">Sửa</button>
              <button type="button" class="btn ${isActive ? 'btn-amber' : 'btn-mint'} btn-sm" onclick="adminToggleCategoryActive('${cat.id}')">
                ${isActive ? 'Ẩn' : 'Hiện'}
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteCategory('${cat.id}')">Xóa</button>
            </div>
          `;

        return `
        <tr class="${isPending ? 'adm-pending-row-highlight' : ''}">
          <td><span style="font-size:18px;">${escapeHtml(cat.icon || '🏭')}</span> <code>${escapeHtml(cat.id)}</code></td>
          <td>
            <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(cat.name)}</div>
            ${proposerMeta}
          </td>
          <td style="font-size:12.5px; color:var(--ink-body); max-width:280px;">${escapeHtml(cat.description || '')}</td>
          <td><span class="badge badge-sky">${jobCount} việc làm</span></td>
          <td style="font-weight:700;">#${cat.order || 1}</td>
          <td>${statusBadge}</td>
          <td>${actionBtnsHtml}</td>
        </tr>
      `;
      })
      .join('');
  }

  // 2. Locations (ưu tiên đưa các đề xuất PENDING từ Doanh nghiệp lên đầu bảng)
  const locTbody = document.getElementById('admin-locations-tbody');
  if (locTbody) {
    const locs = [...(appState.locations || [])].sort((a, b) => {
      const aPend = a.approvalStatus === 'PENDING' ? 0 : 1;
      const bPend = b.approvalStatus === 'PENDING' ? 0 : 1;
      return aPend - bPend;
    });
    locTbody.innerHTML = locs
      .map(loc => {
        const jobCount = jobs.filter(j => j.location === loc.name).length;
        const isPending = loc.approvalStatus === 'PENDING';
        const isRejected = loc.approvalStatus === 'REJECTED';
        const isActive = loc.active !== false && !isPending && !isRejected;

        let statusBadge = '';
        if (isPending) {
          statusBadge = `<span class="badge badge-pending">⏳ Chờ Admin duyệt</span>`;
        } else if (isRejected) {
          statusBadge = `<span class="badge badge-danger">Đã từ chối đề xuất</span>`;
        } else if (isActive) {
          statusBadge = `<span class="badge badge-verified">Đang hiển thị</span>`;
        } else {
          statusBadge = `<span class="badge badge-inactive">Tạm ẩn</span>`;
        }

        const proposerMeta = loc.proposedByCompany
          ? `<div class="adm-proposer-meta">🏢 Đề xuất từ: ${escapeHtml(loc.proposedByCompany)}${
              loc.proposedAt ? ` (${escapeHtml(loc.proposedAt)})` : ''
            }</div>`
          : '';

        const actionBtnsHtml = isPending
          ? `
            <div class="table-actions">
              <button type="button" class="btn btn-mint btn-sm" onclick="adminApproveCatalogProposal('location', '${loc.id}')">✓ Duyệt mở</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminLocationModal('${loc.id}')">Sửa &amp; Duyệt</button>
              <button type="button" class="btn btn-amber btn-sm" onclick="adminRejectCatalogProposal('location', '${loc.id}')">Từ chối</button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteLocation('${loc.id}')">Xóa</button>
            </div>
          `
          : `
            <div class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminLocationModal('${loc.id}')">Sửa</button>
              <button type="button" class="btn ${isActive ? 'btn-amber' : 'btn-mint'} btn-sm" onclick="adminToggleLocationActive('${loc.id}')">
                ${isActive ? 'Ẩn' : 'Hiện'}
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteLocation('${loc.id}')">Xóa</button>
            </div>
          `;

        return `
        <tr class="${isPending ? 'adm-pending-row-highlight' : ''}">
          <td><code>${escapeHtml(loc.id)}</code></td>
          <td>
            <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(loc.name)}</div>
            ${proposerMeta}
          </td>
          <td><span class="badge badge-sky">${escapeHtml(loc.region || 'Toàn quốc')}</span></td>
          <td style="font-size:12.5px; color:var(--ink-body); max-width:280px;">${escapeHtml(loc.industrialZone || '')}</td>
          <td><span class="badge badge-verified">${jobCount} việc làm</span></td>
          <td>${statusBadge}</td>
          <td>${actionBtnsHtml}</td>
        </tr>
      `;
      })
      .join('');
  }

  // 3. Perk Tags
  const perkTbody = document.getElementById('admin-perks-tbody');
  if (perkTbody) {
    const perks = appState.perkTags || [];
    perkTbody.innerHTML = perks
      .map(p => {
        const isActive = p.active !== false;
        const statusBadge = isActive
          ? `<span class="badge badge-verified">Đang kích hoạt</span>`
          : `<span class="badge badge-inactive">Tạm ẩn</span>`;

        return `
        <tr>
          <td><code>${escapeHtml(p.id)}</code></td>
          <td style="font-weight:700; color:var(--ink-navy);">${escapeHtml(p.label)}</td>
          <td><span class="badge badge-sky">"${escapeHtml(p.keyword)}"</span></td>
          <td>${statusBadge}</td>
          <td>
            <div class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" onclick="openAdminPerkTagModal('${p.id}')">Sửa</button>
              <button type="button" class="btn ${isActive ? 'btn-amber' : 'btn-mint'} btn-sm" onclick="adminTogglePerkTagActive('${p.id}')">
                ${isActive ? 'Ẩn' : 'Hiện'}
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeletePerkTag('${p.id}')">Xóa</button>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');
  }
}

function adminApproveCatalogProposal(type, itemId) {
  if (!requireAdminPermission('perm_catalogs', 'duyệt đề xuất danh mục từ doanh nghiệp')) return;
  const isCat = type === 'category';
  const list = isCat ? appState.categories || [] : appState.locations || [];
  const item = list.find(x => x.id === itemId);
  if (!item) return;

  item.active = true;
  item.approvalStatus = 'APPROVED';

  if (item.proposedByUserId || item.proposedByCompany) {
    pushNotification(
      'employer',
      `Đề xuất ${isCat ? 'Ngành nghề' : 'Khu vực / KCN'} đã được duyệt mở`,
      `Ban Quản trị đã phê duyệt "${item.name}". Mục này hiện đã hiển thị công khai trên bộ lọc Trang chủ ViecLamViet.`,
      { targetUserId: item.proposedByUserId || null }
    );
  }

  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(
    `Đã duyệt mở công khai ${isCat ? 'ngành nghề' : 'khu vực/KCN'} "${item.name}" lên toàn sàn!`,
    'success'
  );
}

function adminRejectCatalogProposal(type, itemId) {
  if (!requireAdminPermission('perm_catalogs', 'từ chối đề xuất danh mục')) return;
  const isCat = type === 'category';
  const list = isCat ? appState.categories || [] : appState.locations || [];
  const item = list.find(x => x.id === itemId);
  if (!item) return;

  item.active = false;
  item.approvalStatus = 'REJECTED';

  if (item.proposedByUserId || item.proposedByCompany) {
    pushNotification(
      'employer',
      `Đề xuất ${isCat ? 'Ngành nghề' : 'Khu vực / KCN'} chưa được duyệt`,
      `Đề xuất "${item.name}" không được phê duyệt công khai. Vui lòng chọn danh mục chuẩn có sẵn hoặc cập nhật lại tin đăng.`,
      { targetUserId: item.proposedByUserId || null }
    );
  }

  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(`Đã từ chối đề xuất "${item.name}".`, 'warning');
}

// Modal Category Handlers
function openAdminCategoryModal(catId = null) {
  if (!requireAdminPermission('perm_catalogs', 'quản lý danh mục ngành nghề')) return;
  clearFormValidationErrors('modal-admin-category');
  const idInput = document.getElementById('adm-cat-edit-id');
  const titleEl = document.getElementById('adm-cat-modal-title');

  if (!catId) {
    idInput.value = '';
    titleEl.textContent = 'Thêm Ngành nghề / Nghề nghiệp mới';
    document.getElementById('adm-cat-name').value = '';
    document.getElementById('adm-cat-icon').value = '🏭';
    document.getElementById('adm-cat-desc').value = '';
    document.getElementById('adm-cat-order').value = ((appState.categories || []).length + 1).toString();
    document.getElementById('adm-cat-active').value = 'true';
  } else {
    const cat = (appState.categories || []).find(c => c.id === catId);
    if (!cat) return;
    idInput.value = cat.id;
    titleEl.textContent =
      cat.approvalStatus === 'PENDING'
        ? `Chuẩn hóa & Duyệt đề xuất ngành: ${cat.name}`
        : `Chỉnh sửa ngành nghề: ${cat.name}`;
    document.getElementById('adm-cat-name').value = cat.name || '';
    document.getElementById('adm-cat-icon').value = cat.icon || '🏭';
    document.getElementById('adm-cat-desc').value = cat.description || '';
    document.getElementById('adm-cat-order').value = (cat.order || 1).toString();
    document.getElementById('adm-cat-active').value =
      cat.approvalStatus === 'PENDING' || cat.active !== false ? 'true' : 'false';
  }
  openModal('modal-admin-category');
}

function submitAdminCategoryForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_catalogs', 'lưu danh mục ngành nghề')) return;
  clearFormValidationErrors('modal-admin-category');
  const editId = document.getElementById('adm-cat-edit-id').value;
  const name = document.getElementById('adm-cat-name').value.trim();
  const icon = document.getElementById('adm-cat-icon').value.trim() || '🏭';
  const desc = document.getElementById('adm-cat-desc').value.trim();
  const order = parseInt(document.getElementById('adm-cat-order').value, 10) || 1;
  const active = document.getElementById('adm-cat-active').value === 'true';

  if (!name || name.length < 3) {
    setFieldValidationError('adm-cat-name', 'Vui lòng nhập Tên ngành nghề tối thiểu 3 ký tự.');
    return;
  }

  if (!appState.categories) appState.categories = [];

  if (editId) {
    const cat = appState.categories.find(c => c.id === editId);
    if (cat) {
      const oldName = cat.name;
      const wasPending = cat.approvalStatus === 'PENDING';
      cat.name = name;
      cat.icon = icon;
      cat.description = desc;
      cat.order = order;
      cat.active = active;
      if (active) {
        cat.approvalStatus = 'APPROVED';
      }

      // Đồng bộ tên ngành nghề sang các tin tuyển dụng đang dùng
      if (oldName !== name) {
        (appState.jobs || []).forEach(j => {
          if (j.category === oldName) j.category = name;
        });
      }
      if (wasPending && active && (cat.proposedByUserId || cat.proposedByCompany)) {
        pushNotification(
          'employer',
          `Đề xuất Ngành nghề đã được duyệt mở`,
          `Ban Quản trị đã chuẩn hóa và duyệt ngành nghề "${name}" lên bộ lọc Trang chủ.`,
          { targetUserId: cat.proposedByUserId || null }
        );
      }
      showToast(
        wasPending && active
          ? `Đã chuẩn hóa và duyệt mở ngành nghề "${name}"!`
          : `Đã cập nhật ngành nghề "${name}".`,
        'success'
      );
    }
  } else {
    const newId = 'CAT-' + String(appState.categories.length + 1).padStart(2, '0');
    appState.categories.push({
      id: newId,
      name,
      icon,
      description: desc,
      order,
      active,
      approvalStatus: 'APPROVED'
    });
    showToast(`Đã thêm mới ngành nghề "${name}".`, 'success');
  }

  saveAppState();
  populateDynamicCatalogsInDOM();
  closeModal('modal-admin-category');
  renderAdminPortal();
}

function adminToggleCategoryActive(catId) {
  if (!requireAdminPermission('perm_catalogs', 'ẩn/hiện danh mục ngành nghề')) return;
  const cat = (appState.categories || []).find(c => c.id === catId);
  if (!cat) return;
  cat.active = cat.active === false ? true : false;
  if (cat.active) {
    cat.approvalStatus = 'APPROVED';
  }
  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(`Đã ${cat.active ? 'kích hoạt hiển thị' : 'tạm ẩn'} ngành nghề "${cat.name}".`, 'success');
}

function adminDeleteCategory(catId) {
  if (!requireAdminPermission('perm_catalogs', 'xóa danh mục ngành nghề')) return;
  const idx = (appState.categories || []).findIndex(c => c.id === catId);
  if (idx === -1) return;
  const removed = appState.categories[idx];
  appState.categories.splice(idx, 1);
  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(`Đã xóa ngành nghề "${removed.name}".`, 'warning');
}

// Modal Location Handlers
function openAdminLocationModal(locId = null) {
  if (!requireAdminPermission('perm_catalogs', 'quản lý khu vực & KCN')) return;
  clearFormValidationErrors('modal-admin-location');
  const idInput = document.getElementById('adm-loc-edit-id');
  const titleEl = document.getElementById('adm-loc-modal-title');

  if (!locId) {
    idInput.value = '';
    titleEl.textContent = 'Thêm Khu vực & Khu công nghiệp mới';
    document.getElementById('adm-loc-name').value = '';
    document.getElementById('adm-loc-region').value = 'Miền Bắc';
    document.getElementById('adm-loc-iz').value = '';
    document.getElementById('adm-loc-active').value = 'true';
  } else {
    const loc = (appState.locations || []).find(l => l.id === locId);
    if (!loc) return;
    idInput.value = loc.id;
    titleEl.textContent =
      loc.approvalStatus === 'PENDING'
        ? `Chuẩn hóa & Duyệt đề xuất KCN: ${loc.name}`
        : `Chỉnh sửa khu vực: ${loc.name}`;
    document.getElementById('adm-loc-name').value = loc.name || '';
    document.getElementById('adm-loc-region').value = loc.region || 'Miền Bắc';
    document.getElementById('adm-loc-iz').value = loc.industrialZone || '';
    document.getElementById('adm-loc-active').value =
      loc.approvalStatus === 'PENDING' || loc.active !== false ? 'true' : 'false';
  }
  openModal('modal-admin-location');
}

function submitAdminLocationForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_catalogs', 'lưu khu vực & KCN')) return;
  clearFormValidationErrors('modal-admin-location');
  const editId = document.getElementById('adm-loc-edit-id').value;
  const name = document.getElementById('adm-loc-name').value.trim();
  const region = document.getElementById('adm-loc-region').value;
  const industrialZone = document.getElementById('adm-loc-iz').value.trim();
  const active = document.getElementById('adm-loc-active').value === 'true';

  if (!name || name.length < 3) {
    setFieldValidationError('adm-loc-name', 'Vui lòng nhập Tên khu vực tối thiểu 3 ký tự.');
    return;
  }

  if (!appState.locations) appState.locations = [];

  if (editId) {
    const loc = appState.locations.find(l => l.id === editId);
    if (loc) {
      const oldName = loc.name;
      const wasPending = loc.approvalStatus === 'PENDING';
      loc.name = name;
      loc.region = region;
      loc.industrialZone = industrialZone;
      loc.active = active;
      if (active) {
        loc.approvalStatus = 'APPROVED';
      }

      // Đồng bộ tên khu vực/KCN sang các tin tuyển dụng & hồ sơ người dùng đang gắn tên cũ
      if (oldName !== name) {
        (appState.jobs || []).forEach(j => {
          if (j.location === oldName) j.location = name;
        });
        (appState.users || []).forEach(u => {
          if (u.location === oldName) u.location = name;
          if (u.cvProfile && u.cvProfile.location === oldName) {
            u.cvProfile.location = name;
          }
        });
      }

      if (wasPending && active && (loc.proposedByUserId || loc.proposedByCompany)) {
        pushNotification(
          'employer',
          `Đề xuất Khu vực / KCN đã được duyệt mở`,
          `Ban Quản trị đã chuẩn hóa và duyệt khu vực "${name}" lên bộ lọc Trang chủ.`,
          { targetUserId: loc.proposedByUserId || null }
        );
      }

      showToast(
        wasPending && active
          ? `Đã chuẩn hóa và duyệt mở khu vực "${name}"!`
          : `Đã cập nhật khu vực "${name}".`,
        'success'
      );
    }
  } else {
    const newId = 'LOC-' + String(appState.locations.length + 1).padStart(2, '0');
    appState.locations.push({
      id: newId,
      name,
      region,
      industrialZone,
      active,
      approvalStatus: 'APPROVED'
    });
    showToast(`Đã thêm mới khu vực "${name}".`, 'success');
  }

  saveAppState();
  populateDynamicCatalogsInDOM();
  closeModal('modal-admin-location');
  renderAdminPortal();
}

function adminToggleLocationActive(locId) {
  if (!requireAdminPermission('perm_catalogs', 'ẩn/hiện khu vực KCN')) return;
  const loc = (appState.locations || []).find(l => l.id === locId);
  if (!loc) return;
  loc.active = loc.active === false ? true : false;
  if (loc.active) {
    loc.approvalStatus = 'APPROVED';
  }
  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(`Đã ${loc.active ? 'kích hoạt hiển thị' : 'tạm ẩn'} khu vực "${loc.name}".`, 'success');
}

function adminDeleteLocation(locId) {
  if (!requireAdminPermission('perm_catalogs', 'xóa khu vực KCN')) return;
  const idx = (appState.locations || []).findIndex(l => l.id === locId);
  if (idx === -1) return;
  const removed = appState.locations[idx];
  appState.locations.splice(idx, 1);
  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(`Đã xóa khu vực "${removed.name}".`, 'warning');
}

// Modal Perk Tag Handlers
function openAdminPerkTagModal(perkId = null) {
  if (!requireAdminPermission('perm_catalogs', 'quản lý nhãn phúc lợi')) return;
  clearFormValidationErrors('modal-admin-perktag');
  const idInput = document.getElementById('adm-perk-edit-id');
  const titleEl = document.getElementById('adm-perk-modal-title');

  if (!perkId) {
    idInput.value = '';
    titleEl.textContent = 'Thêm Nhãn phúc lợi lọc nhanh';
    document.getElementById('adm-perk-label').value = '';
    document.getElementById('adm-perk-keyword').value = '';
    document.getElementById('adm-perk-active').value = 'true';
  } else {
    const perk = (appState.perkTags || []).find(p => p.id === perkId);
    if (!perk) return;
    idInput.value = perk.id;
    titleEl.textContent = `Chỉnh sửa nhãn: ${perk.label}`;
    document.getElementById('adm-perk-label').value = perk.label || '';
    document.getElementById('adm-perk-keyword').value = perk.keyword || '';
    document.getElementById('adm-perk-active').value = perk.active !== false ? 'true' : 'false';
  }
  openModal('modal-admin-perktag');
}

function submitAdminPerkTagForm(e) {
  e.preventDefault();
  if (!requireAdminPermission('perm_catalogs', 'lưu nhãn phúc lợi')) return;
  clearFormValidationErrors('modal-admin-perktag');
  const editId = document.getElementById('adm-perk-edit-id').value;
  const label = document.getElementById('adm-perk-label').value.trim();
  const keyword = document.getElementById('adm-perk-keyword').value.trim();
  const active = document.getElementById('adm-perk-active').value === 'true';

  if (!label) {
    setFieldValidationError('adm-perk-label', 'Vui lòng nhập Nhãn hiển thị của phúc lợi.');
    return;
  }
  if (!keyword) {
    setFieldValidationError('adm-perk-keyword', 'Vui lòng nhập Từ khóa quét trong tin.');
    return;
  }

  if (!appState.perkTags) appState.perkTags = [];

  if (editId) {
    const perk = appState.perkTags.find(p => p.id === editId);
    if (perk) {
      perk.label = label;
      perk.keyword = keyword;
      perk.active = active;
      showToast(`Đã cập nhật nhãn phúc lợi "${label}".`, 'success');
    }
  } else {
    const newId = 'PERK-' + String(appState.perkTags.length + 1).padStart(2, '0');
    appState.perkTags.push({ id: newId, label, keyword, active });
    showToast(`Đã thêm mới nhãn phúc lợi "${label}".`, 'success');
  }

  saveAppState();
  closeModal('modal-admin-perktag');
  renderAdminPortal();
}

function adminTogglePerkTagActive(perkId) {
  if (!requireAdminPermission('perm_catalogs', 'bật/tắt nhãn phúc lợi')) return;
  const perk = (appState.perkTags || []).find(p => p.id === perkId);
  if (!perk) return;
  perk.active = perk.active === false ? true : false;
  saveAppState();
  renderAdminPortal();
  showToast(`Đã ${perk.active ? 'bật' : 'tắt'} nhãn phúc lợi "${perk.label}".`, 'success');
}

function adminDeletePerkTag(perkId) {
  if (!requireAdminPermission('perm_catalogs', 'xóa nhãn phúc lợi')) return;
  const idx = (appState.perkTags || []).findIndex(p => p.id === perkId);
  if (idx === -1) return;
  const removed = appState.perkTags[idx];
  appState.perkTags.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa nhãn phúc lợi "${removed.label}".`, 'warning');
}

/* ==========================================================================
   3. BẢNG KIỂM DUYỆT TIN TUYỂN DỤNG (ITEM 5 NÂNG CẤP)
   ========================================================================== */

function setAdminJobStatusFilter(st) {
  adminJobStatusFilter = st;
  document.querySelectorAll('#adm-job-status-pills .admin-pill-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.jobStatus === st);
  });
  renderAdminJobsTable();
}

function renderAdminJobsTable() {
  const tbody = document.getElementById('admin-jobs-tbody');
  if (!tbody) return;

  const kw = (document.getElementById('adm-job-search')?.value || '').trim().toLowerCase();
  const catFilter = document.getElementById('adm-job-cat-filter')?.value || 'ALL';

  const allJobs = appState.jobs || [];
  const countAll = allJobs.length;
  const countPending = allJobs.filter(j => j.status === 'PENDING').length;
  const countRisk = allJobs.filter(j => Boolean(j.riskFlag)).length;
  const countApproved = allJobs.filter(j => j.status === 'APPROVED').length;
  const countRejected = allJobs.filter(j => j.status === 'REJECTED').length;

  document.getElementById('adm-job-count-all').textContent = countAll;
  document.getElementById('adm-job-count-pending').textContent = countPending;
  document.getElementById('adm-job-count-risk').textContent = countRisk;
  document.getElementById('adm-job-count-approved').textContent = countApproved;
  document.getElementById('adm-job-count-rejected').textContent = countRejected;

  const filtered = allJobs.filter(job => {
    const matchCat = catFilter === 'ALL' || job.category === catFilter;
    const searchStr = `${job.id} ${job.title} ${job.company} ${job.mst || ''} ${job.location || ''}`.toLowerCase();
    const matchKw = !kw || searchStr.includes(kw);

    let matchStatus = true;
    if (adminJobStatusFilter === 'PENDING') matchStatus = job.status === 'PENDING';
    else if (adminJobStatusFilter === 'RISK') matchStatus = Boolean(job.riskFlag);
    else if (adminJobStatusFilter === 'APPROVED') matchStatus = job.status === 'APPROVED';
    else if (adminJobStatusFilter === 'REJECTED') matchStatus = job.status === 'REJECTED';

    return matchCat && matchKw && matchStatus;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--ink-muted);">Không tìm thấy tin tuyển dụng nào khớp với bộ lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(job => {
      const catPending =
        typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('category', job.category);
      const locPending =
        typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('location', job.location);

      const riskHtml = job.riskFlag
        ? `<span class="badge badge-danger">${escapeHtml(job.riskFlag)}</span>`
        : `<span class="badge badge-verified">Đạt chuẩn 3 KHÔNG (Có MST, lương niêm yết rõ)</span>`;

      let stBadge = '';
      if (job.status === 'APPROVED') {
        stBadge = `<span class="badge badge-verified">Đang niêm yết</span>`;
      } else if (job.status === 'PENDING') {
        stBadge = `<span class="badge badge-pending">Chờ duyệt</span>`;
      } else {
        stBadge = `<span class="badge badge-danger">Đã chặn vi phạm</span>`;
      }

      const pendingCatalogTag =
        catPending || locPending
          ? `<div style="margin-top:4px; font-size:11.5px; color:#b45309; font-weight:700;">⏳ Đề xuất mới chờ duyệt: ${[
              catPending ? `Ngành "${escapeHtml(job.category)}"` : '',
              locPending ? `KCN "${escapeHtml(job.location)}"` : ''
            ]
              .filter(Boolean)
              .join(' & ')}</div>`
          : '';

      return `
      <tr>
        <td>
          <div style="font-weight:700; color:var(--ink-navy); cursor:pointer;" onclick="openAdminJobDetailModal('${job.id}')">${escapeHtml(job.title)}</div>
          <div style="font-size:12.5px; color:var(--ink-body);">${escapeHtml(job.company)} — MST: <strong>${escapeHtml(job.mst)}</strong></div>
          <div style="font-size:11.5px; color:var(--ink-muted); margin-top:2px;">Mã tin: <code>${job.id}</code></div>
        </td>
        <td>
          <div style="font-weight:700; color:var(--jade-trust);">${job.salaryMin} – ${job.salaryMax} triệu/tháng</div>
          <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(job.category)} &bull; ${escapeHtml(job.location)}</div>
          ${pendingCatalogTag}
        </td>
        <td>${riskHtml}</td>
        <td>${stBadge}</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-outline btn-sm" onclick="openAdminJobDetailModal('${job.id}')">Xem chi tiết</button>
            ${
              job.status !== 'APPROVED'
                ? `<button type="button" class="btn btn-mint btn-sm" onclick="adminApproveJob('${job.id}')">Duyệt đăng</button>`
                : ''
            }
            ${
              job.status !== 'REJECTED'
                ? `<button type="button" class="btn btn-amber btn-sm" onclick="adminBlockJob('${job.id}')">Chặn tin</button>`
                : ''
            }
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteJob('${job.id}')">Xóa</button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function openAdminJobDetailModal(jobId) {
  const job = (appState.jobs || []).find(j => j.id === jobId);
  if (!job) return;

  const catPending =
    typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('category', job.category);
  const locPending =
    typeof isPendingCatalogItem === 'function' && isPendingCatalogItem('location', job.location);

  document.getElementById('adm-jobdetail-title').textContent = `Chi tiết tin tuyển dụng: ${job.title}`;
  document.getElementById('adm-jobdetail-body').innerHTML = `
    <div style="padding-bottom:12px; border-bottom:1px solid var(--line-hairline); margin-bottom:12px;">
      <div style="font-size:16px; font-weight:800; color:var(--ink-navy);">${escapeHtml(job.title)}</div>
      <div style="font-size:13px; color:var(--ink-body); margin-top:3px;">
        Doanh nghiệp: <strong>${escapeHtml(job.company)}</strong> &bull; MST: <strong>${escapeHtml(job.mst)}</strong>
      </div>
      <div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">
        ${job.riskFlag ? `<span class="badge badge-danger">${escapeHtml(job.riskFlag)}</span>` : `<span class="badge badge-verified">Đạt chuẩn 3 KHÔNG</span>`}
        ${
          catPending || locPending
            ? `<span class="badge badge-pending">⏳ Gắn đề xuất Ngành nghề / KCN mới chờ duyệt</span>`
            : ''
        }
      </div>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; background:var(--sky-canvas); padding:10px 14px; border-radius:10px; border:1px solid var(--line-sky); margin-bottom:14px; font-size:13px;">
      <div><strong>Khoảng lương:</strong> ${job.salaryMin} – ${job.salaryMax} triệu/tháng</div>
      <div><strong>Ngành nghề:</strong> ${escapeHtml(job.category)} ${catPending ? '<span class="badge badge-pending" style="font-size:10.5px;">⏳ Chờ duyệt</span>' : ''}</div>
      <div><strong>Khu vực:</strong> ${escapeHtml(job.location)} ${locPending ? '<span class="badge badge-pending" style="font-size:10.5px;">⏳ Chờ duyệt</span>' : ''}</div>
      <div><strong>Ca làm việc:</strong> ${escapeHtml(job.shiftType || 'Ca xoay')}</div>
      <div style="grid-column:1/-1;"><strong>Xe đưa đón / KTX:</strong> ${escapeHtml(job.shuttleRoute || 'Có')}</div>
    </div>

    <div style="margin-bottom:12px;">
      <strong style="font-size:13px; color:var(--ink-navy);">Mô tả &amp; Yêu cầu công việc:</strong>
      <p style="font-size:13px; color:var(--ink-body); margin-top:4px;">${escapeHtml(job.desc)}</p>
    </div>

    <div>
      <strong style="font-size:13px; color:var(--ink-navy);">Phúc lợi &amp; Phụ cấp:</strong>
      <div class="job-perks-list" style="margin-top:6px;">
        ${(job.perks || []).map(p => `<span class="job-perk-badge">${escapeHtml(p)}</span>`).join('')}
      </div>
    </div>
  `;

  document.getElementById('adm-jobdetail-footer').innerHTML = `
    <button type="button" class="btn btn-outline" onclick="closeModal('modal-admin-job-detail')">Đóng</button>
    ${
      job.status !== 'APPROVED'
        ? `<button type="button" class="btn btn-mint" onclick="closeModal('modal-admin-job-detail'); adminApproveJob('${job.id}')">Duyệt đăng tin</button>`
        : ''
    }
    ${
      job.status !== 'REJECTED'
        ? `<button type="button" class="btn btn-amber" onclick="closeModal('modal-admin-job-detail'); adminBlockJob('${job.id}')">Chặn tin vi phạm</button>`
        : ''
    }
  `;

  openModal('modal-admin-job-detail');
}

function adminApproveJob(jobId) {
  if (!requireAdminPermission('perm_jobs', 'duyệt đăng tin tuyển dụng')) return;
  const job = (appState.jobs || []).find(j => j.id === jobId);
  if (!job) return;

  // 1. Ràng buộc pháp lý MST: Không cho phép duyệt niêm yết tin của doanh nghiệp bị đình chỉ MST hoặc chưa xác thực MST
  const compRecord = (appState.companies || []).find(
    c =>
      (job.mst && String(c.mst || '').replace(/\s+/g, '') === String(job.mst || '').replace(/\s+/g, '')) ||
      String(c.name || '').trim().toLowerCase() === String(job.company || '').trim().toLowerCase()
  );
  if (compRecord && compRecord.status === 'REJECTED') {
    showToast(
      `Không thể duyệt tin đăng! Pháp nhân "${compRecord.name}" (MST ${compRecord.mst}) đang bị Từ chối / Đình chỉ do vi phạm.`,
      'warning'
    );
    return;
  }
  if (compRecord && compRecord.status === 'PENDING') {
    showToast(
      `Doanh nghiệp "${compRecord.name}" (MST ${compRecord.mst}) đang chờ xác thực GPKD/MST. Vui lòng xác thực MST hợp lệ trước khi duyệt niêm yết tin!`,
      'warning'
    );
    return;
  }

  // 2. Ràng buộc Cam kết 3 KHÔNG: Chặn duyệt nếu nội dung tin vẫn chứa từ khóa thu phí / đặt cọc trái phép
  if (typeof scanTextAgainstBannedKeywords === 'function') {
    const liveScan = scanTextAgainstBannedKeywords(
      `${job.title || ''} ${job.desc || ''} ${job.requirements || ''} ${(job.perks || []).join(' ')}`,
      job.mst || ''
    );
    if (liveScan.flagged) {
      job.riskFlag = liveScan.riskFlag;
      saveAppState();
      renderAdminPortal();
      showToast(
        `Không thể duyệt niêm yết! Tin đăng đang vi phạm chuẩn 3 KHÔNG (${liveScan.riskFlag}). Hãy chặn tin hoặc yêu cầu HR chỉnh sửa!`,
        'warning'
      );
      return;
    }
  }

  const catSt =
    typeof getCatalogItemStatus === 'function'
      ? getCatalogItemStatus('category', job.category)
      : { isPending: false, isRejected: false, item: null };
  const locSt =
    typeof getCatalogItemStatus === 'function'
      ? getCatalogItemStatus('location', job.location)
      : { isPending: false, isRejected: false, item: null };

  if (catSt.isRejected || locSt.isRejected) {
    showToast(
      'Tin đăng đang gắn Ngành nghề hoặc KCN đề xuất đã bị từ chối. Vui lòng yêu cầu Doanh nghiệp chỉnh sửa lại trước khi duyệt!',
      'warning'
    );
    return;
  }

  const autoApprovedCatalogNames = [];
  if (catSt.isPending || locSt.isPending) {
    if (!hasAdminPermission('perm_catalogs')) {
      showToast(
        'Tin này gắn Ngành nghề / KCN mới do Doanh nghiệp đề xuất. Vui lòng nhờ Quản trị viên có quyền "Quản lý Danh mục" duyệt danh mục trước!',
        'warning'
      );
      return;
    }
    if (catSt.isPending && catSt.item) {
      catSt.item.active = true;
      catSt.item.approvalStatus = 'APPROVED';
      autoApprovedCatalogNames.push(`Ngành "${catSt.item.name}"`);
    }
    if (locSt.isPending && locSt.item) {
      locSt.item.active = true;
      locSt.item.approvalStatus = 'APPROVED';
      autoApprovedCatalogNames.push(`KCN "${locSt.item.name}"`);
    }
  }

  job.status = 'APPROVED';
  job.riskFlag = null;
  pushNotification(
    'employer',
    `Tin tuyển dụng đã được Admin duyệt`,
    `Tin "${job.title}"${
      autoApprovedCatalogNames.length > 0
        ? ` (cùng đề xuất ${autoApprovedCatalogNames.join(' & ')})`
        : ''
    } đã hiển thị công khai trên bảng việc làm Trang chủ.`,
    { targetUserId: job.employerUserId || null, jobId: job.id }
  );
  saveAppState();
  populateDynamicCatalogsInDOM();
  renderAdminPortal();
  showToast(
    autoApprovedCatalogNames.length > 0
      ? `Đã duyệt đăng tin "${job.title}" và mở công khai ${autoApprovedCatalogNames.join(' & ')}!`
      : `Đã duyệt tin "${job.title}".`,
    'success'
  );
}

function adminBlockJob(jobId) {
  if (!requireAdminPermission('perm_jobs', 'chặn tin tuyển dụng')) return;
  const job = (appState.jobs || []).find(j => j.id === jobId);
  if (!job) return;
  job.status = 'REJECTED';
  saveAppState();
  renderAdminPortal();
  showToast(`Đã chặn tin "${job.title}".`, 'warning');
}

function adminDeleteJob(jobId) {
  if (!requireAdminPermission('perm_jobs', 'xóa tin tuyển dụng')) return;
  const idx = (appState.jobs || []).findIndex(j => j.id === jobId);
  if (idx === -1) return;
  const removed = appState.jobs[idx];
  appState.jobs.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa tin tuyển dụng "${removed.title}".`, 'warning');
}

/* ==========================================================================
   4. BẢNG XÁC THỰC MÃ SỐ THUẾ DOANH NGHIỆP (COMPANIES)
   ========================================================================== */

function setAdminCompanyStatusFilter(st) {
  adminCompanyStatusFilter = st;
  document.querySelectorAll('[data-comp-status]').forEach(b => {
    b.classList.toggle('active', b.dataset.compStatus === st);
  });
  renderAdminCompaniesTable();
}

function renderAdminCompaniesTable() {
  const tbody = document.getElementById('admin-companies-tbody');
  if (!tbody) return;

  const kw = (document.getElementById('adm-company-search')?.value || '').trim().toLowerCase();
  const allComps = appState.companies || [];

  document.getElementById('adm-comp-count-all').textContent = allComps.length;
  document.getElementById('adm-comp-count-pending').textContent = allComps.filter(c => c.status === 'PENDING').length;
  document.getElementById('adm-comp-count-verified').textContent = allComps.filter(c => c.status === 'VERIFIED').length;
  document.getElementById('adm-comp-count-rejected').textContent = allComps.filter(c => c.status === 'REJECTED').length;

  const filtered = allComps.filter(c => {
    const searchStr = `${c.id} ${c.name} ${c.mst} ${c.license || ''}`.toLowerCase();
    const matchKw = !kw || searchStr.includes(kw);
    let matchSt = true;
    if (adminCompanyStatusFilter === 'PENDING') matchSt = c.status === 'PENDING';
    else if (adminCompanyStatusFilter === 'VERIFIED') matchSt = c.status === 'VERIFIED';
    else if (adminCompanyStatusFilter === 'REJECTED') matchSt = c.status === 'REJECTED';
    return matchKw && matchSt;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--ink-muted);">Không tìm thấy doanh nghiệp nào khớp với bộ lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(comp => {
      let stHtml = '';
      if (comp.status === 'VERIFIED') {
        stHtml = `<span class="badge badge-verified">Đã cấp dấu xác thực MST</span>`;
      } else if (comp.status === 'PENDING') {
        stHtml = `<span class="badge badge-pending">Chờ kiểm tra MST</span>`;
      } else {
        stHtml = `<span class="badge badge-danger">Từ chối / Đình chỉ</span>`;
      }

      return `
      <tr>
        <td style="font-weight:700; color:var(--ink-navy);">${escapeHtml(comp.name)}</td>
        <td><span class="badge badge-sky">${escapeHtml(comp.mst)}</span></td>
        <td style="font-size:13px; color:var(--ink-body);">${escapeHtml(comp.license)}</td>
        <td>${stHtml}</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-mint btn-sm" onclick="adminVerifyCompany('${comp.id}', 'VERIFIED')">
              Xác nhận hợp lệ
            </button>
            <button type="button" class="btn btn-amber btn-sm" onclick="adminVerifyCompany('${comp.id}', 'REJECTED')">
              Từ chối / Bổ sung
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteCompany('${comp.id}')">
              Xóa
            </button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function openAdminCompanyModal() {
  if (!requireAdminPermission('perm_companies', 'thêm doanh nghiệp xác thực MST')) return;
  clearFormValidationErrors('modal-admin-company');
  document.getElementById('adm-comp-name').value = '';
  document.getElementById('adm-comp-mst').value = '';
  document.getElementById('adm-comp-license').value = '';
  document.getElementById('adm-comp-status').value = 'VERIFIED';
  openModal('modal-admin-company');
}

function submitAdminCompanyForm(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-admin-company');
  const name = document.getElementById('adm-comp-name').value.trim();
  const mst = document.getElementById('adm-comp-mst').value.trim();
  const license = document.getElementById('adm-comp-license').value.trim();
  const status = document.getElementById('adm-comp-status').value;

  if (!name || name.length < 5) {
    setFieldValidationError('adm-comp-name', 'Vui lòng nhập Tên pháp lý doanh nghiệp tối thiểu 5 ký tự.');
    return;
  }
  const mstCheck = validateMstVN(mst, 'Mã số thuế');
  if (!mstCheck.valid) {
    setFieldValidationError('adm-comp-mst', mstCheck.message);
    return;
  }

  if (!appState.companies) appState.companies = [];
  const newComp = {
    id: 'COMP-' + Math.floor(100 + Math.random() * 900),
    name,
    mst,
    license: license || `GPKD số ${mst} do Sở KH&ĐT cấp`,
    status
  };

  appState.companies.unshift(newComp);
  saveAppState();
  closeModal('modal-admin-company');
  renderAdminPortal();
  showToast(`Đã thêm doanh nghiệp xác thực "${name}".`, 'success');
}

function adminVerifyCompany(compId, newStatus) {
  if (!requireAdminPermission('perm_companies', 'xác thực Mã số thuế doanh nghiệp')) return;
  const comp = (appState.companies || []).find(c => c.id === compId);
  if (!comp) return;
  comp.status = newStatus;

  let pausedJobsCount = 0;
  if (newStatus === 'REJECTED') {
    const cleanCompMst = String(comp.mst || '').replace(/\s+/g, '');
    const cleanCompName = String(comp.name || '').trim().toLowerCase();
    (appState.jobs || []).forEach(j => {
      const matchCompany =
        (cleanCompMst && String(j.mst || '').replace(/\s+/g, '') === cleanCompMst) ||
        String(j.company || '').trim().toLowerCase() === cleanCompName;
      if (matchCompany && j.status === 'APPROVED') {
        j.status = 'PAUSED';
        pausedJobsCount += 1;
      }
    });
    if (pausedJobsCount > 0) {
      pushNotification(
        'employer',
        `Tạm gỡ ${pausedJobsCount} tin đăng do chưa đạt xác thực MST`,
        `Hồ sơ pháp lý "${comp.name}" (MST ${comp.mst}) cần bổ sung/đối chiếu lại GPKD trước khi tiếp tục niêm yết.`,
        {}
      );
    }
  }

  saveAppState();
  renderAdminPortal();
  showToast(
    newStatus === 'VERIFIED'
      ? `Đã xác nhận Mã số thuế hợp lệ cho "${comp.name}".`
      : pausedJobsCount > 0
      ? `Đã đình chỉ MST "${comp.name}" và tự động tạm ẩn ${pausedJobsCount} tin đang niêm yết trên Trang chủ.`
      : `Đã chuyển "${comp.name}" về trạng thái từ chối/yêu cầu bổ sung GPKD.`,
    newStatus === 'VERIFIED' ? 'success' : 'warning'
  );
}

function adminDeleteCompany(compId) {
  if (!requireAdminPermission('perm_companies', 'xóa doanh nghiệp')) return;
  const idx = (appState.companies || []).findIndex(c => c.id === compId);
  if (idx === -1) return;
  const removed = appState.companies[idx];
  appState.companies.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa thông tin pháp nhân "${removed.name}".`, 'warning');
}

/* ==========================================================================
   5. BẢNG ĐÁNH GIÁ DOANH NGHIỆP & GIÁM SÁT LỊCH HẸN TOÀN SÀN (ITEM 3 MỚI)
   ========================================================================== */

function setAdminInterviewStatusFilter(st) {
  adminInterviewStatusFilter = st;
  document.querySelectorAll('[data-int-status]').forEach(b => {
    b.classList.toggle('active', b.dataset.intStatus === st);
  });
  renderAdminInterviewsTable();
}

function renderAdminReviewsSection() {
  renderAdminInterviewsTable();
  renderAdminCompanyReviewsTable();
}

function renderAdminInterviewsTable() {
  const tbody = document.getElementById('admin-interviews-tbody');
  if (!tbody) return;

  const kw = (document.getElementById('adm-interview-search')?.value || '').trim().toLowerCase();
  const allInterviews = appState.interviews || [];

  document.getElementById('adm-int-count-all').textContent = allInterviews.length;
  document.getElementById('adm-int-count-pending').textContent = allInterviews.filter(i => i.status === 'PENDING').length;
  document.getElementById('adm-int-count-confirmed').textContent = allInterviews.filter(i => i.status === 'CONFIRMED').length;
  document.getElementById('adm-int-count-hired').textContent = allInterviews.filter(i => i.status === 'HIRED').length;
  document.getElementById('adm-int-count-cancelled').textContent = allInterviews.filter(i => i.status === 'CANCELLED').length;

  const filtered = allInterviews.filter(i => {
    const searchStr = `${i.id} ${i.candidateName || ''} ${i.candidatePhone || ''} ${i.company || ''} ${i.jobTitle || ''}`.toLowerCase();
    const matchKw = !kw || searchStr.includes(kw);
    const matchSt = adminInterviewStatusFilter === 'ALL' || i.status === adminInterviewStatusFilter;
    return matchKw && matchSt;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:28px; color:var(--ink-muted);">Không tìm thấy lịch hẹn phỏng vấn nào khớp với điều kiện lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(item => {
      let stBadge = '';
      if (item.status === 'HIRED') {
        stBadge = `<span class="badge badge-verified">Đạt · Nhận việc</span>`;
      } else if (item.status === 'CONFIRMED') {
        stBadge = `<span class="badge badge-verified">Đã xác nhận</span>`;
      } else if (item.status === 'CANCELLED') {
        stBadge = `<span class="badge badge-danger">Đã huỷ hẹn</span>`;
      } else if (item.status === 'REJECTED') {
        stBadge = `<span class="badge badge-danger">Từ chối</span>`;
      } else {
        stBadge = `<span class="badge badge-pending">Chờ duyệt</span>`;
      }

      return `
      <tr>
        <td>
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(item.candidateName || 'Ứng viên')}</div>
          <div style="font-size:12px; color:var(--ink-body);">SĐT: <strong>${escapeHtml(item.candidatePhone || '')}</strong></div>
          <div style="font-size:11.5px; color:var(--ink-muted);">Mã lịch: <code>${item.id}</code></div>
        </td>
        <td>
          <div style="font-weight:700; color:var(--cerulean-deep);">${escapeHtml(item.jobTitle || '')}</div>
          <div style="font-size:12.5px; color:var(--ink-body);">${escapeHtml(item.company || '')}</div>
        </td>
        <td>
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(item.date || '')}</div>
          <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(item.slot || '')}</div>
        </td>
        <td><span class="badge badge-sky" style="font-size:11.5px;">${escapeHtml(item.mode || 'Trực tiếp')}</span></td>
        <td>${stBadge}</td>
        <td style="font-size:12.5px; color:var(--ink-body); max-width:240px;">
          ${escapeHtml(item.employerNote || 'Chưa có ghi chú')}
        </td>
        <td>
          <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteInterview('${item.id}')" title="Xóa lịch phỏng vấn spam hoặc ảo">
            Xóa lịch
          </button>
        </td>
      </tr>
    `;
    })
    .join('');
}

function adminDeleteInterview(intId) {
  if (!requireAdminPermission('perm_reviews', 'xóa lịch phỏng vấn')) return;
  const idx = (appState.interviews || []).findIndex(i => i.id === intId);
  if (idx === -1) return;
  const removed = appState.interviews[idx];
  appState.interviews.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa lịch phỏng vấn "${removed.id}" (${removed.candidateName}).`, 'warning');
}

function renderAdminCompanyReviewsTable() {
  const tbody = document.getElementById('admin-reviews-tbody');
  if (!tbody) return;

  const reviews = appState.companyReviews || [];
  if (reviews.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--ink-muted);">Chưa có đánh giá doanh nghiệp nào trên hệ thống.</td></tr>`;
    return;
  }

  tbody.innerHTML = reviews
    .map(rev => {
      const stars = '★'.repeat(rev.rating || 5);
      return `
      <tr>
        <td style="font-weight:700; color:var(--ink-navy);">${escapeHtml(rev.company)}</td>
        <td style="font-weight:600; color:var(--ink-body);">${escapeHtml(rev.author)}</td>
        <td><span style="color:#d97706; font-weight:700;">${stars} (${rev.rating || 5}/5)</span></td>
        <td style="font-size:13px; color:var(--ink-body); max-width:320px;">${escapeHtml(rev.comment)}</td>
        <td style="font-size:12px; color:var(--ink-muted);">${escapeHtml(rev.date || 'Gần đây')}</td>
        <td>
          <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteCompanyReview('${rev.id}')">
            Gỡ đánh giá spam
          </button>
        </td>
      </tr>
    `;
    })
    .join('');
}

function adminDeleteCompanyReview(revId) {
  if (!requireAdminPermission('perm_reviews', 'gỡ đánh giá doanh nghiệp')) return;
  const idx = (appState.companyReviews || []).findIndex(r => r.id === revId);
  if (idx === -1) return;
  const removed = appState.companyReviews[idx];
  appState.companyReviews.splice(idx, 1);

  // Cập nhật lại reviewCount cho các tin của doanh nghiệp đó
  (appState.jobs || []).forEach(j => {
    if (j.company === removed.company && j.reviewCount > 0) {
      j.reviewCount = Math.max(0, j.reviewCount - 1);
    }
  });

  saveAppState();
  renderAdminPortal();
  showToast(`Đã gỡ bỏ đánh giá của "${removed.author}".`, 'warning');
}

/* ==========================================================================
   6. BẢNG KHIẾU NẠI & BỘ TỪ KHÓA CẤM 3 KHÔNG (ITEM 4 MỚI)
   ========================================================================== */

function renderAdminReportsSection() {
  renderAdminReportsTable();
  renderAdminBannedKeywordsTable();
}

function renderAdminReportsTable() {
  const tbody = document.getElementById('admin-reports-tbody');
  if (!tbody) return;

  tbody.innerHTML = (appState.reports || [])
    .map(rep => {
      let stBadge = '';
      if (rep.status === 'OPEN') {
        stBadge = `<span class="badge badge-danger">Cần xử lý</span>`;
      } else if (rep.status === 'BANNED') {
        stBadge = `<span class="badge badge-verified">Đã cấm vĩnh viễn</span>`;
      } else {
        stBadge = `<span class="badge badge-sky">Đã khóa tạm thời</span>`;
      }

      return `
      <tr>
        <td>
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(rep.reporter)}</div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:2px;">
            <span style="font-size:12px; color:var(--ink-muted);">${escapeHtml(rep.time)}</span>
            <span class="badge badge-verified" style="font-size:10px; padding:1px 6px;">Ứng viên xác thực</span>
          </div>
        </td>
        <td>
          <div style="font-weight:700; color:var(--crimson-alert);">${escapeHtml(rep.targetCompany)}</div>
          ${rep.jobTitle ? `<div style="font-size:11.5px; color:var(--ink-muted); margin-top:2px;">Tin đăng: ${escapeHtml(rep.jobTitle)}</div>` : ''}
        </td>
        <td>
          <div style="font-weight:700; color:var(--ink-navy);">${escapeHtml(rep.reason)}</div>
          <div style="font-size:12.5px; color:var(--ink-body);">${escapeHtml(rep.detail)}</div>
        </td>
        <td>${stBadge}</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-amber btn-sm" onclick="adminHandleReport('${rep.id}', 'LOCKED')">
              Khóa tạm thời
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminHandleReport('${rep.id}', 'BANNED')">
              Cấm vĩnh viễn
            </button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function adminHandleReport(repId, action) {
  if (!requireAdminPermission('perm_reports', 'xử lý khiếu nại vi phạm')) return;
  const rep = (appState.reports || []).find(r => r.id === repId);
  if (!rep) return;
  rep.status = action;

  appState.jobs.forEach(j => {
    if (j.company === rep.targetCompany) {
      j.status = 'REJECTED';
    }
  });

  appState.users.forEach(u => {
    if (u.companyName === rep.targetCompany) {
      u.status = 'LOCKED';
    }
  });

  saveAppState();
  renderAdminPortal();
  showToast(action === 'BANNED' ? `Đã cấm vĩnh viễn đơn vị "${rep.targetCompany}".` : `Đã khóa tạm thời tài khoản "${rep.targetCompany}".`, 'success');
}

function renderAdminBannedKeywordsTable() {
  const tbody = document.getElementById('admin-keywords-tbody');
  if (!tbody) return;

  const kws = appState.bannedKeywords || [];
  tbody.innerHTML = kws
    .map(item => {
      const isAct = item.active !== false;
      const sevClass = item.severity === 'HIGH' ? 'badge-severity-high' : 'badge-severity-medium';
      const sevLabel = item.severity === 'HIGH' ? 'Nghiêm trọng (Chặn ngay)' : 'Trung bình (Cảnh báo)';

      return `
      <tr>
        <td><code>${escapeHtml(item.id)}</code></td>
        <td style="font-weight:800; color:var(--crimson-alert); font-size:14px;">"${escapeHtml(item.keyword)}"</td>
        <td><span class="badge badge-sky">${escapeHtml(item.group || 'Thu phí trái phép')}</span></td>
        <td><span class="badge ${sevClass}">${sevLabel}</span></td>
        <td>${isAct ? `<span class="badge badge-verified">Đang quét tự động</span>` : `<span class="badge badge-inactive">Tạm dừng</span>`}</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn ${isAct ? 'btn-amber' : 'btn-mint'} btn-sm" onclick="adminToggleKeywordActive('${item.id}')">
              ${isAct ? 'Tắt quét' : 'Bật quét'}
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="adminDeleteKeyword('${item.id}')">
              Xóa
            </button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function openAdminKeywordModal() {
  if (!requireAdminPermission('perm_reports', 'quản lý bộ từ khóa cấm 3 KHÔNG')) return;
  clearFormValidationErrors('modal-admin-keyword');
  document.getElementById('adm-kw-edit-id').value = '';
  document.getElementById('adm-kw-text').value = '';
  document.getElementById('adm-kw-group').value = 'Thu phí trái phép';
  document.getElementById('adm-kw-severity').value = 'HIGH';
  document.getElementById('adm-kw-active').value = 'true';
  openModal('modal-admin-keyword');
}

function submitAdminKeywordForm(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-admin-keyword');
  const kw = document.getElementById('adm-kw-text').value.trim();
  const group = document.getElementById('adm-kw-group').value;
  const severity = document.getElementById('adm-kw-severity').value;
  const active = document.getElementById('adm-kw-active').value === 'true';

  if (!kw || kw.length < 2) {
    setFieldValidationError('adm-kw-text', 'Vui lòng nhập từ khóa cấm tối thiểu 2 ký tự.');
    return;
  }

  if (!appState.bannedKeywords) appState.bannedKeywords = [];
  const exists = appState.bannedKeywords.find(k => k.keyword.toLowerCase() === kw.toLowerCase());
  if (exists) {
    setFieldValidationError('adm-kw-text', `Từ khóa "${kw}" đã có trong danh sách.`);
    return;
  }

  const newId = 'KW-' + String(appState.bannedKeywords.length + 1).padStart(2, '0');
  appState.bannedKeywords.push({ id: newId, keyword: kw, group, severity, active });
  saveAppState();
  closeModal('modal-admin-keyword');
  renderAdminPortal();
  showToast(`Đã bổ sung từ khóa cấm: "${kw}".`, 'success');
}

function adminToggleKeywordActive(kwId) {
  if (!requireAdminPermission('perm_reports', 'bật/tắt quét từ khóa cấm')) return;
  const item = (appState.bannedKeywords || []).find(k => k.id === kwId);
  if (!item) return;
  item.active = item.active === false ? true : false;
  saveAppState();
  renderAdminPortal();
  showToast(`Đã ${item.active ? 'bật' : 'tắt'} quét từ khóa "${item.keyword}".`, 'success');
}

function adminDeleteKeyword(kwId) {
  if (!requireAdminPermission('perm_reports', 'xóa từ khóa cấm')) return;
  const idx = (appState.bannedKeywords || []).findIndex(k => k.id === kwId);
  if (idx === -1) return;
  const removed = appState.bannedKeywords[idx];
  appState.bannedKeywords.splice(idx, 1);
  saveAppState();
  renderAdminPortal();
  showToast(`Đã xóa từ khóa cấm "${removed.keyword}".`, 'warning');
}

function adminScanAllJobsForBannedKeywords() {
  if (!requireAdminPermission('perm_reports', 'quét từ khóa vi phạm 3 KHÔNG')) return;
  let flaggedCount = 0;
  (appState.jobs || []).forEach(job => {
    const combined = `${job.title} ${job.desc} ${(job.perks || []).join(' ')}`;
    const res = scanTextAgainstBannedKeywords(combined, job.mst);
    if (res.flagged) {
      flaggedCount += 1;
      job.riskFlag = res.riskFlag;
      if (job.status === 'APPROVED') {
        job.status = 'PENDING';
      }
    } else {
      job.riskFlag = null;
    }
  });

  saveAppState();
  renderAdminPortal();
  showToast(`Đã quét xong toàn bộ tin tuyển dụng. Phát hiện ${flaggedCount} tin có dấu hiệu vi phạm 3 KHÔNG.`, flaggedCount > 0 ? 'warning' : 'success');
}

/* ==========================================================================
   7. MODAL CÀI ĐẶT BẢO MẬT & ĐỔI MẬT KHẨU ADMIN (ITEM 5)
   ========================================================================== */

function openAdminAccountModal() {
  clearFormValidationErrors('modal-admin-account');
  const admin = currentAdmin || appState.currentUser;
  if (!admin) return;

  document.getElementById('adm-acct-name').value = admin.name || '';
  document.getElementById('adm-acct-phone').value = admin.phone || '';
  document.getElementById('adm-acct-email').value = admin.email || '';
  document.getElementById('adm-acct-password').value = '';
  renderPasswordRulesChecklist('adm-acct-password', 'adm-acct-pw-checklist');

  openModal('modal-admin-account');
}

function submitAdminAccountUpdate(e) {
  e.preventDefault();
  clearFormValidationErrors('modal-admin-account');
  const admin = currentAdmin || appState.currentUser;
  if (!admin) return;

  const name = document.getElementById('adm-acct-name').value.trim();
  const phone = document.getElementById('adm-acct-phone').value.trim();
  const email = document.getElementById('adm-acct-email').value.trim();
  const rawPw = document.getElementById('adm-acct-password').value;

  const errors = [];
  if (!name || name.length < 3) {
    const msg = 'Họ và tên Quản trị viên phải có ít nhất 3 ký tự.';
    setFieldValidationError('adm-acct-name', msg);
    errors.push(msg);
  }

  const phoneCheck = validatePhoneVN(phone, 'Số điện thoại liên hệ');
  if (!phoneCheck.valid) {
    setFieldValidationError('adm-acct-phone', phoneCheck.message);
    errors.push(phoneCheck.message);
  }

  const emailCheck = validateEmailVN(email, 'Email đăng nhập Quản trị viên');
  if (!emailCheck.valid) {
    setFieldValidationError('adm-acct-email', emailCheck.message);
    errors.push(emailCheck.message);
  }

  if (rawPw.length > 0) {
    const pwCheck = validatePasswordStrict(rawPw, 'Mật khẩu Admin mới');
    if (!pwCheck.valid) {
      setFieldValidationError('adm-acct-password', pwCheck.message);
      errors.push(pwCheck.message);
    }
  }

  if (errors.length > 0) {
    showFormValidationBanner('modal-admin-account', errors);
    return;
  }

  admin.name = name;
  admin.phone = phone;
  admin.email = email;
  if (rawPw.length > 0) {
    setUserPasswordHash(admin, rawPw);
  }

  const uIdx = (appState.users || []).findIndex(u => u.id === admin.id);
  if (uIdx !== -1) {
    appState.users[uIdx] = { ...appState.users[uIdx], ...admin };
  }

  saveAppState();
  closeModal('modal-admin-account');
  bootAdminPortal();
  showToast('Đã lưu cập nhật thông tin tài khoản và mật khẩu Quản trị viên!', 'success');
}
