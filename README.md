<!-- Animated Header Banner (XML-safe: no raw '&' / %26 inside text/desc) --> <div align="center"> <img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:060b16,40:1d4ed8,75:22d3ee,100:6366f1&height=210&section=header&text=HSG%20TIN%20C%2B%2B%20%7C%20CP%20TRACKER&fontSize=42&fontColor=f8fafc&fontAlignY=38&animation=fadeIn&desc=AI%20Grader%20%E2%80%A2%20Gen%20Test%209%20Schemas%20%E2%80%A2%20Stress%20Test%20-O0%20%E2%80%A2%20CF%20%2F%20VNOJ%20Radar&descAlignY=60&descSize=16&descColor=e0f2fe" alt="HSG TIN C++ | CP TRACKER Banner" />

<!-- Animated Typing Text --> <a href="https://leuyvu123456.github.io/cham-bai-cpp/"> <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=19&duration=2600&pause=900&color=22D3EE&center=true&vCenter=true&width=780&lines=Luy%E1%BB%87n+thi+HSG+Tin+h%E1%BB%8Dc+C%2B%2B17+th%E1%BB%B1c+chi%E1%BA%BFn+ngay+tr%C3%AAn+tr%C3%ACnh+duy%E1%BB%87t+%E2%9A%A1;Gen+Test+9+Schemas+%E2%80%A2+Seeded+PRNG+%E2%80%A2+BigInt+Edge+Cases+%F0%9F%94%A5;Stress+Test+1+ch%E1%BA%A1m+v%E1%BB%9Bi+-O0+si%E1%BA%BFt+TLE+%E2%80%A2+Ch%E1%BA%A5m+AI+7+g%C3%B3c+nh%C3%ACn+%F0%9F%A4%96;CP+Tracker+Codeforces+%2F+VNOJ+ho%C3%A0n+to%C3%A0n+mi%E1%BB%85n+ph%C3%AD+%F0%9F%9A%80" alt="Typing SVG" /> </a>

<br/>

<!-- Badges --> <p> <a href="https://leuyvu123456.github.io/cham-bai-cpp/"> <img src="https://img.shields.io/badge/LIVE%20DEMO-GitHub%20Pages-22D3EE?style=for-the-badge&logo=githubpages&logoColor=060B16" alt="Live Demo" /> </a> <img src="https://img.shields.io/badge/C%2B%2B-11%20%7C%2014%20%7C%2017%20%7C%2020-00599C?style=for-the-badge&logo=cplusplus&logoColor=white" alt="C++ Standards" /> <img src="https://img.shields.io/badge/Stress%20Test--O0%20%2F%20-O2-F43F5E?style=for-the-badge" alt="Stress Test -O0 / -O2" /> <img src="https://img.shields.io/badge/AI-Gemini%20SSE-6366F1?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" /> <img src="https://img.shields.io/badge/Proxy-Cloudflare%20Worker-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Worker" /> <img src="https://img.shields.io/badge/Cost-100%25%20Free-10B981?style=for-the-badge" alt="100% Free" /> </p>

<p> <a href="#-tính-năng-nổi-bật">Tính năng</a> • <a href="#-kiến-trúc-workspace-3-cột">Workspace 3 cột</a> • <a href="#-khởi-chạy-tự-động-1-click">Khởi chạy 1 click</a> • <a href="#-cấu-hình-vnoj-proxy">VNOJ Proxy</a> • <a href="#-phím-tắt">Phím tắt</a> </p> </div>

---

## ⚡ Giới thiệu

**HSG TIN C++ & CP TRACKER** là không gian làm việc lập trình thi đấu **Dark Glassmorphism Bento** dành cho học sinh ôn thi HSG Tin học & Competitive Programming — chạy mượt ngay trên trình duyệt, không cần backend trả phí.

* **Mượt & nhẹ:** Pure CSS radial gradient tĩnh, không lạm dụng `backdrop-filter: blur()` trên vùng cuộn, áp dụng `content-visibility: auto`, event delegation và memoization.
* **Bảo mật API Key:** Key Gemini chỉ lưu ở phía trình duyệt (`localStorage`), **không bao giờ** gửi qua Cloudflare Worker hay lưu trên server.
* **Cô lập tiến trình an toàn:** `server.py` biên dịch & chạy từng bài (`main.cpp` và `brute.cpp`) trong thư mục tạm riêng (`cwd=work_dir`) để không bao giờ xung đột `freopen`.

---

## 🔥 Tính năng nổi bật

<table> <tr> <td width="50%" valign="top"> <h3>💻 C++ Sandbox chuẩn phòng thi</h3> <ul> <li>Biên dịch <b>C++11 / C++14 / C++17 / C++20</b> qua <b>Local Runner (<code>server.py</code>, mặc định <code>-O2</code>)</b> hoặc fallback <b>Wandbox</b>.</li> <li>Tô màu cú pháp kiểu <b>VS Code Dark+ / OneCompiler</b> (<code>#include</code>, <code>#define</code>, macro, kiểu dữ liệu, hàm, ngoặc).</li> <li>Gõ <code>hsg</code> + <code>Tab</code> bung ngay template thi HSG kèm <code>FAST_IO</code>, <code>TASK</code> và <code>fopen/freopen</code>.</li> <li><b>freopen Guard</b> + nút <b>Clean for CF/OJ</b> copy code sạch 1 click.</li> <li><b>Compiler Error Decoder + Gutter Jump</b> (bấm dòng lỗi <code>g++</code> nhảy thẳng tới dòng code + giải thích tiếng Việt).</li> <li><b>Live Resource Budget Bar</b> (1.0s / 256MB) &amp; cảnh báo <code>endl</code> trong vòng lặp.</li> </ul> </td> <td width="50%" valign="top"> <h3>🧪 Gen Test (9 Schemas) &amp; Stress Test 1 chạm</h3> <ul> <li><b>Gen Test VIP Pro (Vanilla JS, 0 deps):</b> <code>single</code>, <code>tuple</code>, <code>array</code>, <code>string</code>, <code>matrix</code>, <code>grid</code>, <code>tree</code>, <code>graph</code> (có <b>DAG</b>), <code>multi</code> (<code>query</code> / <code>single</code> / <code>numbers_line</code> / <code>array</code> / <code>string</code>).</li> <li><b>Seeded PRNG (Mulberry32)</b> + an toàn Preview (<code>&gt; 500</code> dòng tự rút gọn hiển thị nhưng giữ 100% khi <code>Copy</code> / <code>Tải .INP</code> / <code>Đưa vào stdin</code>).</li> <li><b>Stress Test 1 chạm</b> dùng chung Gen Test với <b>cấu hình riêng từng nguồn</b> (<code>N min/max</code> tách khỏi <code>Val min/max</code>, hỗ trợ <code>BigInt</code> / <code>long long</code>).</li> <li><b>2 chế độ rõ ràng:</b> <code>So với Code trâu</code> (tách <code>MAIN_TLE</code> / <code>BRUTE_TLE</code>, hỗ trợ <code>trim</code> / <code>exact</code> / <code>eps</code>) &amp; <code>Kiểm tra chạy ổn</code> (báo <code>maxRunMs / limitMs</code>).</li> <li><b>Toggle <code>-O0</code> (siết TLE)</b> ngay trên Stress Test (giữ <code>-O2</code> cho nút <code>Run</code> thường) + hàng đợi bẫy overflow (<code>±2³¹-1</code>, <code>±2⁶²</code>, <code>±10⁹</code>, <code>±10¹⁸</code>).</li> </ul> </td> </tr> <tr> <td width="50%" valign="top"> <h3>🤖 AI Code Review &amp; Chấm bài (Gemini)</h3> <ul> <li>Báo cáo <b>7 góc nhìn</b>: <code>Tổng quan</code>, <code>Thuật toán</code>, <code>Độ phức tạp</code>, <code>Phát hiện lỗi</code>, <code>Tối ưu</code>, <code>Code Review</code>, <code>CP Tracker</code>.</li> <li><b>SSE Streaming</b> thực tế qua <code>server.py</code> (đóng kết nối sạch ngay khi nhận <code>event: done</code>) + thanh đếm thời gian inline tự ẩn khi hoàn tất.</li> <li>Tự sửa JSON lỗi LaTeX &amp; xuống dòng bằng state-machine parser, retry tự động khi gặp <code>HTTP 503/429</code>.</li> <li>Render <b>Markdown + LaTeX (KaTeX)</b> kèm <b>LRU Cache</b> (render lại <code>0ms</code>).</li> <li>Giao diện thẻ điểm sạch sẽ, không lặp nhãn thừa, không cắt chữ giữa câu.</li> </ul> </td> <td width="50%" valign="top"> <h3>📊 Overview &amp; CP Tracker (CF / VNOJ)</h3> <ul> <li><b>Readiness Score (0–100)</b>, biểu đồ Bézier bo tròn, <b>Heatmap 26 tuần</b>, <b>Smart Study Plan 7 ngày</b> &amp; <b>Session Log</b>.</li> <li><b>Tách bạch hoàn toàn</b> tab <b>Codeforces</b> và tab <b>VNOJ</b>.</li> <li><b>Smart Upsolve Queue</b>, nút <b>Random Upsolve</b>, <b>Streak badge</b>, <b>Failure Taxonomy</b> &amp; <b>Spaced Repetition (1d / 3d / 7d / 21d)</b>.</li> <li><b>Tag Mastery Matrix 2×4</b> (8 chuyên đề HSG, thanh tiến độ màu động, bấm để lọc nhanh).</li> <li>Hỗ trợ <b>Export / Import JSON</b> sao lưu toàn bộ dữ liệu <code>localStorage</code>.</li> </ul> </td> </tr> </table>

---

## 🧩 Kiến trúc Workspace 3 cột

```text
┌───────────────────┬───────────────────────────────┬──────────────────────┐
│  TRÁI (27%)       │  GIỮA (46%)                   │  PHẢI (27%)          │
│  • Đề bài         │  • Code Editor (VS Code colors│  • Compiler Log      │
│  • Lịch sử        │    + hsg+Tab + Snippets HSG)  │  • Test Cases        │
│                   │  ───────────────────────────  │  • AI Grader         │
│  [⚡ CHẤM BÀI]    │  • Input (stdin) / Output     │    (7 tabs + Ring)   │
└───────────────────┴───────────────────────────────┴──────────────────────┘
```

* Thanh công cụ gọn gàng cạnh `Run` / `Stop`: **1 nút `Gen Test`** (từ trong modal mở thẳng **Stress Test** không chồng backdrop, đóng an toàn khi bôi đen kéo chuột ra ngoài).

---

## 🚀 Khởi chạy tự động 1 click

> **Mở trực tuyến ngay (không cần cài đặt):** <https://leuyvu123456.github.io/cham-bai-cpp/>\
> *(Nếu muốn biên dịch `g++` cục bộ, chạy Stress Test `-O0/-O2` và SSE AI Stream tốc độ cao, hãy tải thư mục dự án về máy rồi làm theo hướng dẫn bên dưới.)*

### Bước 1: Tải thư mục dự án về máy

```bash
git clone https://github.com/Leuyvu123456/cham-bai-cpp.git
cd cham-bai-cpp
```

*(Yêu cầu duy nhất: **Python 3** — chỉ dùng standard library — và **g++**.)*

### Bước 2: Thêm file khởi chạy tự động vào thư mục `cham-bai-cpp`

#### 🍎 Trên macOS (`Chay_App.command`)

Mở **Terminal** trong thư mục `cham-bai-cpp` và dán nguyên khối lệnh dưới đây (`'CMD_EOF'` giữ nguyên toàn bộ `$` và `"` mà không cần escape `\`, tự tạo file chuẩn LF, tự cấp quyền chạy & kiểm tra cú pháp):

```zsh
cat << 'CMD_EOF' > Chay_App.command
#!/bin/bash
cd "$(dirname "$0")" || exit 1
echo "📂 Thư mục dự án: $(pwd)"

if [ -d ".git" ]; then
  echo "🔄 Đang đồng bộ code từ GitHub..."
  git pull --ff-only origin main || echo "⚠️ Bỏ qua git pull (offline hoặc có thay đổi cục bộ)."
fi

# Chỉ tắt tiến trình đang LISTEN trên cổng 3000 (không đụng trình duyệt)
OLD_PIDS=$(lsof -nP -iTCP:3000 -sTCP:LISTEN -t 2>/dev/null)
if [ -n "$OLD_PIDS" ]; then
  echo "🧹 Đang tắt server cũ (PID: $OLD_PIDS)..."
  kill -9 $OLD_PIDS 2>/dev/null
  sleep 0.5
fi

echo "🚀 Đang khởi động Local C++ Runner..."
python3 server.py &
SERVER_PID=$!

# Đợi tối đa 5 giây cho /health phản hồi rồi tự mở trang Web App
for i in $(seq 1 10); do
  if curl -sf [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health) >/dev/null 2>&1; then
    echo "✅ Server đã sẵn sàng! Đang mở giao diện chấm bài..."
    open "[https://leuyvu123456.github.io/cham-bai-cpp/](https://leuyvu123456.github.io/cham-bai-cpp/)"
    break
  fi
  sleep 0.5
done

wait "$SERVER_PID"
echo ""
echo "❌ Server đã dừng!"
read -r -p "Nhấn Enter để đóng cửa sổ..."
CMD_EOF
chmod +x Chay_App.command
xattr -d com.apple.quarantine Chay_App.command 2>/dev/null || true
bash -n Chay_App.command && echo "✅ Đã tạo Chay_App.command chuẩn!"
```

Từ sau bạn chỉ cần **nhấp đúp vào file `Chay_App.command`** để vừa cập nhật code mới, bật server cục bộ, vừa mở sẵn trang web trên trình duyệt.

> Nếu từng lỡ tạo file có ký tự xuống dòng Windows (`CRLF`), chạy thêm: `sed -i '' 's/\r$//' Chay_App.command`

#### 🪟 Trên Windows (`Chay_App.bat`)

Mở **PowerShell** trong thư mục `cham-bai-cpp` (Shift + Chuột phải → *Open PowerShell window here*) và dán nguyên khối lệnh dưới đây — here-string `@'...'@` giữ nguyên mọi ký tự đặc biệt (không lỗi escape `$`, `%`, `^`, `"`, `|`), ghi file chuẩn ASCII:

```powershell
$batLines = @'
@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".git" (
  git pull --ff-only origin main || echo Bo qua git pull.
)
REM Tat tien trinh cu dang LISTEN tren cong 3000
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /C:":3000 " ^| findstr "LISTENING"') do (
  echo Dang tat server cu (PID: %%a)...
  taskkill /F /PID %%a >nul 2>&1
)
echo Dang khoi dong Local C++ Runner...
start "C++ Runner" /MIN cmd /c "python server.py || py -3 server.py"
set /a tries=0
:waitloop
set /a tries+=1
timeout /t 1 /nobreak >nul
curl -sf [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health) >nul 2>&1
if errorlevel 1 goto :notready
echo Server da san sang! Dang mo giao dien...
start [https://leuyvu123456.github.io/cham-bai-cpp/](https://leuyvu123456.github.io/cham-bai-cpp/)
goto :done
:notready
if %tries% lss 10 goto :waitloop
echo Server chua phan hoi, van mo trinh duyet...
start [https://leuyvu123456.github.io/cham-bai-cpp/](https://leuyvu123456.github.io/cham-bai-cpp/)
:done
pause
'@ -split "`r?`n"
[System.IO.File]::WriteAllLines((Join-Path (Get-Location) 'Chay_App.bat'), $batLines, [System.Text.Encoding]::ASCII)
```

Nhấp đúp vào `Chay_App.bat` để khởi động tự động (tự tắt server cũ trên cổng 3000, đợi `/health` phản hồi rồi mới mở trình duyệt tới <https://leuyvu123456.github.io/cham-bai-cpp/>).

---

## ☁️ Cấu hình VNOJ Proxy (Cloudflare Worker)

App đã tích hợp sẵn Cloudflare Worker mặc định để người dùng mới đồng bộ ngay. Nếu muốn tự triển khai Worker riêng:

1. Đăng nhập **Cloudflare Dashboard → Workers & Pages → Create Worker**.
2. Dán toàn bộ nội dung file `worker-vnoj/worker.js` rồi bấm **Deploy**.
3. Vào **Settings → Variables and Secrets** của Worker, thêm biến môi trường:
   * **Key:** `ALLOWED_ORIGINS`
   * **Value:**

     ```text
     https://leuyvu123456.github.io,http://localhost:3000,http://127.0.0.1:3000
     ```
4. Dán URL `https://...workers.dev` vào **Settings (bánh răng) → VNOJ Worker URL** trên web → bấm **Test Connection** → **Save**.

---

## ⌨️ Phím tắt

| Phím tắt | Chức năng |
| --- | --- |
| `Ctrl + K` | Mở **Command Palette** (chuyển tab, Gen Test, Stress Test, Random Practice...) |
| `Ctrl + Enter` | Biên dịch và chạy code (**Run**, mặc định `-O2`) |
| `hsg` + `Tab` | Bung template thi HSG (`FAST_IO`, `TASK`, `fopen/freopen`) |
| `Ctrl + F` | Tìm kiếm / Thay thế trong Editor |
| `Esc` | Đóng modal **Gen Test** / **Stress Test** sạch sẽ |

---

## 🛠️ Công nghệ sử dụng

* **Frontend:** HTML5, CSS3 (Dark Glassmorphism Bento), Vanilla JavaScript (ES6+, zero heavy framework)
* **Test Engine:** `js/gentest.js` (9 `OUTPUT_SCHEMAS`, Mulberry32 PRNG) + `BigInt` boundary traps + Stress Test `-O0` / `-O2`
* **Syntax Highlighting:** Pure JS C++17 Tokenizer (VS Code Dark+ palette)
* **Math & Markdown:** Marked.js + KaTeX (có fallback offline thuần JS)
* **Compiler:** Python Local Runner (`server.py`, `g++`, `shell=False`, isolated `cwd`, opt-level allowlist) + Wandbox API
* **AI Review:** Google Gemini API (SSE Streaming + Auto Fallback)
* **VNOJ CORS Proxy:** Cloudflare Workers (read-only allowlist `oj.vnoi.info`)

---

<!-- Animated Footer Wave --> <div align="center"> <img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:6366f1,40:22d3ee,75:1d4ed8,100:060b16&height=110&section=footer" alt="Footer Wave" /> <p>⭐ Nếu dự án giúp ích cho quá trình ôn thi HSG Tin học của bạn, đừng quên tặng <b>1 Star</b> cho repo nhé!</p> </div>
