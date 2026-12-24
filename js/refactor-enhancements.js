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

  /* 5. Stress Test / Brute-force Runner (BigInt Min/Max + Edge Priority + Speed Report) */
  function initStressTest() {
    const modal = $("modal-stress-test");
    const runBtn = $("btn-run-stress-test");
    const stopBtn = $("btn-stop-stress-test");
    const resultEl = $("stress-result");
    const copyMainBtn = $("btn-stress-copy-main");
    const useStdinBtn = $("btn-stress-use-stdin");
    const copyInputBtn = $("btn-stress-copy-input");
    const cmpSel = $("stress-cmp-mode");
    const epsEl = $("stress-cmp-eps");
    const bruteEl = $("stress-brute-code");
    const syncMinMaxBtn = $("btn-stress-sync-minmax");
    const unlimitBtn = $("btn-stress-unlimit-n");
    if (!modal || !runBtn || !stopBtn || !resultEl) return;

    let stopped = false;
    let sourceMode = "current";
    let edgeStrategy = "mixed"; // mixed | edge | random
    let bruteNLimitEnabled = true;
    let lastFailInput = "";

    /* ── Cấu hình riêng từng nguồn sinh (không ghi đè lẫn nhau) ─────────── */
    const stressSourceConfigs = (window.stressSourceConfigs = window.stressSourceConfigs || {
      gentest: {},
      single: { min: "-1000000", max: "1000000" },
      tuple: { aMin: "1", aMax: "1000", bMin: "1", bMax: "1000", allowGt: true },
      array: { nMin: 1, nMax: 20, valMin: "-1000", valMax: "1000", shape: "mixed" },
      multi: { tMin: 1, tMax: 5, sumN: 2000, inner: "array" }
    });

    function saveActiveSourceConfig() {
      stressSourceConfigs.single.min = $("ss-single-min")?.value ?? stressSourceConfigs.single.min;
      stressSourceConfigs.single.max = $("ss-single-max")?.value ?? stressSourceConfigs.single.max;
      stressSourceConfigs.tuple.aMin = $("ss-tuple-amin")?.value ?? stressSourceConfigs.tuple.aMin;
      stressSourceConfigs.tuple.aMax = $("ss-tuple-amax")?.value ?? stressSourceConfigs.tuple.aMax;
      stressSourceConfigs.tuple.bMin = $("ss-tuple-bmin")?.value ?? stressSourceConfigs.tuple.bMin;
      stressSourceConfigs.tuple.bMax = $("ss-tuple-bmax")?.value ?? stressSourceConfigs.tuple.bMax;
      stressSourceConfigs.tuple.allowGt = Boolean($("ss-tuple-allow-gt")?.checked ?? true);
      stressSourceConfigs.array.nMin = Number($("ss-arr-nmin")?.value ?? 1);
      stressSourceConfigs.array.nMax = Number($("ss-arr-nmax")?.value ?? 20);
      stressSourceConfigs.array.valMin = $("ss-arr-vmin")?.value ?? stressSourceConfigs.array.valMin;
      stressSourceConfigs.array.valMax = $("ss-arr-vmax")?.value ?? stressSourceConfigs.array.valMax;
      stressSourceConfigs.array.shape = $("ss-arr-shape")?.value || "mixed";
      stressSourceConfigs.multi.tMin = Number($("ss-mt-tmin")?.value ?? 1);
      stressSourceConfigs.multi.tMax = Number($("ss-mt-tmax")?.value ?? 5);
      stressSourceConfigs.multi.sumN = Number($("ss-mt-sumn")?.value ?? 2000);
      stressSourceConfigs.multi.inner = $("ss-mt-inner")?.value || "array";
    }

    function updateGenTestSummary() {
      const sumEl = $("stress-gt-summary");
      if (!sumEl) return;
      const gt = window.HsgGenTest && typeof window.HsgGenTest.getConfig === "function"
        ? window.HsgGenTest.getConfig() : null;
      if (!gt) {
        sumEl.textContent = "Đang dùng cấu hình mặc định từ Gen Test.";
        return;
      }
      sumEl.textContent = `Schema: ${gt.mode} · Độ khó: ${String(gt.diff || "hard").toUpperCase()} · Seed: ${gt.seed || "ngẫu nhiên"}`;
    }

    const esc = (s) => String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    /* ── BigInt Helpers (không mất chính xác với long long) ─────────────── */
    function parseBigIntSafe(raw, fallback) {
      const s = String(raw ?? "").trim().replace(/_/g, "");
      if (!s) return fallback;
      try {
        if (/^-?\d+$/.test(s)) return BigInt(s);
        const m = s.match(/^(-?\d+)e(\d+)$/i);
        if (m) return BigInt(m[1]) * (10n ** BigInt(m[2]));
      } catch (_) {}
      return fallback;
    }

    function createSeededRng(seedVal) {
      let state = (Number(seedVal) || Date.now()) >>> 0;
      const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const randBig = (lo, hi) => {
        if (lo >= hi) return lo;
        const span = hi - lo + 1n;
        const bits = span.toString(2).length;
        const bytes = Math.ceil(bits / 8);
        for (let tries = 0; tries < 64; tries += 1) {
          let r = 0n;
          for (let b = 0; b < bytes; b += 1) {
            r = (r << 8n) | BigInt(Math.floor(next() * 256));
          }
          r &= (1n << BigInt(bits)) - 1n;
          if (r < span) return lo + r;
        }
        return lo + (span / 2n);
      };
      const randInt = (lo, hi) => lo + Math.floor(next() * Math.max(1, hi - lo + 1));
      const pick = (arr) => arr[Math.floor(next() * arr.length)];
      return { next, randBig, randInt, pick };
    }

    function buildEdgeValues(lo, hi) {
      const cands = [
        lo, lo + 1n, hi - 1n, hi,
        0n, 1n, -1n,
        2147483647n, -2147483647n, -2147483648n,
        1000000000n, -1000000000n,
        4611686018427387904n, -4611686018427387904n,
        1000000000000000000n, -1000000000000000000n
      ];
      for (let k = 1; k <= 61; k += 1) {
        const p = 1n << BigInt(k);
        cands.push(p, -p);
      }
      const uniq = new Map();
      for (const v of cands) {
        if (v >= lo && v <= hi) uniq.set(v.toString(), v);
      }
      return Array.from(uniq.values()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    }

    function generateFromBounds(src, _loIgnored, _hiIgnored, idx, total, strategy, compareMode, seedNum) {
      saveActiveSourceConfig();
      const rng = createSeededRng(seedNum);
      const isBrute = compareMode === "brute";

      function pickFrom(lo, hi, forceEdge) {
        const edges = buildEdgeValues(lo, hi);
        const useEdge = forceEdge || strategy === "edge" || (strategy === "mixed" && (idx <= Math.min(edges.length, Math.ceil(total * 0.45)) || rng.next() < 0.35));
        if (useEdge && edges.length) return rng.pick(edges);
        return rng.randBig(lo, hi);
      }

      if (src === "single") {
        let lo = parseBigIntSafe(stressSourceConfigs.single.min, -1000000n);
        let hi = parseBigIntSafe(stressSourceConfigs.single.max, 1000000n);
        if (lo > hi) { const t = lo; lo = hi; hi = t; }
        if (compareMode === "stability") {
          const offset = BigInt((idx - 1) % 5);
          return (hi - offset >= lo ? hi - offset : hi).toString();
        }
        const edges = buildEdgeValues(lo, hi);
        if (strategy !== "random" && idx <= edges.length) return edges[idx - 1].toString();
        return pickFrom(lo, hi, false).toString();
      }

      if (src === "tuple") {
        let aLo = parseBigIntSafe(stressSourceConfigs.tuple.aMin, 1n);
        let aHi = parseBigIntSafe(stressSourceConfigs.tuple.aMax, 1000n);
        let bLo = parseBigIntSafe(stressSourceConfigs.tuple.bMin, 1n);
        let bHi = parseBigIntSafe(stressSourceConfigs.tuple.bMax, 1000n);
        if (aLo > aHi) { const t = aLo; aLo = aHi; aHi = t; }
        if (bLo > bHi) { const t = bLo; bLo = bHi; bHi = t; }
        let a = pickFrom(aLo, aHi, false);
        let b = pickFrom(bLo, bHi, false);
        if (!stressSourceConfigs.tuple.allowGt && a > b) {
          const t = a; a = b; b = t;
        }
        return `${a.toString()} ${b.toString()}`;
      }

      if (src === "array") {
        let nLo = Math.max(0, Math.trunc(Number(stressSourceConfigs.array.nMin) || 0));
        let nHi = Math.max(nLo, Math.trunc(Number(stressSourceConfigs.array.nMax) || 20));
        if (isBrute && bruteNLimitEnabled && nHi > 25) nHi = 25;
        if (nLo > nHi) nLo = nHi;
        let vLo = parseBigIntSafe(stressSourceConfigs.array.valMin, -1000n);
        let vHi = parseBigIntSafe(stressSourceConfigs.array.valMax, 1000n);
        if (vLo > vHi) { const t = vLo; vLo = vHi; vHi = t; }

        const shapeCfg = stressSourceConfigs.array.shape || "mixed";
        let shape = shapeCfg;
        if (shapeCfg === "mixed") {
          shape = ["asc", "desc", "equal", "swap_adj", "single", "random"][idx % 6];
        }
        if (shape === "single") {
          return idx % 2 === 0 && nLo === 0 ? "0\n" : `1\n${pickFrom(vLo, vHi, true).toString()}`;
        }
        const n = compareMode === "stability" ? nHi : rng.randInt(Math.max(1, nLo), Math.max(1, nHi));
        const arr = [];
        if (shape === "equal") {
          const v = pickFrom(vLo, vHi, true).toString();
          for (let i = 0; i < n; i += 1) arr.push(v);
        } else {
          for (let i = 0; i < n; i += 1) arr.push(pickFrom(vLo, vHi, false).toString());
          if (shape === "asc" || shape === "swap_adj") {
            arr.sort((x, y) => (BigInt(x) < BigInt(y) ? -1 : BigInt(x) > BigInt(y) ? 1 : 0));
            if (shape === "swap_adj") {
              for (let i = 1; i < arr.length; i += 2) { const t = arr[i]; arr[i] = arr[i - 1]; arr[i - 1] = t; }
            }
          } else if (shape === "desc") {
            arr.sort((x, y) => (BigInt(x) > BigInt(y) ? -1 : BigInt(x) < BigInt(y) ? 1 : 0));
          }
        }
        return `${n}\n${arr.join(" ")}`;
      }

      // multi
      const tLo = Math.max(1, Math.trunc(Number(stressSourceConfigs.multi.tMin) || 1));
      const tHi = Math.max(tLo, Math.trunc(Number(stressSourceConfigs.multi.tMax) || 5));
      const sumN = Math.max(1, Math.trunc(Number(stressSourceConfigs.multi.sumN) || 2000));
      const inner = stressSourceConfigs.multi.inner || "array";
      const t = isBrute && bruteNLimitEnabled ? Math.min(tHi, rng.randInt(tLo, Math.min(tHi, 6))) : rng.randInt(tLo, tHi);
      const lines = [String(t)];
      let rem = isBrute && bruteNLimitEnabled ? Math.min(sumN, 60) : sumN;
      for (let tc = 0; tc < t; tc += 1) {
        const left = t - tc;
        if (inner === "single") {
          lines.push(generateFromBounds("single", 0n, 0n, idx + tc, total, strategy, compareMode, seedNum + tc + 1));
        } else if (inner === "tuple") {
          lines.push(generateFromBounds("tuple", 0n, 0n, idx + tc, total, strategy, compareMode, seedNum + tc + 1));
        } else {
          const cap = Math.max(1, Math.floor(rem / left));
          let vLo = parseBigIntSafe(stressSourceConfigs.array.valMin, -1000n);
          let vHi = parseBigIntSafe(stressSourceConfigs.array.valMax, 1000n);
          if (vLo > vHi) { const tmp = vLo; vLo = vHi; vHi = tmp; }
          const n = Math.min(cap, compareMode === "stability" ? cap : rng.randInt(1, Math.min(cap, 20)));
          const arr = Array.from({ length: n }, () => pickFrom(vLo, vHi, false).toString());
          lines.push(String(n));
          lines.push(arr.join(" "));
          rem = Math.max(0, rem - n);
        }
      }
      return lines.join("\n");
    }

    function resetResultBanner(text) {
      lastFailInput = "";
      if (useStdinBtn) useStdinBtn.disabled = true;
      if (copyInputBtn) copyInputBtn.disabled = true;
      resultEl.innerHTML = `<div class="stress-summary">${esc(text || "Chưa chạy Stress Test.")}</div>`;
    }

    function getCompareMode() {
      const checked = modal.querySelector('input[name="stress-compare-mode"]:checked');
      return checked ? checked.value : "brute";
    }
    function getOptLevel() {
      const cb = $("stress-opt-o0");
      return (!cb || cb.checked) ? "-O0" : "-O2";
    }
    function syncOptBadge() {
      const b = $("stress-compile-badge");
      if (b) b.textContent = `Compile: ${getOptLevel()}`;
    }
    $("stress-opt-o0")?.addEventListener("change", syncOptBadge);
    syncOptBadge();

    function updateWarnings() {
      const mode = getCompareMode();
      const easyWarn = $("stress-easy-warn");
      const nWarn = $("stress-brute-n-warn");
      const nWarnText = $("stress-brute-n-warn-text");
      const fWarn = $("stress-brute-freopen-warn");
      const gtCfg = window.HsgGenTest && typeof window.HsgGenTest.getConfig === "function"
        ? window.HsgGenTest.getConfig() : null;

      if (easyWarn) {
        easyWarn.hidden = !(mode === "stability" && sourceMode === "current" && gtCfg && gtCfg.diff === "easy");
      }
      if (nWarn) {
        const bigN = gtCfg && (Number(gtCfg.arrNMax) > 100 || Number(gtCfg.mtNMax) > 100 || Number(gtCfg.treeNMax) > 100 || Number(gtCfg.grpNMax) > 100);
        const show = mode === "brute" && bruteNLimitEnabled && (sourceMode === "current" && bigN);
        nWarn.hidden = !show;
        if (show && nWarnText) {
          nWarnText.textContent = "Cảnh báo: Gen Test có giới hạn N > 100 — Code trâu dễ TLE. Nên giảm N hoặc bấm Bỏ giới hạn nếu brute đủ nhanh.";
        }
      }
      const capHint = $("ss-arr-cap-hint");
      if (capHint) {
        const nMax = Number($("ss-arr-nmax")?.value ?? 20);
        capHint.textContent = (mode === "brute" && bruteNLimitEnabled && nMax > 25)
          ? "Đang tự trần N ≤ 25 cho Brute (bấm Bỏ trần brute để chạy hết)."
          : "";
      }
      if (fWarn) {
        const code = bruteEl ? bruteEl.value : "";
        const hasBareFreopen = /freopen\s*\(/.test(code) && !/fopen\s*\(/.test(code);
        fWarn.hidden = !(mode === "brute" && hasBareFreopen);
      }
      const bigNWarn = $("stress-big-n-warn");
      if (bigNWarn) {
        const mainCode = ($("code-editor") && $("code-editor").value) || "";
        const maxVal = parseBigIntSafe(sourceMode === "single" ? stressSourceConfigs.single.max : stressSourceConfigs.array.valMax, 0n);
        const heavy = maxVal >= 1000000000n;
        const suspicious = /\bfor\s*\(/.test(mainCode) || /freopen\s*\(/.test(mainCode);
        bigNWarn.hidden = !(mode === "stability" && heavy && suspicious);
      }
    }

    /* ── Bind Controls ──────────────────────────────────────────────────── */
    modal.querySelectorAll("[data-stress-count]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const el = $("stress-num-tests");
        if (el) el.value = btn.getAttribute("data-stress-count") || "20";
      });
    });

    const SOURCE_LABELS = {
      current: { badge: "Dùng chung Gen Test", text: "Theo Gen Test" },
      single: { badge: "Nguồn: 1 số", text: "1 số (Single)" },
      tuple: { badge: "Nguồn: Cặp số", text: "Cặp số (Tuple)" },
      array: { badge: "Nguồn: Mảng", text: "Mảng (Array)" },
      multi: { badge: "Nguồn: Multi-test", text: "Multi-test" }
    };
    const stressConfig = (window.stressConfig = window.stressConfig || { source: "current" });

    function applyStressSource(nextSource) {
      const key = SOURCE_LABELS[nextSource] ? nextSource : "current";
      sourceMode = key;
      stressConfig.source = key;
      modal.querySelectorAll("[data-stress-source]").forEach((b) => {
        const active = b.getAttribute("data-stress-source") === key;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      modal.querySelectorAll("[data-ss-pane]").forEach((pane) => {
        pane.hidden = pane.getAttribute("data-ss-pane") !== key;
      });
      if ($("stress-source-badge")) $("stress-source-badge").textContent = SOURCE_LABELS[key].badge;
      if ($("stress-source-active-label")) $("stress-source-active-label").textContent = `Đang chọn: ${SOURCE_LABELS[key].text}`;
      updateGenTestSummary();
      updateWarnings();
      resetResultBanner("Đã đổi nguồn sinh — nhấn Chạy Stress Test.");
    }

    $("stress-source-group")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stress-source]");
      if (!btn) return;
      e.preventDefault();
      applyStressSource(btn.getAttribute("data-stress-source"));
    });

    $("stress-edge-strategy")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stress-strategy]");
      if (!btn) return;
      edgeStrategy = btn.getAttribute("data-stress-strategy") || "mixed";
      modal.querySelectorAll("[data-stress-strategy]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });

    $("btn-stress-open-gt")?.addEventListener("click", () => {
      if (window.HsgGenTest && typeof window.HsgGenTest.open === "function") {
        window.HsgGenTest.open();
      }
    });

    syncMinMaxBtn?.addEventListener("click", () => {
      const gt = window.HsgGenTest && typeof window.HsgGenTest.getConfig === "function"
        ? window.HsgGenTest.getConfig() : null;
      if (!gt) return;
      if (sourceMode === "single") {
        if ($("ss-single-min")) $("ss-single-min").value = String(gt.singleMin ?? -1000000);
        if ($("ss-single-max")) $("ss-single-max").value = String(gt.singleMax ?? 1000000);
      } else if (sourceMode === "tuple") {
        if ($("ss-tuple-amin")) $("ss-tuple-amin").value = String(gt.tupleMin0 ?? 1);
        if ($("ss-tuple-amax")) $("ss-tuple-amax").value = String(gt.tupleMax0 ?? 1000);
        if ($("ss-tuple-bmin")) $("ss-tuple-bmin").value = String(gt.tupleMin1 ?? 1);
        if ($("ss-tuple-bmax")) $("ss-tuple-bmax").value = String(gt.tupleMax1 ?? 1000);
      } else if (sourceMode === "array") {
        if ($("ss-arr-nmin")) $("ss-arr-nmin").value = String(gt.arrNMin ?? 1);
        if ($("ss-arr-nmax")) $("ss-arr-nmax").value = String(gt.arrNMax ?? 20);
        if ($("ss-arr-vmin")) $("ss-arr-vmin").value = String(gt.arrValMin ?? -1000);
        if ($("ss-arr-vmax")) $("ss-arr-vmax").value = String(gt.arrValMax ?? 1000);
      } else if (sourceMode === "multi") {
        if ($("ss-mt-tmin")) $("ss-mt-tmin").value = String(gt.mtTMin ?? 1);
        if ($("ss-mt-tmax")) $("ss-mt-tmax").value = String(gt.mtTMax ?? 5);
        if ($("ss-mt-sumn")) $("ss-mt-sumn").value = String(gt.mtSumLimit ?? 2000);
      }
      saveActiveSourceConfig();
      updateGenTestSummary();
      updateWarnings();
      if (typeof window.showToast === "function") window.showToast("Đã đồng bộ giới hạn từ Gen Test!", "success");
    });

    $("stress-source-params")?.addEventListener("input", () => {
      saveActiveSourceConfig();
      updateWarnings();
    });

    unlimitBtn?.addEventListener("click", () => {
      bruteNLimitEnabled = false;
      updateWarnings();
    });

    cmpSel?.addEventListener("change", () => {
      if (epsEl) epsEl.hidden = cmpSel.value !== "eps";
    });

    bruteEl?.addEventListener("input", updateWarnings);

    function syncCompareModeUi() {
      const m = getCompareMode();
      if ($("stress-brute-wrap")) $("stress-brute-wrap").hidden = m !== "brute";
      if ($("stress-stability-wrap")) $("stress-stability-wrap").hidden = m !== "stability";
      updateWarnings();
      resetResultBanner("Đã đổi chế độ — nhấn Chạy Stress Test.");
    }
    modal.querySelectorAll('input[name="stress-compare-mode"]').forEach((r) => {
      r.addEventListener("change", syncCompareModeUi);
    });
    applyStressSource(stressConfig.source || "current");
    syncCompareModeUi();
    resetResultBanner("Chưa chạy Stress Test.");

    copyMainBtn?.addEventListener("click", () => {
      const mainCode = ($("code-editor") && $("code-editor").value) || "";
      if (!bruteEl) return;
      bruteEl.value = `// Bản nháp từ main.cpp — hãy sửa solve() thành code trâu để đối chiếu\n${mainCode}`;
      bruteEl.focus();
      updateWarnings();
    });

    useStdinBtn?.addEventListener("click", () => {
      if (!lastFailInput) return;
      const stdinEl = $("stdin-input");
      if (stdinEl) {
        stdinEl.value = lastFailInput;
        stdinEl.dispatchEvent(new Event("input", { bubbles: true }));
        if (window.HsgModal) window.HsgModal.close("modal-stress-test");
        stdinEl.focus();
      }
    });

    copyInputBtn?.addEventListener("click", async () => {
      if (!lastFailInput) return;
      try {
        await navigator.clipboard.writeText(lastFailInput);
        if (typeof window.showToast === "function") window.showToast("Đã copy Input lỗi!", "success");
      } catch (_) {}
    });

    stopBtn.addEventListener("click", () => {
      stopped = true;
      stopBtn.disabled = true;
    });

    /* ── Compare Outputs ────────────────────────────────────────────────── */
    function outputsMatch(outA, outB, mode, epsStr) {
      if (mode === "exact") return String(outA) === String(outB);
      const tA = String(outA || "").trim().split(/\s+/).filter(Boolean);
      const tB = String(outB || "").trim().split(/\s+/).filter(Boolean);
      if (mode === "trim") return tA.join(" ") === tB.join(" ");
      // eps float compare
      if (tA.length !== tB.length) return false;
      const eps = Math.max(0, Number(epsStr) || 1e-6);
      for (let i = 0; i < tA.length; i += 1) {
        if (tA[i] === tB[i]) continue;
        const x = Number(tA[i]);
        const y = Number(tB[i]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        const diff = Math.abs(x - y);
        const tol = eps * Math.max(1, Math.abs(x), Math.abs(y));
        if (diff > tol) return false;
      }
      return true;
    }

    async function runCppSnippet(code, stdin, timeLimitMs) {
      const stdSel = $("sandbox-cpp-standard");
      const cppStd = stdSel ? stdSel.value : "c++17";
      const tl = Math.max(200, Math.min(15000, Number(timeLimitMs) || 1000));
      try {
        const res = await fetch("http://127.0.0.1:3000/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, input: stdin, stdin, standard: cppStd, std: cppStd, timeLimit: tl, timeLimitMs: tl, optLevel: getOptLevel() })
        });
        if (res.ok) {
          const d = await res.json();
          const timedOut = Boolean(d.timedOut || d.verdict === "TLE" || d.status === "TLE");
          const exitCode = typeof d.exitCode === "number" ? d.exitCode : ((d.verdict === "AC" || d.verdict === "OK") ? 0 : null);
          const ok = Boolean(d.ok ?? (d.compileSuccess !== false && exitCode === 0 && !timedOut && (d.verdict === "AC" || d.verdict === "OK" || d.status === "OK")));
          return {
            ok,
            status: d.status || d.verdict || (ok ? "OK" : "RE"),
            exitCode,
            timedOut,
            runMs: Number(d.runMs ?? d.executionTimeMs ?? 0),
            compileMs: Number(d.compileMs ?? d.compileTimeMs ?? 0),
            stdout: ok && exitCode === 0 && !timedOut ? String(d.stdout || "") : "",
            stderr: String(d.stderr || "")
          };
        }
      } catch (_) {}

      const t0 = performance.now();
      const wRes = await fetch("https://wandbox.org/api/compile.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ compiler: "gcc-head", code, stdin, options: `warning,gnu++${cppStd.replace("c++", "")}` })
      });
      if (!wRes.ok) throw new Error("Không thể kết nối Local Runner hoặc Wandbox.");
      const w = await wRes.json();
      const exitCode = w.status !== undefined ? Number(w.status) : null;
      const timedOut = Boolean(/time limit|timeout/i.test(String(w.signal || "") + String(w.program_error || "")));
      const ce = Boolean(w.compiler_error && String(w.compiler_error).trim());
      const ok = !ce && exitCode === 0 && !timedOut;
      return {
        ok,
        status: ce ? "CE" : (timedOut ? "TLE" : (exitCode === 0 ? "OK" : "RE")),
        exitCode,
        timedOut,
        runMs: Math.round(performance.now() - t0),
        compileMs: 0,
        stdout: ok ? String(w.program_output || "") : "",
        stderr: String(w.compiler_error || w.program_error || "")
      };
    }

    function formatErrMeta(r) {
      return `status=${r.status} · exitCode=${r.exitCode ?? "null"} · runMs=${r.runMs}ms${r.stderr ? `\n${r.stderr}` : ""}`;
    }

    function renderFailTable(title, seedVal, inputTxt, mainText, refText, refLabel) {
      return `
        <div class="stress-summary stress-summary--fail">
          <strong>${esc(title)}</strong> · Seed lỗi: <code>${esc(seedVal)}</code>
        </div>
        <table class="stress-result-table">
          <thead><tr><th>Input</th><th>Code chính</th><th>${esc(refLabel)}</th></tr></thead>
          <tbody><tr>
            <td><pre>${esc(inputTxt)}</pre></td>
            <td><pre>${esc(mainText || "(trống)")}</pre></td>
            <td><pre>${esc(refText || "(trống)")}</pre></td>
          </tr></tbody>
        </table>
      `;
    }

    runBtn.addEventListener("click", async () => {
      const mainCode = ($("code-editor") && $("code-editor").value) || "";
      const bruteCode = bruteEl ? bruteEl.value : "";
      const compareMode = getCompareMode();
      const cmpMode = cmpSel ? cmpSel.value : "trim";
      const epsStr = epsEl ? epsEl.value : "1e-6";
      const total = Math.max(1, Math.min(500, Number(($("stress-num-tests") && $("stress-num-tests").value) || 20)));
      const mainLimitMs = Math.max(200, Math.min(15000, Number(($("stress-tl-main") && $("stress-tl-main").value) || 1000)));
      const bruteLimitMs = Math.max(200, Math.min(15000, Number(($("stress-tl-brute") && $("stress-tl-brute").value) || 5000)));
      const stabLimitMs = Math.max(200, Math.min(15000, Number(($("stress-tl-stability") && $("stress-tl-stability").value) || 1000)));

      saveActiveSourceConfig();
      let lo = 1n;
      let hi = 1000000n;
      if (lo > hi) { const tmp = lo; lo = hi; hi = tmp; }

      const advDetails = $("stress-advanced-js");
      const genExpr = (advDetails && advDetails.open && $("stress-gen-input")) ? $("stress-gen-input").value.trim() : "";

      if (!mainCode.trim()) {
        resultEl.innerHTML = `<div class="stress-summary stress-summary--fail">Vui lòng nhập Code chính trong Editor.</div>`;
        return;
      }
      if (compareMode === "brute" && !bruteCode.trim()) {
        resultEl.innerHTML = `<div class="stress-summary stress-summary--fail">Chưa có Code trâu. Hãy dán Code trâu hoặc bấm <b>Copy từ main.cpp</b> để sửa nhanh.</div>`;
        return;
      }

      let customGenFn = null;
      if (genExpr) {
        try {
          customGenFn = new Function(genExpr.includes("return") ? genExpr : `return (${genExpr});`);
        } catch (err) {
          resultEl.innerHTML = `<div class="stress-summary stress-summary--fail">Lỗi cú pháp JS trong Nâng cao: ${esc(err.message)}</div>`;
          return;
        }
      }

      stopped = false;
      lastFailInput = "";
      if (useStdinBtn) useStdinBtn.disabled = true;
      if (copyInputBtn) copyInputBtn.disabled = true;
      runBtn.disabled = true;
      stopBtn.disabled = false;
      let maxRunMs = 0;
      let slowestSeed = "";
      let slowestInput = "";
      const baseSeed = Date.now() & 0x7fffffff;

      resultEl.innerHTML = `<div class="stress-summary">Đang chạy Stress Test (0/${total})...</div>`;

      try {
        for (let i = 1; i <= total; i += 1) {
          if (stopped) {
            resultEl.innerHTML = `<div class="stress-summary">Đã dừng tại test ${i - 1}/${total}.</div>`;
            break;
          }
          let testInput = "";
          let seedUsed = String(baseSeed + i);
          if (customGenFn) {
            testInput = String(customGenFn() || "");
          } else if (sourceMode === "current" && window.HsgGenTest && typeof window.HsgGenTest.generateWithSeed === "function") {
            const genRes = window.HsgGenTest.generateWithSeed(null, seedUsed);
            testInput = genRes.text;
            seedUsed = String(genRes.seedUsed);
          } else {
            testInput = generateFromBounds(sourceMode, lo, hi, i, total, edgeStrategy, compareMode, baseSeed + i);
          }

          if (compareMode === "stability") {
            const mainRes = await runCppSnippet(mainCode, testInput, stabLimitMs);
            if (mainRes.runMs >= maxRunMs) {
              maxRunMs = mainRes.runMs;
              slowestSeed = seedUsed;
              slowestInput = testInput;
            }
            const isTle = mainRes.timedOut || mainRes.runMs > stabLimitMs;
            const isEmpty = mainRes.ok && !mainRes.stdout.trim();
            if (!mainRes.ok || isTle || isEmpty) {
              lastFailInput = testInput;
              window.__lastStressFailSeed = seedUsed;
              window.__lastStressFailInput = testInput;
              if (useStdinBtn) useStdinBtn.disabled = false;
              if (copyInputBtn) copyInputBtn.disabled = false;
              const reason = isTle ? `TLE (runMs=${mainRes.runMs}ms > ${stabLimitMs}ms)` : (isEmpty ? "Output rỗng (Empty)" : `${mainRes.status} (exitCode=${mainRes.exitCode ?? "null"})`);
              resultEl.innerHTML = renderFailTable(
                `FAIL tại test #${i}/${total} — ${reason}`,
                seedUsed,
                testInput,
                mainRes.ok && !isTle ? (mainRes.stdout || "(trống)") : formatErrMeta(mainRes),
                `Yêu cầu: OK, exitCode=0, runMs ≤ ${stabLimitMs}ms, stdout không rỗng`,
                "Tiêu chuẩn"
              );
              return;
            }
            resultEl.innerHTML = `<div class="stress-summary stress-summary--pass">Pass ${i}/${total} · maxRunMs=${maxRunMs}ms / ${stabLimitMs}ms · Compile: ${getOptLevel()}...</div>`;
          } else {
            const [mainRes, bruteRes] = await Promise.all([
              runCppSnippet(mainCode, testInput, mainLimitMs),
              runCppSnippet(bruteCode, testInput, bruteLimitMs)
            ]);

            if (!mainRes.ok || mainRes.timedOut || mainRes.runMs > mainLimitMs) {
              lastFailInput = testInput;
              window.__lastStressFailSeed = seedUsed;
              window.__lastStressFailInput = testInput;
              if (useStdinBtn) useStdinBtn.disabled = false;
              if (copyInputBtn) copyInputBtn.disabled = false;
              const label = mainRes.timedOut || mainRes.runMs > mainLimitMs ? "MAIN_TLE" : `MAIN_${mainRes.status}`;
              resultEl.innerHTML = renderFailTable(
                `FAIL tại test #${i}/${total} (${label})`,
                seedUsed,
                testInput,
                formatErrMeta(mainRes),
                bruteRes.ok ? bruteRes.stdout : formatErrMeta(bruteRes),
                "Code trâu"
              );
              return;
            }

            if (!bruteRes.ok || bruteRes.timedOut) {
              lastFailInput = testInput;
              window.__lastStressFailSeed = seedUsed;
              window.__lastStressFailInput = testInput;
              if (useStdinBtn) useStdinBtn.disabled = false;
              if (copyInputBtn) copyInputBtn.disabled = false;
              const label = bruteRes.timedOut ? "BRUTE_TLE (không phải WA)" : `BRUTE_${bruteRes.status}`;
              resultEl.innerHTML = renderFailTable(
                `DỪNG tại test #${i}/${total} (${label})`,
                seedUsed,
                testInput,
                `${mainRes.stdout || "(trống)"}\n(runMs=${mainRes.runMs}ms)`,
                formatErrMeta(bruteRes),
                "Code trâu"
              );
              return;
            }

            if (!outputsMatch(mainRes.stdout, bruteRes.stdout, cmpMode, epsStr)) {
              lastFailInput = testInput;
              window.__lastStressFailSeed = seedUsed;
              window.__lastStressFailInput = testInput;
              if (useStdinBtn) useStdinBtn.disabled = false;
              if (copyInputBtn) copyInputBtn.disabled = false;
              resultEl.innerHTML = renderFailTable(
                `WA tại test #${i}/${total} (Khác Code trâu · ${cmpMode})`,
                seedUsed,
                testInput,
                mainRes.stdout,
                bruteRes.stdout,
                "Code trâu"
              );
              return;
            }
            resultEl.innerHTML = `<div class="stress-summary stress-summary--pass">Pass ${i}/${total} test (main=${mainRes.runMs}ms · brute=${bruteRes.runMs}ms)...</div>`;
          }
        }
        if (!stopped) {
          if (compareMode === "stability") {
            lastFailInput = slowestInput;
            window.__lastStressFailSeed = slowestSeed;
            if (useStdinBtn && slowestInput) useStdinBtn.disabled = false;
            if (copyInputBtn && slowestInput) copyInputBtn.disabled = false;
            resultEl.innerHTML = `<div class="stress-summary stress-summary--pass">Pass ${total}/${total} (chỉ kiểm tra chạy ổn — chưa đối chiếu đáp án) · maxRunMs=${maxRunMs}ms / ${stabLimitMs}ms · Compile: ${getOptLevel()} · Seed chậm nhất: <code>${esc(slowestSeed)}</code></div>` +
              (slowestInput ? `<pre class="stress-slow-input">${esc(slowestInput.slice(0, 600))}${slowestInput.length > 600 ? "\n...(đã rút gọn hiển thị)" : ""}</pre>` : "");
          } else {
            resultEl.innerHTML = `<div class="stress-summary stress-summary--pass">Pass ${total}/${total} test — khớp hoàn toàn với Code trâu!</div>`;
          }
        }
      } catch (err) {
        resultEl.innerHTML = `<div class="stress-summary stress-summary--fail">Lỗi khi chạy Stress Test: ${esc(err.message)}</div>`;
      } finally {
        runBtn.disabled = false;
        stopBtn.disabled = true;
      }
    });

    $("btn-stress-run-special")?.addEventListener("click", () => {
      edgeStrategy = "edge";
      modal.querySelectorAll("[data-stress-strategy]").forEach((b) => {
        const active = b.getAttribute("data-stress-strategy") === "edge";
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      if ($("stress-num-tests")) $("stress-num-tests").value = "16";
      runBtn.click();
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
      { label: "Mở Gen Test / Sinh test biên VIP Pro", hint: "Sandbox", run: () => { switchTab("sandbox"); const b = $("btn-open-gentest"); if (b) b.click(); } },
      { label: "Mở Stress Test / Brute-force Runner", hint: "Sandbox", run: () => { switchTab("sandbox"); if (window.HsgModal) window.HsgModal.open("modal-stress-test"); } },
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
