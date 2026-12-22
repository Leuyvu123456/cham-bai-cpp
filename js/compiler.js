/**
 * compiler.js — Hybrid C++17 Runner (Local g++ ưu tiên, Wandbox fallback khi Local offline).
 * KHÔNG fallback sang Cloud khi Local trả về CE hoặc RE.
 */

let _activeAbortController = null;
let _activeJobId = null;
let _activeRunnerEndpoint = "";

/**
 * Tạo helper fetch kèm timeout và AbortController ngoài.
 */
async function fetchWithTimeout(url, options, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException("Aborted by user", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    return response;
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timeout (${timeoutMs} ms).`);
      timeoutErr.code = "TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Tạo job ID duy nhất cho từng lần chạy trên Local Runner.
 */
function createJobId() {
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Kiểm tra trạng thái Local Runner (Python g++ server).
 * Chỉ coi là online khi fetch thành công, HTTP 2xx, JSON hợp lệ và success === true.
 */
async function checkLocalRunner(endpoint) {
  const base = (endpoint || "http://127.0.0.1:3000").replace(/\/+$/, "");
  try {
    const res = await fetchWithTimeout(`${base}/health`, { method: "GET" }, 2500);
    if (!res.ok) {
      return { online: false, status: "error", detail: `HTTP ${res.status}` };
    }
    const data = await res.json();
    if (data && data.success === true) {
      return {
        online: true,
        status: "online",
        detail: `${data.compiler || "g++"} (${data.standard || "c++17"})`
      };
    }
    return {
      online: false,
      status: "error",
      detail: (data && data.status) || "Compiler không sẵn sàng"
    };
  } catch (err) {
    return {
      online: false,
      status: "offline",
      detail: err && err.code === "TIMEOUT" ? "Hết thời gian chờ /health" : "Không thể kết nối Local Runner"
    };
  }
}

/**
 * Thực thi mã nguồn C++17 trên Local Runner.
 */
async function runLocal(payload) {
  const opts = payload || {};
  const base = (opts.endpoint || "http://127.0.0.1:3000").replace(/\/+$/, "");
  const jobId = createJobId();
  _activeJobId = jobId;
  _activeRunnerEndpoint = base;

  const controller = new AbortController();
  _activeAbortController = controller;

  try {
    const timeLimit = Number(opts.timeLimit || 3000);
    const res = await fetchWithTimeout(
      `${base}/run`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: opts.code || "",
          input: opts.stdin || "",
          standard: opts.standard || "c++17",
          timeLimit,
          jobId
        })
      },
      timeLimit + 13000,
      opts.signal
    );

    if (!res.ok) {
      let errText = `Local Runner HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.stderr) errText = errJson.stderr;
      } catch {
        // Bỏ qua lỗi parse body
      }
      return {
        ok: false,
        runner: "local",
        errorType: res.status >= 500 ? "SERVICE_UNAVAILABLE" : "HTTP_ERROR",
        compileSuccess: false,
        stdout: "",
        stderr: errText,
        compileTimeMs: 0,
        executionTimeMs: 0,
        memoryKb: null,
        verdict: "ERROR"
      };
    }

    const data = await res.json();
    return {
      ok: true,
      runner: "local",
      compileSuccess: Boolean(data.compileSuccess),
      stdout: data.stdout || "",
      stderr: data.stderr || "",
      compileTimeMs: Number(data.compileTimeMs || 0),
      executionTimeMs: Number(data.executionTimeMs || 0),
      memoryKb: typeof data.memoryKb === "number" ? data.memoryKb : null,
      verdict: data.verdict || (data.compileSuccess ? "AC" : "CE")
    };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return {
        ok: false,
        runner: "local",
        errorType: "ABORTED",
        compileSuccess: false,
        stdout: "",
        stderr: "Đã hủy tiến trình theo yêu cầu người dùng.",
        compileTimeMs: 0,
        executionTimeMs: 0,
        memoryKb: null,
        verdict: "STOPPED"
      };
    }
    return {
      ok: false,
      runner: "local",
      errorType: err && err.code === "TIMEOUT" ? "TIMEOUT" : "NETWORK_ERROR",
      compileSuccess: false,
      stdout: "",
      stderr: err ? err.message : "Lỗi mạng khi kết nối Local Runner.",
      compileTimeMs: 0,
      executionTimeMs: 0,
      memoryKb: null,
      verdict: "ERROR"
    };
  } finally {
    if (_activeAbortController === controller) {
      _activeAbortController = null;
      _activeJobId = null;
    }
  }
}

/**
 * Thực thi mã nguồn C++17 trên Cloud Runner (Wandbox API, không cần API key).
 * Request schema: { compiler: "gcc-head", code, stdin, options, "compiler-option-raw" }
 * Response schema: { status, signal, compiler_output, compiler_error, compiler_message, program_output, program_error, program_message }
 */
async function runWandbox(payload) {
  const opts = payload || {};
  const endpoint = (opts.endpoint || "https://wandbox.org/api/compile.json").trim();
  const compiler = opts.compiler || "gcc-head";
  const controller = new AbortController();
  _activeAbortController = controller;
  _activeJobId = null;
  _activeRunnerEndpoint = "";

  const start = performance.now();
  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler,
          code: opts.code || "",
          stdin: opts.stdin || "",
          options: `warning,${["c++11", "c++14", "c++17", "c++20"].includes(String(opts.standard || "").toLowerCase()) ? String(opts.standard).toLowerCase() : "c++17"}`,
          "compiler-option-raw": "-O2\n-Wall\n-Wextra"
        })
      },
      20000,
      opts.signal
    );

    if (!res.ok) {
      return {
        ok: false,
        runner: "wandbox",
        errorType: res.status >= 500 ? "SERVICE_UNAVAILABLE" : "HTTP_ERROR",
        compileSuccess: false,
        stdout: "",
        stderr: `Wandbox API trả về mã HTTP ${res.status}.`,
        compileTimeMs: null,
        executionTimeMs: Math.round(performance.now() - start),
        memoryKb: null,
        verdict: "ERROR"
      };
    }

    const data = await res.json();
    const totalMs = Math.round(performance.now() - start);
    const compilerError = data.compiler_error || "";
    const compilerOutput = data.compiler_output || "";
    const programOutput = data.program_output || "";
    const programError = data.program_error || "";
    const exitStatus = String(data.status ?? "");
    const signal = data.signal || "";

    // Phân loại verdict theo phản hồi thực tế của Wandbox.
    const hasCompileFail =
      Boolean(compilerError) && !programOutput && !programError && exitStatus !== "0";

    if (hasCompileFail) {
      return {
        ok: true,
        runner: "wandbox",
        compileSuccess: false,
        stdout: "",
        stderr: (compilerError || data.compiler_message || "Compilation Error").trim(),
        compileTimeMs: null,
        executionTimeMs: totalMs,
        memoryKb: null,
        verdict: "CE"
      };
    }

    if (signal && /KILL|XCPU/i.test(signal)) {
      return {
        ok: true,
        runner: "wandbox",
        compileSuccess: true,
        stdout: programOutput,
        stderr: `Time Limit Exceeded / Signal: ${signal}\n${programError}`.trim(),
        compileTimeMs: null,
        executionTimeMs: totalMs,
        memoryKb: null,
        verdict: "TLE"
      };
    }

    if (exitStatus !== "0") {
      return {
        ok: true,
        runner: "wandbox",
        compileSuccess: true,
        stdout: programOutput,
        stderr: (programError || data.program_message || `Exit code: ${exitStatus}`).trim(),
        compileTimeMs: null,
        executionTimeMs: totalMs,
        memoryKb: null,
        verdict: "RE"
      };
    }

    return {
      ok: true,
      runner: "wandbox",
      compileSuccess: true,
      stdout: programOutput,
      stderr: (programError || compilerError || compilerOutput).trim(),
      compileTimeMs: null,
      executionTimeMs: totalMs,
      memoryKb: null,
      verdict: "AC"
    };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return {
        ok: false,
        runner: "wandbox",
        errorType: "ABORTED",
        compileSuccess: false,
        stdout: "",
        stderr: "Đã hủy request tới Wandbox.",
        compileTimeMs: null,
        executionTimeMs: 0,
        memoryKb: null,
        verdict: "STOPPED"
      };
    }
    return {
      ok: false,
      runner: "wandbox",
      errorType: err && err.code === "TIMEOUT" ? "TIMEOUT" : "NETWORK_OR_CORS",
      compileSuccess: false,
      stdout: "",
      stderr: err && err.code === "TIMEOUT"
        ? "Wandbox API quá thời gian phản hồi."
        : "Không thể kết nối Wandbox API (lỗi mạng hoặc CORS).",
      compileTimeMs: null,
      executionTimeMs: 0,
      memoryKb: null,
      verdict: "ERROR"
    };
  } finally {
    if (_activeAbortController === controller) {
      _activeAbortController = null;
    }
  }
}

/**
 * Chọn runner khả dụng (Local trước, Cloud fallback nếu bật).
 */
async function selectRunner(config) {
  const cfg = config || (typeof getConfig === "function" ? getConfig() : {});
  const local = await checkLocalRunner(cfg.localRunnerEndpoint);
  if (local.online) {
    return "local";
  }
  if (cfg.preferences && cfg.preferences.autoFallbackToCloud === false) {
    return "none";
  }
  return "wandbox";
}

/**
 * Điều phối chạy code: ưu tiên Local; CHỈ fallback sang Wandbox khi Local không kết nối được.
 * Không bao giờ fallback khi Local trả về CE/RE/TLE.
 */
async function executeCodeHybrid(code, stdin, config) {
  const cfg = config || (typeof getConfig === "function" ? getConfig() : {});
  const localHealth = await checkLocalRunner(cfg.localRunnerEndpoint);

  if (localHealth.online) {
    const localResult = await runLocal({
      code,
      stdin,
      endpoint: cfg.localRunnerEndpoint,
      standard: cfg.cppStandard || "c++17",
      timeLimit: cfg.timeLimitMs || 3000
    });
    const canFallback =
      !localResult.ok &&
      (localResult.errorType === "NETWORK_ERROR" || localResult.errorType === "SERVICE_UNAVAILABLE");

    if (!canFallback) {
      return localResult;
    }
  }

  return runWandbox({
    code,
    stdin,
    endpoint: cfg.wandboxEndpoint,
    compiler: cfg.wandboxCompiler || "gcc-head"
  });
}

/**
 * Chuẩn hóa output để so sánh Expected vs Actual theo chế độ người dùng chọn.
 */
function normalizeOutputForCompare(text, mode) {
  const raw = String(text ?? "").replace(/\r\n/g, "\n");
  if (mode === "exact") return raw;
  if (mode === "tokens") {
    return raw.trim().split(/\s+/).filter(Boolean).join(" ");
  }
  // Mặc định: trim-lines (bỏ khoảng trắng cuối mỗi dòng và dòng trống cuối)
  return raw
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trimEnd();
}

/**
 * Chạy lần lượt bộ Test Case & Edge Case và đối chiếu Expected / Actual Output.
 * KHÔNG tự sinh expected output giả.
 */
async function runEdgeTests(code, testCases, options) {
  const opts = options || {};
  const mode = opts.whitespaceMode || "trim-lines";
  const cases = Array.isArray(testCases) ? testCases : [];
  const results = [];

  for (let i = 0; i < cases.length; i += 1) {
    const tc = cases[i];
    const runRes = await executeCodeHybrid(code, tc.input || "", opts.config);

    let verdict = runRes.verdict;
    if (runRes.ok && runRes.compileSuccess && runRes.verdict === "AC") {
      if (typeof tc.expected === "string" && tc.expected.trim() !== "") {
        const expectedNorm = normalizeOutputForCompare(tc.expected, mode);
        const actualNorm = normalizeOutputForCompare(runRes.stdout, mode);
        verdict = expectedNorm === actualNorm ? "AC" : "WA";
      } else {
        verdict = "RAN"; // Đã chạy thành công nhưng chưa nhập expected output
      }
    }

    const rowResult = {
      index: i + 1,
      label: tc.label || `Test #${i + 1}`,
      input: tc.input || "",
      expected: tc.expected || "",
      actual: runRes.stdout || "",
      verdict,
      runtimeMs: runRes.executionTimeMs,
      error: runRes.stderr || "",
      runner: runRes.runner
    };
    results.push(rowResult);

    if (typeof opts.onProgress === "function") {
      opts.onProgress(rowResult, i + 1, cases.length);
    }

    if (runRes.verdict === "CE" || runRes.verdict === "STOPPED") {
      break;
    }
  }

  return results;
}

/**
 * Hủy tiến trình đang chạy từ phía trình duyệt và gửi tín hiệu /stop nếu dùng Local Runner.
 */
async function stopExecution() {
  const jobId = _activeJobId;
  const endpoint = _activeRunnerEndpoint;

  if (_activeAbortController) {
    _activeAbortController.abort();
    _activeAbortController = null;
  }

  if (jobId && endpoint) {
    try {
      await fetch(`${endpoint}/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId })
      });
    } catch {
      // Không làm crash app nếu server đã đóng.
    }
  }
  _activeJobId = null;
  _activeRunnerEndpoint = "";
}
