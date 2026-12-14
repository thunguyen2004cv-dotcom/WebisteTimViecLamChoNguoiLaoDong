/* ==========================================================================
   SHARED/STORE.JS — KHO DỮ LIỆU CHUNG & HỆ THỐNG ĐĂNG KÝ / ĐĂNG NHẬP VIECLAMVIET
   Cấu trúc:
   - /index.html                 (Mặc định: Trang chủ Khách hàng tìm việc)
   - /dang-nhap/index.html       (Trang Đăng nhập & Đăng ký riêng biệt)
   - /nha-tuyen-dung/index.html  (Trang riêng của Doanh nghiệp)
   - /quan-tri-vien/index.html   (Trang riêng của Quản trị viên)
   ========================================================================== */

const STORAGE_KEY = 'VIECLAMVIET_PRODUCTION_STATE_V10';
const SESSION_USER_KEY = 'VIECLAMVIET_SESSION_USER_V10';
const MONGO_API_BASE = 'http://localhost:3000/api';

window.mongoConnectionStatus = {
  connected: false,
  dbName: 'vieclamviet_db',
  mongoUri: 'mongodb://localhost:27017/vieclamviet_db',
  collectionCount: 13,
  counts: {},
  lastSyncAt: null
};
window.mongoHydrationListeners = [];
let hasPendingLocalMutation = false;
let mongoSyncChainPromise = Promise.resolve(null);

/* ==========================================================================
   TIỆN ÍCH BĂM MẬT KHẨU SHA-256 ĐỒNG BỘ (KHỚP 100% VỚI NODE.JS CRYPTO) & NGÀY
   ========================================================================== */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function sha256HexSync(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  const bitLen = bytes.length * 8;
  const totalBlocks = Math.ceil((bytes.length + 9) / 64);
  const padded = new Uint8Array(totalBlocks * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(v => v.toString(16).padStart(8, '0'))
    .join('');
}

function hashUserPassword(userId, rawPassword) {
  return `sha256_v1$${sha256HexSync(`vlv_pepper_2026|${String(userId || '')}|${String(rawPassword || '')}`)}`;
}

function setUserPasswordHash(userObj, rawPassword) {
  if (!userObj) return;
  userObj.passwordHash = hashUserPassword(userObj.id, rawPassword);
  delete userObj.password;
}

function verifyUserPassword(userObj, candidatePassword) {
  if (!userObj) return false;
  const expected = hashUserPassword(userObj.id, candidatePassword);
  if (userObj.passwordHash) {
    return userObj.passwordHash === expected;
  }
  if (typeof userObj.password === 'string') {
    const ok = userObj.password === candidatePassword;
    if (ok) {
      setUserPasswordHash(userObj, candidatePassword);
    }
    return ok;
  }
  return false;
}

function getTodayLocalIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCandidateAvatarBadge(fullName) {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'UV';
  const lastWord = parts[parts.length - 1];
  // Nếu tên gọi cuối ngắn 2 ký tự không dấu (như "An", "Ha", "Vy") -> lấy nguyên "AN"
  const normalizedLast = lastWord.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
  if (normalizedLast.length === 2) {
    return normalizedLast.toUpperCase();
  }
  if (parts.length >= 2) {
    const prev = parts[parts.length - 2].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
    return ((prev[0] || '') + (normalizedLast[0] || '')).toUpperCase();
  }
  return normalizedLast.slice(0, 2).toUpperCase();
}

function getViecLamVietLogoSvg(gradId = 'vlvGrad') {
  return `
    <svg class="vieclamviet-logo-icon" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#22D3EE" />
          <stop offset="45%" stop-color="#0EA5E9" />
          <stop offset="100%" stop-color="#0284C7" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#${gradId})" />
      <path d="M19 16.5V14.2C19 12.985 19.985 12 21.2 12H26.8C28.015 12 29 12.985 29 14.2V16.5" stroke="white" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      <rect x="11.5" y="16.5" width="25" height="18.5" rx="4" stroke="white" stroke-width="2.6" stroke-linejoin="round" />
      <path d="M12 24.2C15.8 26.8 19.8 28 24 28C28.2 28 32.2 26.8 36 24.2" stroke="white" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="24" cy="22.4" r="1.6" fill="white" />
    </svg>
  `;
}

function getViecLamVietLogoHtml(href = './index.html', gradId = 'vlvGradMain') {
  return `
    <a href="${href}" class="vieclamviet-logo" title="ViecLamViet — Việc Thật • Lương Thật">
      ${getViecLamVietLogoSvg(gradId)}
      <div class="vieclamviet-logo-text">
        <div class="vieclamviet-logo-wordmark">
          <span class="part-vieclam">ViecLam</span><span class="part-viet">Viet</span>
        </div>
        <span class="vieclamviet-logo-tagline">VIỆC THẬT &bull; LƯƠNG THẬT</span>
      </div>
    </a>
  `;
}

const COMPANY_SVGS = {
  chip: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>`,
  gear: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  office: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></svg>`,
  code: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#075985" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  truck: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2"><rect x="1" y="3" width="15" height="13" rx="2"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  alert: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
};

/* ==========================================================================
   HỆ THỐNG PHÂN QUYỀN CHI TIẾT RBAC (LƯU TRỰC TIẾP MONGODB: role_permissions)
   ========================================================================== */

const ADMIN_PERMISSION_LIST = [
  {
    key: 'perm_users',
    label: 'Quản lý Tài khoản',
    shortLabel: 'Tài khoản',
    desc: 'Tạo mới, sửa thông tin, cấp lại mật khẩu, khóa/mở khóa và xóa tài khoản người dùng.',
    tabKey: 'users'
  },
  {
    key: 'perm_rbac',
    label: 'Phân quyền & Vai trò (RBAC)',
    shortLabel: 'Phân quyền RBAC',
    desc: 'Tạo/sửa nhóm vai trò, thiết lập ma trận quyền hạn và cấp quyền cho nhân sự quản trị.',
    tabKey: 'rbac'
  },
  {
    key: 'perm_catalogs',
    label: 'Quản lý Danh mục',
    shortLabel: 'Danh mục & KCN',
    desc: 'Thêm, chỉnh sửa, ẩn/hiện Ngành nghề, Khu vực KCN và Nhãn phúc lợi trên sàn.',
    tabKey: 'catalogs'
  },
  {
    key: 'perm_jobs',
    label: 'Duyệt Tin tuyển dụng',
    shortLabel: 'Duyệt tin đăng',
    desc: 'Kiểm duyệt tin chờ đăng, chặn tin vi phạm quy chuẩn và gỡ tin tuyển dụng.',
    tabKey: 'jobs'
  },
  {
    key: 'perm_companies',
    label: 'Xác thực MST Doanh nghiệp',
    shortLabel: 'Xác thực MST',
    desc: 'Đối chiếu giấy phép kinh doanh, cấp tích xanh xác thực hoặc từ chối Mã số thuế.',
    tabKey: 'companies'
  },
  {
    key: 'perm_reviews',
    label: 'Giám sát Lịch hẹn & Đánh giá',
    shortLabel: 'Lịch hẹn & Đánh giá',
    desc: 'Theo dõi lịch phỏng vấn toàn sàn, xóa lịch ảo và gỡ đánh giá spam.',
    tabKey: 'reviews'
  },
  {
    key: 'perm_reports',
    label: 'Xử lý Khiếu nại & 3 KHÔNG',
    shortLabel: 'Khiếu nại & 3 KHÔNG',
    desc: 'Xử lý phản ánh từ người lao động, chế tài đơn vị vi phạm và quản lý từ khóa cấm.',
    tabKey: 'reports'
  },
  {
    key: 'perm_database',
    label: 'Quản trị Database MongoDB',
    shortLabel: 'Database MongoDB',
    desc: 'Đồng bộ dữ liệu 2 chiều và khôi phục dữ liệu mẫu 13 Collections gốc trên MongoDB.',
    tabKey: null
  }
];

function getDefaultRolePermissionsSeed() {
  return [
    {
      id: 'ROLE-SUPER-ADMIN',
      name: 'Super Admin (Quản trị tối cao)',
      baseRole: 'admin',
      isSystem: true,
      badgeClass: 'badge-verified',
      description: 'Toàn quyền điều hành hệ thống, phân quyền nhân sự quản trị và quản lý 13 Collections MongoDB.',
      permissions: ADMIN_PERMISSION_LIST.map(p => p.key)
    },
    {
      id: 'ROLE-MOD-JOBS',
      name: 'Kiểm duyệt viên Tin đăng & 3 KHÔNG',
      baseRole: 'admin',
      isSystem: false,
      badgeClass: 'badge-sky',
      description: 'Chuyên trách rà soát tin tuyển dụng chờ duyệt, quản lý từ khóa cấm và xử lý khiếu nại 3 KHÔNG.',
      permissions: ['perm_jobs', 'perm_reviews', 'perm_reports']
    },
    {
      id: 'ROLE-MOD-CORP',
      name: 'Chuyên viên Xác thực MST & Danh mục',
      baseRole: 'admin',
      isSystem: false,
      badgeClass: 'badge-pending',
      description: 'Phụ trách đối chiếu Mã số thuế doanh nghiệp, cập nhật danh mục Ngành nghề, KCN và Phúc lợi.',
      permissions: ['perm_catalogs', 'perm_companies', 'perm_reviews']
    },
    {
      id: 'ROLE-EMPLOYER',
      name: 'Nhà tuyển dụng (HR Doanh nghiệp)',
      baseRole: 'employer',
      isSystem: true,
      badgeClass: 'badge-verified',
      description: 'Truy cập Bàn làm việc HR: đăng tin tuyển dụng, duyệt lịch phỏng vấn và chat 2 chiều với ứng viên.',
      permissions: []
    },
    {
      id: 'ROLE-CANDIDATE',
      name: 'Ứng viên tìm việc (Người lao động)',
      baseRole: 'candidate',
      isSystem: true,
      badgeClass: 'badge-sky',
      description: 'Tạo hồ sơ CV 1-Chạm, đặt lịch phỏng vấn, tính lương Gross-Net, chat với HR và gửi phản ánh 3 KHÔNG.',
      permissions: []
    }
  ];
}

function getAllRbacRoles() {
  const list = appState && Array.isArray(appState.rolePermissions) && appState.rolePermissions.length
    ? appState.rolePermissions
    : getDefaultRolePermissionsSeed();
  return list;
}

function getUserRbacRole(user) {
  if (!user) return null;
  const roles = getAllRbacRoles();
  if (user.id === 'USR-ADMIN-1') {
    return roles.find(r => r.id === 'ROLE-SUPER-ADMIN') || getDefaultRolePermissionsSeed()[0];
  }
  const fallbackId =
    user.role === 'admin' ? 'ROLE-SUPER-ADMIN' : user.role === 'employer' ? 'ROLE-EMPLOYER' : 'ROLE-CANDIDATE';
  const targetId = user.rbacRoleId || fallbackId;
  return roles.find(r => r.id === targetId) || roles.find(r => r.id === fallbackId) || null;
}

function getUserEffectivePermissions(user) {
  if (!user || user.role !== 'admin') return [];
  if (user.id === 'USR-ADMIN-1' || user.rbacRoleId === 'ROLE-SUPER-ADMIN') {
    return ADMIN_PERMISSION_LIST.map(p => p.key);
  }
  if (Array.isArray(user.customPermissions)) {
    return user.customPermissions;
  }
  const roleObj = getUserRbacRole(user);
  return roleObj && Array.isArray(roleObj.permissions) ? [...roleObj.permissions] : [];
}

function hasAdminPermission(permKey, user = null) {
  const targetUser = user || (typeof appState !== 'undefined' ? appState.currentUser : null);
  if (!targetUser || targetUser.role !== 'admin') return false;
  if (!permKey) return true;
  const perms = getUserEffectivePermissions(targetUser);
  return perms.includes(permKey);
}

function getInitialSeedState() {
  const categories = [
    { id: 'CAT-01', name: 'Lao động phổ thông / KCN', icon: '🏭', description: 'Công nhân lắp ráp, vận hành dây chuyền, đóng gói, kiểm hàng QC tại các KCN', order: 1, active: true },
    { id: 'CAT-02', name: 'Kỹ thuật / Cơ khí', icon: '⚙️', description: 'Kỹ thuật viên SMT, bảo trì máy CNC, điện công nghiệp, khuôn mẫu', order: 2, active: true },
    { id: 'CAT-03', name: 'Văn phòng / Hành chính', icon: '📋', description: 'Nhân sự C&B, kế toán nội bộ, hành chính tổng hợp, thu mua vật tư', order: 3, active: true },
    { id: 'CAT-04', name: 'IT / Công nghệ', icon: '💻', description: 'IT Helpdesk nhà máy, quản trị mạng LAN, phần mềm MES/ERP', order: 4, active: true },
    { id: 'CAT-05', name: 'Kho vận / Logistics', icon: '🚚', description: 'Nhân viên kho, lái xe nâng, điều phối xuất nhập khẩu, giao nhận', order: 5, active: true },
    { id: 'CAT-06', name: 'May mặc / Chế biến', icon: '🧵', description: 'Công nhân may công nghiệp, cắt mẫu, chế biến thực phẩm sạch', order: 6, active: true }
  ];

  const locations = [
    { id: 'LOC-01', name: 'Hà Nội / KCN Bắc Thăng Long', region: 'Miền Bắc', industrialZone: 'KCN Bắc Thăng Long, Quang Minh, Nội Bài', active: true },
    { id: 'LOC-02', name: 'Bắc Ninh / KCN Yên Phong', region: 'Miền Bắc', industrialZone: 'KCN Yên Phong, Tiên Sơn, Quế Võ, VSIP Bắc Ninh', active: true },
    { id: 'LOC-03', name: 'Hải Phòng / KCN Tràng Duệ', region: 'Miền Bắc', industrialZone: 'KCN Tràng Duệ, VSIP Hải Phòng, Đình Vũ', active: true },
    { id: 'LOC-04', name: 'Đà Nẵng', region: 'Miền Trung', industrialZone: 'KCN Hòa Khánh, Liên Chiểu, Khu Công nghệ cao', active: true },
    { id: 'LOC-05', name: 'Bình Dương / KCN VSIP', region: 'Miền Nam', industrialZone: 'KCN VSIP 1-2, Mỹ Phước, Sóng Thần', active: true },
    { id: 'LOC-06', name: 'Đồng Nai / KCN Amata', region: 'Miền Nam', industrialZone: 'KCN Amata, Biên Hòa 2, Long Thành, Nhơn Trạch', active: true },
    { id: 'LOC-07', name: 'TP. Hồ Chí Minh', region: 'Miền Nam', industrialZone: 'Khu Công nghệ cao Q.9, KCX Tân Thuận, Tân Bình', active: true }
  ];

  const perkTags = [
    { id: 'PERK-01', label: 'Có xe đưa đón', keyword: 'Có xe đưa đón', active: true },
    { id: 'PERK-02', label: 'Bao cơm / Hỗ trợ trọ', keyword: 'Bao cơm', active: true },
    { id: 'PERK-03', label: 'Không cần kinh nghiệm', keyword: 'Không yêu cầu kinh nghiệm', active: true },
    { id: 'PERK-04', label: 'Phỏng vấn ngoài giờ', keyword: 'Phỏng vấn ngoài giờ', active: true },
    { id: 'PERK-05', label: 'Đóng BHXH ngay', keyword: 'BHXH', active: true }
  ];

  const bannedKeywords = [
    { id: 'KW-01', keyword: 'đặt cọc', group: 'Thu phí trái phép', severity: 'HIGH', active: true },
    { id: 'KW-02', keyword: 'thu phí', group: 'Thu phí trái phép', severity: 'HIGH', active: true },
    { id: 'KW-03', keyword: 'phí giữ chỗ', group: 'Thu phí trái phép', severity: 'HIGH', active: true },
    { id: 'KW-04', keyword: 'phí đồng phục', group: 'Thu phí trái phép', severity: 'HIGH', active: true },
    { id: 'KW-05', keyword: 'làm thẻ cổng', group: 'Thu phí trái phép', severity: 'MEDIUM', active: true },
    { id: 'KW-06', keyword: 'đa cấp', group: 'Việc ảo / Đa cấp', severity: 'HIGH', active: true },
    { id: 'KW-07', keyword: 'việc nhẹ lương cao', group: 'Việc ảo / Đa cấp', severity: 'HIGH', active: true },
    { id: 'KW-08', keyword: 'nạp tiền nhiệm vụ', group: 'Việc ảo / Đa cấp', severity: 'HIGH', active: true }
  ];

  const rolePermissions = getDefaultRolePermissionsSeed();

  const users = [
    {
      id: 'USR-CAND-1',
      role: 'candidate',
      name: 'Nguyễn Văn An',
      email: 'an.nguyen@gmail.com',
      phone: '0987654321',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-10-15',
      location: 'Hà Nội / KCN Bắc Thăng Long',
      savedJobIds: ['JOB-101', 'JOB-104'],
      cvProfile: {
        name: 'Nguyễn Văn An',
        phone: '0987 654 321',
        title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
        location: 'Hà Nội / KCN Bắc Thăng Long',
        exp: '- 2 năm làm công nhân vận hành dây chuyền lắp ráp linh kiện điện tử.\n- Luôn đi làm đúng giờ, đạt danh hiệu nhân viên chuyên cần 6 tháng liên tiếp.\n- Sẵn sàng tăng ca và làm việc theo ca kíp.',
        skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Đọc bản vẽ cơ bản, An toàn lao động 5S, Làm việc nhóm',
        edu: 'Tốt nghiệp THPT & Cao đẳng Nghề Kỹ thuật Công nghiệp'
      }
    },
    {
      id: 'USR-CAND-2',
      role: 'candidate',
      name: 'Trần Thị Mai Hương',
      email: 'huong.tran@gmail.com',
      phone: '0912345678',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-10-20',
      location: 'Bình Dương / KCN VSIP',
      savedJobIds: ['JOB-102', 'JOB-103'],
      cvProfile: {
        name: 'Trần Thị Mai Hương',
        phone: '0912 345 678',
        title: 'Nhân viên Kiểm hàng QC / Hành chính Kho',
        location: 'Bình Dương / KCN VSIP',
        exp: '- 1.5 năm làm QC kiểm tra ngoại quan linh kiện nhựa và điện tử.\n- Thành thạo ghi chép sổ sách và kiểm đếm hàng hóa.',
        skills: 'Cẩn thận tỉ mỉ, Thị lực 10/10, Tin học văn phòng cơ bản',
        edu: 'Tốt nghiệp THPT'
      }
    },
    {
      id: 'USR-CAND-3',
      role: 'candidate',
      name: 'Phạm Hoàng Sơn',
      email: 'son.pham@gmail.com',
      phone: '0977112233',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-11-02',
      location: 'Bắc Ninh / KCN Yên Phong',
      savedJobIds: ['JOB-104'],
      cvProfile: {
        name: 'Phạm Hoàng Sơn',
        phone: '0977 112 233',
        title: 'Chuyên viên IT Helpdesk / Kỹ thuật viên nhà máy',
        location: 'Bắc Ninh / KCN Yên Phong',
        exp: '- 2 năm quản trị mạng LAN, máy in mã vạch và thiết bị đầu cuối tại nhà máy sản xuất.',
        skills: 'Quản trị mạng, Phần cứng máy tính, Hỗ trợ người dùng, Tiếng Anh giao tiếp',
        edu: 'Cao đẳng Công nghệ Thông tin'
      }
    },
    {
      id: 'USR-EMP-1',
      role: 'employer',
      name: 'Trần Minh Quân (HR Manager)',
      email: 'hr@vinatech.vn',
      phone: '0901234567',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-09-12',
      companyId: 'COMP-1',
      companyName: 'Công ty TNHH Điện tử VinaTech',
      mst: '0108923456',
      location: 'Hà Nội / KCN Bắc Thăng Long'
    },
    {
      id: 'USR-EMP-2',
      role: 'employer',
      name: 'Lê Thu Hà (Phòng Nhân sự)',
      email: 'hr@achau.vn',
      phone: '0908889999',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-09-25',
      companyId: 'COMP-4',
      companyName: 'Công ty Cổ phần Logistics Á Châu',
      mst: '3702459812',
      location: 'Bình Dương / KCN VSIP'
    },
    {
      id: 'USR-EMP-99',
      role: 'employer',
      name: 'Hoàng Văn Phát (Môi giới tự do)',
      email: 'daiphat.hr@gmail.com',
      phone: '0944555666',
      password: 'ViecLam@2026',
      status: 'LOCKED',
      createdAt: '2026-11-08',
      companyId: 'COMP-3',
      companyName: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
      mst: 'Chưa cung cấp',
      location: 'TP. Hồ Chí Minh'
    },
    {
      id: 'USR-ADMIN-1',
      role: 'admin',
      rbacRoleId: 'ROLE-SUPER-ADMIN',
      name: 'Ban Kiểm Duyệt ViecLamViet',
      email: 'admin@vieclamviet.vn',
      phone: '0999888777',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-01-01',
      location: 'Toàn quốc'
    },
    {
      id: 'USR-ADMIN-2',
      role: 'admin',
      rbacRoleId: 'ROLE-MOD-JOBS',
      name: 'Nguyễn Thu Trang (Kiểm duyệt viên)',
      email: 'moderator@vieclamviet.vn',
      phone: '0988777666',
      password: 'ViecLam@2026',
      status: 'ACTIVE',
      createdAt: '2026-10-10',
      location: 'Hà Nội / KCN Bắc Thăng Long'
    }
  ].map(u => {
    const defaultRbac =
      u.rbacRoleId ||
      (u.role === 'admin' ? 'ROLE-SUPER-ADMIN' : u.role === 'employer' ? 'ROLE-EMPLOYER' : 'ROLE-CANDIDATE');
    const copy = {
      ...u,
      rbacRoleId: defaultRbac,
      passwordHash: hashUserPassword(u.id, u.password || 'ViecLam@2026')
    };
    delete copy.password;
    return copy;
  });

  return {
    categories,
    locations,
    perkTags,
    bannedKeywords,
    rolePermissions,
    users,
    currentUser: null,
    savedJobIds: [],
    guestCVProfile: {
      name: '',
      phone: '',
      title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
      location: 'Hà Nội / KCN Bắc Thăng Long',
      exp: '- Chăm chỉ, sức khỏe tốt, sẵn sàng tiếp thu công việc mới tại nhà máy.\n- Luôn đi làm đúng giờ, tuân thủ quy định an toàn lao động 5S.',
      skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Làm việc nhóm, An toàn lao động 5S',
      edu: 'Tốt nghiệp THPT / Trung cấp Nghề'
    },
    jobs: [
      {
        id: 'JOB-101',
        employerUserId: 'USR-EMP-1',
        title: 'Kỹ thuật viên Vận hành Dây chuyền SMT',
        company: 'Công ty TNHH Điện tử VinaTech',
        mst: '0108923456',
        verifiedMst: true,
        category: 'Kỹ thuật / Cơ khí',
        location: 'Hà Nội / KCN Bắc Thăng Long',
        salaryMin: 12,
        salaryMax: 16,
        shiftType: 'Ca xoay 2 ca (Sáng / Chiều)',
        shuttleRoute: 'Tuyến xe đưa đón miễn phí: Đông Anh – Cầu Thăng Long – Mê Linh – Sóc Sơn',
        rating: 4.9,
        reviewCount: 42,
        perks: ['Bao cơm 2 bữa', 'Đóng BHXH ngay', 'Có xe đưa đón', 'Thưởng chuyên cần 800k'],
        desc: 'Vận hành máy gắn linh kiện tự động SMT trong phòng sạch điều hòa. Được đào tạo bài bản khi nhận việc.',
        requirements: 'Tốt nghiệp THPT hoặc Trung cấp/Cao đẳng nghề. Sức khỏe tốt, đọc được thông số cơ bản trên màn hình máy.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'chip'
      },
      {
        id: 'JOB-102',
        employerUserId: 'USR-EMP-1',
        title: 'Công nhân Lắp ráp Linh kiện & Kiểm hàng QC',
        company: 'Công ty TNHH Điện tử VinaTech',
        mst: '0108923456',
        verifiedMst: true,
        category: 'Lao động phổ thông / KCN',
        location: 'Hà Nội / KCN Bắc Thăng Long',
        salaryMin: 9.5,
        salaryMax: 13.5,
        shiftType: 'Giờ hành chính hoặc Ca xoay',
        shuttleRoute: 'Có ký túc xá cách cổng nhà máy 300m & Xe buýt công ty',
        rating: 4.8,
        reviewCount: 68,
        perks: ['Không yêu cầu kinh nghiệm', 'Hỗ trợ nhà trọ 500k', 'Nhận việc ngay', 'Phỏng vấn ngoài giờ'],
        desc: 'Kiểm tra ngoại quan linh kiện điện tử, đóng gói thành phẩm theo tiêu chuẩn Nhật Bản.',
        requirements: 'Không yêu cầu kinh nghiệm, mắt tốt, chăm chỉ, có CCCD gốc đi làm ngay.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'gear'
      },
      {
        id: 'JOB-103',
        employerUserId: 'USR-EMP-2',
        title: 'Nhân viên Điều phối Kho vận & Xuất nhập hàng',
        company: 'Công ty Cổ phần Logistics Á Châu',
        mst: '3702459812',
        verifiedMst: true,
        category: 'Kho vận / Logistics',
        location: 'Bình Dương / KCN VSIP',
        salaryMin: 11,
        salaryMax: 15,
        shiftType: 'Giờ hành chính (08:00 - 17:00)',
        shuttleRoute: 'Hỗ trợ phụ cấp xăng xe 800.000đ/tháng',
        rating: 4.7,
        reviewCount: 31,
        perks: ['Phụ cấp xăng xe', 'Lương tháng 13', 'Bảo hiểm sức khỏe', 'Làm giờ hành chính'],
        desc: 'Quản lý phiếu xuất nhập kho, điều phối xe giao hàng tại KCN VSIP 1.',
        requirements: 'Biết sử dụng máy quét mã vạch hoặc Excel cơ bản, trung thực, nhanh nhẹn.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'truck'
      },
      {
        id: 'JOB-104',
        employerUserId: 'USR-EMP-1',
        title: 'Chuyên viên Hành chính Nhân sự & Chấm công (C&B)',
        company: 'Tập đoàn Sản xuất Xanh EcoPlast',
        mst: '0314589201',
        verifiedMst: true,
        category: 'Văn phòng / Hành chính',
        location: 'TP. Hồ Chí Minh',
        salaryMin: 12,
        salaryMax: 17,
        shiftType: 'Thứ 2 – Thứ 6 (Nghỉ T7, CN)',
        shuttleRoute: 'Văn phòng trung tâm Quận 7, có bãi giữ xe miễn phí',
        rating: 4.8,
        reviewCount: 24,
        perks: ['Làm T2 - T6', 'Thưởng quý', 'Du lịch hàng năm', 'Laptop công ty cấp'],
        desc: 'Tổng hợp bảng công, hỗ trợ thủ tục BHXH cho công nhân viên và đón tiếp ứng viên phỏng vấn.',
        requirements: 'Thành thạo Excel, nắm vững quy định BHXH và Luật Lao động, giao tiếp thân thiện.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'office'
      },
      {
        id: 'JOB-105',
        employerUserId: 'USR-EMP-1',
        title: 'Chuyên viên Hỗ trợ Kỹ thuật IT Helpdesk Nhà máy',
        company: 'Công ty TNHH Công nghệ bán dẫn Bắc Ninh',
        mst: '2300981122',
        verifiedMst: true,
        category: 'IT / Công nghệ',
        location: 'Bắc Ninh / KCN Yên Phong',
        salaryMin: 15,
        salaryMax: 21,
        shiftType: 'Giờ hành chính (Nghỉ 2 Thứ 7/tháng)',
        shuttleRoute: 'Có xe đưa đón từ Cầu Giấy / Gia Lâm (Hà Nội) – KCN Yên Phong',
        rating: 4.9,
        reviewCount: 39,
        perks: ['Có xe đưa đón', 'Thưởng dự án', 'Bao cơm 2 bữa', 'Đóng BHXH ngay'],
        desc: 'Quản trị hệ thống mạng nội bộ nhà máy, hỗ trợ máy tính và thiết bị mã vạch cho dây chuyền sản xuất.',
        requirements: 'Tốt nghiệp CĐ/ĐH chuyên ngành CNTT, Điện tử viễn thông. Có kinh nghiệm hỗ trợ IT nhà máy là lợi thế.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'code'
      },
      {
        id: 'JOB-106',
        employerUserId: 'USR-EMP-2',
        title: 'Tổ trưởng Cơ khí Bảo trì Máy công nghiệp',
        company: 'Công ty Cơ khí Chính xác Miền Trung',
        mst: '0401887321',
        verifiedMst: true,
        category: 'Kỹ thuật / Cơ khí',
        location: 'Đà Nẵng',
        salaryMin: 14,
        salaryMax: 19,
        shiftType: 'Giờ hành chính',
        shuttleRoute: 'KCN Hòa Khánh – Hỗ trợ nhà ở công vụ cho kỹ thuật viên ở xa',
        rating: 4.7,
        reviewCount: 19,
        perks: ['Phụ cấp độc hại', 'Đóng BHXH full lương', 'Thưởng sáng kiến kỹ thuật', 'Hỗ trợ nhà trọ 500k'],
        desc: 'Bảo dưỡng định kỳ hệ thống máy tiện CNC, máy ép nhựa tại nhà máy.',
        requirements: 'Tối thiểu 2 năm kinh nghiệm bảo trì cơ khí hoặc điện công nghiệp, đọc hiểu bản vẽ kỹ thuật.',
        status: 'APPROVED',
        riskFlag: null,
        iconType: 'gear'
      },
      {
        id: 'JOB-107',
        employerUserId: 'USR-EMP-1',
        title: 'Kỹ thuật viên Kiểm định Chất lượng QA/QC (Mới đăng)',
        company: 'Công ty TNHH Điện tử VinaTech',
        mst: '0108923456',
        verifiedMst: true,
        category: 'Lao động phổ thông / KCN',
        location: 'Hà Nội / KCN Bắc Thăng Long',
        salaryMin: 11,
        salaryMax: 14.5,
        shiftType: 'Ca xoay',
        shuttleRoute: 'Tuyến xe đưa đón Đông Anh – Sóc Sơn – Cầu Thăng Long',
        rating: 4.9,
        reviewCount: 42,
        perks: ['Phụ cấp ca đêm 30%', 'Bao cơm 2 bữa', 'Hỗ trợ nhà trọ 500k'],
        desc: 'Đo kiểm kích thước linh kiện bằng thước kẹp, ghi chép biểu mẫu chất lượng ca sản xuất.',
        requirements: 'Cẩn thận, biết sử dụng thước kẹp cơ bản (sẽ được hướng dẫn thêm).',
        status: 'PENDING',
        riskFlag: null,
        iconType: 'chip'
      },
      {
        id: 'JOB-108',
        employerUserId: 'USR-EMP-99',
        title: 'Tuyển gấp Nhân viên gấp phong bì tại nhà - Việc nhẹ lương cao',
        company: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
        mst: 'Chưa cung cấp',
        verifiedMst: false,
        category: 'Lao động phổ thông / KCN',
        location: 'TP. Hồ Chí Minh',
        salaryMin: 18,
        salaryMax: 25,
        shiftType: 'Tự do',
        shuttleRoute: 'Không có',
        rating: 1.5,
        reviewCount: 3,
        perks: ['Nộp phí đặt cọc nguyên liệu 350k', 'Tuyển cộng tác viên đa cấp'],
        desc: 'Nhận hàng về nhà làm, yêu cầu đóng phí đặt cọc đồng phục và thẻ thành viên 350.000đ trước khi nhận việc.',
        requirements: 'Đóng tiền cọc trước khi nhận hàng.',
        status: 'PENDING',
        riskFlag: 'Cảnh báo vi phạm 3 KHÔNG: Phát hiện từ khóa "đặt cọc", "việc nhẹ lương cao", "đa cấp" & Chưa có MST',
        iconType: 'alert'
      }
    ],
    interviews: [
      {
        id: 'INT-201',
        candidateUserId: 'USR-CAND-1',
        employerUserId: 'USR-EMP-1',
        jobId: 'JOB-101',
        jobTitle: 'Kỹ thuật viên Vận hành Dây chuyền SMT',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        date: '2026-11-14',
        slot: 'Ngoài giờ tan ca (18:00 - 20:00)',
        mode: 'Phỏng vấn trực tuyến (Online)',
        status: 'PENDING',
        employerNote: 'Đang chờ phòng Nhân sự VinaTech xác nhận khung giờ.',
        cvSnapshot: {
          name: 'Nguyễn Văn An',
          phone: '0987 654 321',
          title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
          exp: '2 năm làm công nhân vận hành dây chuyền lắp ráp linh kiện điện tử.',
          skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Đọc bản vẽ cơ bản, An toàn lao động 5S'
        }
      },
      {
        id: 'INT-202',
        candidateUserId: 'USR-CAND-2',
        employerUserId: 'USR-EMP-1',
        jobId: 'JOB-102',
        jobTitle: 'Công nhân Lắp ráp Linh kiện & Kiểm hàng QC',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateName: 'Trần Thị Mai Hương',
        candidatePhone: '0912 345 678',
        date: '2026-11-15',
        slot: 'Ca Sáng (08:30 - 11:00)',
        mode: 'Trực tiếp tại Công ty / Nhà máy',
        status: 'CONFIRMED',
        employerNote: 'Mời bạn đến Cổng B - Nhà máy VinaTech (KCN Bắc Thăng Long), gặp chị Lan HR.',
        cvSnapshot: {
          name: 'Trần Thị Mai Hương',
          phone: '0912 345 678',
          title: 'Nhân viên Kiểm hàng QC / Hành chính Kho',
          exp: '1.5 năm làm QC kiểm tra ngoại quan linh kiện nhựa và điện tử.',
          skills: 'Cẩn thận tỉ mỉ, Thị lực 10/10, Sẵn sàng làm ca'
        }
      },
      {
        id: 'INT-203',
        candidateUserId: 'USR-CAND-1',
        employerUserId: 'USR-EMP-1',
        jobId: 'JOB-104',
        jobTitle: 'Chuyên viên IT Helpdesk & Quản trị Thiết bị Nhà máy',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        date: '2026-11-16',
        slot: 'Ca Sáng (08:30 - 11:00)',
        mode: 'Trực tiếp tại Công ty / Nhà máy',
        status: 'CONFIRMED',
        employerNote: 'Phòng Nhân sự VinaTech đã duyệt lịch phỏng vấn trực tiếp tại tòa nhà Điều hành.',
        cvSnapshot: {
          name: 'Nguyễn Văn An',
          phone: '0987 654 321',
          title: 'Kỹ thuật viên Lắp ráp / Vận hành máy',
          exp: '2 năm làm công nhân vận hành dây chuyền lắp ráp linh kiện điện tử.',
          skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Đọc bản vẽ cơ bản, An toàn lao động 5S'
        }
      },
      {
        id: 'INT-204',
        candidateUserId: 'USR-CAND-3',
        employerUserId: 'USR-EMP-1',
        jobId: 'JOB-104',
        jobTitle: 'Chuyên viên IT Helpdesk & Quản trị Thiết bị Nhà máy',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateName: 'Phạm Hoàng Sơn',
        candidatePhone: '0977 112 233',
        date: '2026-11-17',
        slot: 'Ca Chiều (14:00 - 16:30)',
        mode: 'Phỏng vấn trực tuyến (Online)',
        status: 'PENDING',
        employerNote: 'Đang chờ phòng Nhân sự xếp lịch phỏng vấn kỹ thuật.',
        cvSnapshot: {
          name: 'Phạm Hoàng Sơn',
          phone: '0977 112 233',
          title: 'Chuyên viên IT Helpdesk / Kỹ thuật viên nhà máy',
          exp: '2 năm quản trị mạng LAN, máy in mã vạch và thiết bị đầu cuối tại nhà máy sản xuất.',
          skills: 'Quản trị mạng, Phần cứng máy tính, Hỗ trợ người dùng'
        }
      }
    ],
    companies: [
      {
        id: 'COMP-1',
        name: 'Công ty TNHH Điện tử VinaTech',
        mst: '0108923456',
        license: 'GPKD số 0108923456 - Sở KH&ĐT Hà Nội · Lô A2 KCN Bắc Thăng Long',
        status: 'VERIFIED'
      },
      {
        id: 'COMP-2',
        name: 'Công ty TNHH Cơ khí Chính xác Hòa Phát Mới',
        mst: '3709988112',
        license: 'GPKD số 3709988112 - Sở KH&ĐT Bình Dương · Đường số 6 KCN VSIP',
        status: 'PENDING'
      },
      {
        id: 'COMP-3',
        name: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
        mst: 'Không tra cứu được trên hệ thống Thuế',
        license: 'Chưa tải lên Giấy phép kinh doanh hợp lệ',
        status: 'PENDING'
      },
      {
        id: 'COMP-4',
        name: 'Công ty Cổ phần Logistics Á Châu',
        mst: '3702459812',
        license: 'GPKD số 3702459812 - Sở KH&ĐT Bình Dương · KCN VSIP 1',
        status: 'VERIFIED'
      }
    ],
    reports: [
      {
        id: 'REP-1',
        time: '10 phút trước',
        reporter: 'Lê Hoàng Nam (SĐT: 0978***112)',
        targetCompany: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
        reason: 'Yêu cầu đóng phí đặt cọc / tiền đồng phục',
        detail: 'Nhắn tin qua điện thoại yêu cầu chuyển khoản trước 350.000đ phí giữ chỗ và làm thẻ nhân viên.',
        status: 'OPEN'
      }
    ],
    notifications: [
      {
        id: 'NOTIF-1',
        targetRole: 'candidate',
        targetUserId: 'USR-CAND-1',
        actionType: 'chat',
        jobId: 'JOB-101',
        title: 'Nhân sự VinaTech vừa phản hồi tin nhắn của bạn',
        desc: 'Trần Minh Quân (HR): "Có nhé An ơi! Xe công ty đón lúc 07:10 sáng ngay điểm dừng xe buýt chân cầu Thăng Long."',
        time: '10 phút trước',
        unread: true
      },
      {
        id: 'NOTIF-2',
        targetRole: 'candidate',
        targetUserId: 'USR-CAND-1',
        actionType: 'schedule',
        jobId: 'JOB-101',
        title: 'Đã gửi đăng ký lịch phỏng vấn (Chờ duyệt)',
        desc: 'Lịch hẹn Ngoài giờ tan ca (18:00 - 20:00) ngày 14/11 tại Công ty TNHH Điện tử VinaTech đang chờ HR xác nhận.',
        time: '25 phút trước',
        unread: false
      },
      {
        id: 'NOTIF-3',
        targetRole: 'candidate',
        targetUserId: 'USR-CAND-2',
        actionType: 'schedule',
        jobId: 'JOB-102',
        title: 'Lịch phỏng vấn của bạn đã được xác nhận',
        desc: 'Công ty TNHH Điện tử VinaTech đã duyệt lịch hẹn Ca Sáng (08:30 - 11:00) ngày 15/11. Mời bạn đến Cổng B gặp chị Lan HR.',
        time: '15 phút trước',
        unread: true
      },
      {
        id: 'NOTIF-4',
        targetRole: 'employer',
        title: 'Ứng viên mới đặt lịch phỏng vấn',
        desc: 'Nguyễn Văn An vừa gửi hồ sơ CV 1-Chạm và đăng ký lịch hẹn vị trí Kỹ thuật viên SMT.',
        time: '5 phút trước',
        unread: true
      },
      {
        id: 'NOTIF-5',
        targetRole: 'admin',
        title: 'Cảnh báo tin đăng nghi vấn vi phạm 3 KHÔNG',
        desc: 'Hệ thống phát hiện 1 tin tuyển dụng có từ khóa "đặt cọc", "việc nhẹ lương cao" cần kiểm duyệt.',
        time: 'Vừa xong',
        unread: true
      }
    ],
    messages: [
      {
        id: 'MSG-1',
        jobId: 'JOB-101',
        jobTitle: 'Kỹ thuật viên Vận hành Dây chuyền SMT',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateUserId: 'USR-CAND-1',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        senderRole: 'employer',
        senderName: 'Trần Minh Quân (HR VinaTech)',
        text: 'Chào bạn An, phòng Nhân sự VinaTech đã nhận được hồ sơ CV 1-Chạm của bạn. Bạn có câu hỏi nào về chế độ lương hoặc tuyến xe đưa đón không?',
        time: '09:15',
        readByCandidate: true
      },
      {
        id: 'MSG-2',
        jobId: 'JOB-101',
        jobTitle: 'Kỹ thuật viên Vận hành Dây chuyền SMT',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateUserId: 'USR-CAND-1',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        senderRole: 'candidate',
        senderName: 'Nguyễn Văn An',
        text: 'Dạ chào anh Quân, cho em hỏi tuyến xe đưa đón buổi sáng có điểm dừng ở chân cầu Thăng Long không ạ?',
        time: '09:18',
        readByCandidate: true
      },
      {
        id: 'MSG-3',
        jobId: 'JOB-101',
        jobTitle: 'Kỹ thuật viên Vận hành Dây chuyền SMT',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateUserId: 'USR-CAND-1',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        senderRole: 'employer',
        senderName: 'Trần Minh Quân (HR VinaTech)',
        text: 'Có nhé An ơi! Xe công ty đón lúc 07:10 sáng ngay điểm dừng xe buýt chân cầu Thăng Long.',
        time: '09:20',
        readByCandidate: false
      },
      {
        id: 'MSG-4',
        jobId: 'JOB-102',
        jobTitle: 'Công nhân Lắp ráp Linh kiện & Kiểm hàng QC',
        company: 'Công ty TNHH Điện tử VinaTech',
        candidateUserId: 'USR-CAND-2',
        candidateName: 'Trần Thị Mai Hương',
        candidatePhone: '0912 345 678',
        senderRole: 'candidate',
        senderName: 'Trần Thị Mai Hương',
        text: 'Chào phòng Nhân sự ạ, em đã nhận được lịch hẹn phỏng vấn sáng ngày 15/11. Em đến cổng B gặp chị Lan đúng không ạ?',
        time: '10:05',
        readByCandidate: true
      },
      {
        id: 'MSG-5',
        jobId: 'JOB-104',
        jobTitle: 'Chuyên viên Hành chính Nhân sự & Chấm công (C&B)',
        company: 'Tập đoàn Sản xuất Xanh EcoPlast',
        candidateUserId: 'USR-CAND-1',
        candidateName: 'Nguyễn Văn An',
        candidatePhone: '0987 654 321',
        senderRole: 'employer',
        senderName: 'Phòng Nhân sự EcoPlast',
        text: 'Chào An, lịch phỏng vấn sáng 16/11 của bạn đã được xác nhận. Khi đến bạn mang theo CCCD gốc nhé!',
        time: 'Hôm qua',
        readByCandidate: true
      }
    ],
    companyReviews: [
      {
        id: 'REV-1',
        company: 'Công ty TNHH Điện tử VinaTech',
        author: 'Đỗ Văn Hùng (Kỹ thuật viên SMT)',
        rating: 5,
        comment: 'Lương trả đúng ngày mùng 10 hàng tháng, nhà ăn sạch sẽ, phòng làm việc mát mẻ và không thu bất kỳ khoản phí nào khi vào làm.',
        date: '05/11/2026'
      },
      {
        id: 'REV-2',
        company: 'Công ty Cổ phần Logistics Á Châu',
        author: 'Nguyễn Thị Hạnh (Nhân viên Kho)',
        rating: 5,
        comment: 'Quản lý kho hỗ trợ nhiệt tình, đóng BHXH đầy đủ ngay sau thử việc.',
        date: '01/11/2026'
      },
      {
        id: 'REV-3',
        company: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
        author: 'Lê Hoàng Nam (Ứng viên cảnh báo)',
        rating: 1,
        comment: 'Yêu cầu đóng tiền cọc đồng phục 350k trước khi nhận việc, mọi người cẩn thận tránh xa nhé!',
        date: '10/11/2026'
      }
    ]
  };
}

let appState = loadAppState();

function loadAppState() {
  const seed = getInitialSeedState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const savedSessionUserId = localStorage.getItem(SESSION_USER_KEY) || '';
    if (raw) {
      const parsed = JSON.parse(raw);
      const loadedUsers = (parsed.users || seed.users).map(u => {
        const copy = { ...u };
        if (!copy.rbacRoleId) {
          copy.rbacRoleId =
            copy.role === 'admin' ? 'ROLE-SUPER-ADMIN' : copy.role === 'employer' ? 'ROLE-EMPLOYER' : 'ROLE-CANDIDATE';
        }
        if (!copy.passwordHash) {
          const legacyPw = !copy.password || copy.password === '123456' ? 'ViecLam@2026' : copy.password;
          copy.passwordHash = hashUserPassword(copy.id, legacyPw);
        }
        delete copy.password;
        return copy;
      });

      let resolvedUser = null;
      const targetUserId = savedSessionUserId || (parsed.currentUser && parsed.currentUser.id) || '';
      if (targetUserId) {
        const matchUser = loadedUsers.find(u => u.id === targetUserId);
        if (matchUser && matchUser.status !== 'LOCKED') {
          resolvedUser = matchUser;
        }
      }

      return {
        ...seed,
        ...parsed,
        categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : seed.categories,
        locations: Array.isArray(parsed.locations) && parsed.locations.length ? parsed.locations : seed.locations,
        perkTags: Array.isArray(parsed.perkTags) && parsed.perkTags.length ? parsed.perkTags : seed.perkTags,
        bannedKeywords: Array.isArray(parsed.bannedKeywords) && parsed.bannedKeywords.length ? parsed.bannedKeywords : seed.bannedKeywords,
        rolePermissions: Array.isArray(parsed.rolePermissions) && parsed.rolePermissions.length ? parsed.rolePermissions : seed.rolePermissions,
        users: loadedUsers,
        currentUser: resolvedUser,
        jobs: parsed.jobs || seed.jobs,
        interviews: parsed.interviews || seed.interviews,
        companies: parsed.companies || seed.companies,
        reports: parsed.reports || seed.reports,
        notifications: parsed.notifications || seed.notifications,
        messages: parsed.messages || seed.messages,
        companyReviews: parsed.companyReviews || seed.companyReviews,
        savedJobIds: parsed.savedJobIds || seed.savedJobIds
      };
    }
  } catch (e) {
    console.warn('Không thể đọc localStorage:', e);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch (e) {}
  return seed;
}

function getMongoCollectionsPayload() {
  const sanitizedUsers = (appState.users || []).map(u => {
    const copy = { ...u };
    if (typeof copy.password === 'string' && copy.password.length > 0) {
      copy.passwordHash = hashUserPassword(copy.id, copy.password);
    }
    delete copy.password;
    return copy;
  });

  return {
    categories: appState.categories || [],
    locations: appState.locations || [],
    perkTags: appState.perkTags || [],
    bannedKeywords: appState.bannedKeywords || [],
    rolePermissions: appState.rolePermissions || getDefaultRolePermissionsSeed(),
    users: sanitizedUsers,
    jobs: appState.jobs || [],
    interviews: appState.interviews || [],
    companies: appState.companies || [],
    reports: appState.reports || [],
    notifications: appState.notifications || [],
    messages: appState.messages || [],
    companyReviews: appState.companyReviews || []
  };
}

function pushStateToMongoDB() {
  hasPendingLocalMutation = true;

  const runQueuedSync = () => {
    const payload = getMongoCollectionsPayload();
    const bodyStr = JSON.stringify({ data: payload });
    return fetch(`${MONGO_API_BASE}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
      keepalive: bodyStr.length < 60000
    })
      .then(res => res.json())
      .then(json => {
        if (json && json.ok) {
          window.mongoConnectionStatus = {
            connected: true,
            dbName: json.dbName || 'vieclamviet_db',
            mongoUri: json.mongoUri || 'mongodb://localhost:27017/vieclamviet_db',
            collectionCount: 13,
            counts: json.counts || {},
            lastSyncAt: new Date().toLocaleTimeString('vi-VN')
          };
          if (typeof window.onMongoStatusChanged === 'function') {
            window.onMongoStatusChanged(window.mongoConnectionStatus);
          }
        }
        return json;
      })
      .catch(() => {
        window.mongoConnectionStatus.connected = false;
        if (typeof window.onMongoStatusChanged === 'function') {
          window.onMongoStatusChanged(window.mongoConnectionStatus);
        }
        return null;
      });
  };

  mongoSyncChainPromise = mongoSyncChainPromise.then(runQueuedSync, runQueuedSync);
  window.lastMongoSyncPromise = mongoSyncChainPromise;
  return mongoSyncChainPromise;
}

function saveAppState(options = {}) {
  try {
    if (appState.currentUser) {
      const uIdx = (appState.users || []).findIndex(u => u.id === appState.currentUser.id);
      if (uIdx !== -1) {
        appState.users[uIdx] = { ...appState.users[uIdx], ...appState.currentUser };
      }
      localStorage.setItem(SESSION_USER_KEY, appState.currentUser.id);
    } else {
      localStorage.removeItem(SESSION_USER_KEY);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    console.warn('Không thể lưu localStorage:', e);
  }

  if (!options.skipMongoSync) {
    pushStateToMongoDB();
  }
}

function registerMongoHydrationCallback(fn) {
  if (typeof fn === 'function') {
    window.mongoHydrationListeners.push(fn);
  }
}

async function syncFromMongoDB(manualNotify = false) {
  try {
    const res = await fetch(`${MONGO_API_BASE}/bootstrap`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json || !json.ok || !json.data) throw new Error('Dữ liệu MongoDB trả về không hợp lệ');

    window.mongoConnectionStatus = {
      connected: true,
      dbName: json.dbName || 'vieclamviet_db',
      mongoUri: json.mongoUri || 'mongodb://localhost:27017/vieclamviet_db',
      collectionCount: json.collectionCount || 13,
      counts: json.counts || {},
      lastSyncAt: new Date().toLocaleTimeString('vi-VN')
    };

    if (!hasPendingLocalMutation || manualNotify) {
      const dbData = json.data;
      const collectionKeys = [
        'categories',
        'locations',
        'perkTags',
        'bannedKeywords',
        'rolePermissions',
        'users',
        'jobs',
        'interviews',
        'companies',
        'reports',
        'notifications',
        'messages',
        'companyReviews'
      ];
      collectionKeys.forEach(k => {
        if (Array.isArray(dbData[k])) {
          appState[k] = dbData[k];
        }
      });

      const savedSessionUserId = localStorage.getItem(SESSION_USER_KEY) || (appState.currentUser && appState.currentUser.id) || '';
      if (savedSessionUserId) {
        const freshUser = (appState.users || []).find(u => u.id === savedSessionUserId);
        appState.currentUser = freshUser && freshUser.status !== 'LOCKED' ? freshUser : null;
      } else {
        appState.currentUser = null;
      }

      saveAppState({ skipMongoSync: true });
      populateDynamicCatalogsInDOM();

      if (typeof window.onMongoDataHydrated === 'function') {
        window.onMongoDataHydrated(appState);
      }
      (window.mongoHydrationListeners || []).forEach(fn => {
        try {
          fn(appState);
        } catch (err) {}
      });
    }

    if (typeof window.onMongoStatusChanged === 'function') {
      window.onMongoStatusChanged(window.mongoConnectionStatus);
    }

    if (manualNotify) {
      showToast(`Đã đồng bộ dữ liệu trực tiếp từ MongoDB (${window.mongoConnectionStatus.dbName}).`, 'success');
    }
    return true;
  } catch (err) {
    window.mongoConnectionStatus.connected = false;
    if (typeof window.onMongoStatusChanged === 'function') {
      window.onMongoStatusChanged(window.mongoConnectionStatus);
    }
    if (manualNotify) {
      showToast('Không kết nối được máy chủ MongoDB API (http://localhost:3000). Đang dùng bộ nhớ dự phòng.', 'warning');
    }
    return false;
  }
}

async function resetAllDemoData(skipConfirm = false) {
  if (
    !appState.currentUser ||
    appState.currentUser.role !== 'admin' ||
    !hasAdminPermission('perm_database', appState.currentUser)
  ) {
    showToast(
      'Chỉ Quản trị viên được cấp quyền "Quản trị Database MongoDB" mới được phép khôi phục dữ liệu gốc.',
      'warning'
    );
    return;
  }

  if (!skipConfirm && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    const ok = window.confirm(
      'Bạn có chắc chắn muốn khôi phục toàn bộ 13 Collections trên MongoDB (vieclamviet_db) về dữ liệu mẫu ban đầu không?'
    );
    if (!ok) return;
  }
  const activeUserId = appState.currentUser ? appState.currentUser.id : '';
  try {
    const res = await fetch(`${MONGO_API_BASE}/reset-seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorUserId: activeUserId })
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.ok && json.data) {
        const seed = getInitialSeedState();
        appState = { ...seed, ...json.data };
        if (activeUserId) {
          const restored = (appState.users || []).find(u => u.id === activeUserId && u.status !== 'LOCKED');
          appState.currentUser = restored || null;
        }
        saveAppState({ skipMongoSync: true });
        showToast('Đã khôi phục toàn bộ 13 Collections gốc trên MongoDB (vieclamviet_db).', 'success');
        setTimeout(() => window.location.reload(), 450);
        return;
      }
    }
  } catch (e) {}

  appState = getInitialSeedState();
  if (activeUserId) {
    const restored = (appState.users || []).find(u => u.id === activeUserId && u.status !== 'LOCKED');
    appState.currentUser = restored || null;
  }
  saveAppState();
  showToast('Đã khôi phục toàn bộ dữ liệu mẫu ViecLamViet.', 'success');
  setTimeout(() => window.location.reload(), 450);
}

/* ==========================================================================
   DANH MỤC ĐỘNG TỪ MONGODB (NGÀNH NGHỀ, KHU VỰC KCN, PHÚC LỢI, TỪ KHÓA 3 KHÔNG)
   ========================================================================== */

function getActiveCategories() {
  return (appState.categories || [])
    .filter(c => c.active !== false && c.approvalStatus !== 'PENDING' && c.approvalStatus !== 'REJECTED')
    .sort((a, b) => (a.order || 99) - (b.order || 99));
}

function getActiveLocations() {
  return (appState.locations || []).filter(
    l => l.active !== false && l.approvalStatus !== 'PENDING' && l.approvalStatus !== 'REJECTED'
  );
}

function getCatalogItemStatus(type, rawName) {
  const cleanName = String(rawName || '').trim().toLowerCase();
  if (!cleanName) {
    return { exists: false, item: null, isPending: false, isRejected: false, isActive: false };
  }
  const list = type === 'category' ? appState.categories || [] : appState.locations || [];
  const found = list.find(it => String(it.name || '').trim().toLowerCase() === cleanName) || null;
  if (!found) {
    return { exists: false, item: null, isPending: false, isRejected: false, isActive: false };
  }
  const isPending = found.approvalStatus === 'PENDING';
  const isRejected = found.approvalStatus === 'REJECTED';
  const isActive = found.active !== false && !isPending && !isRejected;
  return { exists: true, item: found, isPending, isRejected, isActive };
}

function isPendingCatalogItem(type, rawName) {
  return getCatalogItemStatus(type, rawName).isPending;
}

function canEmployerSeePendingCatalogItem(item, userObj = appState.currentUser) {
  if (!item || item.approvalStatus !== 'PENDING') return false;
  if (!userObj || userObj.role !== 'employer') return false;
  if (item.proposedByUserId && item.proposedByUserId === userObj.id) return true;
  if (
    userObj.companyName &&
    item.proposedByCompany &&
    String(item.proposedByCompany).trim().toLowerCase() === String(userObj.companyName).trim().toLowerCase()
  ) {
    return true;
  }
  if (Array.isArray(item.sharedWithUserIds) && item.sharedWithUserIds.includes(userObj.id)) {
    return true;
  }
  return false;
}

function proposeCatalogItem(payload = {}) {
  const type = payload.type === 'category' ? 'category' : 'location';
  const labelTitle = type === 'category' ? 'Tên ngành nghề đề xuất' : 'Tên Khu vực / Khu công nghiệp đề xuất';
  const cleanName = String(payload.name || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanName || cleanName.length < 3) {
    return {
      ok: false,
      message: `Vui lòng nhập ${labelTitle} tối thiểu 3 ký tự rõ ràng.`
    };
  }
  if (cleanName.length > 90) {
    return {
      ok: false,
      message: `${labelTitle} quá dài (tối đa 90 ký tự).`
    };
  }

  const scanCheck = scanTextAgainstBannedKeywords(
    `${cleanName} ${payload.description || ''} ${payload.industrialZone || ''}`
  );
  if (scanCheck.flagged) {
    return {
      ok: false,
      message: `${labelTitle} chứa từ ngữ vi phạm quy chuẩn 3 KHÔNG (${scanCheck.matchedKeywords.join(', ')}).`
    };
  }

  const proposedByUserId = payload.proposedByUserId || appState.currentUser?.id || null;
  const proposedByCompany =
    payload.proposedByCompany ||
    appState.currentUser?.companyName ||
    appState.currentUser?.name ||
    'Doanh nghiệp tuyển dụng';
  const todayStr = new Date().toISOString().split('T')[0];

  if (type === 'category') {
    if (!Array.isArray(appState.categories)) appState.categories = [];
    const existing = appState.categories.find(
      c => String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (existing) {
      if (existing.active !== false && existing.approvalStatus !== 'PENDING' && existing.approvalStatus !== 'REJECTED') {
        return {
          ok: true,
          alreadyActive: true,
          item: existing,
          message: `Ngành nghề "${existing.name}" đã có sẵn trên hệ thống — đã tự động chọn cho bạn!`
        };
      }
      if (existing.approvalStatus === 'PENDING') {
        if (proposedByUserId) {
          if (!Array.isArray(existing.sharedWithUserIds)) existing.sharedWithUserIds = [];
          if (!existing.sharedWithUserIds.includes(proposedByUserId)) {
            existing.sharedWithUserIds.push(proposedByUserId);
          }
        }
        saveAppState();
        return {
          ok: true,
          alreadyPending: true,
          item: existing,
          message: `Ngành nghề "${existing.name}" đang chờ Admin duyệt — đã gắn vào biểu mẫu của bạn!`
        };
      }
      // Trường hợp từng bị từ chối hoặc tạm ẩn -> gửi lại đề xuất mới chờ duyệt
      existing.icon = String(payload.icon || existing.icon || '🏭').trim();
      existing.description =
        String(payload.description || '').trim() ||
        existing.description ||
        `Đề xuất bổ sung từ ${proposedByCompany}`;
      existing.active = false;
      existing.approvalStatus = 'PENDING';
      existing.proposedByUserId = proposedByUserId;
      existing.proposedByCompany = proposedByCompany;
      existing.proposedAt = todayStr;
      pushNotification(
        'admin',
        `Đề xuất Ngành nghề mới chờ duyệt: "${existing.name}"`,
        `${proposedByCompany} đề nghị bổ sung ngành nghề "${existing.name}" vào danh mục hệ thống.`
      );
      saveAppState();
      return {
        ok: true,
        item: existing,
        message: `Đã gửi đề xuất ngành nghề "${existing.name}" chờ Admin duyệt!`
      };
    }

    const newCat = {
      id: 'CAT-P' + Math.floor(100 + Math.random() * 900),
      name: cleanName,
      icon: String(payload.icon || '🏭').trim() || '🏭',
      description:
        String(payload.description || '').trim() ||
        `Nhóm ngành nghề đề xuất bởi ${proposedByCompany}`,
      order: appState.categories.length + 1,
      active: false,
      approvalStatus: 'PENDING',
      proposedByUserId,
      proposedByCompany,
      proposedAt: todayStr
    };
    appState.categories.push(newCat);
    pushNotification(
      'admin',
      `Đề xuất Ngành nghề mới chờ duyệt: "${newCat.name}"`,
      `${proposedByCompany} vừa gửi đề xuất thêm ngành nghề "${newCat.name}".`
    );
    saveAppState();
    return {
      ok: true,
      item: newCat,
      message: `Đã lưu đề xuất ngành "${newCat.name}" (Chờ Admin duyệt) và chọn sẵn cho tin đăng!`
    };
  }

  // type === 'location'
  if (!Array.isArray(appState.locations)) appState.locations = [];
  const existingLoc = appState.locations.find(
    l => String(l.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (existingLoc) {
    if (
      existingLoc.active !== false &&
      existingLoc.approvalStatus !== 'PENDING' &&
      existingLoc.approvalStatus !== 'REJECTED'
    ) {
      return {
        ok: true,
        alreadyActive: true,
        item: existingLoc,
        message: `Khu vực "${existingLoc.name}" đã có sẵn trên hệ thống — đã tự động chọn cho bạn!`
      };
    }
    if (existingLoc.approvalStatus === 'PENDING') {
      if (proposedByUserId) {
        if (!Array.isArray(existingLoc.sharedWithUserIds)) existingLoc.sharedWithUserIds = [];
        if (!existingLoc.sharedWithUserIds.includes(proposedByUserId)) {
          existingLoc.sharedWithUserIds.push(proposedByUserId);
        }
      }
      saveAppState();
      return {
        ok: true,
        alreadyPending: true,
        item: existingLoc,
        message: `Khu vực "${existingLoc.name}" đang chờ Admin duyệt — đã gắn vào biểu mẫu của bạn!`
      };
    }
    existingLoc.region = String(payload.region || existingLoc.region || 'Miền Bắc').trim();
    existingLoc.industrialZone =
      String(payload.industrialZone || '').trim() || existingLoc.industrialZone || cleanName;
    existingLoc.active = false;
    existingLoc.approvalStatus = 'PENDING';
    existingLoc.proposedByUserId = proposedByUserId;
    existingLoc.proposedByCompany = proposedByCompany;
    existingLoc.proposedAt = todayStr;
    pushNotification(
      'admin',
      `Đề xuất Khu công nghiệp mới chờ duyệt: "${existingLoc.name}"`,
      `${proposedByCompany} đề nghị bổ sung khu vực/KCN "${existingLoc.name}" vào danh mục hệ thống.`
    );
    saveAppState();
    return {
      ok: true,
      item: existingLoc,
      message: `Đã gửi đề xuất KCN "${existingLoc.name}" chờ Admin duyệt!`
    };
  }

  const newLoc = {
    id: 'LOC-P' + Math.floor(100 + Math.random() * 900),
    name: cleanName,
    region: String(payload.region || 'Miền Bắc').trim() || 'Miền Bắc',
    industrialZone: String(payload.industrialZone || '').trim() || cleanName,
    active: false,
    approvalStatus: 'PENDING',
    proposedByUserId,
    proposedByCompany,
    proposedAt: todayStr
  };
  appState.locations.push(newLoc);
  pushNotification(
    'admin',
    `Đề xuất Khu công nghiệp mới chờ duyệt: "${newLoc.name}"`,
    `${proposedByCompany} vừa gửi đề xuất thêm khu vực/KCN "${newLoc.name}".`
  );
  saveAppState();
  return {
    ok: true,
    item: newLoc,
    message: `Đã lưu đề xuất KCN "${newLoc.name}" (Chờ Admin duyệt) và chọn sẵn cho bạn!`
  };
}

function getActivePerkTags() {
  return (appState.perkTags || []).filter(p => p.active !== false);
}

function getActiveBannedKeywords() {
  return (appState.bannedKeywords || []).filter(k => k.active !== false && k.keyword);
}

function scanTextAgainstBannedKeywords(rawText, mstValue = '') {
  const normalized = String(rawText || '').toLowerCase();
  const activeKws = getActiveBannedKeywords();
  const matched = [];

  activeKws.forEach(item => {
    const kw = String(item.keyword || '').trim().toLowerCase();
    if (kw && normalized.includes(kw)) {
      matched.push(item.keyword);
    }
  });

  const cleanMst = String(mstValue || '').trim();
  const missingMst = cleanMst && !/^\d{10}(-?\d{3})?$/.test(cleanMst);

  if (matched.length === 0 && !missingMst) {
    return { flagged: false, matchedKeywords: [], riskFlag: null };
  }

  const parts = [];
  if (matched.length > 0) {
    parts.push(`Phát hiện từ khóa cấm "${matched.join('", "')}"`);
  }
  if (missingMst) {
    parts.push('Mã số thuế chưa hợp lệ');
  }
  return {
    flagged: true,
    matchedKeywords: matched,
    riskFlag: `Cảnh báo vi phạm 3 KHÔNG: ${parts.join(' & ')}`
  };
}

function populateDynamicCatalogsInDOM() {
  const activeLocs = getActiveLocations();
  const activeCats = getActiveCategories();
  const pendingLocsForEmployer = (appState.locations || []).filter(loc =>
    canEmployerSeePendingCatalogItem(loc, appState.currentUser)
  );
  const allPendingLocs = (appState.locations || []).filter(loc => loc.approvalStatus === 'PENDING');
  const pendingCatsForEmployer = (appState.categories || []).filter(cat =>
    canEmployerSeePendingCatalogItem(cat, appState.currentUser)
  );
  const allPendingCats = (appState.categories || []).filter(cat => cat.approvalStatus === 'PENDING');

  // 1. Cập nhật tất cả thẻ <select> Khu vực / KCN trên toàn hệ thống
  const locationSelectIds = [
    { id: 'search-location', includeAll: true, allLabel: 'Tất cả khu vực & KCN', mode: 'public' },
    { id: 'cv-location', includeAll: false, mode: 'public' },
    { id: 'acct-edit-location', includeAll: false, mode: 'public' },
    { id: 'reg-cand-location', includeAll: false, mode: 'public' },
    { id: 'reg-emp-location', includeAll: false, mode: 'public' },
    { id: 'emp-job-location', includeAll: false, mode: 'employer' },
    { id: 'emp-acct-location', includeAll: false, mode: 'employer' },
    { id: 'adm-user-location', includeAll: false, includeNationwide: true, mode: 'admin' }
  ];

  locationSelectIds.forEach(cfg => {
    const sel = document.getElementById(cfg.id);
    if (!sel || activeLocs.length === 0) return;
    const prevVal = sel.value;
    const opts = [];
    const includedValues = new Set();

    if (cfg.includeAll) {
      opts.push(`<option value="ALL">${escapeHtml(cfg.allLabel)}</option>`);
      includedValues.add('ALL');
    }
    activeLocs.forEach(loc => {
      opts.push(`<option value="${escapeHtml(loc.name)}">${escapeHtml(loc.name)}</option>`);
      includedValues.add(loc.name);
    });
    if (cfg.mode === 'employer') {
      pendingLocsForEmployer.forEach(loc => {
        if (!includedValues.has(loc.name)) {
          opts.push(
            `<option value="${escapeHtml(loc.name)}">⏳ ${escapeHtml(loc.name)} (Chờ Admin duyệt)</option>`
          );
          includedValues.add(loc.name);
        }
      });
    } else if (cfg.mode === 'admin') {
      allPendingLocs.forEach(loc => {
        if (!includedValues.has(loc.name)) {
          opts.push(
            `<option value="${escapeHtml(loc.name)}">⏳ ${escapeHtml(loc.name)} (Đề xuất chờ duyệt)</option>`
          );
          includedValues.add(loc.name);
        }
      });
    }
    if (cfg.includeNationwide) {
      opts.push(`<option value="Toàn quốc">Toàn quốc</option>`);
      includedValues.add('Toàn quốc');
    }
    // Chỉ giữ lại giá trị cũ chưa nằm trong danh mục cho Employer/Admin (tránh lộ KCN đang chờ duyệt trên bộ lọc công khai)
    if (
      (cfg.mode === 'employer' || cfg.mode === 'admin') &&
      prevVal &&
      !includedValues.has(prevVal)
    ) {
      const st = getCatalogItemStatus('location', prevVal);
      const labelSuffix = st.isPending ? ' (Chờ Admin duyệt)' : st.isRejected ? ' (Đã từ chối)' : '';
      opts.push(
        `<option value="${escapeHtml(prevVal)}">${st.isPending ? '⏳ ' : ''}${escapeHtml(prevVal)}${labelSuffix}</option>`
      );
      includedValues.add(prevVal);
    }
    sel.innerHTML = opts.join('');
    if (prevVal && [...sel.options].some(o => o.value === prevVal)) {
      sel.value = prevVal;
    }
  });

  // 2. Cập nhật các thẻ <select> Ngành nghề / Nghề nghiệp
  const categorySelectIds = [
    { id: 'emp-job-category', includeAll: false, mode: 'employer' },
    { id: 'adm-job-cat-filter', includeAll: true, allLabel: 'Tất cả ngành nghề', mode: 'admin' }
  ];

  categorySelectIds.forEach(cfg => {
    const sel = document.getElementById(cfg.id);
    if (!sel || activeCats.length === 0) return;
    const prevVal = sel.value;
    const opts = [];
    const includedValues = new Set();

    if (cfg.includeAll) {
      opts.push(`<option value="ALL">${escapeHtml(cfg.allLabel)}</option>`);
      includedValues.add('ALL');
    }
    activeCats.forEach(cat => {
      opts.push(`<option value="${escapeHtml(cat.name)}">${escapeHtml(cat.name)}</option>`);
      includedValues.add(cat.name);
    });
    if (cfg.mode === 'employer') {
      pendingCatsForEmployer.forEach(cat => {
        if (!includedValues.has(cat.name)) {
          opts.push(
            `<option value="${escapeHtml(cat.name)}">⏳ ${escapeHtml(cat.name)} (Chờ Admin duyệt)</option>`
          );
          includedValues.add(cat.name);
        }
      });
    } else if (cfg.mode === 'admin') {
      allPendingCats.forEach(cat => {
        if (!includedValues.has(cat.name)) {
          opts.push(
            `<option value="${escapeHtml(cat.name)}">⏳ ${escapeHtml(cat.name)} (Đề xuất chờ duyệt)</option>`
          );
          includedValues.add(cat.name);
        }
      });
    }
    if (prevVal && !includedValues.has(prevVal)) {
      const st = getCatalogItemStatus('category', prevVal);
      const labelSuffix = st.isPending ? ' (Chờ Admin duyệt)' : st.isRejected ? ' (Đã từ chối)' : '';
      opts.push(
        `<option value="${escapeHtml(prevVal)}">${st.isPending ? '⏳ ' : ''}${escapeHtml(prevVal)}${labelSuffix}</option>`
      );
      includedValues.add(prevVal);
    }
    sel.innerHTML = opts.join('');
    if (prevVal && [...sel.options].some(o => o.value === prevVal)) {
      sel.value = prevVal;
    }
  });
}

function pushNotification(targetRole, title, desc, extra = {}) {
  if (!appState.notifications) appState.notifications = [];
  appState.notifications.unshift({
    id: 'NOTIF-' + Math.floor(1000 + Math.random() * 9000),
    targetRole,
    targetUserId: extra.targetUserId || null,
    actionType: extra.actionType || null,
    jobId: extra.jobId || null,
    title,
    desc,
    time: 'Vừa xong',
    unread: true
  });
  saveAppState();
}

/* ==========================================================================
   TÍNH ĐIỂM ĐỘ KHỚP HỒ SƠ CV 1-CHẠM VỚI CÔNG VIỆC (% PHÙ HỢP)
   ========================================================================== */

function calculateJobMatchScore(job, cvProfile) {
  if (!job || !cvProfile) return 82;
  let score = 68;

  const cvLoc = (cvProfile.location || '').toLowerCase();
  const jobLoc = (job.location || '').toLowerCase();
  if (cvLoc && jobLoc && (cvLoc.includes(jobLoc.split('/')[0].trim()) || jobLoc.includes(cvLoc.split('/')[0].trim()))) {
    score += 14;
  }

  const cvTitle = (cvProfile.title || '').toLowerCase();
  const jobTitle = (job.title || '').toLowerCase();
  const jobCat = (job.category || '').toLowerCase();
  const keywords = ['kỹ thuật', 'vận hành', 'lắp ráp', 'qc', 'kiểm hàng', 'kho', 'nhân sự', 'hành chính', 'it', 'cơ khí', 'công nhân'];
  for (const kw of keywords) {
    if (cvTitle.includes(kw) && (jobTitle.includes(kw) || jobCat.includes(kw))) {
      score += 10;
      break;
    }
  }

  const skillsCount = (cvProfile.skills || '').split(',').filter(s => s.trim()).length;
  score += Math.min(7, skillsCount * 2);

  return Math.min(99, Math.max(72, score));
}

/* ==========================================================================
   HỆ THỐNG ĐĂNG NHẬP / ĐĂNG KÝ / ĐIỀU HƯỚNG TỰ ĐỘNG THEO VAI TRÒ
   ========================================================================== */

function getRoleDestinationUrl(role, isFromSubfolder = true) {
  const prefix = isFromSubfolder ? '../' : './';
  if (role === 'candidate') return `${prefix}index.html`;
  if (role === 'employer') return `${prefix}nha-tuyen-dung/index.html`;
  if (role === 'admin') return `${prefix}quan-tri-vien/index.html`;
  return `${prefix}index.html`;
}

/* ==========================================================================
   BỘ KIỂM TRA DỮ LIỆU & HIỂN THỊ LỖI TIẾNG VIỆT CHI TIẾT TOÀN HỆ THỐNG
   ========================================================================== */

function validatePasswordStrict(password, label = 'Mật khẩu') {
  const raw = String(password ?? '');
  if (raw.length === 0) {
    const msg = `Vui lòng nhập ${label} (không được để trống).`;
    return {
      valid: false,
      errors: [msg],
      message: msg,
      rules: { noSpace: false, minLen: false, hasUpper: false, hasSpecial: false }
    };
  }

  const noSpace = !/\s/.test(raw);
  const minLen = raw.length >= 6;
  const hasUpper = /[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/.test(raw);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(raw);

  const missing = [];
  if (!noSpace) {
    missing.push('Không được chứa khoảng trống (dấu cách)');
  }
  if (!minLen) {
    missing.push(`Phải có ít nhất 6 ký tự (hiện tại mới có ${raw.length} ký tự)`);
  }
  if (!hasUpper) {
    missing.push('Phải có ít nhất 1 chữ cái viết HOA (A-Z)');
  }
  if (!hasSpecial) {
    missing.push('Phải có ít nhất 1 ký tự đặc biệt (ví dụ: @, #, !, $, %...)');
  }

  return {
    valid: missing.length === 0,
    errors: missing,
    message: missing.length > 0 ? `${label} chưa hợp lệ: ${missing.join('; ')}.` : '',
    rules: { noSpace, minLen, hasUpper, hasSpecial }
  };
}

function validatePhoneVN(phone, label = 'Số điện thoại') {
  const raw = String(phone ?? '').trim();
  if (!raw) {
    return { valid: false, message: `Vui lòng nhập ${label} (không được để trống).` };
  }
  const cleaned = raw.replace(/[\s.-]/g, '');
  if (/[^0-9]/.test(cleaned)) {
    return {
      valid: false,
      message: `${label} không hợp lệ: Chỉ được nhập chữ số (0–9), không được chứa chữ cái hay ký tự đặc biệt.`
    };
  }
  if (!/^0\d{9,10}$/.test(cleaned)) {
    return {
      valid: false,
      message: `${label} không hợp lệ: Phải bắt đầu bằng số 0 và gồm đủ 10–11 chữ số (ví dụ: 0987654321).`
    };
  }
  return { valid: true, message: '' };
}

function validateEmailVN(email, label = 'Địa chỉ Email') {
  const raw = String(email ?? '').trim();
  if (!raw) {
    return { valid: false, message: `Vui lòng nhập ${label} (không được để trống).` };
  }
  if (/\s/.test(raw)) {
    return { valid: false, message: `${label} không hợp lệ: Không được chứa khoảng trống (dấu cách).` };
  }
  if (!raw.includes('@')) {
    return { valid: false, message: `${label} không hợp lệ: Thiếu ký tự "@" (ví dụ đúng: an.nguyen@gmail.com).` };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) {
    return {
      valid: false,
      message: `${label} không đúng định dạng tên miền (ví dụ đúng: an.nguyen@gmail.com).`
    };
  }
  return { valid: true, message: '' };
}

function validateLoginIdentifierVN(identifier) {
  const raw = String(identifier ?? '').trim();
  if (!raw) {
    return {
      valid: false,
      message: 'Vui lòng nhập Email hoặc Số điện thoại đăng nhập (không được để trống).'
    };
  }
  const looksLikeEmail = /[a-zA-Z@]/.test(raw);
  if (looksLikeEmail) {
    return validateEmailVN(raw, 'Email đăng nhập');
  }
  return validatePhoneVN(raw, 'Số điện thoại đăng nhập');
}

function validateMstVN(mst, label = 'Mã số thuế (MST)') {
  const raw = String(mst ?? '').trim();
  if (!raw) {
    return { valid: false, message: `Vui lòng nhập ${label} của doanh nghiệp (không được để trống).` };
  }
  if (/\s/.test(raw)) {
    return { valid: false, message: `${label} không được chứa khoảng trống (dấu cách).` };
  }
  if (!/^\d{10}(-?\d{3})?$/.test(raw)) {
    return {
      valid: false,
      message: `${label} không hợp lệ: Phải gồm 10 hoặc 13 chữ số hợp lệ (ví dụ: 0108923456).`
    };
  }
  return { valid: true, message: '' };
}

function clearFormValidationErrors(formOrSelector) {
  const root =
    typeof formOrSelector === 'string'
      ? document.querySelector(formOrSelector) || document.getElementById(formOrSelector)
      : formOrSelector || document;
  if (!root) return;
  root.querySelectorAll('.input-invalid').forEach(el => el.classList.remove('input-invalid'));
  root.querySelectorAll('.field-error-msg').forEach(el => el.remove());
  root.querySelectorAll('.form-error-banner').forEach(el => el.remove());
}

function setFieldValidationError(inputOrId, errorMessage) {
  const el = typeof inputOrId === 'string' ? document.getElementById(inputOrId) : inputOrId;
  if (!el || !errorMessage) return;

  el.classList.add('input-invalid');
  const parentGroup = el.closest('.form-group') || el.parentElement;
  if (parentGroup) {
    let errNode = parentGroup.querySelector('.field-error-msg');
    if (!errNode) {
      errNode = document.createElement('div');
      errNode.className = 'field-error-msg';
      const checklist = parentGroup.querySelector('.pw-checklist-box');
      if (checklist) {
        parentGroup.insertBefore(errNode, checklist);
      } else {
        parentGroup.appendChild(errNode);
      }
    }
    errNode.innerHTML = `<span>⚠️</span><span>${escapeHtml(errorMessage)}</span>`;
  }

  if (!el.dataset.hasErrorClearListener) {
    el.dataset.hasErrorClearListener = '1';
    el.addEventListener('input', () => {
      el.classList.remove('input-invalid');
      const grp = el.closest('.form-group') || el.parentElement;
      const msgNode = grp?.querySelector('.field-error-msg');
      if (msgNode) msgNode.remove();
    });
  }
}

function showFormValidationBanner(formOrSelector, errorsList, forceBanner = false) {
  if (!errorsList || errorsList.length === 0) return;
  const root =
    typeof formOrSelector === 'string'
      ? document.querySelector(formOrSelector) || document.getElementById(formOrSelector)
      : formOrSelector;

  if (root) {
    root.querySelectorAll('.form-error-banner').forEach(b => b.remove());
    const hasInlineErrors = root.querySelectorAll('.field-error-msg').length > 0;
    // Chỉ hiển thị khung đỏ ở trên đầu nếu là lỗi hệ thống chung (không gắn với ô cụ thể) để tránh lặp lại chữ đỏ 2 lần
    if (forceBanner || !hasInlineErrors) {
      const banner = document.createElement('div');
      banner.className = 'form-error-banner';
      const itemsHtml = errorsList.map(err => `<li>${escapeHtml(err)}</li>`).join('');
      banner.innerHTML = `
        <div class="form-error-banner-title">⚠️ Không thể thực hiện do thông tin chưa hợp lệ:</div>
        <ul>${itemsHtml}</ul>
      `;
      const targetContainer = root.querySelector('.modal-body') || root;
      targetContainer.insertBefore(banner, targetContainer.firstChild);
    }

    const firstInvalid = root.querySelector('.input-invalid');
    if (firstInvalid && typeof firstInvalid.focus === 'function') {
      firstInvalid.focus();
    }
  }

  showToast(errorsList[0], 'warning');
}

function togglePasswordVisibility(inputId, btnEl) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isPass = input.type === 'password';
  input.type = isPass ? 'text' : 'password';
  if (btnEl) {
    btnEl.innerHTML = isPass ? '🙈 Ẩn' : '👁 Hiện';
  }
  input.focus();
}

function renderPasswordRulesChecklist(inputOrId, checklistId) {
  const inputEl = typeof inputOrId === 'string' ? document.getElementById(inputOrId) : inputOrId;
  const boxEl = document.getElementById(checklistId);
  if (!inputEl || !boxEl) return;

  const val = String(inputEl.value ?? '');
  const { rules } = validatePasswordStrict(val);
  const hasTyped = val.length > 0;

  const buildRuleItem = (passed, text) => {
    const cls = !hasTyped ? '' : passed ? 'pass' : 'fail';
    const icon = !hasTyped ? '○' : passed ? '✓' : '✗';
    return `<span class="pw-rule-item ${cls}"><span>${icon}</span><span>${escapeHtml(text)}</span></span>`;
  };

  boxEl.innerHTML = `
    ${buildRuleItem(rules.hasUpper, 'Có ít nhất 1 chữ HOA (A-Z)')}
    ${buildRuleItem(rules.hasSpecial, 'Có ký tự đặc biệt (@, #, !, $...)')}
    ${buildRuleItem(rules.noSpace && hasTyped, 'Không chứa khoảng trống')}
    ${buildRuleItem(rules.minLen, 'Tối thiểu 6 ký tự')}
  `;
}

function loginWithCredentials(identifier, password, isFromSubfolder = true, rememberAccount = false) {
  const idCheck = validateLoginIdentifierVN(identifier);
  const pwCheck = validatePasswordStrict(password, 'Mật khẩu đăng nhập');

  if (!idCheck.valid || !pwCheck.valid) {
    const errors = [];
    if (!idCheck.valid) errors.push(idCheck.message);
    if (!pwCheck.valid) errors.push(pwCheck.message);
    return {
      ok: false,
      message: errors[0],
      errors,
      fieldErrors: {
        identifier: idCheck.valid ? '' : idCheck.message,
        password: pwCheck.valid ? '' : pwCheck.message
      }
    };
  }

  const cleanId = identifier.trim().toLowerCase();
  const cleanPhone = identifier.replace(/[\s.-]+/g, '');

  const userById = appState.users.find(
    u =>
      String(u.email || '').toLowerCase() === cleanId ||
      (cleanPhone.length >= 9 && String(u.phone || '').replace(/[\s.-]+/g, '') === cleanPhone)
  );

  if (!userById) {
    const msg = `Không tìm thấy tài khoản nào khớp với "${identifier.trim()}". Vui lòng kiểm tra lại Email/SĐT hoặc chuyển sang tab Đăng ký.`;
    return {
      ok: false,
      message: msg,
      errors: [msg],
      fieldErrors: { identifier: msg }
    };
  }

  if (!verifyUserPassword(userById, password)) {
    const msg = 'Mật khẩu không chính xác. Vui lòng kiểm tra lại chữ Hoa, chữ thường và ký tự đặc biệt của mật khẩu.';
    return {
      ok: false,
      message: msg,
      errors: [msg],
      fieldErrors: { password: msg }
    };
  }

  const found = userById;

  if (found.status === 'LOCKED') {
    const lockMsg =
      'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG. Vui lòng liên hệ Ban Quản Trị ViecLamViet.';
    return {
      ok: false,
      message: lockMsg,
      errors: [lockMsg],
      fieldErrors: { identifier: lockMsg }
    };
  }

  appState.currentUser = found;
  if (rememberAccount) {
    saveDeviceRememberedUser(found.id);
  }
  saveAppState();
  return {
    ok: true,
    user: found,
    redirectUrl: getRoleDestinationUrl(found.role, isFromSubfolder)
  };
}

const DEVICE_REMEMBERED_KEY = 'vlv_device_remembered_ids_v1';

function getUserPasswordSig(user) {
  return user && user.passwordHash ? String(user.passwordHash).slice(-16) : '';
}

function getRawDeviceRememberedRecords() {
  let records = [];
  try {
    const raw = localStorage.getItem(DEVICE_REMEMBERED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        records = parsed
          .map(item => {
            if (typeof item === 'string') return { id: item, sig: '' };
            if (item && typeof item === 'object' && item.id) {
              return { id: String(item.id), sig: String(item.sig || '') };
            }
            return null;
          })
          .filter(Boolean);
      }
    }
  } catch (e) {}

  (Array.isArray(appState.rememberedUserIds) ? appState.rememberedUserIds : []).forEach(id => {
    if (id && !records.some(r => r.id === id)) {
      records.push({ id: String(id), sig: '' });
    }
  });

  return records.slice(0, 4);
}

function getDeviceRememberedUserIds() {
  return getRawDeviceRememberedRecords().map(r => r.id);
}

function saveDeviceRememberedUser(userId) {
  if (!userId) return;
  const userObj = (appState.users || []).find(u => u.id === userId);
  if (!userObj || userObj.status === 'LOCKED') return;

  const sig = getUserPasswordSig(userObj);
  const others = getRawDeviceRememberedRecords().filter(r => r.id !== userId);
  const nextRecords = [{ id: userId, sig }, ...others].slice(0, 4);
  appState.rememberedUserIds = nextRecords.map(r => r.id);
  try {
    localStorage.setItem(DEVICE_REMEMBERED_KEY, JSON.stringify(nextRecords));
  } catch (e) {}
}

function removeDeviceRememberedUser(userId) {
  const nextRecords = getRawDeviceRememberedRecords().filter(r => r.id !== userId);
  appState.rememberedUserIds = nextRecords.map(r => r.id);
  try {
    localStorage.setItem(DEVICE_REMEMBERED_KEY, JSON.stringify(nextRecords));
  } catch (e) {}
  saveAppState({ skipMongoSync: true });
}

function getDeviceRememberedUsers() {
  const records = getRawDeviceRememberedRecords();
  return records
    .map(rec => {
      const u = (appState.users || []).find(item => item.id === rec.id);
      if (!u || u.status === 'LOCKED') return null;
      const currentSig = getUserPasswordSig(u);
      return {
        ...u,
        _rememberedSigValid: Boolean(rec.sig && currentSig && rec.sig === currentSig)
      };
    })
    .filter(Boolean);
}

function findAccountForAuthLookup(identifier, requireEmailOnly = false) {
  const raw = String(identifier ?? '').trim();
  if (requireEmailOnly) {
    const emailCheck = validateEmailVN(raw, 'Địa chỉ Email nhận mã OTP');
    if (!emailCheck.valid) {
      return { ok: false, message: emailCheck.message };
    }
  } else {
    const idCheck = validateLoginIdentifierVN(raw);
    if (!idCheck.valid) {
      return { ok: false, message: idCheck.message };
    }
  }

  const cleanLower = raw.toLowerCase();
  const cleanDigits = raw.replace(/[\s.-]+/g, '');
  const found = (appState.users || []).find(u =>
    requireEmailOnly
      ? String(u.email || '').toLowerCase() === cleanLower
      : String(u.email || '').toLowerCase() === cleanLower ||
        (cleanDigits.length >= 9 && String(u.phone || '').replace(/[\s.-]+/g, '') === cleanDigits)
  );

  if (!found) {
    return {
      ok: false,
      message: requireEmailOnly
        ? `Địa chỉ Email "${raw}" chưa được đăng ký trên ViecLamViet. Vui lòng kiểm tra lại hoặc chuyển sang tab Đăng ký.`
        : `Không tìm thấy tài khoản nào khớp với "${raw}". Vui lòng kiểm tra lại Email hoặc Số điện thoại.`
    };
  }

  if (found.status === 'LOCKED') {
    return {
      ok: false,
      message:
        'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG. Không thể nhận mã OTP hoặc đăng nhập.'
    };
  }

  if (requireEmailOnly && found.role === 'admin') {
    return {
      ok: false,
      message:
        'Vì lý do bảo mật hệ thống, tài khoản Quản trị viên bắt buộc đăng nhập bằng Mật khẩu chuẩn (không dùng OTP không mật khẩu).'
    };
  }

  return { ok: true, user: found };
}

function upsertBackendUserIntoState(userObj) {
  if (!userObj || !userObj.id) return null;
  if (!Array.isArray(appState.users)) appState.users = [];
  const idx = appState.users.findIndex(u => u.id === userObj.id);
  if (idx >= 0) {
    appState.users[idx] = { ...appState.users[idx], ...userObj };
    return appState.users[idx];
  }
  appState.users.push({ ...userObj });
  return appState.users[appState.users.length - 1];
}

function completeBackendVerifiedLogin(userObj, isFromSubfolder = true, rememberAccount = true) {
  const syncedUser = upsertBackendUserIntoState(userObj);
  if (!syncedUser) {
    return { ok: false, message: 'Không thể đồng bộ thông tin tài khoản xác thực.' };
  }
  if (syncedUser.status === 'LOCKED') {
    removeDeviceRememberedUser(syncedUser.id);
    return {
      ok: false,
      message: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG.'
    };
  }
  if (syncedUser.role === 'admin') {
    return {
      ok: false,
      requirePassword: true,
      user: syncedUser,
      message: 'Tài khoản Quản trị viên bắt buộc đăng nhập bằng mật khẩu chuẩn.'
    };
  }
  appState.currentUser = syncedUser;
  if (rememberAccount) {
    saveDeviceRememberedUser(syncedUser.id);
  }
  saveAppState({ skipMongoSync: true });
  return {
    ok: true,
    user: syncedUser,
    redirectUrl: getRoleDestinationUrl(syncedUser.role, isFromSubfolder)
  };
}

function completeTrustedSessionLogin(userId, isFromSubfolder = true, rememberAccount = true, options = {}) {
  const found = (appState.users || []).find(u => u.id === userId);
  if (!found) {
    return { ok: false, message: 'Tài khoản không còn tồn tại trên hệ thống.' };
  }
  if (found.status === 'LOCKED') {
    removeDeviceRememberedUser(userId);
    return {
      ok: false,
      message: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG.'
    };
  }
  if (found.role === 'admin' && !options.allowAdminQuickDemo) {
    return {
      ok: false,
      requirePassword: true,
      user: found,
      message: 'Tài khoản Quản trị viên bắt buộc nhập lại mật khẩu chuẩn để xác thực phiên làm việc.'
    };
  }
  if (options.fromRememberedDevice) {
    const rec = getRawDeviceRememberedRecords().find(r => r.id === userId);
    const currentSig = getUserPasswordSig(found);
    if (!rec || !rec.sig || rec.sig !== currentSig) {
      removeDeviceRememberedUser(userId);
      return {
        ok: false,
        requirePassword: true,
        user: found,
        message: 'Mật khẩu tài khoản này đã thay đổi. Vui lòng đăng nhập lại bằng mật khẩu mới.'
      };
    }
  }

  appState.currentUser = found;
  if (rememberAccount) {
    saveDeviceRememberedUser(found.id);
  }
  saveAppState();
  return {
    ok: true,
    user: found,
    redirectUrl: getRoleDestinationUrl(found.role, isFromSubfolder)
  };
}

function resetAccountPasswordWithOtp(userId, newPassword, confirmPassword) {
  const user = (appState.users || []).find(u => u.id === userId);
  if (!user) {
    return { ok: false, message: 'Không tìm thấy tài khoản cần đặt lại mật khẩu.' };
  }
  if (user.status === 'LOCKED') {
    return { ok: false, message: 'Tài khoản đang bị khóa, không thể đặt lại mật khẩu.' };
  }

  const pwCheck = validatePasswordStrict(newPassword, 'Mật khẩu mới');
  if (!pwCheck.valid) {
    return { ok: false, field: 'newPassword', message: pwCheck.message };
  }

  if (String(newPassword) !== String(confirmPassword ?? '')) {
    return {
      ok: false,
      field: 'confirmPassword',
      message: 'Mật khẩu xác nhận nhập lại không khớp với mật khẩu mới.'
    };
  }

  if (verifyUserPassword(user, newPassword)) {
    return {
      ok: false,
      field: 'newPassword',
      message: 'Mật khẩu mới không được trùng với mật khẩu hiện tại của bạn.'
    };
  }

  setUserPasswordHash(user, newPassword);
  // Vô hiệu hóa phiên ghi nhớ cũ để bắt buộc xác nhận lại bằng mật khẩu mới
  removeDeviceRememberedUser(user.id);
  saveAppState();
  return { ok: true, user };
}

function registerNewAccount(payload, isFromSubfolder = true) {
  const fieldErrors = {};
  const errors = [];

  if (payload.role !== 'candidate' && payload.role !== 'employer') {
    const roleErr = 'Vai trò đăng ký không hợp lệ (chỉ hỗ trợ Ứng viên hoặc Doanh nghiệp).';
    return {
      ok: false,
      message: roleErr,
      errors: [roleErr],
      fieldErrors: {}
    };
  }

  const rawName = String(payload.name ?? '').replace(/\s+/g, ' ').trim();
  if (!rawName) {
    fieldErrors.name = 'Vui lòng nhập Họ và tên (không được để trống).';
    errors.push(fieldErrors.name);
  } else if (rawName.length < 3) {
    fieldErrors.name = 'Họ và tên phải có ít nhất 3 ký tự.';
    errors.push(fieldErrors.name);
  } else if (!/[A-Za-zÀ-ỹ]/.test(rawName) || /[0-9@#$%^&*+=<>{}[\]\\|~`]/.test(rawName)) {
    fieldErrors.name = 'Họ và tên chỉ được chứa chữ cái hợp lệ (không chứa chữ số hoặc ký tự đặc biệt).';
    errors.push(fieldErrors.name);
  }

  const phoneCheck = validatePhoneVN(payload.phone, 'Số điện thoại');
  if (!phoneCheck.valid) {
    fieldErrors.phone = phoneCheck.message;
    errors.push(phoneCheck.message);
  }

  const emailCheck = validateEmailVN(payload.email, 'Địa chỉ Email');
  if (!emailCheck.valid) {
    fieldErrors.email = emailCheck.message;
    errors.push(emailCheck.message);
  }

  const pwCheck = validatePasswordStrict(payload.password, 'Mật khẩu đăng ký');
  if (!pwCheck.valid) {
    fieldErrors.password = pwCheck.message;
    errors.push(pwCheck.message);
  }

  if (payload.role === 'candidate' && payload.desiredTitle) {
    const titleScan = scanTextAgainstBannedKeywords(payload.desiredTitle);
    if (titleScan.flagged) {
      fieldErrors.desiredTitle = `Vị trí mong muốn chứa từ khóa không hợp lệ (${titleScan.matchedKeywords.join(', ')}).`;
      errors.push(fieldErrors.desiredTitle);
    }
  }

  if (payload.role === 'employer') {
    const rawComp = String(payload.companyName ?? '').replace(/\s+/g, ' ').trim();
    if (!rawComp) {
      fieldErrors.companyName = 'Vui lòng nhập Tên pháp lý doanh nghiệp (không được để trống).';
      errors.push(fieldErrors.companyName);
    } else if (rawComp.length < 5) {
      fieldErrors.companyName = 'Tên pháp lý doanh nghiệp phải có ít nhất 5 ký tự.';
      errors.push(fieldErrors.companyName);
    } else {
      const compScan = scanTextAgainstBannedKeywords(rawComp);
      if (compScan.flagged) {
        fieldErrors.companyName = `Tên doanh nghiệp chứa từ ngữ vi phạm chuẩn 3 KHÔNG (${compScan.matchedKeywords.join(', ')}).`;
        errors.push(fieldErrors.companyName);
      }
    }

    const mstCheck = validateMstVN(payload.mst, 'Mã số thuế (MST)');
    if (!mstCheck.valid) {
      fieldErrors.mst = mstCheck.message;
      errors.push(mstCheck.message);
    }

    if (payload.useCustomLocation) {
      const cleanCustomLoc = String(payload.customLocationName ?? '').trim();
      if (!cleanCustomLoc || cleanCustomLoc.length < 4) {
        fieldErrors.customLocationName =
          'Vui lòng nhập Tên Tỉnh / Khu công nghiệp đề xuất mới tối thiểu 4 ký tự (ví dụ: Hải Phòng / KCN Tràng Duệ).';
        errors.push(fieldErrors.customLocationName);
      } else {
        const locScan = scanTextAgainstBannedKeywords(cleanCustomLoc);
        if (locScan.flagged) {
          fieldErrors.customLocationName = `Tên KCN đề xuất không hợp lệ (${locScan.matchedKeywords.join(', ')}).`;
          errors.push(fieldErrors.customLocationName);
        }
      }
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      message: errors[0],
      errors,
      fieldErrors
    };
  }

  const cleanEmail = (payload.email || '').trim().toLowerCase();
  const cleanPhone = (payload.phone || '').replace(/[\s.-]+/g, '');

  const emailExists = appState.users.find(u => String(u.email || '').toLowerCase() === cleanEmail);
  if (emailExists) {
    const msg = `Địa chỉ Email "${payload.email.trim()}" đã được đăng ký cho một tài khoản khác.`;
    return {
      ok: false,
      message: msg,
      errors: [msg],
      fieldErrors: { email: msg }
    };
  }

  const phoneExists = appState.users.find(u => String(u.phone || '').replace(/[\s.-]+/g, '') === cleanPhone);
  if (phoneExists) {
    const msg = `Số điện thoại "${payload.phone.trim()}" đã được đăng ký cho một tài khoản khác.`;
    return {
      ok: false,
      message: msg,
      errors: [msg],
      fieldErrors: { phone: msg }
    };
  }

  if (payload.role === 'employer') {
    const cleanMst = String(payload.mst || '').replace(/\s+/g, '').trim();
    const suspendedComp = (appState.companies || []).find(
      c => String(c.mst || '').replace(/\s+/g, '').trim() === cleanMst && c.status === 'REJECTED'
    );
    if (suspendedComp) {
      const msg = `Mã số thuế "${cleanMst}" đang bị Ban Kiểm duyệt đình chỉ do vi phạm quy chuẩn 3 KHÔNG (${suspendedComp.name}).`;
      return {
        ok: false,
        message: msg,
        errors: [msg],
        fieldErrors: { mst: msg }
      };
    }

    const mstExists = (appState.users || []).find(
      u => u.role === 'employer' && String(u.mst || '').replace(/\s+/g, '').trim() === cleanMst
    );
    if (mstExists) {
      const msg = `Mã số thuế "${cleanMst}" đã được đăng ký đại diện bởi doanh nghiệp "${mstExists.companyName || mstExists.name}".`;
      return {
        ok: false,
        message: msg,
        errors: [msg],
        fieldErrors: { mst: msg }
      };
    }
  }

  const todayStr = new Date().toISOString().split('T')[0];

  if (payload.role === 'candidate') {
    const guestDraft = appState.guestCVProfile || {};
    const newCandId = 'USR-CAND-' + Math.floor(100 + Math.random() * 900);
    const newCand = {
      id: newCandId,
      role: 'candidate',
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      passwordHash: hashUserPassword(newCandId, payload.password),
      status: 'ACTIVE',
      createdAt: todayStr,
      location: payload.location || 'Hà Nội / KCN Bắc Thăng Long',
      savedJobIds: [],
      cvProfile: {
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        title: payload.desiredTitle || guestDraft.title || 'Nhân viên Kỹ thuật / Sản xuất',
        location: payload.location || guestDraft.location || 'Hà Nội / KCN Bắc Thăng Long',
        exp: guestDraft.exp || '- Chăm chỉ, sức khỏe tốt, sẵn sàng học hỏi công việc mới.\n- Đi làm đúng giờ, tuân thủ nội quy an toàn lao động.',
        skills: guestDraft.skills || 'Chăm chỉ đúng giờ, Sức khỏe tốt, Làm việc nhóm',
        edu: guestDraft.edu || 'Tốt nghiệp THPT / Trung cấp Nghề'
      }
    };
    appState.users.push(newCand);
    appState.currentUser = newCand;
    pushNotification(
      'candidate',
      `Chào mừng ${newCand.name} đến với ViecLamViet!`,
      'Hồ sơ CV 1-Chạm của bạn đã sẵn sàng. Hãy chọn việc làm phù hợp để Đặt lịch phỏng vấn hoặc Chat trực tiếp với HR.',
      { targetUserId: newCand.id }
    );
    pushNotification('admin', 'Tài khoản Ứng viên mới đăng ký', `${newCand.name} (${newCand.email}) vừa tạo tài khoản ứng viên.`);
    saveAppState();
    return {
      ok: true,
      user: newCand,
      redirectUrl: getRoleDestinationUrl('candidate', isFromSubfolder)
    };
  }

  if (payload.role === 'employer') {
    const compId = 'COMP-' + Math.floor(100 + Math.random() * 900);
    const newEmpId = 'USR-EMP-' + Math.floor(100 + Math.random() * 900);
    let finalEmpLocation = payload.location || 'Hà Nội / KCN Bắc Thăng Long';

    if (payload.useCustomLocation && String(payload.customLocationName || '').trim()) {
      const propRes = proposeCatalogItem({
        type: 'location',
        name: String(payload.customLocationName).trim(),
        region: payload.customLocationRegion || 'Miền Bắc',
        industrialZone: String(payload.customLocationName).trim(),
        proposedByUserId: newEmpId,
        proposedByCompany: payload.companyName.trim()
      });
      if (propRes.ok && propRes.item) {
        finalEmpLocation = propRes.item.name;
      }
    }

    const newEmp = {
      id: newEmpId,
      role: 'employer',
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      passwordHash: hashUserPassword(newEmpId, payload.password),
      status: 'ACTIVE',
      createdAt: todayStr,
      companyId: compId,
      companyName: payload.companyName.trim(),
      mst: payload.mst.trim(),
      location: finalEmpLocation
    };

    appState.companies.unshift({
      id: compId,
      name: payload.companyName.trim(),
      mst: payload.mst.trim(),
      license: `GPKD số ${payload.mst.trim()} · Địa chỉ: ${finalEmpLocation || 'Việt Nam'}`,
      status: 'PENDING'
    });

    appState.users.push(newEmp);
    appState.currentUser = newEmp;
    pushNotification('admin', 'Doanh nghiệp mới đăng ký chờ duyệt MST', `${newEmp.companyName} (MST: ${newEmp.mst}) vừa đăng ký tài khoản Nhà tuyển dụng.`);
    saveAppState();
    return {
      ok: true,
      user: newEmp,
      redirectUrl: getRoleDestinationUrl('employer', isFromSubfolder)
    };
  }

  return { ok: false, message: 'Vai trò đăng ký không hợp lệ.' };
}

function logoutCurrentUser(isFromSubfolder = true) {
  appState.currentUser = null;
  saveAppState();
  window.location.href = isFromSubfolder ? '../index.html' : './index.html';
}

function ensureRoleSession(expectedRole) {
  if (
    appState.currentUser &&
    appState.currentUser.role === expectedRole &&
    appState.currentUser.status !== 'LOCKED'
  ) {
    return appState.currentUser;
  }
  return null;
}

function enforcePortalRoleAccess(expectedRole) {
  const authorizedUser = ensureRoleSession(expectedRole);
  const portalLayout = document.querySelector('.portal-layout');
  let guardEl = document.getElementById('portal-rbac-guard');

  if (authorizedUser) {
    if (guardEl) guardEl.remove();
    if (portalLayout) portalLayout.style.display = '';
    return authorizedUser;
  }

  if (portalLayout) {
    portalLayout.style.display = 'none';
  }

  const roleLabel =
    expectedRole === 'admin'
      ? 'Quản trị viên Hệ thống (Admin)'
      : 'Doanh nghiệp / Nhà tuyển dụng (HR)';

  const currentRoleDesc = !appState.currentUser
    ? 'Bạn hiện chưa đăng nhập (đang truy cập ở chế độ <strong>Khách vãng lai</strong>).'
    : `Bạn đang đăng nhập bằng tài khoản <strong>${escapeHtml(appState.currentUser.name)}</strong> (Vai trò: <strong>${
        appState.currentUser.role === 'candidate'
          ? 'Người lao động tìm việc'
          : appState.currentUser.role === 'employer'
            ? 'Nhà tuyển dụng'
            : 'Quản trị viên'
      }</strong>) — không có quyền truy cập phân hệ này.`;

  const topMount = document.getElementById('portal-top-header');
  if (topMount) {
    topMount.innerHTML = `
      <header class="portal-topbar" id="sticky-portal-header">
        <div class="portal-topbar-inner">
          <div class="portal-brand">
            ${getViecLamVietLogoHtml('../index.html', 'vlvGradGuard')}
            <span class="portal-role-tag" style="background:var(--crimson-bg); border-color:var(--crimson-border); color:var(--crimson-alert);">
              🔒 Yêu cầu xác thực phân quyền
            </span>
          </div>
          <div class="portal-user-actions">
            <a href="../index.html" class="btn btn-outline btn-sm guard-home-btn">🏠 Về Trang chủ</a>
            <a href="../dang-nhap/index.html" class="btn btn-primary btn-sm">🔐 Đăng nhập</a>
          </div>
        </div>
      </header>
    `;
  }

  if (!guardEl) {
    guardEl = document.createElement('div');
    guardEl.id = 'portal-rbac-guard';
    guardEl.className = 'rbac-guard-container';
    document.body.appendChild(guardEl);
  }

  guardEl.innerHTML = `
    <div class="rbac-guard-card">
      <div class="rbac-guard-icon">🛡️</div>
      <span class="badge badge-danger" style="margin-bottom:10px;">CHẶN TRUY CẬP TRÁI PHÉP (RBAC)</span>
      <h1 style="font-size:21px; font-weight:800; color:var(--ink-navy); line-height:1.3;">
        Khu vực dành riêng cho ${roleLabel}
      </h1>
      <p style="font-size:13.5px; color:var(--ink-body); margin-top:8px; line-height:1.55;">
        ${currentRoleDesc}<br/>
        Vui lòng đăng nhập đúng tài khoản <strong>${roleLabel}</strong> để tiếp tục thao tác.
      </p>

      <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:20px;">
        <a href="../dang-nhap/index.html" class="btn btn-primary">
          🔐 Đi tới Trang Đăng nhập
        </a>
        <a href="../index.html" class="btn btn-outline">
          🏠 Quay về Trang chủ Tìm việc
        </a>
      </div>
    </div>
  `;

  return null;
}

/* ==========================================================================
   CHUÔNG THÔNG BÁO THỜI GIAN THỰC (NOTIFICATION BELL)
   ========================================================================== */

function getFilteredNotificationsForRole(role = 'candidate') {
  const activeUserId = appState.currentUser && appState.currentUser.role === role ? appState.currentUser.id : null;
  return (appState.notifications || []).filter(n => {
    if (n.targetRole && n.targetRole !== role) return false;
    if (role === 'candidate' && activeUserId && n.targetUserId && n.targetUserId !== activeUserId) {
      return false;
    }
    return true;
  });
}

function getNotificationBellHtml(role = 'candidate') {
  const list = getFilteredNotificationsForRole(role);
  const unreadCount = list.filter(n => n.unread).length;

  const itemsHtml =
    list.length === 0
      ? `<div style="padding:18px; text-align:center; color:var(--ink-muted); font-size:13px;">Chưa có thông báo mới.</div>`
      : list
          .slice(0, 8)
          .map(
            n => `
          <div class="notif-dropdown-item ${n.unread ? 'unread' : ''}" style="cursor:pointer;" onclick="handleNotificationItemClick('${n.id}', '${role}')">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
              <div style="font-weight:700; font-size:13px; color:var(--ink-navy);">${escapeHtml(n.title)}</div>
              ${n.unread ? `<span style="width:7px; height:7px; border-radius:99px; background:var(--cerulean-primary); flex-shrink:0; margin-top:5px;"></span>` : ''}
            </div>
            <div style="font-size:12.5px; color:var(--ink-body); margin-top:2px;">${escapeHtml(n.desc)}</div>
            <div style="font-size:11px; color:var(--ink-muted); margin-top:4px;">${escapeHtml(n.time)}</div>
          </div>
        `
          )
          .join('');

  return `
    <div class="notif-bell-wrap" id="notif-bell-wrap-${role}">
      <button type="button" class="notif-bell-btn" onclick="toggleNotificationDropdown('${role}', event)" title="Thông báo hệ thống">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
        ${unreadCount > 0 ? `<span class="notif-unread-dot" id="notif-badge-${role}">${unreadCount}</span>` : ''}
      </button>
      <div class="notif-dropdown-panel" id="notif-dropdown-${role}">
        <div class="notif-dropdown-header">
          <span>Thông báo của bạn (${list.length})</span>
          <button type="button" class="notif-mark-read-btn" onclick="markAllNotificationsRead('${role}')">Đánh dấu đã đọc</button>
        </div>
        <div class="notif-dropdown-body">
          ${itemsHtml}
        </div>
      </div>
    </div>
  `;
}

function handleNotificationItemClick(notifId, role) {
  const notif = (appState.notifications || []).find(n => n.id === notifId);
  if (!notif) return;
  notif.unread = false;
  saveAppState();

  const panel = document.getElementById(`notif-dropdown-${role}`);
  if (panel) panel.classList.remove('open');

  if (typeof renderHeaderAuthArea === 'function') {
    renderHeaderAuthArea();
  }
  if (typeof renderPortalHeader === 'function' && document.getElementById('portal-top-header')) {
    const activeUser = typeof currentEmployer !== 'undefined' && currentEmployer ? currentEmployer : appState.currentUser;
    const title = role === 'admin' ? 'Trung tâm Quản trị & Kiểm duyệt' : 'Bàn làm việc Nhà tuyển dụng';
    const sub = role === 'admin' ? 'Giám sát tài khoản, tin đăng & MST' : 'Quản lý tin đăng, lịch phỏng vấn & hộp thư chat 2 chiều';
    renderPortalHeader(title, sub, activeUser);
  }

  if (notif.actionType === 'chat') {
    if (typeof openChatWithHRModal === 'function') {
      openChatWithHRModal(notif.jobId || 'JOB-101');
    } else if (typeof switchEmployerTab === 'function') {
      switchEmployerTab('chat');
    }
  } else if (notif.actionType === 'schedule') {
    if (typeof openScheduleDropdown === 'function') {
      openScheduleDropdown();
    } else if (typeof switchEmployerTab === 'function') {
      switchEmployerTab('interviews');
    }
  }
}

function toggleNotificationDropdown(role, e) {
  if (e) e.stopPropagation();
  const schedPanel = document.getElementById('schedule-dropdown-panel');
  if (schedPanel) schedPanel.classList.remove('open');
  const schedBtn = document.getElementById('schedule-dropdown-btn');
  if (schedBtn) schedBtn.classList.remove('active');
  const candAcctPanel = document.getElementById('cand-account-dropdown-panel');
  if (candAcctPanel) candAcctPanel.classList.remove('open');
  const candAcctBtn = document.getElementById('cand-account-dropdown-btn');
  if (candAcctBtn) candAcctBtn.classList.remove('active');
  const acctPanel = document.getElementById('portal-account-panel');
  if (acctPanel) acctPanel.classList.remove('open');
  const acctBtn = document.getElementById('portal-account-btn');
  if (acctBtn) acctBtn.classList.remove('active');
  const panel = document.getElementById(`notif-dropdown-${role}`);
  if (!panel) return;
  panel.classList.toggle('open');
}

function markAllNotificationsRead(role) {
  const list = getFilteredNotificationsForRole(role);
  list.forEach(n => {
    n.unread = false;
  });
  saveAppState();
  const badge = document.getElementById(`notif-badge-${role}`);
  if (badge) badge.remove();
  document.querySelectorAll(`#notif-dropdown-${role} .notif-dropdown-item.unread`).forEach(el => {
    el.classList.remove('unread');
  });
  showToast('Đã đánh dấu đọc tất cả thông báo.', 'success');
}

document.addEventListener('click', e => {
  if (!e.target.closest('.notif-bell-wrap')) {
    document.querySelectorAll('.notif-dropdown-panel.open').forEach(p => p.classList.remove('open'));
  }
  if (!e.target.closest('.portal-account-dropdown-wrap')) {
    const acctPanel = document.getElementById('portal-account-panel');
    const acctBtn = document.getElementById('portal-account-btn');
    if (acctPanel) acctPanel.classList.remove('open');
    if (acctBtn) acctBtn.classList.remove('active');
  }
});

/* ==========================================================================
   MENU TÀI KHOẢN SỔ XUỐNG BÊN PHẢI & HEADER ĐỒNG BỘ CHO MỌI PHÂN QUYỀN
   ========================================================================== */

function togglePortalAccountDropdown(e) {
  if (e) e.stopPropagation();
  document.querySelectorAll('.notif-dropdown-panel.open').forEach(p => p.classList.remove('open'));
  const schedPanel = document.getElementById('schedule-dropdown-panel');
  if (schedPanel) schedPanel.classList.remove('open');
  const panel = document.getElementById('portal-account-panel');
  const btn = document.getElementById('portal-account-btn');
  if (!panel) return;
  const isOpen = panel.classList.toggle('open');
  if (btn) btn.classList.toggle('active', isOpen);
}

function closePortalAccountDropdown() {
  const panel = document.getElementById('portal-account-panel');
  const btn = document.getElementById('portal-account-btn');
  if (panel) panel.classList.remove('open');
  if (btn) btn.classList.remove('active');
}

const PORTAL_TAB_LABELS = {
  admin: {
    users: 'Quản lý tài khoản người dùng',
    rbac: 'Phân quyền & Ma trận Vai trò (RBAC)',
    catalogs: 'Ngành nghề, Khu vực KCN & Phúc lợi',
    jobs: 'Kiểm duyệt tin tuyển dụng',
    companies: 'Xác thực Mã số thuế doanh nghiệp',
    reviews: 'Giám sát Lịch hẹn & Đánh giá',
    reports: 'Xử lý Khiếu nại & Từ khóa 3 KHÔNG'
  },
  employer: {
    interviews: 'Ứng viên & Lịch phỏng vấn',
    chat: 'Hộp thư Chat với Ứng viên',
    jobs: 'Quản lý & Đăng tin tuyển dụng'
  }
};

function getPortalBreadcrumbLabel(role, tabKey) {
  const roleMap = PORTAL_TAB_LABELS[role === 'admin' ? 'admin' : 'employer'] || {};
  return roleMap[tabKey] || (role === 'admin' ? roleMap.users : roleMap.interviews) || '';
}

function setActivePortalHeaderTab(tabKey) {
  window.currentActivePortalTab = tabKey;
  const currentRole = appState.currentUser?.role === 'admin' ? 'admin' : 'employer';
  const bcCurrent = document.getElementById('portal-breadcrumb-current');
  if (bcCurrent) {
    bcCurrent.textContent = getPortalBreadcrumbLabel(currentRole, tabKey);
  }
}

function buildRoleAccountDropdownHtml(user, isFromSubfolder = true) {
  if (!user) return '';
  const role = user.role || 'employer';
  const basePrefix = isFromSubfolder ? '..' : '.';
  const isEmployer = role === 'employer';

  const avatarChar = isEmployer ? 'HR' : 'QT';
  const shortTitle = isEmployer
    ? escapeHtml(user.companyName || user.name)
    : escapeHtml(user.name || 'Quản trị viên');
  const adminRbacObj = !isEmployer ? getUserRbacRole(user) : null;
  const adminPermCount = !isEmployer ? getUserEffectivePermissions(user).length : 0;
  const subLabel = isEmployer
    ? `MST: ${escapeHtml(user.mst || '0108923456')}`
    : `${escapeHtml(adminRbacObj ? adminRbacObj.name : 'Quản trị hệ thống')} (${adminPermCount}/${ADMIN_PERMISSION_LIST.length} quyền)`;
  const isSuperAdminUser =
    !isEmployer &&
    (user.id === 'USR-ADMIN-1' ||
      user.rbacRoleId === 'ROLE-SUPER-ADMIN' ||
      adminPermCount === ADMIN_PERMISSION_LIST.length);

  const roleBadge = isEmployer
    ? '<span class="badge badge-sky" style="flex-shrink:0; white-space:nowrap;">Nhà tuyển dụng</span>'
    : isSuperAdminUser
      ? '<span class="badge badge-verified" style="flex-shrink:0; white-space:nowrap;">Super Admin</span>'
      : '<span class="badge badge-pending" style="flex-shrink:0; white-space:nowrap;">Kiểm duyệt viên</span>';

  const portalQuickLinks = isEmployer
    ? isFromSubfolder
      ? `
        <button type="button" class="portal-account-menu-link" onclick="closePortalAccountDropdown(); if(typeof openEmployerAccountModal==='function') openEmployerAccountModal()">
          <span>🏢 Hồ sơ Doanh nghiệp &amp; Tài khoản HR</span>
          <span style="font-size:11px; color:var(--cerulean-primary); font-weight:700;">Cài đặt →</span>
        </button>
        <button type="button" class="portal-account-menu-link" onclick="closePortalAccountDropdown(); if(typeof exportEmployerCandidatesCSV==='function') exportEmployerCandidatesCSV()">
          <span>📊 Xuất danh sách ứng viên (CSV)</span>
          <span style="font-size:11px; color:var(--ink-muted);">Tải file →</span>
        </button>
      `
      : `
        <a href="${basePrefix}/nha-tuyen-dung/index.html" class="portal-account-menu-link">
          <span>🏢 Mở Bàn làm việc Nhà tuyển dụng</span>
          <span style="font-size:11px; color:var(--cerulean-primary); font-weight:700;">Truy cập →</span>
        </a>
        <a href="${basePrefix}/nha-tuyen-dung/index.html?tab=chat" class="portal-account-menu-link">
          <span>💬 Hộp thư Chat với Ứng viên</span>
          <span style="font-size:11px; color:var(--ink-muted);">Mở ngay →</span>
        </a>
      `
    : isFromSubfolder
    ? `
        <button type="button" class="portal-account-menu-link" onclick="closePortalAccountDropdown(); if(typeof openAdminAccountModal==='function') openAdminAccountModal()">
          <span>⚙️ Tài khoản &amp; Đổi mật khẩu Admin</span>
          <span style="font-size:11px; color:var(--cerulean-primary); font-weight:700;">Cài đặt →</span>
        </button>
        <button type="button" class="portal-account-menu-link" onclick="closePortalAccountDropdown(); if(typeof exportAdminUsersCSV==='function') exportAdminUsersCSV()">
          <span>📊 Xuất báo cáo tài khoản (CSV)</span>
          <span style="font-size:11px; color:var(--ink-muted);">Tải file →</span>
        </button>
      `
    : `
        <a href="${basePrefix}/quan-tri-vien/index.html" class="portal-account-menu-link">
          <span>🛡️ Mở Trung tâm Quản trị &amp; Kiểm duyệt</span>
          <span style="font-size:11px; color:var(--cerulean-primary); font-weight:700;">Truy cập →</span>
        </a>
      `;

  const homeLinkHtml = isFromSubfolder
    ? `
        <div style="height:1px; background:var(--line-hairline); margin:4px 0;"></div>
        <a href="${basePrefix}/index.html" class="portal-account-menu-link">
          <span>🏠 Xem Trang chủ tìm việc</span>
          <span style="font-size:11px; color:var(--ink-muted);">Mở →</span>
        </a>
      `
    : '<div style="height:1px; background:var(--line-hairline); margin:4px 0;"></div>';

  return `
    <div class="portal-account-dropdown-wrap" id="portal-account-dropdown-wrap">
      <button type="button" class="portal-account-btn" id="portal-account-btn" onclick="togglePortalAccountDropdown(event)" title="Menu Tài khoản & Điều hướng">
        <span class="portal-account-avatar">${avatarChar}</span>
        <span class="portal-acct-meta">
          <span class="portal-acct-title">${shortTitle}</span>
        </span>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      <div class="portal-account-panel" id="portal-account-panel">
        <div class="portal-account-panel-head">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="min-width:0;">
              <div style="font-size:13.5px; font-weight:800; color:var(--ink-navy); line-height:1.3;">${shortTitle}</div>
              <div style="font-size:11.5px; color:var(--ink-body); margin-top:2px;">${escapeHtml(user.name)} &bull; ${escapeHtml(user.email || user.phone || '')}</div>
              <div style="font-size:11px; color:var(--jade-trust); font-weight:700; margin-top:2px;">${subLabel}</div>
            </div>
            ${roleBadge}
          </div>
        </div>
        <div class="portal-account-panel-body">
          ${portalQuickLinks}
          ${homeLinkHtml}
          <button type="button" class="portal-account-menu-link danger" onclick="logoutCurrentUser(${isFromSubfolder ? 'true' : 'false'})">
            <span>🚪 Đăng xuất khỏi hệ thống</span>
            <span style="font-size:11px;">Thoát</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderPortalHeader(portalTitle, portalSubtitle, activePortalUser = null) {
  const mount = document.getElementById('portal-top-header');
  if (!mount) return;

  const user = activePortalUser || appState.currentUser;
  const role = user?.role || 'employer';
  const isAdmin = role === 'admin';

  const defaultTab = isAdmin ? 'users' : 'interviews';
  const currentTab = window.currentActivePortalTab || defaultTab;

  const isSuperAdminHeader =
    isAdmin &&
    (user?.id === 'USR-ADMIN-1' ||
      user?.rbacRoleId === 'ROLE-SUPER-ADMIN' ||
      getUserEffectivePermissions(user).length === ADMIN_PERMISSION_LIST.length);

  const badgeHtml = isAdmin
    ? isSuperAdminHeader
      ? '<span class="portal-role-badge is-admin">SUPER ADMIN</span>'
      : '<span class="portal-role-badge is-employer">KIỂM DUYỆT VIÊN</span>'
    : '<span class="portal-role-badge is-employer">NHÀ TUYỂN DỤNG</span>';

  const rootLabel = isAdmin ? 'Hệ thống Quản trị' : 'Bàn làm việc Nhà tuyển dụng';
  const currentTabLabel = getPortalBreadcrumbLabel(role, currentTab);

  mount.innerHTML = `
    <header class="portal-topbar" id="sticky-portal-header">
      <div class="portal-topbar-inner">
        <div class="portal-brand">
          ${getViecLamVietLogoHtml('../index.html', 'vlvGradPortal')}
          ${badgeHtml}
        </div>

        <div class="portal-breadcrumb-bar" aria-label="Vị trí hiện tại">
          <span class="portal-bc-root">${rootLabel}</span>
          <span class="portal-bc-sep" aria-hidden="true">›</span>
          <span class="portal-bc-current" id="portal-breadcrumb-current">${escapeHtml(currentTabLabel)}</span>
        </div>

        <div class="portal-user-actions">
          <a href="../index.html" class="portal-home-link" title="Quay ra xem Trang chủ tìm việc">
            <span>🏠</span>
            <span class="portal-home-label">Trang chủ</span>
          </a>
          ${getNotificationBellHtml(role)}
          ${buildRoleAccountDropdownHtml(user, true)}
        </div>
      </div>
      <div class="header-scroll-progress" id="scroll-progress-bar"></div>
    </header>
  `;

  initStickyHeaderScroll();
}

/* ==========================================================================
   HIỆU ỨNG THANH HEADER KHI CUỘN & DI CHUỘT LÊN XUỐNG (TOÀN HỆ THỐNG)
   ========================================================================== */

function initStickyHeaderScroll() {
  const headerEl =
    document.querySelector('.candidate-header') ||
    document.querySelector('.portal-topbar') ||
    document.querySelector('.auth-top-nav');
  const progressBar = document.getElementById('scroll-progress-bar');

  const onScrollUpdate = () => {
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    if (headerEl) {
      if (scrollY > 12) {
        headerEl.classList.add('is-scrolled');
      } else {
        headerEl.classList.remove('is-scrolled');
      }
    }

    if (progressBar) {
      const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollY / docHeight) * 100)) : 0;
      progressBar.style.width = `${pct}%`;
    }
  };

  window.addEventListener('scroll', onScrollUpdate, { passive: true });
  onScrollUpdate();
}

document.addEventListener('DOMContentLoaded', () => {
  initStickyHeaderScroll();
  populateDynamicCatalogsInDOM();
  document.querySelectorAll('form').forEach(f => f.setAttribute('novalidate', 'novalidate'));
  syncFromMongoDB(false);
});

/* ==========================================================================
   XUẤT FILE BÁO CÁO EXCEL / CSV (DÙNG CHUNG CHO HR & ADMIN)
   ========================================================================== */

function downloadCSVFile(filename, headers, rows) {
  const escapeCsvCell = val => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csvLines = [headers.map(escapeCsvCell).join(','), ...rows.map(r => r.map(escapeCsvCell).join(','))];
  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   TIỆN ÍCH CHUNG (MODALS, TOAST, ESCAPE HTML)
   ========================================================================== */

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  clearFormValidationErrors(el);
  el.querySelectorAll('form').forEach(f => f.setAttribute('novalidate', 'novalidate'));
  el.classList.add('open');
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast-item ${type}`;
  toast.innerHTML = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
