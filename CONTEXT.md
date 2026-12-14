# BỐI CẢNH DỰ ÁN VIECLAMVIET (PROJECT CONTEXT)
> **Cập nhật:** 13/11/2026  
> **Tên dự án:** Cổng Thông Tin & Tuyển Dụng Lao Động Toàn Diện — **ViecLamViet (Việc Thật • Lương Thật)**  
> **Cơ sở dữ liệu:** MongoDB Localhost (`mongodb://127.0.0.1:27017/vieclamviet_db`)  
> **Máy chủ Backend:** Node.js + Express (`http://localhost:3000`)  

---

## 1. MỤC TIÊU & TỔNG QUAN HỆ THỐNG
ViecLamViet là nền tảng tìm việc làm và tuyển dụng chuyên sâu dành cho **người lao động phổ thông, công nhân khu công nghiệp, kỹ thuật viên và nhân sự văn phòng** khắp Việt Nam, vận hành trên nguyên tắc cốt lõi **Cam kết 3 KHÔNG**:
1. **Không thu phí ứng viên:** Miễn phí 100% từ tạo hồ sơ, kết nối đến khi nhận việc.
2. **Không đa cấp, việc ảo:** 100% doanh nghiệp phải có Mã số thuế (MST) và địa chỉ nhà máy xác thực.
3. **Không mập mờ tiền lương:** Mọi vị trí đều niêm yết khoảng lương số rõ ràng kèm phụ cấp và tuyến xe đưa đón.

---

## 2. KIẾN TRÚC KỸ THUẬT & CƠ SỞ DỮ LIỆU MONGODB

### 2.1. Ngăn xếp công nghệ (Tech Stack)
- **Frontend:** HTML5, CSS3 tân tiến (Design System hiện đại, Responsive đa màn hình), Vanilla JavaScript module hóa, không phụ thuộc thư viện cồng kềnh.
- **Backend API:** Node.js (v24), Express (v5), Mongoose (v9), CORS.
- **Database:** **MongoDB** (Port `27017`), Tên database: **`vieclamviet_db`**.
- **Kết nối MongoDB Compass:** Chuỗi kết nối chuẩn: `mongodb://localhost:27017/`.

### 2.2. Chi tiết 13 Collections trong `vieclamviet_db` (Xóa bỏ hoàn toàn code cứng / hardcode)
1. **`categories`**: Danh mục Ngành nghề / Nghề nghiệp (Icon, Tên, Mô tả, Thứ tự, Trạng thái hiển thị).
2. **`locations`**: Danh mục Tỉnh thành & Khu công nghiệp (Tên, Vùng miền, Danh sách Cụm KCN trọng điểm).
3. **`perk_tags`**: Nhãn Phúc lợi & Tiện ích chuẩn để lọc nhanh (`Có xe đưa đón`, `Bao cơm`, `Không cần kinh nghiệm`...).
4. **`banned_keywords`**: Bộ từ khóa cấm "3 KHÔNG" (`đặt cọc`, `thu phí`, `phí giữ chỗ`, `đa cấp`, `việc nhẹ lương cao`...).
5. **`role_permissions`**: Danh mục Nhóm vai trò & Ma trận Phân quyền chi tiết RBAC (`ROLE-SUPER-ADMIN`, `ROLE-MOD-JOBS`, `ROLE-MOD-CORP`, `ROLE-EMPLOYER`, `ROLE-CANDIDATE` và các nhóm tùy chỉnh).
6. **`users`**: Toàn bộ tài khoản người dùng gắn với vai trò và phân quyền RBAC (`rbacRoleId` + `customPermissions`).
7. **`jobs`**: Danh mục tin tuyển dụng (Lương min-max, Ca làm, Tuyến xe đưa đón, MST, Trạng thái duyệt).
8. **`interviews`**: Lịch hẹn phỏng vấn toàn sàn (Có snapshot CV, ngày giờ, hình thức, trạng thái kể cả `CANCELLED`).
9. **`companies`**: Hồ sơ doanh nghiệp và trạng thái xác thực MST (`VERIFIED`, `PENDING`, `REJECTED`).
10. **`company_reviews`**: Đánh giá và chấm điểm sao thực tế (chỉ tiếp nhận từ tài khoản Người lao động xác thực `role === 'candidate'`, chặn khách vãng lai & tài khoản doanh nghiệp đối thủ).
11. **`reports`**: Báo cáo khiếu nại vi phạm 3 KHÔNG (chỉ tiếp nhận từ tài khoản Người lao động xác thực `role === 'candidate'`, gắn `reporterUserId` + `jobId`, chống spam trùng lặp; chặn khách vãng lai & tài khoản doanh nghiệp khác).
12. **`notifications`**: Chuông thông báo thời gian thực phân bổ theo vai trò người dùng.
13. **`messages`**: Hộp thư tin nhắn trò chuyện 2 chiều giữa Nhà tuyển dụng (HR) và Ứng viên.

### 2.3. Cơ chế đồng bộ dữ liệu 2 chiều (Sync Mechanism)
- `GET /api/health`: Kiểm tra trạng thái kết nối MongoDB và số lượng bản ghi 13 collections.
- `GET /api/bootstrap`: Nạp trực tiếp toàn bộ 13 collections từ MongoDB vào ứng dụng web khi tải trang.
- `POST /api/sync`: Ghi đè / cập nhật tự động lên MongoDB khi người dùng thực hiện thao tác Thêm / Sửa / Xóa.
- `POST /api/reset-seed`: Khôi phục lại toàn bộ dữ liệu gốc chuẩn hóa vào MongoDB (yêu cầu quyền RBAC `perm_database`).

---

## 3. CẤU TRÚC THƯ MỤC DỰ ÁN (TÁCH RÕ BACKEND & FRONTEND)
```
d:\Demo-WebsiteTimViecLamChoNguoiLaoDong\
│
├── backend\                       # TẦNG MÁY CHỦ API & CƠ SỞ DỮ LIỆU MONGODB
│   ├── server.js                  # Backend Express + Mongoose + Nodemailer SMTP + Google OAuth 2.0
│   ├── models\
│   │   └── collections.js         # Định nghĩa 13 Mongoose Schemas & Models (vieclamviet_db)
│   └── db\
│       └── seedData.js            # Dữ liệu gốc 13 collections chuẩn hóa để khởi tạo MongoDB
│
├── frontend\                      # TẦNG GIAO DIỆN NGƯỜI DÙNG (4 PHÂN HỆ WEB)
│   ├── index.html                 # 1. Phân hệ Dành cho Người tìm việc (Trang chủ)
│   ├── candidate.js               # Logic ứng viên: Tìm việc, CV 1-Chạm, Chấm điểm % độ khớp, Đặt lịch, Chat HR, Tính lương 2026
│   ├── candidate.css              # Giao diện Trang chủ, Bảng việc làm & Tờ khai CV 1-Chạm
│   │
│   ├── shared\
│   │   ├── global.css             # Hệ thống màu sắc, typography, nút bấm, modal, thông báo lỗi tiếng Việt
│   │   └── store.js               # Logic dùng chung: Đồng bộ MongoDB, xác thực form, RBAC, thông báo, logo
│   │
│   ├── dang-nhap\
│   │   ├── index.html             # 2. Cổng Xác thực: Mật khẩu (Email/SĐT), OTP Gmail thật, Quên mật khẩu Gmail, Google OAuth 2.0, Khóa chống dò MK
│   │   └── auth.css               # Giao diện cổng xác thực cân đối 2 cột & responsive Mobile/Desktop
│   │
│   ├── nha-tuyen-dung\
│   │   ├── index.html             # 3. Bàn làm việc Nhà tuyển dụng (HR Dashboard)
│   │   ├── employer.js            # Logic HR: Xử lý lịch hẹn, Chat ứng viên, Đăng tin quét 3K, Đề xuất Ngành/KCN
│   │   └── employer.css           # Giao diện Bàn làm việc doanh nghiệp
│   │
│   └── quan-tri-vien\
│       ├── index.html             # 4. Trung tâm Quản trị viên (Admin Portal)
│       ├── admin.js               # Logic Admin: Quản lý 13 Collections MongoDB, Duyệt đề xuất Ngành/KCN, Duyệt tin, MST, 3K, RBAC Mức 2
│       └── admin.css              # Giao diện Trung tâm Quản trị
│
├── package.json                   # Cấu hình dự án & dependencies (npm start -> node backend/server.js)
├── .env.example                   # Mẫu biến môi trường cấu hình Gmail SMTP & Google Client ID
├── pytest.ini                     # Cấu hình chạy kiểm thử tự động Pytest + Playwright
├── CONTEXT.md                     # Tài liệu bối cảnh, kiến trúc & tiến độ dự án
│
├── tests\                         # Bộ kiểm thử hệ thống tự động (API, RBAC, UI, E2E 2-Actor, Security & Defect Audit)
│   ├── conftest.py
│   ├── test_01_api_and_sync.py
│   ├── test_02_auth_and_rbac.py
│   ├── test_03_candidate_portal.py
│   ├── test_04_interview_and_chat_e2e.py
│   ├── test_05_employer_and_admin.py
│   ├── test_06_security_and_defect_audit.py
│   └── test_07_rbac_and_catalog_proposals.py
│
└── qa-agent\                      # Môi trường Python QA Agent (.venv + Playwright + Pytest)
```

---

## 4. CHI TIẾT CÁC PHÂN HỆ VÀ TÍNH NĂNG ĐÃ HOÀN THÀNH

### 4.1. Phân hệ Người tìm việc (`/index.html`)
- **Bảng tin việc làm:** Tự động lọc theo Từ khóa, Địa điểm, Khoảng lương, Ngành nghề (lấy động từ MongoDB) và Nhãn phúc lợi (`Có xe đưa đón`, `Bao cơm`, `Việc đã lưu`...).
- **Tờ khai CV 1-Chạm:** Điền thông tin với các nút bấm gợi ý nhanh, xem trước dạng tờ khai tiêu chuẩn, tính năng in/tải PDF.
- **Chấm điểm độ khớp CV (% Phù hợp):** Thuật toán tự động đối chiếu chức danh, kỹ năng và địa chỉ trong CV với từng việc làm để chấm điểm từ 70% – 99%.
- **Đặt lịch phỏng vấn:** Ứng viên chọn ngày, khung giờ rảnh (Ca sáng, Ca chiều, Ngoài giờ tan ca) và hình thức (Trực tiếp hoặc Phỏng vấn trực tuyến / Gọi điện).
- **Huỷ hẹn 2 chiều:** Ứng viên có thể bấm "Huỷ hẹn" kèm lý do. Hệ thống cập nhật trạng thái `CANCELLED`, gửi thông báo cho HR và hiển thị trong tab Huỷ hẹn của HR.
- **Công cụ Tính lương GROSS ↔ NET chuẩn Pháp luật 2026 & Tăng ca KCN:** Hỗ trợ chuyển đổi 2 chiều `GROSS → NET` và `NET → GROSS`, chọn kỳ quy định (`Từ 01/01/2026` biểu thuế 5 bậc theo NĐ 161/2026/NĐ-CP, NĐ 293/2025/NĐ-CP, NQ 110/2025/UBTVQH15, Luật 109/2025/QH15 & `01/07/2025 - 31/12/2025` biểu thuế 7 bậc), 3 bảng diễn giải chi tiết, chặn số âm bằng tiếng Việt, bảng ghi chú vùng lương tối thiểu và Câu hỏi thường gặp (FAQ).
- **Khung Chat nổi với HR:** Hộp thư tin nhắn nổi góc phải màn hình, hỗ trợ gửi CV và đặt lịch ngay trong khung chat.
- **Bảo vệ chống giả mạo Báo cáo 3 KHÔNG & Đánh giá:** Khóa chặt các thao tác Báo cáo vi phạm 3 KHÔNG, Đánh giá môi trường doanh nghiệp và Đặt lịch phỏng vấn chỉ dành riêng cho tài khoản **Ứng viên (`candidate`)** đã đăng nhập (chặn khách vãng lai & ngăn doanh nghiệp đối thủ chơi xấu nhau, kèm bộ lọc chống gửi trùng spam).

### 4.2. Phân hệ Nhà tuyển dụng (`/nha-tuyen-dung/index.html`)
- **Quản lý ứng viên & Lịch hẹn:** Bộ lọc 5 trạng thái (`Tất cả`, `Chờ duyệt`, `Đã xác nhận`, `Đạt / Nhận việc`, `Huỷ hẹn`).
- **Thao tác tuyển dụng của HR:** Đồng ý lịch, Đề xuất dời giờ phỏng vấn mới, Chốt "Đạt phỏng vấn / Nhận việc", Từ chối, Xuất danh sách ứng viên (file CSV).
- **Hộp thư Chat với Ứng viên:** Nhắn tin trao đổi 2 chiều trực tiếp, cung cấp các mẫu phản hồi nhanh (Xác nhận lịch, Báo điểm đón xe buýt...).
- **Quản lý & Soạn tin tuyển dụng + Menu chọn nhiều Phúc lợi:** Đăng tin mới và sửa tin với menu tích chọn nhiều Quyền lợi & Phụ cấp đồng bộ từ MongoDB (`perk_tags`). Tự động quét đối chiếu với bộ từ khóa cấm "3 KHÔNG".
- **Đề xuất Ngành nghề (`categories`) & Khu công nghiệp (`locations`) mới chờ Admin duyệt:** Khi HR đăng tin, cập nhật hồ sơ nhà máy hoặc đăng ký tài khoản doanh nghiệp mới mà chưa thấy Ngành nghề hoặc KCN trên hệ thống, HR có thể bấm **`+ Đề xuất ngành mới`** / **`+ Đề xuất KCN mới`**. Đề xuất được lưu vào MongoDB ở trạng thái `approvalStatus: 'PENDING'`, `active: false` (ẩn trên bộ lọc công khai của ứng viên nhưng cho phép chính HR đó chọn ngay để gửi tin tuyển dụng không bị gián đoạn).

### 4.3. Phân hệ Quản trị viên (`/quan-tri-vien/index.html` — Phân quyền RBAC & 7 tính năng nâng cấp)
1. **Quản lý Danh mục Ngành nghề (`categories`) & Duyệt đề xuất từ HR:** Thêm, Sửa, Bật/Tắt ẩn hiện, Xóa ngành nghề; tự động đẩy các đề xuất mới từ Doanh nghiệp (`⏳ Chờ Admin duyệt`) lên đầu bảng kèm banner thông báo và các nút **`✓ Duyệt mở`**, **`Sửa & Duyệt`** (tự động đồng bộ đổi tên sang tin đăng), **`Từ chối`**.
2. **Quản lý Khu vực & KCN (`locations`) + Phúc lợi chuẩn (`perk_tags`):** Quản lý tỉnh thành, cụm KCN, xét duyệt đề xuất KCN mới của nhà máy và quản lý nhãn phúc lợi lọc nhanh. Ngay khi Admin duyệt mở, dữ liệu tự động xuất hiện trên toàn bộ bộ lọc Trang chủ.
3. **Kiểm duyệt Đánh giá Doanh nghiệp (`company_reviews`) & Giám sát Lịch hẹn toàn sàn (`interviews`):** Giám sát tất cả các cuộc phỏng vấn trên hệ thống (bao gồm lịch đã huỷ), gỡ lịch hẹn ảo/spam; kiểm duyệt và xóa đánh giá bôi nhọ/spam.
4. **Quản lý Bộ từ khóa cấm "3 KHÔNG" (`banned_keywords`):** Quản lý từ khóa theo mức độ nghiêm trọng; có nút **`🔍 Quét lại toàn bộ tin đăng`** để rà soát toàn bộ tin tuyển dụng trong database.
5. **Nâng cấp Bảng Duyệt tin, Xác thực MST & Cài đặt Tài khoản Admin:** Hiển thị nhãn cảnh báo nếu tin tuyển dụng đang gắn Ngành nghề/KCN đề xuất mới; tự động kiểm tra quyền `perm_catalogs` khi duyệt tin đi kèm danh mục mới; chặn tuyệt đối việc duyệt niêm yết tin nếu doanh nghiệp chưa xác thực MST (`PENDING`), bị đình chỉ MST (`REJECTED`) hoặc nội dung vẫn chứa từ khóa vi phạm 3 KHÔNG; tự động tạm ẩn (`PAUSED`) các tin đang niêm yết nếu Admin đình chỉ MST doanh nghiệp.
6. **Phân quyền Chi tiết Mức 2 (`role_permissions` — RBAC Matrix) & Bảo vệ API Reset:** Quản lý nhóm vai trò (`Super Admin` 8/8 quyền, `Kiểm duyệt viên` 3/8 quyền, hoặc tạo nhóm quyền tùy chỉnh), ghi đè quyền riêng trên từng tài khoản Admin, và khóa cứng API `POST /api/reset-seed` chỉ cho phép tài khoản Quản trị viên có quyền `perm_database` (chặn cả Kiểm duyệt viên giới hạn quyền).
7. **Đồng bộ Đánh giá Thực tế & Chống Mạo danh MST:** Huy hiệu `★` trên thẻ việc làm Trang chủ đồng bộ trực tiếp với số lượng & điểm trung bình từ `company_reviews`, bấm vào mở ngay khu vực đánh giá (hỗ trợ chọn `1★–5★`, kiểm tra tối thiểu 8 ký tự, mỗi người lao động chỉ lưu 1 đánh giá/doanh nghiệp chống spam); chặn đăng ký tài khoản Doanh nghiệp trùng MST hoặc dùng MST đang bị đình chỉ.

### 4.4. Cổng Xác thực Đa phương thức & Bảo mật Đăng nhập (`/dang-nhap/index.html`)
- **Quên mật khẩu & Đặt lại mật khẩu mới qua OTP Gmail thật (`nodemailer` + MongoDB):** Gửi mã OTP 6 chữ số thực tế qua `smtp.gmail.com` về hộp thư Email của người dùng (thời hạn 5 phút, đếm ngược gửi lại 30 giây, hủy mã khi nhập sai 5 lần hoặc tráo Email), kiểm tra checklist mật khẩu mạnh theo thời gian thực, chặn đặt trùng mật khẩu cũ, băm SHA-256 và cập nhật trực tiếp lên collection `users` của MongoDB.
- **Đăng nhập không cần mật khẩu qua Mã OTP Gmail thật & Google OAuth 2.0 (`accounts.google.com`):** Hỗ trợ Người lao động và Nhân sự HR đăng nhập nhanh qua mã OTP gửi về Gmail hoặc cửa sổ xác thực Google OAuth 2.0 chính thức (tự động tạo tài khoản Ứng viên trên MongoDB nếu là Gmail mới lần đầu đăng nhập); khóa chặt RBAC không cho phép tài khoản Quản trị viên (`admin`) hoặc tài khoản đang bị khóa (`LOCKED`) bỏ qua bước mật khẩu chuẩn. Giữ đăng nhập truyền thống bằng **Email hoặc Số điện thoại (SĐT) + Mật khẩu**.
- **Bảo mật chống dò mật khẩu & Cảnh báo Caps Lock:** Tự động phát hiện và cảnh báo khi đang bật phím `Caps Lock` lúc gõ mật khẩu; đếm số lần nhập sai mật khẩu thực tế (không phạt oan khi để trống ô nhập) và tự động tạm khóa nút Đăng nhập 30 giây kèm đồng hồ đếm ngược khi sai quá 5 lần liên tiếp; tự động hủy mã OTP nếu nhập sai quá 5 lần hoặc phát hiện tráo đổi Email/SĐT sau khi nhận mã.
- **Tài khoản đã ghi nhớ trên thiết bị & Chế độ Thuyết trình:** Lưu chữ ký phiên mật khẩu (`passwordHash` signature) của các tài khoản đã chọn ghi nhớ để vào lại 1 chạm (tự động thu hồi nếu mật khẩu bị đổi và luôn bắt nhập lại mật khẩu đối với tài khoản Admin); tích hợp nút **`🧪 Ẩn tài khoản mẫu Demo`** trên thanh điều hướng để chuyển sang giao diện sản phẩm thực tế khi thuyết trình / báo cáo.

---

## 5. DANH SÁCH TÀI KHOẢN MẪU KIỂM THỬ (TEST ACCOUNTS)
> **Mật khẩu dùng chung cho tất cả tài khoản:** `ViecLam@2026`  
> *(Quy chuẩn mật khẩu: Có chữ HOA + Ký tự đặc biệt + Tối thiểu 6 ký tự + Không chứa dấu cách)*

| Vai trò | Họ và tên | Email đăng nhập | Số điện thoại | Ghi chú |
| :--- | :--- | :--- | :--- | :--- |
| **Super Admin** | Ban Kiểm Duyệt ViecLamViet | `admin@vieclamviet.vn` | `0999888777` | Toàn quyền 8/8 quyền hệ thống, quản lý 13 Collections MongoDB |
| **Kiểm duyệt viên** | Nguyễn Thu Trang (Kiểm duyệt viên) | `moderator@vieclamviet.vn` | `0988777666` | Nhóm `ROLE-MOD-JOBS` (3/8 quyền: Duyệt tin, Lịch hẹn, 3 KHÔNG) |
| **Nhà tuyển dụng** | Trần Minh Quân (HR Manager) | `hr@vinatech.vn` | `0901234567` | Công ty TNHH Điện tử VinaTech (MST: 0108923456) |
| **Nhà tuyển dụng** | Lê Thu Hà (Phòng Nhân sự) | `hr@achau.vn` | `0908889999` | Công ty Cổ phần Logistics Á Châu (MST: 3702459812) |
| **Ứng viên tìm việc** | Nguyễn Văn An | `an.nguyen@gmail.com` | `0987654321` | Kỹ thuật viên SMT (KCN Bắc Thăng Long) |
| **Ứng viên tìm việc** | Trần Thị Mai Hương | `huong.tran@gmail.com` | `0912345678` | Kiểm hàng QC / Kho (KCN VSIP Bình Dương) |
| **Ứng viên tìm việc** | Phạm Hoàng Sơn | `son.pham@gmail.com` | `0977112233` | IT Helpdesk nhà máy (KCN Yên Phong Bắc Ninh) |

---

## 6. LỆNH VẬN HÀNH & KIỂM TRA HỆ THỐNG
- **Khởi động Server (phục vụ cả Backend API & Frontend trên cổng 3000):**
  ```powershell
  npm start
  # hoặc: node backend/server.js
  ```
- **Khôi phục lại dữ liệu mẫu gốc vào MongoDB:**
  ```powershell
  npm run seed
  # hoặc: node backend/server.js --reseed
  ```
- **Kiểm thử tự động toàn hệ thống (Pytest + Playwright E2E):**
  ```powershell
  .\qa-agent\.venv\Scripts\python.exe -m pytest tests -v
  ```
- **Địa chỉ truy cập trình duyệt:**
  - Trang chủ ứng viên: `http://localhost:3000/index.html`
  - Cổng đăng nhập/đăng ký: `http://localhost:3000/dang-nhap/index.html`
  - Bàn làm việc Nhà tuyển dụng: `http://localhost:3000/nha-tuyen-dung/index.html`
  - Trung tâm Quản trị viên (Admin): `http://localhost:3000/quan-tri-vien/index.html`
