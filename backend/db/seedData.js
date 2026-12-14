/* ==========================================================================
   DB/SEEDDATA.JS — DỮ LIỆU KHỞI TẠO GỐC CHO MONGODB (vieclamviet_db)
   Quản lý tập trung toàn bộ 13 Collections (Không còn gán cứng trên HTML)
   ========================================================================== */

const crypto = require('crypto');

function hashSeedUserPassword(userId, rawPassword) {
  const digest = crypto
    .createHash('sha256')
    .update(`vlv_pepper_2026|${String(userId || '')}|${String(rawPassword || '')}`, 'utf8')
    .digest('hex');
  return `sha256_v1$${digest}`;
}

function getMasterSeedData() {
  const categories = [
    {
      id: 'CAT-01',
      name: 'Lao động phổ thông / KCN',
      icon: '🏭',
      description: 'Công nhân lắp ráp, vận hành dây chuyền, đóng gói, kiểm hàng QC tại các KCN',
      order: 1,
      active: true
    },
    {
      id: 'CAT-02',
      name: 'Kỹ thuật / Cơ khí',
      icon: '⚙️',
      description: 'Kỹ thuật viên SMT, bảo trì máy CNC, điện công nghiệp, khuôn mẫu',
      order: 2,
      active: true
    },
    {
      id: 'CAT-03',
      name: 'Văn phòng / Hành chính',
      icon: '📋',
      description: 'Nhân sự C&B, kế toán nội bộ, hành chính tổng hợp, thu mua vật tư',
      order: 3,
      active: true
    },
    {
      id: 'CAT-04',
      name: 'IT / Công nghệ',
      icon: '💻',
      description: 'IT Helpdesk nhà máy, quản trị mạng LAN, phần mềm MES/ERP',
      order: 4,
      active: true
    },
    {
      id: 'CAT-05',
      name: 'Kho vận / Logistics',
      icon: '🚚',
      description: 'Nhân viên kho, lái xe nâng, điều phối xuất nhập khẩu, giao nhận',
      order: 5,
      active: true
    },
    {
      id: 'CAT-06',
      name: 'May mặc / Chế biến',
      icon: '🧵',
      description: 'Công nhân may công nghiệp, cắt mẫu, chế biến thực phẩm sạch',
      order: 6,
      active: true
    }
  ];

  const locations = [
    {
      id: 'LOC-01',
      name: 'Hà Nội / KCN Bắc Thăng Long',
      region: 'Miền Bắc',
      industrialZone: 'KCN Bắc Thăng Long, Quang Minh, Nội Bài',
      active: true
    },
    {
      id: 'LOC-02',
      name: 'Bắc Ninh / KCN Yên Phong',
      region: 'Miền Bắc',
      industrialZone: 'KCN Yên Phong, Tiên Sơn, Quế Võ, VSIP Bắc Ninh',
      active: true
    },
    {
      id: 'LOC-03',
      name: 'Hải Phòng / KCN Tràng Duệ',
      region: 'Miền Bắc',
      industrialZone: 'KCN Tràng Duệ, VSIP Hải Phòng, Đình Vũ',
      active: true
    },
    {
      id: 'LOC-04',
      name: 'Đà Nẵng',
      region: 'Miền Trung',
      industrialZone: 'KCN Hòa Khánh, Liên Chiểu, Khu Công nghệ cao',
      active: true
    },
    {
      id: 'LOC-05',
      name: 'Bình Dương / KCN VSIP',
      region: 'Miền Nam',
      industrialZone: 'KCN VSIP 1-2, Mỹ Phước, Sóng Thần',
      active: true
    },
    {
      id: 'LOC-06',
      name: 'Đồng Nai / KCN Amata',
      region: 'Miền Nam',
      industrialZone: 'KCN Amata, Biên Hòa 2, Long Thành, Nhơn Trạch',
      active: true
    },
    {
      id: 'LOC-07',
      name: 'TP. Hồ Chí Minh',
      region: 'Miền Nam',
      industrialZone: 'Khu Công nghệ cao Q.9, KCX Tân Thuận, Tân Bình',
      active: true
    }
  ];

  const perkTags = [
    {
      id: 'PERK-01',
      label: 'Có xe đưa đón',
      keyword: 'Có xe đưa đón',
      active: true
    },
    {
      id: 'PERK-02',
      label: 'Bao cơm / Hỗ trợ trọ',
      keyword: 'Bao cơm',
      active: true
    },
    {
      id: 'PERK-03',
      label: 'Không cần kinh nghiệm',
      keyword: 'Không yêu cầu kinh nghiệm',
      active: true
    },
    {
      id: 'PERK-04',
      label: 'Phỏng vấn ngoài giờ',
      keyword: 'Phỏng vấn ngoài giờ',
      active: true
    },
    {
      id: 'PERK-05',
      label: 'Đóng BHXH ngay',
      keyword: 'BHXH',
      active: true
    }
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

  const rolePermissions = [
    {
      id: 'ROLE-SUPER-ADMIN',
      name: 'Super Admin (Quản trị tối cao)',
      baseRole: 'admin',
      isSystem: true,
      badgeClass: 'badge-verified',
      description: 'Toàn quyền điều hành hệ thống, phân quyền nhân sự quản trị và quản lý 13 Collections MongoDB.',
      permissions: [
        'perm_users',
        'perm_rbac',
        'perm_catalogs',
        'perm_jobs',
        'perm_companies',
        'perm_reviews',
        'perm_reports',
        'perm_database'
      ]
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
      passwordHash: hashSeedUserPassword(u.id, u.password || 'ViecLam@2026')
    };
    delete copy.password;
    return copy;
  });

  const jobs = [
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
      shuttleRoute: 'Có tuyến xe đưa đón miễn phí từ Đông Anh, Sóc Sơn, Cầu Thăng Long, Mỹ Đình',
      rating: 4.9,
      reviewCount: 42,
      perks: ['Bao cơm 2 bữa', 'Có xe đưa đón', 'Đóng BHXH từ tháng đầu', 'Thưởng chuyên cần 800k', 'Phỏng vấn ngoài giờ'],
      desc: 'Vận hành và giám sát máy gắn linh kiện tự động SMT trong phòng sạch tiêu chuẩn Nhật Bản. Được đào tạo bài bản 2 tuần đầu hưởng nguyên lương.',
      requirements: 'Tốt nghiệp THPT trở lên, chịu khó, không yêu cầu kinh nghiệm sâu (có tổ trưởng hướng dẫn).',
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
      shuttleRoute: 'Xe đưa đón nội thành Hà Nội & Ký túc xá điều hòa miễn phí cho công nhân ở tỉnh',
      rating: 4.9,
      reviewCount: 42,
      perks: ['Không yêu cầu kinh nghiệm', 'Bao cơm giữa ca', 'Có xe đưa đón', 'Ký túc xá miễn phí', 'Nhận việc ngay'],
      desc: 'Lắp ráp linh kiện tai nghe, kiểm tra ngoại quan sản phẩm trên băng chuyền ngồi trong môi trường điều hòa mát mẻ.',
      requirements: 'Nam/Nữ 18 - 40 tuổi, sức khỏe tốt, có CCCD gốc nhận việc ngay trong ngày.',
      status: 'APPROVED',
      riskFlag: null,
      iconType: 'chip'
    },
    {
      id: 'JOB-103',
      employerUserId: 'USR-EMP-2',
      title: 'Nhân viên Điều phối Kho & Vận hành Xe nâng Điện',
      company: 'Công ty Cổ phần Logistics Á Châu',
      mst: '3702459812',
      verifiedMst: true,
      category: 'Kho vận / Logistics',
      location: 'Bình Dương / KCN VSIP',
      salaryMin: 11,
      salaryMax: 15,
      shiftType: 'Ca hành chính (08:00 - 17:00)',
      shuttleRoute: 'Hỗ trợ xăng xe 600.000đ/tháng + Phụ cấp nhà trọ 700.000đ/tháng',
      rating: 4.8,
      reviewCount: 31,
      perks: ['Bao cơm trưa', 'Phụ cấp xăng xe & nhà trọ', 'Lương tháng 13 + Thưởng quý', 'Đóng BHXH ngay', 'Phỏng vấn ngoài giờ'],
      desc: 'Sắp xếp kiện hàng điện tử lên kệ kho thông minh, quét mã vạch xuất nhập kho bằng máy PDA cầm tay.',
      requirements: 'Ưu tiên ứng viên biết lái xe nâng hoặc đã từng làm kho (chưa có chứng chỉ công ty hỗ trợ đào tạo).',
      status: 'APPROVED',
      riskFlag: null,
      iconType: 'truck'
    },
    {
      id: 'JOB-104',
      employerUserId: 'USR-EMP-1',
      title: 'Chuyên viên IT Helpdesk & Quản trị Thiết bị Nhà máy',
      company: 'Công ty TNHH Điện tử VinaTech',
      mst: '0108923456',
      verifiedMst: true,
      category: 'IT / Công nghệ',
      location: 'Bắc Ninh / KCN Yên Phong',
      salaryMin: 14,
      salaryMax: 19,
      shiftType: 'Thứ 2 – Thứ 6 (Nghỉ T7, CN)',
      shuttleRoute: 'Xe đưa đón tuyến Hà Nội (Cầu Giấy - Long Biên) ↔ KCN Yên Phong hàng ngày',
      rating: 4.9,
      reviewCount: 42,
      perks: ['Có xe đưa đón Hà Nội - Bắc Ninh', 'Nghỉ Thứ 7 & Chủ Nhật', 'Bảo hiểm sức khỏe PVI', 'Thưởng hiệu suất'],
      desc: 'Hỗ trợ người dùng văn phòng & xưởng sản xuất, bảo trì hệ thống mạng LAN, máy in mã vạch barcode và máy chấm công.',
      requirements: 'Tốt nghiệp Cao đẳng/Đại học chuyên ngành CNTT, Điện tử viễn thông; giao tiếp nhiệt tình.',
      status: 'APPROVED',
      riskFlag: null,
      iconType: 'code'
    },
    {
      id: 'JOB-105',
      employerUserId: 'USR-EMP-2',
      title: 'Chuyên viên Hành chính Nhân sự & Chấm công (C&B)',
      company: 'Tập đoàn Sản xuất Xanh EcoPlast',
      mst: '0314567890',
      verifiedMst: true,
      category: 'Văn phòng / Hành chính',
      location: 'TP. Hồ Chí Minh',
      salaryMin: 12,
      salaryMax: 16,
      shiftType: 'Giờ hành chính (08:00 - 17:15)',
      shuttleRoute: 'Phụ cấp gửi xe + Cơm trưa văn phòng tự chọn',
      rating: 4.7,
      reviewCount: 24,
      perks: ['Bao cơm trưa', 'Đóng BHXH full lương', 'Du lịch hàng năm', 'Phỏng vấn ngoài giờ'],
      desc: 'Tổng hợp bảng chấm công ca kíp, thực hiện thủ tục BHXH cho người lao động và tiếp đón ứng viên phỏng vấn.',
      requirements: 'Thành thạo Excel cơ bản, cẩn thận, có từ 6 tháng kinh nghiệm hành chính nhân sự.',
      status: 'APPROVED',
      riskFlag: null,
      iconType: 'office'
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
      perks: ['Phụ cấp độc hại', 'Đóng BHXH ngay', 'Thưởng sáng kiến kỹ thuật', 'Bao cơm'],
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
      perks: ['Phụ cấp ca đêm 30%', 'Bao cơm 2 bữa', 'Có xe đưa đón'],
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
      riskFlag: 'Cảnh báo vi phạm 3 KHÔNG: Phát hiện từ khóa cấm "đặt cọc", "việc nhẹ lương cao", "đa cấp" & Chưa có MST',
      iconType: 'alert'
    }
  ];

  const interviews = [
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
  ];

  const companies = [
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
  ];

  const reports = [
    {
      id: 'REP-1',
      time: '10 phút trước',
      reporter: 'Lê Hoàng Nam (SĐT: 0978***112)',
      targetCompany: 'Trung tâm Môi giới Việc Nhanh Đại Phát',
      reason: 'Yêu cầu đóng phí đặt cọc / tiền đồng phục',
      detail: 'Nhắn tin qua điện thoại yêu cầu chuyển khoản trước 350.000đ phí giữ chỗ và làm thẻ nhân viên.',
      status: 'OPEN'
    }
  ];

  const notifications = [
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
  ];

  const messages = [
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
      jobId: 'JOB-105',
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
  ];

  const companyReviews = [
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
  ];

  return {
    categories,
    locations,
    perkTags,
    bannedKeywords,
    rolePermissions,
    users,
    jobs,
    interviews,
    companies,
    reports,
    notifications,
    messages,
    companyReviews
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getMasterSeedData };
}
