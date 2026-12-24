"""
server.py — Local C++17 Runner & Real SSE AI Streaming Server (Python Standard Library only).

Endpoints:
  GET  /health               -> Trạng thái Local Runner & g++
  POST /run                  -> Biên dịch & chạy mã nguồn C++ cục bộ
  POST /stop                 -> Dừng tiến trình theo jobId
  POST /api/models           -> Proxy gọi Gemini ListModels an toàn (không lưu key)
  POST /api/ai/review/stream -> Real Server-Sent Events (SSE) proxy tới Gemini streamGenerateContent

CẢNH BÁO BẢO MẬT:
Server này biên dịch và thực thi mã nguồn C++ trực tiếp trên máy cá nhân.
Chỉ chạy mã nguồn C++ do bạn tin cậy và không bind ra 0.0.0.0.
Không lưu, không log API key của người dùng.
"""
from __future__ import annotations
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

HOST = "127.0.0.1"
PORT = 3000
DEFAULT_STANDARD = "c++17"
DEFAULT_COMPILER = "g++"
COMPILE_TIMEOUT = 10
EXECUTION_TIMEOUT = 3
AI_STREAM_TIMEOUT = 60
MAX_CODE_BYTES = 128 * 1024
MAX_INPUT_BYTES = 1024 * 1024
MAX_OUTPUT_BYTES = 1024 * 1024
MAX_AI_BODY_BYTES = 10 * 1024 * 1024

ALLOWED_STANDARDS = {"c++11", "c++14", "c++17", "c++20"}

ALLOWED_ORIGINS = {
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:5500",
    "http://localhost:5500",
    "http://127.0.0.1:8000",
    "http://localhost:8000",
    "http://127.0.0.1:8080",
    "http://localhost:8080",
}

_extra_origin = os.environ.get("HSG_ALLOWED_ORIGIN", "").strip()
if _extra_origin:
    ALLOWED_ORIGINS.add(_extra_origin)

_active_jobs_lock = threading.Lock()
_active_jobs: dict[str, subprocess.Popen] = {}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def is_origin_allowed(origin: str) -> bool:
    """Kiểm tra origin theo danh sách allowlist rõ ràng (không dùng wildcard *)."""
    if not origin:
        return False
    if origin in ALLOWED_ORIGINS:
        return True
    if origin.startswith("https://") and origin.endswith(".github.io"):
        return True
    return False


def compiler_exists(compiler: str = DEFAULT_COMPILER) -> bool:
    """Kiểm tra g++ tồn tại trong PATH."""
    return shutil.which(compiler) is not None


def validate_request(payload: dict) -> tuple[bool, str]:
    """Kiểm tra tính hợp lệ và giới hạn kích thước của payload chạy code."""
    if not isinstance(payload, dict):
        return False, "Payload phải là JSON object."

    code = payload.get("code")
    if not isinstance(code, str) or not code.strip():
        return False, "Trường 'code' phải là chuỗi mã nguồn C++ không rỗng."

    if len(code.encode("utf-8")) > MAX_CODE_BYTES:
        return False, f"Mã nguồn vượt giới hạn {MAX_CODE_BYTES // 1024} KB."

    stdin_data = payload.get("input", "")
    if not isinstance(stdin_data, str):
        return False, "Trường 'input' phải là chuỗi."

    if len(stdin_data.encode("utf-8")) > MAX_INPUT_BYTES:
        return False, f"Input vượt giới hạn {MAX_INPUT_BYTES // 1024} KB."

    standard = str(payload.get("standard", DEFAULT_STANDARD)).lower().strip()
    if standard not in ALLOWED_STANDARDS:
        return False, f"Chuẩn biên dịch không được hỗ trợ: {standard}."

    time_limit = payload.get("timeLimitMs", payload.get("timeLimit", EXECUTION_TIMEOUT * 1000))
    if not isinstance(time_limit, (int, float)) or time_limit < 200 or time_limit > 15000:
        return False, "Trường 'timeLimit' phải nằm trong khoảng 200..15000 ms."

    raw_opt = payload.get("optLevel")
    if raw_opt is None:
        raw_opt = payload.get("optimize")
    if raw_opt is not None:
        opt_str = str(raw_opt).strip()
        if opt_str not in ("-O2", "-O0"):
            return False, "Trường 'optLevel' chỉ chấp nhận '-O2' hoặc '-O0'."

    return True, ""


def cleanup_temp_files(paths: list) -> None:
    """Xóa an toàn toàn bộ tệp/thư mục tạm sau khi thực thi."""
    for p in paths:
        try:
            target = Path(p)
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
            elif target.exists():
                target.unlink(missing_ok=True)
        except OSError:
            pass


def compile_cpp(source_path: str, output_path: str, std: str = DEFAULT_STANDARD, opt_level: str = "-O2") -> dict:
    """Biên dịch mã nguồn C++ bằng g++ không dùng shell=True."""
    if not compiler_exists(DEFAULT_COMPILER):
        return {
            "compileSuccess": False,
            "stderr": f"Không tìm thấy trình biên dịch '{DEFAULT_COMPILER}' trên máy cục bộ.",
            "compileTimeMs": 0,
        }

    safe_opt = opt_level if opt_level in ("-O2", "-O0") else "-O2"
    cmd = [
        DEFAULT_COMPILER,
        safe_opt,
        f"-std={std}",
        "-Wall",
        "-Wextra",
        source_path,
        "-o",
        output_path,
    ]
    start = time.perf_counter()
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=COMPILE_TIMEOUT,
            shell=False,
        )
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        return {
            "compileSuccess": proc.returncode == 0,
            "stderr": proc.stderr[:MAX_OUTPUT_BYTES],
            "compileTimeMs": elapsed_ms,
        }
    except subprocess.TimeoutExpired:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        return {
            "compileSuccess": False,
            "stderr": f"Quá thời gian biên dịch ({COMPILE_TIMEOUT}s).",
            "compileTimeMs": elapsed_ms,
        }
    except OSError as exc:
        return {
            "compileSuccess": False,
            "stderr": f"Lỗi khởi chạy compiler: {exc}",
            "compileTimeMs": 0,
        }


def execute_cpp(binary_path: str, stdin_data: str, timeout_ms: int = EXECUTION_TIMEOUT * 1000, job_id: str | None = None) -> dict:
    """Thực thi binary đã biên dịch trong thư mục tạm riêng (chống xung đột freopen)."""
    timeout_sec = max(0.2, min(15.0, timeout_ms / 1000.0))
    work_dir = os.path.dirname(binary_path) or None
    start = time.perf_counter()
    proc = None
    try:
        proc = subprocess.Popen(
            [binary_path],
            cwd=work_dir,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            shell=False,
        )
        if job_id:
            with _active_jobs_lock:
                _active_jobs[job_id] = proc

        stdout, stderr = proc.communicate(input=stdin_data, timeout=timeout_sec)
        elapsed_ms = int((time.perf_counter() - start) * 1000)

        if proc.returncode != 0:
            return {
                "success": True,
                "ok": False,
                "verdict": "RE",
                "status": "RE",
                "exitCode": proc.returncode,
                "timedOut": False,
                "stdout": (stdout or "")[:MAX_OUTPUT_BYTES],
                "stderr": ((stderr or "") + f"\nExit code: {proc.returncode}").strip()[:MAX_OUTPUT_BYTES],
                "executionTimeMs": elapsed_ms,
                "runMs": elapsed_ms,
            }

        return {
            "success": True,
            "ok": True,
            "verdict": "AC",
            "status": "OK",
            "exitCode": 0,
            "timedOut": False,
            "stdout": (stdout or "")[:MAX_OUTPUT_BYTES],
            "stderr": (stderr or "")[:MAX_OUTPUT_BYTES],
            "executionTimeMs": elapsed_ms,
            "runMs": elapsed_ms,
        }
    except subprocess.TimeoutExpired:
        if proc is not None:
            proc.kill()
            proc.communicate()
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        return {
            "success": True,
            "ok": False,
            "verdict": "TLE",
            "status": "TLE",
            "exitCode": None,
            "timedOut": True,
            "stdout": "",
            "stderr": f"Time Limit Exceeded ({int(timeout_sec * 1000)} ms).",
            "executionTimeMs": elapsed_ms,
            "runMs": elapsed_ms,
        }
    except OSError as exc:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        return {
            "success": False,
            "ok": False,
            "verdict": "RE",
            "status": "RE",
            "exitCode": None,
            "timedOut": False,
            "stdout": "",
            "stderr": f"Không thể thực thi binary: {exc}",
            "executionTimeMs": elapsed_ms,
            "runMs": elapsed_ms,
        }
    finally:
        if job_id:
            with _active_jobs_lock:
                _active_jobs.pop(job_id, None)


def handle_health() -> dict:
    """Trả về trạng thái Local Runner, g++, và hỗ trợ SSE streaming."""
    has_compiler = compiler_exists(DEFAULT_COMPILER)
    return {
        "success": has_compiler,
        "status": "online" if has_compiler else "compiler_missing",
        "compiler": DEFAULT_COMPILER,
        "standard": DEFAULT_STANDARD,
        "capabilities": {
            "cpp_runner": has_compiler,
            "sse_ai_stream": True,
            "models_proxy": True,
        },
    }


def handle_run(request_payload: dict) -> dict:
    """Điều phối validate -> compile_cpp -> execute_cpp -> cleanup_temp_files."""
    is_valid, err_msg = validate_request(request_payload)
    if not is_valid:
        return {
            "success": False,
            "compileSuccess": False,
            "stdout": "",
            "stderr": err_msg,
            "compileTimeMs": 0,
            "executionTimeMs": 0,
            "verdict": "CE",
        }

    code = request_payload["code"]
    stdin_data = request_payload.get("input")
    if stdin_data is None:
        stdin_data = request_payload.get("stdin", "")
    standard = str(request_payload.get("standard") or request_payload.get("std") or DEFAULT_STANDARD).lower().strip()
    raw_tl = request_payload.get("timeLimitMs", request_payload.get("timeLimit", EXECUTION_TIMEOUT * 1000))
    time_limit = max(200, min(15000, int(raw_tl or EXECUTION_TIMEOUT * 1000)))
    raw_opt = request_payload.get("optLevel")
    if raw_opt is None:
        raw_opt = request_payload.get("optimize")
    opt_level = str(raw_opt).strip() if raw_opt is not None else "-O2"
    if opt_level not in ("-O2", "-O0"):
        opt_level = "-O2"
    job_id = str(request_payload.get("jobId", "")).strip() or None

    temp_dir = tempfile.mkdtemp(prefix="hsg_cpp_runner_")
    source_path = str(Path(temp_dir) / "source.cpp")
    binary_name = "program.exe" if os.name == "nt" else "program"
    binary_path = str(Path(temp_dir) / binary_name)

    try:
        Path(source_path).write_text(code, encoding="utf-8")
        compile_res = compile_cpp(source_path, binary_path, std=standard, opt_level=opt_level)
        if not compile_res["compileSuccess"]:
            return {
                "success": True,
                "ok": False,
                "compileSuccess": False,
                "stdout": "",
                "stderr": compile_res["stderr"],
                "compileTimeMs": compile_res["compileTimeMs"],
                "compileMs": compile_res["compileTimeMs"],
                "executionTimeMs": 0,
                "runMs": 0,
                "exitCode": None,
                "timedOut": False,
                "verdict": "CE",
                "status": "CE",
                "optLevel": opt_level,
            }

        exec_res = execute_cpp(binary_path, stdin_data, timeout_ms=time_limit, job_id=job_id)
        return {
            "success": exec_res["success"],
            "ok": exec_res["ok"],
            "compileSuccess": True,
            "stdout": exec_res["stdout"],
            "stderr": exec_res["stderr"] or compile_res["stderr"],
            "compileTimeMs": compile_res["compileTimeMs"],
            "compileMs": compile_res["compileTimeMs"],
            "executionTimeMs": exec_res["executionTimeMs"],
            "runMs": exec_res["runMs"],
            "exitCode": exec_res["exitCode"],
            "timedOut": exec_res["timedOut"],
            "verdict": exec_res["verdict"],
            "status": exec_res["status"],
            "optLevel": opt_level,
        }
    finally:
        cleanup_temp_files([temp_dir])


def handle_stop(payload: dict) -> dict:
    """Dừng đúng tiến trình đang chạy theo jobId của client."""
    job_id = str((payload or {}).get("jobId", "")).strip()
    if not job_id:
        return {"success": False, "message": "Thiếu jobId."}
    with _active_jobs_lock:
        proc = _active_jobs.get(job_id)
    if proc is None:
        return {"success": False, "message": "Không tìm thấy tiến trình đang chạy."}
    try:
        proc.kill()
        return {"success": True, "message": "Đã gửi tín hiệu dừng tiến trình."}
    except OSError as exc:
        return {"success": False, "message": str(exc)}


def handle_models_proxy(payload: dict) -> tuple[int, dict]:
    """Lấy danh sách model thực tế từ Gemini ListModels API (không log/lưu key)."""
    api_key = str((payload or {}).get("apiKey", "")).strip()
    if not api_key:
        return 400, {"ok": False, "models": [], "error": "Thiếu Gemini API Key."}

    url = f"https://generativelanguage.googleapis.com/v1beta/models?key={urllib.parse.quote(api_key, safe='')}"
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return 200, {"ok": True, "models": data.get("models", [])}
    except urllib.error.HTTPError as exc:
        msg = "API Key không hợp lệ hoặc bị từ chối quyền." if exc.code in (400, 401, 403) else f"Gemini API trả về HTTP {exc.code}."
        return exc.code, {"ok": False, "models": [], "error": msg}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return 502, {"ok": False, "models": [], "error": "Không thể kết nối Gemini API từ local server."}


def format_sse_event(event_type: str, data: dict) -> bytes:
    """Định dạng 1 SSE event chuẩn UTF-8."""
    encoded = json.dumps(data, ensure_ascii=False)
    return f"event: {event_type}\ndata: {encoded}\n\n".encode("utf-8")


class RunnerRequestHandler(BaseHTTPRequestHandler):
    """HTTP Request Handler cho /health, /run, /stop, /api/models, /api/ai/review/stream."""

    def _set_cors_headers(self):
        origin = self.headers.get("Origin", "")
        if is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

    def _send_json(self, status_code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._set_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self, max_bytes: int | None = None) -> tuple[dict | None, str]:
        limit = max_bytes if max_bytes is not None else (MAX_CODE_BYTES + MAX_INPUT_BYTES + 16384)
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Content-Length không hợp lệ."
        if length <= 0 or length > limit:
            return None, "Kích thước body vượt giới hạn cho phép."
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8")), ""
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "JSON body không hợp lệ."

    def _write_sse(self, event_type: str, request_id: str, sequence: int, section: str, payload: dict) -> bool:
        frame = format_sse_event(event_type, {
            "event": event_type,
            "request_id": request_id,
            "section": section,
            "sequence": sequence,
            "payload": payload,
            "timestamp": utc_now_iso(),
        })
        try:
            self.wfile.write(frame)
            self.wfile.flush()
            return True
        except (BrokenPipeError, ConnectionResetError, OSError):
            return False

    def _handle_ai_review_stream(self, payload: dict):
        """
        Real SSE stream proxy: Frontend -> server.py -> Gemini streamGenerateContent?alt=sse -> SSE -> Frontend.
        Không dùng setInterval / giả lập token.
        """
        api_key = str((payload or {}).get("apiKey", "")).strip()
        model = str((payload or {}).get("model", "")).strip().replace("models/", "")
        contents = (payload or {}).get("contents")
        generation_config = (payload or {}).get("generationConfig") or {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        }
        request_id = str((payload or {}).get("requestId", "")).strip() or f"req_{uuid.uuid4().hex[:12]}"

        if not api_key:
            self._send_json(400, {"ok": False, "error": "Thiếu Gemini API Key."})
            return
        if not model or not all(c.isalnum() or c in "._-" for c in model):
            self._send_json(400, {"ok": False, "error": "Tên model không hợp lệ."})
            return
        if not isinstance(contents, list) or not contents:
            self._send_json(400, {"ok": False, "error": "Thiếu nội dung prompt (contents)."})
            return

        # Mở SSE response headers ngay
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("Connection", "close")
        self.close_connection = True
        self.send_header("X-Accel-Buffering", "no")
        self._set_cors_headers()
        self.end_headers()

        seq = 1
        if not self._write_sse("meta", request_id, seq, "system", {
            "model": model,
            "transport": "server_sse",
            "status": "connecting",
        }):
            return
        seq += 1

        if not self._write_sse("analysis_started", request_id, seq, "overview", {
            "model": model,
            "message": f"Đang kết nối luồng SSE thực từ model {model}...",
        }):
            return
        seq += 1

        upstream_url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{urllib.parse.quote(model, safe='')}:streamGenerateContent?alt=sse&key="
            f"{urllib.parse.quote(api_key, safe='')}"
        )
        upstream_body = json.dumps({
            "contents": contents,
            "generationConfig": generation_config,
        }).encode("utf-8")

        req = urllib.request.Request(
            upstream_url,
            data=upstream_body,
            headers={"Content-Type": "application/json", "Accept": "text/event-stream"},
            method="POST",
        )

        accumulated_chars = 0
        start_time = time.perf_counter()

        try:
            with urllib.request.urlopen(req, timeout=AI_STREAM_TIMEOUT) as upstream:
                if not self._write_sse("section_start", request_id, seq, "stream", {
                    "model": model,
                    "message": "Đã nhận kết nối stream từ Gemini API.",
                }):
                    return
                seq += 1

                for raw_line in upstream:
                    try:
                        line = raw_line.decode("utf-8", errors="replace").strip()
                    except Exception:
                        continue

                    if not line:
                        continue
                    if line.startswith(":"):
                        # Comment / heartbeat từ upstream
                        continue
                    if not line.startswith("data:"):
                        continue

                    data_str = line[5:].strip()
                    if not data_str or data_str == "[DONE]":
                        continue

                    try:
                        chunk_json = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue

                    candidates = chunk_json.get("candidates") or []
                    if not candidates:
                        continue
                    parts = (candidates[0].get("content") or {}).get("parts") or []
                    delta_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
                    if delta_text:
                        accumulated_chars += len(delta_text)
                        if not self._write_sse("section_delta", request_id, seq, "stream", {
                            "text": delta_text,
                            "totalChars": accumulated_chars,
                        }):
                            return
                        seq += 1

                        if seq % 5 == 0:
                            elapsed_ms = int((time.perf_counter() - start_time) * 1000)
                            self._write_sse("progress", request_id, seq, "stream", {
                                "totalChars": accumulated_chars,
                                "elapsedMs": elapsed_ms,
                            })
                            seq += 1

            elapsed_ms = int((time.perf_counter() - start_time) * 1000)
            self._write_sse("section_complete", request_id, seq, "stream", {
                "totalChars": accumulated_chars,
                "elapsedMs": elapsed_ms,
            })
            seq += 1
            self._write_sse("done", request_id, seq, "system", {
                "model": model,
                "status": "completed",
                "totalChars": accumulated_chars,
                "elapsedMs": elapsed_ms,
            })

        except urllib.error.HTTPError as exc:
            err_msg = f"Gemini API trả về HTTP {exc.code}."
            if exc.code in (400, 401, 403):
                err_msg = f"HTTP {exc.code}: Kiểm tra API key hoặc quyền truy cập model {model}."
            self._write_sse("error", request_id, seq, "system", {
                "model": model,
                "httpStatus": exc.code,
                "message": err_msg,
            })
        except (urllib.error.URLError, TimeoutError) as exc:
            self._write_sse("error", request_id, seq, "system", {
                "model": model,
                "message": f"Lỗi kết nối stream tới Gemini API: {exc}",
            })
        except Exception as exc:
            self._write_sse("error", request_id, seq, "system", {
                "model": model,
                "message": f"Lỗi nội bộ khi stream SSE: {exc}",
            })

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self.send_response(403)
            self.end_headers()
            return
        self.send_response(204)
        self._set_cors_headers()
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            res = handle_health()
            self._send_json(200 if res["success"] else 503, res)
            return
        self._send_json(404, {"success": False, "error": "Endpoint không tồn tại."})

    def do_POST(self):
        if self.path == "/run":
            payload, err = self._read_json_body()
            if err:
                self._send_json(400, {"success": False, "stderr": err, "verdict": "CE"})
                return
            result = handle_run(payload)
            self._send_json(200 if result.get("success") else 400, result)
            return

        if self.path == "/stop":
            payload, err = self._read_json_body()
            if err:
                self._send_json(400, {"success": False, "message": err})
                return
            result = handle_stop(payload)
            self._send_json(200 if result.get("success") else 404, result)
            return

        if self.path == "/api/models":
            payload, err = self._read_json_body(max_bytes=16384)
            if err:
                self._send_json(400, {"ok": False, "models": [], "error": err})
                return
            status_code, result = handle_models_proxy(payload)
            self._send_json(status_code, result)
            return

        if self.path == "/api/ai/review/stream":
            payload, err = self._read_json_body(max_bytes=MAX_AI_BODY_BYTES)
            if err:
                self._send_json(400, {"ok": False, "error": err})
                return
            self._handle_ai_review_stream(payload)
            return

        self._send_json(404, {"success": False, "error": "Endpoint không tồn tại."})

    def log_message(self, format, *args):
        """Log gọn không in nội dung mã nguồn hay API key."""
        print(f"[HSG-Runner] {self.address_string()} - {format % args}")


def create_server(host: str = HOST, port: int = PORT) -> ThreadingHTTPServer:
    """Khởi tạo instance ThreadingHTTPServer cục bộ bind 127.0.0.1."""
    return ThreadingHTTPServer((host, port), RunnerRequestHandler)


if __name__ == "__main__":
    print(f"[HSG-Runner] Local C++17 Runner & SSE AI Proxy listening at http://{HOST}:{PORT}")
    print("[HSG-Runner] SECURITY WARNING: Only run trusted C++ code locally.")
    server = create_server(HOST, PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[HSG-Runner] Shutting down...")
        server.server_close()
