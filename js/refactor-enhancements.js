/* ==========================================================================
   refactor-enhancements.js — Dark Glassmorphism Bento Refactor Features
   Zero-dependency enhancement module preserving Local Runner + Wandbox
   ========================================================================== */
(function () {
  "use strict";

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function debounce(fn, waitMs) {
    let timer = 0;
    return function () {
      const ctx = this;
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(ctx, args), waitMs);
    };
  }

  function switchTab(viewName) {
    const btn = document.querySelector(`[data-nav="${viewName}"], [data-view="${viewName}"], #nav-${viewName}`);
    if (btn) {
      btn.click();
      return;
    }
    ["overview", "sandbox", "tracker"].forEach((name) => {
      const el = $(`view-${name}`);
      if (el) el.hidden = name !== viewName;
    });
    if (viewName === "overview" && window.ChartPerf) {
      window.ChartPerf.trigger();
    }
  }

  /* 1. Hidden Import JSON button wiring */
  function initImportTrigger() {
    const trigger = $("btn-trigger-import-file");
    const input = $("input-import-file");
    if (trigger && input) {
      trigger.addEventListener("click", () => input.click());
    }
  }

  /* 2. Focus Timer (45 / 90 min) on topbar */
  function initFocusTimer() {
    const modeBtn = $("focus-timer-mode");
    const display = $("focus-timer-display");
    const toggleBtn = $("focus-timer-toggle");
    const resetBtn = $("focus-timer-reset");
    if (!modeBtn || !display || !toggleBtn || !resetBtn) return;

    let durationMin = 45;
    let remainingSec = durationMin * 60;
    let intervalId = 0;

    function render() {
      const m = Math.floor(remainingSec / 60);
      const s = remainingSec % 60;
      display.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      modeBtn.textContent = `${durationMin}p`;
      toggleBtn.textContent = intervalId ? "⏸" : "▶";
    }

    function stop() {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = 0;
      }
      render();
    }

    modeBtn.addEventListener("click", () => {
      stop();
      durationMin = durationMin === 45 ? 90 : 45;
      remainingSec = durationMin * 60;
      render();
    });

    toggleBtn.addEventListener("click", () => {
      if (intervalId) {
        stop();
        return;
      }
      intervalId = setInterval(() => {
        if (remainingSec > 0) {
          remainingSec -= 1;
          render();
        } else {
          stop();
          if (typeof window.showToast === "function") {
            window.showToast(`Hoàn thành phiên Focus Timer ${durationMin} phút!`, "success");
          }
        }
      }, 1000);
      render();
    });

    resetBtn.addEventListener("click", () => {
      stop();
      remainingSec = durationMin * 60;
      render();
    });

    render();
  }

  /* 3. I/O Template Toggle (stdin/stdout <-> freopen TASK.INP/OUT) */
  function initIoTemplateToggle() {
    const btn = $("btn-toggle-io-template");
    const editor = $("code-editor");
    if (!btn || !editor) return;

    const FREOPEN_SNIPPET =
      '    if (fopen("TASK.INP", "r")) {\n' +
      '        freopen("TASK.INP", "r", stdin);\n' +
      '        freopen("TASK.OUT", "w", stdout);\n' +
      '    }\n';

    function hasFreopen(code) {
      return /freopen\s*\(\s*["'][^"']+["']/.test(code || "");
    }

    function syncLabel() {
      const label = btn.querySelector("span");
      const active = hasFreopen(editor.value);
      if (label) label.textContent = active ? "I/O: freopen" : "I/O: stdin";
      btn.setAttribute("aria-pressed", String(active));
    }

    btn.addEventListener("click", () => {
      const code = editor.value || "";
      if (hasFreopen(code)) {
        // Remove standard freopen wrapper or individual lines
        let next = code.replace(/\s*if\s*\(\s*fopen\s*\([^)]*\)\s*\)\s*\{[^}]*freopen[^}]*\}\s*/g, "\n");
        next = next.replace(/^\s*freopen\s*\([^;]+;\s*$/gm, "");
        editor.value = next;
      } else {
        const mainMatch = code.match(/int\s+main\s*\([^)]*\)\s*\{/);
        if (mainMatch) {
          const idx = mainMatch.index + mainMatch[0].length;
          editor.value = code.slice(0, idx) + "\n" + FREOPEN_SNIPPET + code.slice(idx);
        } else {
          editor.value =
            "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n" +
            FREOPEN_SNIPPET +
            "    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n";
        }
      }
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      syncLabel();
    });

    editor.addEventListener("input", debounce(syncLabel, 250));
    syncLabel();
  }

  /* 4. Output Status Bar observer */
  function initOutputStatusBar() {
    const out = $("stdout-output");
    const verdictEl = $("out-stat-verdict");
    const timeEl = $("out-stat-time");
    const memEl = $("out-stat-mem");
    if (!out || !verdictEl || !timeEl || !memEl) return;

    function update() {
      const text = (out.textContent || "").trim();
      if (!text || text === "Chưa có kết quả thực thi.") {
        verdictEl.textContent = "IDLE";
        verdictEl.className = "out-stat-pill out-stat-idle";
        timeEl.textContent = "Time: --";
        memEl.textContent = "Mem: --";
        return;
      }
      const lower = text.toLowerCase();
      if (lower.includes("error:") || lower.includes("compile error") || lower.includes("lỗi biên dịch")) {
        verdictEl.textContent = "CE";
        verdictEl.className = "out-stat-pill out-stat-ce";
      } else if (lower.includes("runtime error") || lower.includes("segmentation fault") || lower.includes("exception")) {
        verdictEl.textContent = "RE";
        verdictEl.className = "out-stat-pill out-stat-wa";
      } else if (lower.includes("time limit")) {
        verdictEl.textContent = "TLE";
        verdictEl.className = "out-stat-pill out-stat-ce";
      } else {
        verdictEl.textContent = "OK";
        verdictEl.className = "out-stat-pill out-stat-ac";
      }
      const tMatch = text.match(/(\d+(?:\.\d+)?)\s*ms/i);
      const mMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:KB|MB)/i);
      timeEl.textContent = tMatch ? `Time: ${tMatch[0]}` : "Time: Local/Cloud";
      memEl.textContent = mMatch ? `Mem: ${mMatch[0]}` : "Mem: --";
    }

    const mo = new MutationObserver(update);
    mo.observe(out, { childList: true, characterData: true, subtree: true });
    update();
  }

  /* 5. Stress Test / Brute-force Runner (uses Local Runner /run or Wandbox) */
  function initStressTest() {
    const openBtn = $("btn-open-stress-test");
    const modal = $("modal-stress-test");
    const closeBtn = $("btn-close-stress-modal");
    const runBtn = $("btn-run-stress-test");
    const stopBtn = $("btn-stop-stress-test");
    const resultEl = $("stress-result");
    if (!openBtn || !modal || !runBtn || !stopBtn || !resultEl) return;

    let stopped = false;

    function open() { modal.hidden = false; }
    function close() { stopped = true; modal.hidden = true; }

    openBtn.addEventListener("click", open);
    if (closeBtn) closeBtn.addEventListener("click", close);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });
    stopBtn.addEventListener("click", () => {
      stopped = true;
      stopBtn.disabled = true;
    });

    async function runCppSnippet(code, stdin) {
      const stdSel = $("sandbox-cpp-standard");
      const cppStd = stdSel ? stdSel.value : "c++17";
      try {
        const res = await fetch("http://127.0.0.1:3000/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, stdin, std: cppStd })
        });
        if (res.ok) return await res.json();
      } catch (_) {}
      // Wandbox fallback (free, no paid service)
      const wRes = await fetch("https://wandbox.org/api/compile.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler: "gcc-head",
          code,
          stdin,
          options: `warning,gnu++${cppStd.replace("c++", "")}`
        })
      });
      if (!wRes.ok) throw new Error("Không thể kết nối Local Runner hoặc Wandbox.");
      const w = await wRes.json();
      return {
        stdout: w.program_output || "",
        stderr: w.compiler_error || w.program_error || "",
        status: w.status === "0" ? "OK" : "ERR"
      };
    }

    runBtn.addEventListener("click", async () => {
      const mainCode = ($("code-editor") && $("code-editor").value) || "";
      const bruteCode = ($("stress-brute-code") && $("stress-brute-code").value) || "";
      const genExpr = ($("stress-gen-input") && $("stress-gen-input").value) || "";
      const total = Math.max(1, Math.min(100, Number(($("stress-num-tests") && $("stress-num-tests").value) || 20)));

      if (!mainCode.trim() || !bruteCode.trim()) {
        resultEl.textContent = "Vui lòng nhập đầy đủ Code chính (Editor) và Code trâu (Brute-force).";
        return;
      }

      let genFn;
      try {
        genFn = new Function(genExpr.includes("return") ? genExpr : `return (${genExpr || '""'});`);
      } catch (err) {
        resultEl.textContent = `Lỗi cú pháp mẫu sinh test JS: ${err.message}`;
        return;
      }

      stopped = false;
      runBtn.disabled = true;
      stopBtn.disabled = false;
      resultEl.textContent = `Đang chạy Stress Test (0/${total})...`;

      try {
        for (let i = 1; i <= total; i += 1) {
          if (stopped) {
            resultEl.textContent = `Đã dừng tại test ${i - 1}/${total}.`;
            break;
          }
          const testInput = String(genFn() || "");
          const [mainRes, bruteRes] = await Promise.all([
            runCppSnippet(mainCode, testInput),
            runCppSnippet(bruteCode, testInput)
          ]);
          const outA = String(mainRes.stdout || "").trim().replace(/\s+/g, " ");
          const outB = String(bruteRes.stdout || "").trim().replace(/\s+/g, " ");
          if (outA !== outB) {
            resultEl.textContent =
              `❌ KHÁC NHAU TẠI TEST #${i}/${total}\n` +
              `--- INPUT ---\n${testInput}\n` +
              `--- CODE CHÍNH ---\n${mainRes.stdout || mainRes.stderr || "(trống)"}\n` +
              `--- CODE TRÂU ---\n${bruteRes.stdout || bruteRes.stderr || "(trống)"}`;
            return;
          }
          resultEl.textContent = `✅ Passed ${i}/${total} test...`;
        }
        if (!stopped) {
          resultEl.textContent = `✅ Đã vượt qua toàn bộ ${total}/${total} test ngẫu nhiên (không phát hiện khác biệt).`;
        }
      } catch (err) {
        resultEl.textContent = `Lỗi khi chạy Stress Test: ${err.message}`;
      } finally {
        runBtn.disabled = false;
        stopBtn.disabled = true;
      }
    });
  }

  /* 6. Tab 3 Enhancements: Group-by-Problem Toggle + Smart Upsolve Queue + Unrated Split */
  function initTrackerEnhancements() {
    const tableWrap = $("cf-submissions");
    const groupToggle = $("cf-group-toggle");
    const upsolveEl = $("cf-upsolve-queue");
    const unratedEl = $("cf-unrated-count");
    if (!tableWrap) return;

    const VERDICT_RANK = { OK: 4, AC: 4, WA: 2, TLE: 2, MLE: 2, RE: 2, CE: 1, SKIPPED: 1 };
    let originalRowsHtml = "";
    let lastHash = "";

    function getBestVerdictRank(v) {
      const up = (v || "").toUpperCase();
      if (up.includes("OK") || up === "AC" || up.includes("ACCEPT")) return 4;
      if (up.includes("WRONG") || up === "WA" || up.includes("TIME") || up.includes("MEM") || up.includes("RUN")) return 2;
      if (up.includes("COMP") || up.includes("SKIP")) return 1;
      return 0;
    }

    function openProblemInSandbox(probId, probName) {
      const ps = $("ps-statement");
      if (ps) {
        ps.value = `Bài tập: ${probId} — ${probName}\n(Mở từ Smart Upsolve Queue — hãy dán đề bài chi tiết hoặc tải lên nếu cần.)`;
      }
      switchTab("sandbox");
    }

    function syncUpsolveAndUnrated() {
      const tbody = tableWrap.querySelector("tbody");
      if (!tbody) return;
      const rows = Array.from(tbody.querySelectorAll("tr"));
      if (rows.length === 1 && rows[0].querySelector(".table-empty-cell")) return;

      const byProblem = new Map();
      let unratedCount = 0;

      rows.forEach((tr) => {
        const tds = tr.querySelectorAll("td");
        if (tds.length < 5) return;
        const pid = (tds[0].textContent || "").trim();
        const pname = (tds[1].textContent || "").trim();
        const ratingText = (tds[2].textContent || "").trim();
        const verdictText = (tds[4].textContent || "").trim();
        if (!ratingText || ratingText === "--" || ratingText.toLowerCase().includes("unrated")) {
          unratedCount += 1;
        }
        const rank = getBestVerdictRank(verdictText);
        if (!byProblem.has(pid)) {
          byProblem.set(pid, { pid, pname, ratingText, verdictText, bestRank: rank, attempts: 1, tr });
        } else {
          const item = byProblem.get(pid);
          item.attempts += 1;
          if (rank > item.bestRank) {
            item.bestRank = rank;
            item.verdictText = verdictText;
            item.tr = tr;
          }
        }
      });

      if (unratedEl) {
        unratedEl.textContent = String(unratedCount);
      }

      if (upsolveEl) {
        const stuck = Array.from(byProblem.values()).filter((p) => p.bestRank > 0 && p.bestRank < 4).slice(0, 9);
        if (stuck.length === 0) {
          upsolveEl.innerHTML = `<p class="field-hint">Không còn bài WA/CE/SKIPPED chưa AC trong danh sách hiện tại.</p>`;
        } else {
          upsolveEl.innerHTML = stuck
            .map(
              (p) => `
              <div class="upsolve-card">
                <div class="upsolve-card-top">
                  <span class="mono" style="font-size:11px;color:#22D3EE;">${escapeHtml(p.pid)}</span>
                  <span class="out-stat-pill ${p.bestRank === 1 ? "out-stat-ce" : "out-stat-wa"}">${escapeHtml(p.verdictText.slice(0, 12))}</span>
                </div>
                <div class="upsolve-title" title="${escapeHtml(p.pname)}">${escapeHtml(p.pname)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="field-hint">${p.attempts} lần thử</span>
                  <button type="button" class="btn btn--secondary btn--xs" data-upsolve-id="${escapeHtml(p.pid)}" data-upsolve-name="${escapeHtml(p.pname)}">Mở Sandbox</button>
                </div>
              </div>`
            )
            .join("");

          /* Event delegation handles click on #cf-upsolve-queue (1 listener total) */
        }
      }

      return byProblem;
    }

    function applyGrouping() {
      const tbody = tableWrap.querySelector("tbody");
      if (!tbody || !groupToggle) return;
      const rows = Array.from(tbody.querySelectorAll("tr"));
      // Clean previous attempt badges without destroying row DOM or event listeners
      tbody.querySelectorAll(".attempt-badge[data-auto-group]").forEach((b) => b.remove());
      rows.forEach((tr) => { tr.hidden = false; });

      if (!groupToggle.checked) return;

      const byProblem = syncUpsolveAndUnrated();
      if (!byProblem || byProblem.size === 0) return;
      const keepSet = new Set();
      byProblem.forEach((item) => {
        keepSet.add(item.tr);
        const nameCell = item.tr.querySelectorAll("td")[1];
        if (nameCell && item.attempts > 1) {
          const badge = document.createElement("span");
          badge.className = "attempt-badge";
          badge.setAttribute("data-auto-group", "1");
          badge.textContent = `${item.attempts}× thử`;
          nameCell.appendChild(badge);
        }
      });
      rows.forEach((tr) => {
        if (!tr.querySelector(".table-empty-cell") && !keepSet.has(tr)) {
          tr.hidden = true;
        }
      });
    }

    if (groupToggle) {
      groupToggle.addEventListener("change", applyGrouping);
    }

    // Debounced search inputs (250ms)
    ["cf-search", "vnoj-search"].forEach((id) => {
      const input = $(id);
      if (!input) return;
      input.addEventListener(
        "input",
        debounce(() => {
          const filterBtn = id === "cf-search" ? $("btn-cf-filter") : $("btn-vnoj-filter");
          if (filterBtn) filterBtn.click();
        }, 250)
      );
    });

    // Single delegated listener on #cf-upsolve-queue (zero per-card listeners)
    if (upsolveEl) {
      upsolveEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-upsolve-id]");
        if (!btn) return;
        openProblemInSandbox(btn.getAttribute("data-upsolve-id"), btn.getAttribute("data-upsolve-name"));
      });
    }

    // Memoize by row signature so Star/Rev/Note clicks DO NOT recompute Upsolve/Unrated
    let lastTableSig = "";
    function scheduleSyncUpsolve() {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const tbody = tableWrap.querySelector("tbody");
          if (!tbody) return;
          const rows = tbody.rows;
          const sig = rows.length + "|" + (rows[0] ? rows[0].cells[0]?.textContent : "") + "|" + (rows[rows.length - 1] ? rows[rows.length - 1].cells[0]?.textContent : "");
          if (sig === lastTableSig) return;
          lastTableSig = sig;
          syncUpsolveAndUnrated();
        }, 0);
      });
    }

    // Observe ONLY direct childList changes on tbody (not deep subtree attribute/text mutations!)
    const targetTbody = tableWrap.querySelector("tbody") || tableWrap;
    const mo = new MutationObserver(debounce(scheduleSyncUpsolve, 180));
    mo.observe(targetTbody, { childList: true });
    scheduleSyncUpsolve();
  }

  /* 7. Command Palette (Ctrl+K) */
  function initCommandPalette() {
    const backdrop = $("modal-palette");
    const openBtn = $("btn-open-palette");
    const input = $("cmd-palette-input");
    const list = $("cmd-palette-list");
    if (!backdrop || !input || !list) return;

    const actions = [
      { label: "Chuyển sang Tab Overview", hint: "Tab 1", run: () => switchTab("overview") },
      { label: "Chuyển sang Tab C++ Sandbox", hint: "Tab 2", run: () => switchTab("sandbox") },
      { label: "Chuyển sang Tab CP Tracker", hint: "Tab 3", run: () => switchTab("tracker") },
      { label: "Random Practice (bài chưa AC)", hint: "CF Tracker", run: () => { switchTab("tracker"); const b = $("btn-random-practice"); if (b) b.click(); } },
      { label: "Sync Codeforces", hint: "API + Cache", run: () => { switchTab("tracker"); const b = $("btn-cf-sync"); if (b) b.click(); } },
      { label: "Chạy code C++ (Run)", hint: "Sandbox", run: () => { switchTab("sandbox"); const b = $("btn-run"); if (b) b.click(); } },
      { label: "Chuyển template I/O (stdin ↔ freopen)", hint: "HSG", run: () => { switchTab("sandbox"); const b = $("btn-toggle-io-template"); if (b) b.click(); } },
      { label: "Mở Stress Test / Brute-force Runner", hint: "Sandbox", run: () => { switchTab("sandbox"); const b = $("btn-open-stress-test"); if (b) b.click(); } },
      { label: "Bật / Tạm dừng Focus Timer (45/90p)", hint: "Topbar", run: () => { const b = $("focus-timer-toggle"); if (b) b.click(); } },
      { label: "Mở Sao lưu / Import JSON", hint: "Data", run: () => { const b = $("btn-data-modal"); if (b) b.click(); } }
    ];

    let activeIndex = 0;
    let filtered = actions;

    function render() {
      const q = (input.value || "").trim().toLowerCase();
      filtered = actions.filter((a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q));
      activeIndex = 0;
      if (filtered.length === 0) {
        list.innerHTML = `<div class="field-hint" style="padding:12px;">Không tìm thấy lệnh phù hợp.</div>`;
        return;
      }
      list.innerHTML = filtered
        .map(
          (a, i) => `
          <button type="button" class="cmd-palette-item ${i === activeIndex ? "is-active" : ""}" data-cmd-idx="${i}">
            <span>${escapeHtml(a.label)}</span>
            <span class="cmd-palette-item-hint">${escapeHtml(a.hint)}</span>
          </button>`
        )
        .join("");
      list.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = filtered[Number(btn.getAttribute("data-cmd-idx"))];
          close();
          if (item) item.run();
        });
      });
    }

    function open() {
      backdrop.hidden = false;
      input.value = "";
      render();
      setTimeout(() => input.focus(), 20);
    }

    function close() {
      backdrop.hidden = true;
    }

    if (openBtn) openBtn.addEventListener("click", open);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    input.addEventListener("input", render);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { close(); return; }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        activeIndex = (activeIndex + 1) % Math.max(1, filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeIndex = (activeIndex - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length);
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        const item = filtered[activeIndex];
        close();
        item.run();
        return;
      } else {
        return;
      }
      list.querySelectorAll(".cmd-palette-item").forEach((el, idx) => {
        el.classList.toggle("is-active", idx === activeIndex);
      });
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (backdrop.hidden) open();
        else close();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initImportTrigger();
    initFocusTimer();
    initIoTemplateToggle();
    initOutputStatusBar();
    initStressTest();
    initTrackerEnhancements();
    initCommandPalette();
  });
})();
