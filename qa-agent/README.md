# Prototype QA Agent (Python + Direct LLM Tool Use + Pytest Self-Healing)

Prototype hiện thực hóa trọn vẹn lộ trình **Hướng 1 (Xây dựng QA Agent dựa trên LLM có sẵn với Tool Use trực tiếp)** và **Bộ Đánh giá Agent (First-run, Coverage, Mutation Testing)** bằng Python thuần, gọn nhẹ, dễ đọc và dễ mở rộng.

---

## 1. Kiến trúc ánh xạ theo 5 bước

```text
qa-agent/
├── main.py                  # CLI đầu vào: nhận file/hàm Python + yêu cầu User Story
├── agent.py                 # [Bước 5] Vòng lặp Agentic & Feedback Loop (tự đọc lỗi -> sửa test -> chạy lại)
├── prompts.py               # [Bước 4] System Prompt vai trò Kỹ sư QA & định dạng bảng Test Case chuẩn
├── tools.py                 # [Bước 3] Công cụ: read_source_file, write_test_file (kèm check AST), run_pytest (+coverage)
├── providers.py             # [Bước 2] Gọi trực tiếp LLM API với Tool Use (Gemini, OpenAI/Ollama, Claude + Demo)
├── evaluator.py             # [Đánh giá] First-run rate, Line Coverage & AST Mutation Testing tự động
├── examples/
│   ├── job_utils.py         # Module nghiệp vụ mẫu (tính lương ca kíp, chấm điểm hồ sơ, kiểm tra SĐT)
│   └── buggy_allowance.py   # Module gài sẵn lỗi biên (> thay vì >=) để thử khả năng săn bug thật của Agent
└── generated_tests/         # Đầu ra: test_<module>.py và báo cáo report_<module>.md
```

---

## 2. Chạy thử ngay (Môi trường `.venv` đã được cài đặt sẵn `pytest` & `pytest-cov`)

### Cách A: Chạy thử luồng 5 bước ngay lập tức (không cần API key)
Chế độ `--demo` mô phỏng suy luận của LLM nhưng chạy **100% công cụ thật** (`read_source_file` -> ghi bản nháp lỗi -> chạy `pytest` thấy fail & thiếu coverage -> tự sửa lại test -> chạy `pytest` đạt 100% coverage -> chạy AST Mutation Testing):

```powershell
.\qa-agent\.venv\Scripts\python.exe .\qa-agent\main.py --demo
```

### Cách B: Chạy với LLM thật (Gemini / OpenAI / Claude / Ollama)
1. Sao chép file cấu hình `.env`:
   ```powershell
   Copy-Item .\qa-agent\.env.example .\qa-agent\.env
   ```
2. Điền 1 trong các API key vào `qa-agent/.env` (`GEMINI_API_KEY`, `OPENAI_API_KEY`, hoặc `ANTHROPIC_API_KEY`).
3. Đưa bất kỳ file/hàm Python nào vào cho Agent kiểm thử:
   ```powershell
   # Kiểm thử toàn bộ module job_utils.py
   .\qa-agent\.venv\Scripts\python.exe .\qa-agent\main.py .\qa-agent\examples\job_utils.py

   # Tập trung kiểm thử 1 hàm cụ thể kèm User Story
   .\qa-agent\.venv\Scripts\python.exe .\qa-agent\main.py .\qa-agent\examples\job_utils.py `
     -f calculate_shift_pay `
     -r "Người lao động đi làm đủ 26 ngày công trở lên phải được cộng thưởng chuyên cần 300,000đ"

   # Thử khả năng phát hiện bug thật & chống False Positive trên hàm có lỗi biên
   .\qa-agent\.venv\Scripts\python.exe .\qa-agent\main.py .\qa-agent\examples\buggy_allowance.py
   ```

---

## 3. Cơ chế Đánh giá Agent (`evaluator.py`)

Sau mỗi phiên chạy, hệ thống tự động tổng hợp bảng điểm vào cuối file `generated_tests/report_<module>.md`:
1. **First-run Executable & Pass Rate**: Bộ test sinh ra ở lượt đầu có hợp lệ cú pháp và chạy được ngay không.
2. **Feedback Loop Iterations**: Số vòng Agent phải tự đọc traceback để sửa code test.
3. **Code Coverage (`pytest-cov`)**: Phần trăm dòng lệnh được phủ và danh sách dòng bị bỏ sót.
4. **AST Mutation Testing**: Tự động tạo các bản đột biến trong thư mục tạm (đảo `>=` thành `>`, `+` thành `-`, `==` thành `!=`...) và chạy lại bộ `pytest` để tính **Mutation Score (%)** — chỉ ra chính xác dòng code nào tuy đã có coverage nhưng assertion còn lỏng!

---

## 4. Hướng mở rộng tiếp theo (API -> UI -> RAG)

1. **Mở rộng kiểm thử API**: Thêm công cụ `send_http_request(method, url, json_body)` vào `tools.py` để Agent gọi trực tiếp REST API và sinh `pytest` kiểm thử status code / JSON schema.
2. **Mở rộng kiểm thử Giao diện (UI) cho dự án Web Tìm Việc**: Cài thêm `pytest-playwright` và bổ sung tool chụp DOM selector của `index.html` để Agent tự sinh kịch bản kiểm thử luồng tìm việc & ứng tuyển.
3. **Bổ sung RAG (Hướng 2)**: Nhúng `context.md`, tài liệu API và lịch sử bug vào cơ sở dữ liệu vector (ChromaDB / FAISS), sau đó thêm tool `search_project_docs(query)` vào `ToolBox` để Agent tra cứu quy tắc nghiệp vụ trước khi thiết kế test case.
