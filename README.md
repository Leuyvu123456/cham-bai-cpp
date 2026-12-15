# ⚡ CHẤM BÀI C++ THI HSG — AI Code Judge

![C++](https://shields.io)
![Gemini AI](https://shields.io)
![Architecture](https://shields.io)
![UI](https://shields.io)

> **Trợ lý giám khảo AI chuyên biệt cho luyện thi Học sinh giỏi (HSG) & Chuyên Tin.**  
> Phân tích thuật toán, dò lỗi biên, đánh giá độ phức tạp Big-O và sinh test tự động theo thời gian thực ngay trên trình duyệt.

---

## ✨ Tính năng nổi bật

* 🚀 **Phản hồi thời gian thực (SSE Streaming):** Kết nối trực tiếp luồng `streamGenerateContent` từ Gemini API, hiển thị kết quả chấm bài mượt mà từng ký tự với độ trễ cực thấp.
* 🎯 **Hệ thống chấm thi chuẩn 5 phần:**
  1. **Điểm & Subtask:** Ước lượng điểm số chi tiết theo từng ràng buộc dữ liệu của đề bài.
  2. **Bắt lỗi & Test biên:** Chỉ ra các trường hợp dễ mất điểm (tràn số `long long`, chia cho `0`, biên mảng, `TLE`/`MLE`).
  3. **Độ phức tạp Big-O:** Phân tích tĩnh độ phức tạp thời gian và không gian của thuật toán.
  4. **Code chuẩn 10/10:** Đề xuất lời giải tối ưu nhất theo chuẩn **C++17 / C++20**.
  5. **Sinh Test & Ôn tập:** Tự động tạo bộ test hiểm hóc để tự kiểm thử và gợi ý hướng tối ưu hóa.
* 🖼️ **Nhập đề đa phương thức:** Hỗ trợ dán trực tiếp văn bản đề bài hoặc tải lên file/ảnh chụp đề thi.
* 💾 **Lưu trữ cục bộ thông minh:** Tự động lưu lịch sử các lần chấm vào `localStorage`, giúp xem lại bài giải và nhận xét bất cứ lúc nào mà không tốn thêm lượt gọi API.
* 🎨 **Giao diện Dark Glassmorphism Bento:** Thiết kế hiện đại, tối ưu không gian hiển thị và bảo vệ mắt khi luyện code cường độ cao.

---

## 🛠️ Công nghệ & Kiến trúc

* **Frontend:** Single-file Vanilla HTML5, CSS3 (Glassmorphism & Bento Grid), JavaScript (ES6+).
* **AI Engine:** Google Gemini API (Tối ưu hóa cho gói **Free Tier** với chế độ *Chấm kỹ* & *Sinh test*).
* **Storage:** Trình duyệt `localStorage` (Không cần cài đặt Database hay Backend).

---

## 🚀 Hướng dẫn sử dụng

1. **Mở ứng dụng:** Tải tệp `.html` từ kho lưu trữ này về máy tính và mở trực tiếp bằng trình duyệt web.
2. **Chạy thử code C++ ngay lập tức:** Dán code (hoặc bấm **Template**), nhập dữ liệu vào ô **Custom Input** và bấm **Chạy thử** để biên dịch bằng Wandbox.
3. **Kích hoạt Giám khảo AI:**
   * Lấy **Gemini API Key (gói Free)** trực tiếp tại [Google AI Studio](https://aistudio.google.com/api-keys) và dán vào thanh cấu hình.
   * Dán đề bài hoặc tải ảnh đề, chọn chuẩn **C++17 / C++20** rồi nhấn **CHẤM BÀI**.

---

## 🔒 Bảo mật & Quyền riêng tư

* **100% Client-Side:** Ứng dụng chạy hoàn toàn trên trình duyệt cá nhân, không đi qua bất kỳ máy chủ trung gian nào.
* **An toàn API Key:** Mã API Key của bạn được lưu cục bộ trong `localStorage` của trình duyệt và gửi trực tiếp tới Google thông qua header `x-goog-api-key`.
