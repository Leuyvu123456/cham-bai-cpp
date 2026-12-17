# HSG Code Grader

Nền tảng luyện tập và chấm bài lập trình C++ phục vụ ôn thi Học sinh giỏi Tin học (THCS / THPT / VOI), tích hợp trình soạn thảo **CodeMirror**, đánh giá mã nguồn bằng **Gemini API** (JSON chuẩn 8 phần) và hiển thị công thức toán học **KaTeX**.

## Tính năng chính

- **Trình soạn thảo C++ chuyên dụng:** CodeMirror hỗ trợ tô sáng cú pháp, quản lý nhiều tab/phiên bài làm (`js/sessions.js`), chỉnh cỡ chữ, tự động format và lint cơ bản.
- **Biên dịch & chạy thử C++:**
  - Chế độ cục bộ qua `server.py` (`g++` trên máy, hỗ trợ giới hạn `time_limit_ms` từ `0.2s` đến `10.0s`).
  - Chế độ compiler online (phù hợp khi chạy bản tĩnh trên GitHub Pages).
- **Chấm bài & phân tích bằng Gemini AI:**
  - Đánh giá có cấu trúc (Tổng quan, Subtasks, Độ phức tạp Time/Space, Lỗi, Test sai, Code tối ưu, Gợi ý từng bước, Sinh test).
  - Tự động thử model dự phòng theo `FALLBACK_CHAIN` khi gặp lỗi `429` / `404` / `RESOURCE_EXHAUSTED`.
- **Hiển thị công thức toán học KaTeX (`js/math.js`):**
  - Hỗ trợ đầy đủ `$...$`, `\(...\)`, `$$...$$`, `\[...\]`.
  - Bảo vệ code block C++ khỏi bị parse thành LaTeX và tự chuẩn hóa các biểu thức Big-O thô (ví dụ `O(N^2 * sqrt(max(A_i)))`).
  - Có trang kiểm thử độc lập `math-test.html`.
- **Công cụ hỗ trợ HSG:** So sánh code Diff LCS (`js/diff.js`), Command Palette (`Ctrl+K`), công cụ ước lượng Big-O / TLE / MLE không cần API (`js/complexity.js`), lịch sử bài làm & thống kê tiến bộ (`localStorage`).

## Cấu trúc thư mục

```text
hsg-code-grader/
├── index.html          # Giao diện chính
├── math-test.html      # Trang kiểm thử hiển thị KaTeX
├── server.py           # Backend biên dịch C++ cục bộ (tùy chọn)
├── .gitignore          # Loại trừ file tạm, cache, biến môi trường khi push Git
├── css/
│   ├── theme.css
│   ├── layout.css
│   └── components.css
└── js/
    ├── config.js       # Hằng số, khóa localStorage, cấu hình mặc định
    ├── storage.js      # Lưu trữ & thống kê lịch sử học tập
    ├── editor.js       # CodeMirror & format/lint C++
    ├── compiler.js     # Giao tiếp server.py / compiler online
    ├── gemini.js       # Prompt & gọi Gemini API (kèm fallback model)
    ├── math.js         # Pipeline Markdown + DOMPurify + KaTeX
    ├── diff.js         # So sánh code theo dòng (LCS)
    ├── sessions.js     # Quản lý nhiều tab bài làm
    ├── complexity.js   # Công cụ ước lượng Big-O / TLE / MLE
    ├── palette.js      # Command Palette (Ctrl+K)
    ├── renderer.js     # Render báo cáo AI & Markdown
    └── app.js          # Khởi tạo ứng dụng & sự kiện UI
```

## Cách chạy

### 1. Chạy cục bộ (có compiler `g++`)
Yêu cầu: **Python 3** và **g++ (GCC)**.

```bash
python3 server.py
```

Sau đó mở file `index.html` trên trình duyệt (hoặc truy cập địa chỉ mà `server.py` hiển thị trong terminal).

### 2. Triển khai lên GitHub Pages (chỉ web tĩnh)
1. Push thư mục dự án lên repository GitHub.
2. Vào **Settings → Pages** → chọn branch `main` và thư mục `/ (root)` → **Save**.
3. Sau khi deploy, lưu ý: GitHub Pages không chạy được `server.py`, hãy chuyển sang chế độ compiler online trong ứng dụng nếu muốn biên dịch C++ trực tiếp.

## Lưu ý bảo mật & API Key

- Dự án **không chứa sẵn API Key**. Mỗi người dùng tự nhập Gemini API Key của mình trong bảng cài đặt; key chỉ lưu cục bộ trong `localStorage` của trình duyệt và **không** xuất ra khi sao lưu JSON.
- Nếu tự host `server.py` công khai trên Internet, cần bổ sung sandbox/giới hạn tài nguyên (Docker, cgroup, rate limit) vì server thực thi mã nguồn C++ do người dùng gửi lên.

## Kiểm thử công thức toán học

Mở `math-test.html` trên trình duyệt để kiểm tra 8 biểu thức KaTeX bắt buộc, chuẩn hóa Big-O thô, bảng Markdown, code block C++ và fallback khi LaTeX sai cú pháp.
