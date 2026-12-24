<div align="center">

<!-- Header Banner động -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:667eea,100:764ba2&height=200&section=header&text=cham-bai-cpp&fontSize=70&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=File%20ch%E1%BA%A5m%20code%20HSG%20t%C3%ADch%20h%E1%BB%A3p%20AI&descAlignY=58&descSize=22" width="100%"/>

<!-- Chữ chạy động -->
<a href="https://github.com/Leuyvu123456/cham-bai-cpp">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=22&pause=1000&color=A855F7&center=true&vCenter=true&width=600&lines=Ch%E1%BA%A5m+b%C3%A0i+C%2B%2B+t%E1%BB%B1+%C4%91%E1%BB%99ng+%E2%9A%A1;H%E1%BB%97+tr%E1%BB%A3+%C3%B4n+thi+H%E1%BB%8Dc+Sinh+Gi%E1%BB%8Fi+%F0%9F%8F%86;T%C3%ADch+h%E1%BB%A3p+AI+ph%C3%A2n+t%C3%ADch+code+%F0%9F%A4%96;Giao+di%E1%BB%87n+web+tr%E1%BB%B1c+quan,+d%E1%BB%85+d%C3%B9ng+%F0%9F%9A%80" alt="Typing SVG" />
</a>

<br/>

<!-- Badges -->
![GitHub Repo size](https://img.shields.io/github/repo-size/Leuyvu123456/cham-bai-cpp?style=for-the-badge&color=8b5cf6&logo=github)
![GitHub last commit](https://img.shields.io/github/last-commit/Leuyvu123456/cham-bai-cpp?style=for-the-badge&color=ec4899&logo=git)
![GitHub stars](https://img.shields.io/github/stars/Leuyvu123456/cham-bai-cpp?style=for-the-badge&color=f59e0b&logo=starship)
![License](https://img.shields.io/badge/Status-Active-22c55e?style=for-the-badge&logo=checkmarx)

<br/>

<!-- Tech Stack Badges -->
![JavaScript](https://img.shields.io/badge/JavaScript-59%25-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![CSS](https://img.shields.io/badge/CSS-23.2%25-1572B6?style=flat-square&logo=css3&logoColor=white)
![HTML](https://img.shields.io/badge/HTML-15.2%25-E34F26?style=flat-square&logo=html5&logoColor=white)
![Python](https://img.shields.io/badge/Python-2.6%25-3776AB?style=flat-square&logo=python&logoColor=white)

</div>

---

## ✨ Giới thiệu

**cham-bai-cpp** là công cụ **chấm code C++ dành cho ôn luyện Học Sinh Giỏi (HSG)** tích hợp **trí tuệ nhân tạo (AI)**. Dự án kết hợp giao diện web hiện đại cùng backend gọn nhẹ để hỗ trợ việc chạy thử, chấm điểm và phân tích mã nguồn nhanh chóng.

---

## 🚀 Tính năng nổi bật

- ⚡ **Chấm bài tự động:** Hỗ trợ kiểm tra kết quả bài làm C++ nhanh gọn.
- 🤖 **Tích hợp AI:** Phân tích, nhận xét và gợi ý tối ưu code trực tiếp.
- 🌐 **Giao diện Web trực quan:** Viết bằng HTML/CSS/JS thuần, dễ tùy biến và triển khai.
- 🔌 **Kiến trúc gọn nhẹ:** Kèm theo `server.py` và module `worker-vnoj` tiện lợi.

---

## 📂 Cấu trúc thư mục

```text
cham-bai-cpp/
├── 📁 css/            # Định dạng giao diện người dùng
├── 📁 js/             # Xử lý logic phía client & tương tác AI
├── 📁 worker-vnoj/    # Worker xử lý chấm bài / kết nối VNOJ
├── 📄 index.html      # Trang giao diện chính
└── 🐍 server.py       # Máy chủ Python backend
```
---

## 🛠️ Cài đặt & Khởi chạy

### Yêu cầu
- Chỉ cần một trình duyệt web hiện đại (Chrome, Edge, Firefox...).
- *(Tùy chọn)* Tài khoản **Cloudflare** (miễn phí) nếu muốn tự deploy worker kết nối VNOJ riêng.
- *(Tùy chọn)* **Python 3.x** nếu muốn chạy qua `server.py` cục bộ.

### Các bước chạy nhanh

1. **Tải mã nguồn về máy** *(chọn 1 trong 2 cách)*:
   - **Cách 1 — Tải file ZIP (đơn giản nhất):** Nhấn nút **Code** (màu xanh lá ở đầu trang) → chọn **Download ZIP** → giải nén thư mục ra máy.
   - **Cách 2 — Dùng Git:**
     ```bash
     git clone [https://github.com/Leuyvu123456/cham-bai-cpp.git](https://github.com/Leuyvu123456/cham-bai-cpp.git)
     cd cham-bai-cpp
     ```

2. **Khởi chạy ứng dụng:**
   - Mở trực tiếp file **`index.html`** bằng trình duyệt web là có thể sử dụng ngay!
   - *(Lưu ý: Nếu cần chạy qua local server để tránh giới hạn trình duyệt, có thể mở Terminal tại thư mục dự án và chạy `python server.py`.)*

---

## 🎮 Hướng dẫn sử dụng chi tiết

### 1. Chấm code C++ & Phân tích AI
| Bước | Thao tác | Mô tả |
| :---: | :--- | :--- |
| **1** | **Nhập / Chọn đề bài** | Dán đề bài HSG hoặc chọn bài tập cần luyện tập. |
| **2** | **Nhập mã nguồn C++** | Viết hoặc dán code `.cpp` của bạn vào trình soạn thảo. |
| **3** | **Chấm bài & Xem AI nhận xét** | Nhấn nút chạy/chấm để kiểm tra kết quả, đồng thời nhận phân tích lỗi sai, độ phức tạp thuật toán và gợi ý tối ưu từ AI. |

### 2. Theo dõi tiến độ với CP Tracker
- **Thêm bài tập / nền tảng:** Nhập thông tin hoặc handle tài khoản luyện thi của bạn trên giao diện **CP Tracker** để đồng bộ và quản lý các bài đã làm.
- **Theo dõi lịch sử & thống kê:** Xem lại số bài đã giải, các dạng bài còn yếu (Quy hoạch động, Đồ thị, Số học...) và tiến độ ôn luyện HSG hằng ngày.
- **Lên kế hoạch ôn tập:** Dựa vào thống kê để tập trung cày lại các chuyên đề hay bị sai hoặc chưa đạt AC.

### 3. Kết nối VNOJ qua Cloudflare Worker (`worker-vnoj`)
Vì trình duyệt bị chặn **CORS** khi gọi trực tiếp dữ liệu từ VNOJ, dự án sử dụng **Cloudflare Worker** làm proxy trung gian:

1. **Tạo Worker trên Cloudflare:**
   - Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com/) → vào **Workers & Pages** → **Create** → **Create Worker**.
   - Đặt tên cho worker (ví dụ: `vnoj-proxy`) rồi bấm **Deploy**.
2. **Dán mã nguồn worker:**
   - Nhấn **Edit code**, xóa code mặc định và dán toàn bộ nội dung file trong thư mục **`worker-vnoj/`** vào.
   - Nhấn **Deploy** để lưu và lấy đường dẫn worker (dạng `https://ten-worker.tai-khoan.workers.dev`).
3. **Cấu hình vào Web:**
   - Mở file cấu hình trong thư mục **`js/`** (hoặc ô nhập Worker URL trên giao diện cài đặt nếu có), dán đường dẫn Cloudflare Worker vừa tạo vào.
   - Lưu lại và tải lại `index.html` để hệ thống bắt đầu lấy dữ liệu / chấm bài từ VNOJ mượt mà.

---

## 💡 Mẹo nhỏ
- **Tránh lỗi dính link khi copy:** Code C++ nhớ `#include` đầy đủ thư viện chuẩn (như `<iostream>` hoặc `<bits/stdc++.h>`).
- **Tối ưu thời gian chạy:** Với bài HSG giới hạn chặt, hãy thêm `ios::sync_with_stdio(false); cin.tie(nullptr);`.
- **Dán lệnh sạch trên GitHub:** Khi tự sửa file README, hãy dùng `Ctrl + Shift + V` để tránh GitHub tự biến link trong khung code thành dạng Markdown `[url](url)`.

---

## 📊 Tỉ lệ ngôn ngữ

| Ngôn ngữ | Tỉ lệ |
| :--- | :---: |
| 🟨 **JavaScript** | `59.0%` |
| 🟦 **CSS** | `23.2%` |
| 🟧 **HTML** | `15.2%` |
| 🐍 **Python** | `2.6%` |

---

## 👤 Tác giả

<div align="center">

[![GitHub](https://img.shields.io/badge/GitHub-Leuyvu123456-181717?style=for-the-badge&logo=github)](https://github.com/Leuyvu123456)

<sub>⭐ Nếu thấy dự án hữu ích, đừng quên cho repo một ngôi sao nhé!</sub>

</div>

<!-- Footer Banner động -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:764ba2,100:667eea&height=120&section=footer" width="100%"/>
