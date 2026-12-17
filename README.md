<div align="center">

# 🧠 HSG Code Grader

**Nền tảng luyện tập, biên dịch và chấm bài C++ tích hợp AI dành cho Học sinh giỏi Tin học (THCS / THPT / VOI)**

[https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white]
[https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white]
[https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black]
[https://img.shields.io/badge/C++-17%2F20-00599C?style=for-the-badge&logo=cplusplus&logoColor=white]
[https://img.shields.io/badge/Gemini_API-AI_Judge-4285F4?style=for-the-badge&logo=google&logoColor=white]
[https://img.shields.io/badge/KaTeX-LaTeX_Math-329894?style=for-the-badge]

</div>

---

## ✨ Giới thiệu

**HSG Code Grader** kết hợp trình soạn thảo **CodeMirror**, trình biên dịch **C++** (cục bộ qua `server.py` hoặc online), hệ thống phân tích & chấm bài bằng **Gemini API** (JSON chuẩn 8 phần) và bộ render công thức toán học **KaTeX** trong một giao diện **Dark Glassmorphism** hiện đại.

Dự án chạy thuần **HTML/CSS/JS** (không cần npm/build), bảo toàn dữ liệu người dùng cục bộ trong `localStorage`.

---

## 🚀 Tính năng nổi bật

| Biểu tượng | Tính năng | Mô tả |
| :---: | :--- | :--- |
| 💻 | **C++ IDE chuyên dụng** | CodeMirror tô sáng cú pháp, quản lý nhiều tab/phiên bài làm (`sessions.js`), chỉnh cỡ chữ (`A-`/`A+`), tự động format và lint cơ bản. |
| ⚙️ | **Biên dịch & chạy thử C++** | Hỗ trợ chạy cục bộ bằng `g++` qua `server.py` (tùy chỉnh `time_limit_ms` từ `0.2s` đến `10.0s`) hoặc chế độ compiler online trên GitHub Pages. |
| 🤖 | **Chấm bài bằng Gemini AI** | Xuất báo cáo JSON 8 phần: *Tổng quan, Subtasks, Độ phức tạp Time/Space, Lỗi, Test sai, Code tối ưu, Gợi ý từng bước, Sinh test*. Tự động chuyển model dự phòng (`FALLBACK_CHAIN`) khi gặp lỗi `429` / `404` / `RESOURCE_EXHAUSTED`. |
| ∑ | **Render toán học KaTeX** | Hỗ trợ đầy đủ `$...$`, `\(...\)`, `$$...$$`, `\[...\]`; bảo vệ code block C++ khỏi bị parse thành LaTeX và tự chuẩn hóa Big-O thô (VD: `O(N^2 * sqrt(max(A_i)))` → $O(N^2 \cdot \sqrt{\max(A_i)})$). |
| 🔀 | **So sánh code Diff (LCS)** | Đối chiếu code cũ và code tối ưu từng dòng (`+/-`), tự thoát XSS và có fallback tuyến tính cho file lớn. |
| ⏱️ | **Ước lượng Big-O / TLE / MLE** | Công cụ tính số phép toán (`O(1)` đến `O(2^N)`) và dung lượng mảng `int[]` / `long long[]` theo giới hạn `N`, **không tốn API**. |
| ⌨️ | **Command Palette (`Ctrl+K`)** | Mở nhanh thao tác, công cụ ước lượng Big-O và chèn snippet C++ mẫu. |
| 📊 | **Lịch sử & Thống kê học tập** | Lưu lịch sử chấm bài, lọc theo điểm/thời gian, biểu đồ SVG tiến bộ và tổng hợp dạng lỗi thường gặp ngay trong `localStorage`. |

---

## 🛠️ Hướng dẫn cài đặt & khởi chạy

### Cách 1: Chạy trực tiếp trên trình duyệt / GitHub Pages (Web tĩnh)

1. Mở repo trên GitHub → vào **Settings → Pages**.
2. Chọn **Branch:** `main`, **Folder:** `/ (root)` → bấm **Save**.
3. Đợi khoảng 1 phút rồi mở đường dẫn GitHub Pages được cấp.

> **Lưu ý:** GitHub Pages chỉ chạy file tĩnh nên **không chạy được `server.py`**. Để biên dịch C++ ngay trên web, hãy chuyển sang chế độ **Compiler Online** trong giao diện.

### Cách 2: Chạy cục bộ kèm `g++` (Khuyên dùng khi luyện thi)

**Yêu cầu:** Máy đã cài **Python 3** và **g++ (GCC)**.

```bash
# 1. Tải repo về máy
git clone [https://github.com/Leuyvu123456/cham-bai-cpp.git](https://github.com/Leuyvu123456/cham-bai-cpp.git)
cd cham-bai-cpp

# 2. Chạy server biên dịch cục bộ
python3 server.py
```

Sau đó mở file `index.html` trên trình duyệt (hoặc truy cập địa chỉ mà `server.py` hiển thị trong terminal).

---

## 📖 Hướng dẫn sử dụng chi tiết

### Bước 1: Thiết lập Gemini API Key
1. Mở bảng cấu hình API ở thanh tiêu đề.
2. Dán **Gemini API Key** của bạn (lấy từ Google AI Studio) → chọn model mong muốn.
3. API Key chỉ được lưu cục bộ trong `localStorage` của trình duyệt bạn và **không** bị xuất ra khi sao lưu lịch sử JSON.

### Bước 2: Nhập đề bài & viết code C++
1. Dán đề bài vào khung **Đề bài** (có nút chuyển đổi **Sửa / Xem trước Markdown + KaTeX**).
2. Viết code C++ trong khung **CodeMirror**.
   - Bấm **`+`** trên thanh tab để mở nhiều bài cùng lúc.
   - **Double-click** vào tên tab để đổi tên bài (VD: `bai1.cpp`).
   - Bấm **`Ctrl+K`** để mở Command Palette (mở nhanh công cụ Big-O, chèn mẫu code, đổi giao diện...).

### Bước 3: Biên dịch & chạy thử test
1. Nhập `Input` mẫu (hoặc chọn test trích xuất từ báo cáo AI).
2. Chọn chế độ **Local (`server.py`)** nếu đang chạy trên máy, hoặc **Online** nếu dùng web tĩnh.
3. Bấm **Chạy thử** để kiểm tra kết quả biên dịch, stdout, lỗi runtime hoặc thời gian chạy.
4. Nếu có nhiều test sai, dùng nút **Chạy lại tất cả test sai** sau khi sửa code.

### Bước 4: Chấm bài & đọc báo cáo AI
1. Bật/tắt tùy chọn **Chấm kỹ (Deep Think)**, **Gợi ý từng bước**, hoặc **Sinh test** nếu cần.
2. Bấm **Chấm bài** để gửi đề bài + code C++ + kết quả chạy thử (nếu có) tới Gemini AI.
3. Đọc kết quả theo các tab:
   - **Tổng quan:** Điểm số, nhận xét thuật toán, bảng Subtasks, gợi ý và lộ trình học tập.
   - **Độ phức tạp:** Time/Space hiện tại và kỳ vọng hiển thị chuẩn KaTeX.
   - **Lỗi:** Danh sách lỗi phân loại theo mức độ (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`).
   - **Test sai:** Các test biên/phản ví dụ dễ gây WA hoặc TLE.
   - **Code tối ưu:** Code C++ đề xuất kèm **Diff** so sánh từng dòng với code của bạn.
   - **Sinh test:** Code `gen.cpp` + `trau.cpp` dùng để stress-test.

### Bước 5: Theo dõi tiến bộ & kiểm thử toán học
- Mở **Lịch sử** để lọc bài cũ theo điểm/thời gian hoặc xem tab **Thống kê** (biểu đồ điểm số và các dạng lỗi hay gặp).
- Mở công cụ **Ước lượng Big-O** từ header (hoặc `Ctrl+K`) để kiểm tra nhanh `N`, Time Limit và Memory Limit trước khi code.
- Bấm nút **In / Xuất PDF** để lưu báo cáo A4 phục vụ ôn tập.

---

## 🧪 Kiểm thử hiển thị công thức toán học

Mở file **`math-test.html`** trực tiếp trên trình duyệt để kiểm tra:
- ✅ Đủ **8 biểu thức KaTeX bắt buộc** (căn lồng nhau `O(N^2 \sqrt{\max(A_i)})`, tổng `\sum`, phân số `\frac`, `\max`, `\Theta`, ...).
- ✅ Chuẩn hóa các biểu thức Big-O thô dạng văn bản.
- ✅ Markdown hỗn hợp: tiếng Việt + inline + block nhiều dòng + bảng + code block C++ + thoát ký tự tiền tệ `\$100` + fallback khi LaTeX sai cú pháp.

---

## 📁 Cấu trúc thư mục

```text
cham-bai-cpp/
├── index.html          # Giao diện chính
├── math-test.html      # Trang kiểm thử hiển thị KaTeX
├── server.py           # Backend biên dịch C++ cục bộ (tùy chọn)
├── .gitignore          # Loại trừ file tạm, cache, .env khi push Git
├── css/
│   ├── theme.css       # Bảng màu & biến giao diện
│   ├── layout.css      # Bố cục Bento Grid & responsive
│   └── components.css  # Component, modal, KaTeX dark mode & print CSS
└── js/
    ├── config.js       # Hằng số, khóa localStorage, FALLBACK_CHAIN
    ├── storage.js      # Lưu trữ & thống kê lịch sử học tập
    ├── editor.js       # CodeMirror & format/lint C++
    ├── compiler.js     # Giao tiếp server.py / compiler online
    ├── gemini.js       # System prompt, gọi Gemini API & fallback model
    ├── math.js         # Pipeline Markdown + DOMPurify + KaTeX
    ├── diff.js         # So sánh code theo dòng (LCS)
    ├── sessions.js     # Quản lý nhiều tab bài làm
    ├── complexity.js   # Công cụ ước lượng Big-O / TLE / MLE
    ├── palette.js      # Command Palette (Ctrl+K)
    ├── renderer.js     # Render báo cáo AI & Markdown
    └── app.js          # Khởi tạo ứng dụng & sự kiện UI
```

---

## 🔒 Bảo mật & lưu ý

- **Không chứa sẵn API Key:** Repo sạch hoàn toàn khỏi thông tin bí mật. Mỗi người dùng tự quản lý key riêng trong trình duyệt.
- **Không dùng `eval()` & chống XSS:** Dữ liệu từ AI đi qua `DOMPurify` và thoát HTML trước khi hiển thị.
- **Tự host `server.py`:** Chỉ nên chạy cục bộ trên máy cá nhân. Nếu đưa lên VPS/server công khai, hãy bọc trong sandbox (Docker, giới hạn CPU/RAM, rate limit) vì server thực thi mã nguồn C++ do người dùng gửi lên.

---

<div align="center">

Được thiết kế cho hành trình chinh phục các kỳ thi **HSG Tin học & VOI** 🏆

</div>
