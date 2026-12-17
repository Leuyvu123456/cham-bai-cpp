#!/usr/bin/env python3
"""
Local C++ Runner Server cho "Chấm bài C++ Thi HSG & Online Judge"
Chạy thuần bằng thư viện chuẩn Python 3 (không cần cài pip).
Khởi chạy: python3 server.py
API: POST http://localhost:3000/run
"""

import json
import os
import subprocess
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HOST = "127.0.0.1"
PORT = 3000
EXEC_TIMEOUT_SEC = 3.0
COMPILE_TIMEOUT_SEC = 10.0

ALLOWED_STDS = {"c++11", "c++14", "c++17", "c++20", "c++23"}
ALLOWED_FLAGS = {
    "-O2",
    "-O3",
    "-Wall",
    "-Wextra",
    "-Wshadow",
    "-fsanitize=undefined",
    "-fsanitize=address",
}


class LocalCppHandler(BaseHTTPRequestHandler):
    server_version = "HSGLocalCppRunner/1.0"

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self._send_json(200, {"ok": True, "engine": "Local g++"})
            return
        self._send_json(
            200,
            {
                "service": "HSG Local g++ Runner",
                "endpoints": {"health": "GET /health", "run": "POST /run"},
            },
        )

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/run":
            self._send_json(404, {"status": "RE", "stderr": "Endpoint not found"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0

        if content_length <= 0 or content_length > 2 * 1024 * 1024:
            self._send_json(
                400,
                {"status": "RE", "stderr": "Payload trống hoặc vượt quá 2MB."},
            )
            return

        try:
            raw_body = self.rfile.read(content_length).decode("utf-8")
            data = json.loads(raw_body)
        except Exception as exc:
            self._send_json(
                400, {"status": "RE", "stderr": f"JSON không hợp lệ: {exc}"}
            )
            return

        code = str(data.get("code", ""))
        stdin_text = str(data.get("stdin", ""))
        std = str(data.get("std", "c++17")).strip().lower()
        if std not in ALLOWED_STDS:
            std = "c++17"

        raw_flags = data.get("flags", [])
        safe_flags = []
        if isinstance(raw_flags, list):
            for flag in raw_flags:
                f_str = str(flag).strip()
                if f_str in ALLOWED_FLAGS and f_str not in safe_flags:
                    safe_flags.append(f_str)

        if not code.strip():
            self._send_json(
                400,
                {
                    "status": "CE",
                    "stdout": "",
                    "stderr": "Mã nguồn C++ đang trống.",
                    "time_ms": 0,
                    "engine": "Local g++",
                },
            )
            return

        try:
            tl_ms = int(data.get('time_limit_ms', int(timeout_sec * 1000)))
            tl_sec = max(0.2, min(10.0, tl_ms / 1000.0))
        except (TypeError, ValueError):
            tl_sec = EXEC_TIMEOUT_SEC
        result = self._compile_and_run(code, stdin_text, std, safe_flags, tl_sec)
        self._send_json(200, result)

    def _compile_and_run(
        self, code: str, stdin_text: str, std: str, flags: list, timeout_sec: float = EXEC_TIMEOUT_SEC
    ) -> dict:
        with tempfile.TemporaryDirectory(prefix="hsg_cpp_") as tmpdir:
            src_path = os.path.join(tmpdir, "main.cpp")
            exe_name = "main.exe" if os.name == "nt" else "main"
            exe_path = os.path.join(tmpdir, exe_name)

            with open(src_path, "w", encoding="utf-8") as f:
                f.write(code)

            compile_cmd = ["g++", f"-std={std}", *flags, src_path, "-o", exe_path]

            try:
                comp_proc = subprocess.run(
                    compile_cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=COMPILE_TIMEOUT_SEC,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                )
            except FileNotFoundError:
                return {
                    "status": "CE",
                    "stdout": "",
                    "stderr": "Không tìm thấy trình biên dịch g++ trong PATH của máy.",
                    "compile_error": "g++ not found",
                    "exit_code": 1,
                    "time_ms": 0,
                    "engine": "Local g++",
                }
            except subprocess.TimeoutExpired:
                return {
                    "status": "CE",
                    "stdout": "",
                    "stderr": "Quá thời gian biên dịch (Compile Timeout > 10s).",
                    "compile_error": "Compile Timeout",
                    "exit_code": 1,
                    "time_ms": 0,
                    "engine": "Local g++",
                }

            if comp_proc.returncode != 0:
                err_msg = (comp_proc.stderr or comp_proc.stdout or "").strip()
                return {
                    "status": "CE",
                    "stdout": "",
                    "stderr": err_msg,
                    "compile_error": err_msg,
                    "exit_code": comp_proc.returncode,
                    "time_ms": 0,
                    "engine": "Local g++",
                }

            start_t = time.perf_counter()
            try:
                run_proc = subprocess.run(
                    [exe_path],
                    input=stdin_text.encode("utf-8"),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=timeout_sec,
                )
                elapsed_ms = max(1, int(round((time.perf_counter() - start_t) * 1000)))
                stdout_str = run_proc.stdout.decode("utf-8", errors="replace")
                stderr_str = run_proc.stderr.decode("utf-8", errors="replace")

                if run_proc.returncode != 0:
                    return {
                        "status": "RE",
                        "stdout": stdout_str,
                        "stderr": stderr_str
                        or f"Runtime Error (exit code {run_proc.returncode})",
                        "exit_code": run_proc.returncode,
                        "time_ms": elapsed_ms,
                        "engine": "Local g++",
                    }

                return {
                    "status": "OK",
                    "stdout": stdout_str,
                    "stderr": stderr_str,
                    "exit_code": 0,
                    "time_ms": elapsed_ms,
                    "engine": "Local g++",
                }

            except subprocess.TimeoutExpired as exc:
                elapsed_ms = int(round((time.perf_counter() - start_t) * 1000))
                partial_out = (
                    exc.stdout.decode("utf-8", errors="replace")
                    if exc.stdout
                    else ""
                )
                return {
                    "status": "TLE",
                    "stdout": partial_out,
                    "stderr": f"Time Limit Exceeded (vượt quá {int(EXEC_TIMEOUT_SEC * 1000)} ms)",
                    "exit_code": 124,
                    "time_ms": elapsed_ms,
                    "engine": "Local g++",
                }

    def log_message(self, format, *args):
        # Gọn log terminal
        print(f"[Local g++] {self.address_string()} - {format % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), LocalCppHandler)
    print(f"HSG Local g++ Runner đang chạy tại http://{HOST}:{PORT}/run")
    print("Nhấn Ctrl+C để dừng server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng Local g++ Runner.")
        server.server_close()
