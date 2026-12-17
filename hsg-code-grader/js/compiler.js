(function (global) {
  "use strict";

  const HSG = global.HSG;
  const runCache = new Map();

  function stripAnsi(text) {
    if (!text) return "";
    return String(text)
      .replace(/\x1B\[[0-9;]*[A-Za-z]/g, "")
      .replace(/\[(?:\d+;)*\d*m/g, "");
  }

  function normalizeOutput(text) {
    return String(text || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.replace(/[ \t]+$/g, ""))
      .join("\n")
      .trim();
  }

  function buildFlags() {
    const dom = HSG.getDom();
    const flags = [];
    if (dom.compilerOptCheckbox?.checked) flags.push("-O2");
    if (dom.compilerStrictCheckbox?.checked) flags.push("-Wall", "-Wextra", "-Wshadow");
    if (dom.compilerSanitizerCheckbox?.checked) flags.push("-fsanitize=undefined");
    return flags;
  }

  async function isLocalServerAlive() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), HSG.CONSTANTS.LOCAL_CONNECT_TIMEOUT_MS);
    try {
      const resp = await fetch(HSG.CONSTANTS.LOCAL_HEALTH_URL, {
        method: "GET",
        signal: ctrl.signal,
      });
      return resp.ok;
    } catch (_) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function runLocalGpp(code, stdin, std, flags) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), HSG.CONSTANTS.LOCAL_EXEC_TIMEOUT_MS);
    try {
      const resp = await fetch(HSG.CONSTANTS.LOCAL_RUN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, stdin, std: std.toLowerCase(), flags }),
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      return {
        status: data.status || "OK",
        stdout: data.stdout || "",
        stderr: stripAnsi(data.stderr || data.compile_error || ""),
        timeMs: typeof data.time_ms === "number" ? data.time_ms : 0,
        engine: "Local g++",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function runWandboxGcc(code, stdin, std, flags) {
    const dom = HSG.getDom();
    const endpoint = dom.compilerEndpointInput?.value.trim() || HSG.CONSTANTS.WANDBOX_ENDPOINT;
    let compilerId = dom.compilerIdInput?.value.trim() || HSG.CONSTANTS.DEFAULT_COMPILER_ID;
    if (compilerId === "clang-head") compilerId = HSG.CONSTANTS.DEFAULT_COMPILER_ID;

    const options = [std.toLowerCase(), ...flags].join(",");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), HSG.CONSTANTS.WANDBOX_TIMEOUT_MS);
    const t0 = performance.now();

    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler: compilerId,
          code,
          stdin,
          options,
          "compiler-option-raw": "",
        }),
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`Wandbox HTTP ${resp.status}`);
      const data = await resp.json();
      const elapsed = Math.max(1, Math.round(performance.now() - t0));

      const compErr = stripAnsi(data.compiler_error || data.compiler_message || "").trim();
      const progErr = stripAnsi(data.program_error || data.program_message || "").trim();
      const exitCode = Number(data.status || 0);

      if (compErr && !data.program_output && exitCode !== 0) {
        return { status: "CE", stdout: "", stderr: compErr, timeMs: elapsed, engine: `Wandbox (${compilerId})` };
      }
      if (exitCode !== 0) {
        return {
          status: "RE",
          stdout: data.program_output || "",
          stderr: progErr || compErr || `Runtime Error (exit code ${exitCode})`,
          timeMs: elapsed,
          engine: `Wandbox (${compilerId})`,
        };
      }
      return {
        status: "OK",
        stdout: data.program_output || "",
        stderr: [compErr, progErr].filter(Boolean).join("\n"),
        timeMs: elapsed,
        engine: `Wandbox (${compilerId})`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function evaluateVerdict(res, expectedOut) {
    if (res.status === "CE" || res.status === "TLE" || res.status === "RE") {
      return { ...res, verdict: res.status };
    }
    if (!expectedOut || !expectedOut.trim()) {
      return { ...res, verdict: "OK" };
    }
    return {
      ...res,
      verdict: normalizeOutput(res.stdout) === normalizeOutput(expectedOut) ? "AC" : "WA",
      expectedOut,
    };
  }

  async function executeSingle(code, stdin, expectedOut) {
    const dom = HSG.getDom();
    const std = dom.cppStandardSelect?.value || "C++17";
    const mode = dom.compilerModeSelect?.value || "auto";
    const flags = buildFlags();

    const cacheKey = JSON.stringify({ code, stdin, std, mode, flags });
    if (runCache.has(cacheKey)) {
      return evaluateVerdict({ ...runCache.get(cacheKey), cached: true }, expectedOut);
    }

    let result;
    if (mode === "local") {
      if (!(await isLocalServerAlive())) {
        throw new Error("Không kết nối được Local g++ (localhost:3000). Hãy chạy: python3 server.py");
      }
      result = await runLocalGpp(code, stdin, std, flags);
    } else if (mode === "gcc-head") {
      result = await runWandboxGcc(code, stdin, std, flags);
    } else {
      if (await isLocalServerAlive()) {
        try {
          result = await runLocalGpp(code, stdin, std, flags);
        } catch (_) {
          result = await runWandboxGcc(code, stdin, std, flags);
        }
      } else {
        result = await runWandboxGcc(code, stdin, std, flags);
      }
    }

    runCache.set(cacheKey, result);
    if (runCache.size > 40) runCache.delete(runCache.keys().next().value);
    return evaluateVerdict({ ...result, cached: false }, expectedOut);
  }

  function setRunningState(isRunning) {
    const dom = HSG.getDom();
    if (dom.runCompilerBtn) dom.runCompilerBtn.disabled = isRunning;
    if (dom.runCompilerBtnText) dom.runCompilerBtnText.textContent = isRunning ? "Đang chạy..." : "RUN";
    if (dom.compilerStatusPill) dom.compilerStatusPill.textContent = isRunning ? "Đang biên dịch..." : "Hoàn tất";
  }

  function verdictClass(v) {
    const verdict = String(v || "OK");
    if (verdict === "AC" || verdict === "OK") return "verdict-ac";
    if (verdict === "WA") return "verdict-wa";
    if (verdict === "CE") return "verdict-ce";
    return "verdict-re";
  }

  function renderResult(res) {
    const dom = HSG.getDom();
    const { escapeHtml } = HSG.utils;

    dom.compilerEmptyPlaceholder?.classList.add("hidden");
    dom.compilerBatchSummary?.classList.add("hidden");

    if (dom.compilerEngineBadge) {
      dom.compilerEngineBadge.textContent = res.engine || "g++";
      dom.compilerEngineBadge.classList.remove("hidden");
    }
    if (dom.compilerRuntimeMeta) {
      dom.compilerRuntimeMeta.textContent = res.cached ? "0 ms (Cache)" : `${res.timeMs} ms`;
    }
    if (dom.compilerVerdictBadge) {
      const v = res.verdict || "OK";
      dom.compilerVerdictBadge.className = "verdict-badge " + verdictClass(v);
      dom.compilerVerdictBadge.textContent = v;
    }
    if (dom.compilerStdoutWrap && dom.compilerStdout) {
      dom.compilerStdoutWrap.classList.remove("hidden");
      dom.compilerStdout.textContent =
        res.stdout && res.stdout.length > 0
          ? res.stdout
          : "(Trống - chương trình không in ra Stdout)";
    }
    if (dom.compilerStderrWrap && dom.compilerStderr) {
      if (res.stderr && res.stderr.trim().length > 0) {
        dom.compilerStderr.textContent = res.stderr;
        dom.compilerStderrWrap.classList.remove("hidden");
      } else {
        dom.compilerStderr.textContent = "";
        dom.compilerStderrWrap.classList.add("hidden");
      }
    }
    if (dom.compilerOutputDiffWrap) {
      if (res.verdict === "WA" && res.expectedOut) {
        dom.compilerOutputDiffWrap.innerHTML = `
          <div>
            <div class="diff-col-title">Output của bạn</div>
            <pre class="diff-pre">${escapeHtml(res.stdout || "(Trống)")}</pre>
          </div>
          <div>
            <div class="diff-col-title">Expected Output</div>
            <pre class="diff-pre">${escapeHtml(res.expectedOut)}</pre>
          </div>`;
        dom.compilerOutputDiffWrap.classList.remove("hidden");
      } else {
        dom.compilerOutputDiffWrap.innerHTML = "";
        dom.compilerOutputDiffWrap.classList.add("hidden");
      }
    }
  }

  function ensureOutputVisible() {
    try {
      const stdinTab = document.querySelector('[data-terminal-tab="stdin"]');
      const bothTab = document.querySelector('[data-terminal-tab="both"]');
      if (stdinTab?.classList.contains("active") && bothTab) bothTab.click();
    } catch (_) {}
  }

  async function runSingleTest() {
    const code = HSG.editor.getCppCode();
    if (!code.trim()) return HSG.utils.showToast("Mã nguồn C++ đang trống.");

    const dom = HSG.getDom();
    const stdin = dom.compilerStdin?.value || "";
    const expected = dom.compilerExpectedOut?.value || "";

    setRunningState(true);
    ensureOutputVisible();

    try {
      const res = await executeSingle(code, stdin, expected);
      renderResult(res);
      // Lưu bằng chứng chạy thật cho Gemini API
      HSG.state.lastRunResult = {
        codeSnapshot: code,
        stdin,
        expectedOut: expected,
        stdout: res.stdout || "",
        stderr: res.stderr || "",
        verdict: res.verdict || res.status,
        status: res.status || "OK",
        timeMs: res.timeMs || 0,
        engine: res.engine || "g++",
        timestamp: Date.now(),
      };
    } catch (err) {
      HSG.state.lastRunResult = null;
      renderResult({
        status: "RE",
        verdict: "RE",
        stdout: "",
        stderr: err.message || "Lỗi kết nối trình biên dịch.",
        timeMs: 0,
        engine: "Error",
        cached: false,
      });
    } finally {
      setRunningState(false);
    }
  }

  async function runAllExtractedTests() {
    const tests = HSG.state.extractedTests || [];
    if (!tests.length) return runSingleTest();

    const dom = HSG.getDom();
    const code = HSG.editor.getCppCode();
    if (!code.trim()) return HSG.utils.showToast("Mã nguồn C++ đang trống.");

    setRunningState(true);
    ensureOutputVisible();

    const badges = [];
    let lastRes = null;
    try {
      for (let i = 0; i < tests.length; i += 1) {
        const res = await executeSingle(code, tests[i].inp || "", tests[i].out || "");
        lastRes = res;
        const ok = res.verdict === "AC" || res.verdict === "OK";
        badges.push(
          `<span class="verdict-badge ${ok ? "verdict-ac" : verdictClass(res.verdict)}">#${i + 1}: ${res.verdict} (${res.cached ? "0ms" : res.timeMs + "ms"})</span>`
        );
        if (res.verdict === "CE") break;
      }
      if (lastRes) renderResult(lastRes);
      if (dom.compilerBatchSummary) {
        dom.compilerBatchSummary.innerHTML = badges.join(" ");
        dom.compilerBatchSummary.classList.remove("hidden");
      }
    } catch (err) {
      HSG.utils.showToast(err.message || "Lỗi khi chạy hàng loạt Test.");
    } finally {
      setRunningState(false);
    }
  }

  async function runStressTest() {
    const dom = HSG.getDom();
    const genCode = dom.stressGenCode?.value || "";
    const bruteCode = dom.stressBruteCode?.value || "";
    const userCode = HSG.editor.getCppCode();
    const runs = Math.min(15, Math.max(1, Number(dom.stressRunsInput?.value || 5)));
    const box = dom.stressResultBox;
    if (!box) return;

    if (!userCode.trim()) return HSG.utils.showToast("Code của bạn đang trống.");
    if (!genCode.trim() || !bruteCode.trim()) return HSG.utils.showToast("Cần cả code Generator và code Brute-force.");

    box.classList.remove("hidden");
    box.textContent = "Đang chạy Stress-Test...";

    try {
      for (let i = 1; i <= runs; i += 1) {
        const genRes = await executeSingle(genCode, "", "");
        if (genRes.verdict === "CE" || genRes.verdict === "RE") {
          box.innerHTML = `<span class="verdict-badge verdict-ce">Lỗi Generator</span> ${HSG.utils.escapeHtml(genRes.stderr)}`;
          return;
        }
        const bruteRes = await executeSingle(bruteCode, genRes.stdout, "");
        const userRes = await executeSingle(userCode, genRes.stdout, bruteRes.stdout);

        if (userRes.verdict !== "AC" && userRes.verdict !== "OK") {
          box.innerHTML = `
            <div><span class="verdict-badge verdict-wa">Sai ở lần #${i} (${userRes.verdict})</span></div>
            <div><strong>Input:</strong><pre class="diff-pre">${HSG.utils.escapeHtml(genRes.stdout)}</pre></div>
            <div><strong>Brute:</strong><pre class="diff-pre">${HSG.utils.escapeHtml(bruteRes.stdout)}</pre></div>
            <div><strong>Code bạn:</strong><pre class="diff-pre">${HSG.utils.escapeHtml(userRes.stdout)}</pre></div>`;
          return;
        }
        box.textContent = `Đang chạy Stress-Test... (${i}/${runs})`;
      }
      box.innerHTML = `<span class="verdict-badge verdict-ac">PASS ${runs}/${runs} test ngẫu nhiên!</span>`;
    } catch (err) {
      box.textContent = err.message || "Lỗi Stress-Test.";
    }
  }

  function populateExtractedTestsDropdown(tests) {
    HSG.state.extractedTests = Array.isArray(tests) ? tests : [];
    const dom = HSG.getDom();
    const select = dom.compilerTestSelect;
    if (!select) return;
    select.innerHTML = '<option value="custom">Custom Input</option>';
    HSG.state.extractedTests.forEach((t, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = t.name ? `AI: ${t.name}` : `AI Test #${idx + 1}`;
      select.appendChild(opt);
    });
    if (dom.runAllTestsBtn) {
      dom.runAllTestsBtn.classList.toggle("hidden", HSG.state.extractedTests.length === 0);
    }
  }

  function selectTestSource(value) {
    if (value === "custom") return;
    const t = (HSG.state.extractedTests || [])[Number(value)];
    if (!t) return;
    loadTestIntoTerminal(t.inp || "", t.out || "");
  }

  function loadTestIntoTerminal(inp, out) {
    const dom = HSG.getDom();
    if (dom.compilerStdin) dom.compilerStdin.value = String(inp || "");
    if (dom.compilerExpectedOut) dom.compilerExpectedOut.value = String(out || "");
    if (dom.expectedWrap && out) dom.expectedWrap.classList.remove("hidden");
    ensureOutputVisible();
    HSG.storage.scheduleDraftSave();
  }

  function clearIo() {
    const dom = HSG.getDom();
    if (dom.compilerStdin) dom.compilerStdin.value = "";
    if (dom.compilerExpectedOut) dom.compilerExpectedOut.value = "";
    HSG.state.lastRunResult = null;

    dom.compilerStdoutWrap?.classList.add("hidden");
    dom.compilerStderrWrap?.classList.add("hidden");
    dom.compilerOutputDiffWrap?.classList.add("hidden");
    dom.compilerBatchSummary?.classList.add("hidden");
    dom.compilerEmptyPlaceholder?.classList.remove("hidden");
    dom.compilerVerdictBadge?.classList.add("hidden");
    dom.compilerEngineBadge?.classList.add("hidden");

    if (dom.compilerRuntimeMeta) dom.compilerRuntimeMeta.textContent = "";
    if (dom.compilerStatusPill) dom.compilerStatusPill.textContent = "Sẵn sàng";
  }

  HSG.compiler = {
    runSingleTest,
    runAllExtractedTests,
    runStressTest,
    populateExtractedTestsDropdown,
    selectTestSource,
    loadTestIntoTerminal,
    executeSingle,
    clearIo,
    evaluateVerdict,
    isLocalServerAlive,
  };
})(window);
