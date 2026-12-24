/* ==========================================================================
   vip-suite.js — VIP HSG Contest Prep & Automation Suite (All 3 Tabs)
   Zero paid services · LocalStorage-backed · Preserves Local Runner + Wandbox
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function switchToSandbox(promptText) {
    const ps = $("ps-statement");
    if (ps && promptText) ps.value = promptText;
    const nav = document.querySelector('[data-nav="sandbox"], [data-view="sandbox"], #nav-sandbox');
    if (nav) nav.click();
    else {
      ["overview", "sandbox", "tracker"].forEach((v) => {
        const el = $(`view-${v}`);
        if (el) el.hidden = v !== "sandbox";
      });
    }
  }

  /* Helper: Extract real cached CF submissions (zero fake data) */
  function getSyncedCfSubmissions() {
    const list = [];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith("hsg_cf_cache_")) {
          const parsed = readJson(k, null);
          if (parsed && parsed.payload && Array.isArray(parsed.payload.submissions)) {
            return parsed.payload.submissions;
          }
        }
      }
    } catch (_) {}
    return list;
  }

  function isAc(verdict) {
    const v = String(verdict || "").toUpperCase();
    return v === "OK" || v === "AC" || v.includes("ACCEPT");
  }

  /* ========================================================================
     TAB 1: OVERVIEW — COMMAND CENTER
     ======================================================================== */
  function renderOverviewVip() {
    const subs = getSyncedCfSubmissions();
    const coreTags = ["dp", "graphs", "math", "greedy"];
    const tagStats = {};
    coreTags.forEach((t) => { tagStats[t] = { ac: 0, total: 0 }; });

    const acSet = new Set();
    const stuckSet = new Set();
    subs.forEach((s) => {
      const pid = s.problemKey || `${s.contestId || ""}${s.index || ""}`;
      if (isAc(s.verdict)) {
        acSet.add(pid);
        stuckSet.delete(pid);
      } else if (pid && !acSet.has(pid)) {
        stuckSet.add(pid);
      }
      const tags = Array.isArray(s.tags) ? s.tags : [];
      coreTags.forEach((ct) => {
        if (tags.includes(ct)) {
          tagStats[ct].total += 1;
          if (isAc(s.verdict)) tagStats[ct].ac += 1;
        }
      });
    });

    // 1. Readiness Score
    const readinessEl = $("vip-readiness-card");
    if (readinessEl) {
      const acRate = subs.length ? Math.round((acSet.size / Math.max(1, acSet.size + stuckSet.size)) * 100) : 0;
      let tagSum = 0;
      coreTags.forEach((ct) => {
        const st = tagStats[ct];
        tagSum += st.total ? (st.ac / st.total) * 100 : 0;
      });
      const tagAvg = tagSum / coreTags.length;
      const stuckPenalty = Math.min(20, stuckSet.size * 2);
      const score = subs.length ? Math.max(0, Math.min(100, Math.round(tagAvg * 0.55 + acRate * 0.45 - stuckPenalty))) : 0;
      const tier = score >= 80 ? 3 : score >= 62 ? 2 : score >= 42 ? 1 : 0;
      const tiers = ["Khuyến khích", "Giải Ba", "Giải Nhì", "Giải Nhất"];

      readinessEl.innerHTML = subs.length
        ? `<div class="vip-readiness-score">
             <span class="vip-score-big">${score}</span>
             <span class="field-hint">/ 100 · AC ${acSet.size} bài · ${stuckSet.size} bài stuck</span>
           </div>
           <div class="vip-prog" style="height:8px;"><div class="vip-prog-fill" style="width:${score}%"></div></div>
           <div class="vip-tier-bar">
             ${tiers.map((t, i) => `<div class="vip-tier-seg ${i === tier ? "is-active" : ""}">${t}</div>`).join("")}
           </div>
           <p class="field-hint" style="margin-top:6px;">Tính từ 4 tag trọng tâm (DP, Graph, Math, Greedy), tỷ lệ AC và số bài stuck.</p>`
        : `<p class="field-hint">Đồng bộ Codeforces để tính Readiness Score thực tế và dự đoán ngưỡng giải HSG.</p>`;
    }

    // 2. Smart Study Plan (7 days)
    const planEl = $("vip-study-plan");
    if (planEl) {
      const ranked = coreTags.slice().sort((a, b) => {
        const ra = tagStats[a].total ? tagStats[a].ac / tagStats[a].total : 0;
        const rb = tagStats[b].total ? tagStats[b].ac / tagStats[b].total : 0;
        return ra - rb;
      });
      const days = [
        { day: "Ngày 1", task: `1 bài ${ranked[0].toUpperCase()} + 15p review lỗi WA` },
        { day: "Ngày 2", task: `1 bài ${ranked[1].toUpperCase()} + kiểm tra overflow` },
        { day: "Ngày 3", task: `2 bài ${ranked[0].toUpperCase()} + 1 bài Math cơ bản` },
        { day: "Ngày 4", task: `1 bài ${ranked[2].toUpperCase()} + Stress Test 20 bộ` },
        { day: "Ngày 5", task: `Upsolve bài stuck cũ (Leitner Queue)` },
        { day: "Ngày 6", task: `Thi thử 90 phút (2 bài ${ranked[0].toUpperCase()}/${ranked[1].toUpperCase()})` },
        { day: "Ngày 7", task: `Ôn tổng hợp ${ranked[3].toUpperCase()} + template freopen` }
      ];
      planEl.innerHTML = days.map((d) => `
        <div class="vip-day-card">
          <div class="vip-day-title">${esc(d.day)}</div>
          <div class="vip-day-task">${esc(d.task)}</div>
          <button type="button" class="btn btn--secondary btn--xs" data-plan-task="${esc(d.day + ": " + d.task)}">Mở Sandbox</button>
        </div>
      `).join("");
      planEl.querySelectorAll("[data-plan-task]").forEach((btn) => {
        btn.addEventListener("click", () => switchToSandbox(`Kế hoạch ôn luyện — ${btn.getAttribute("data-plan-task")}`));
      });
    }

    // 3. Conflict & Anomaly Guard
    const anomalyEl = $("vip-anomaly-guard");
    if (anomalyEl) {
      const issues = [];
      if (subs.length > 0 && acSet.size > 0) {
        const ratedAc = subs.filter((s) => isAc(s.verdict) && typeof s.rating === "number").length;
        if (ratedAc === 0) {
          issues.push("Có bài AC nhưng 0 bài mang thông tin rating CF (có thể cache cũ).");
        }
      }
      const hasCorruptCache = (() => {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith("hsg_cf_cache_")) {
            try { JSON.parse(localStorage.getItem(k)); } catch (_) { return true; }
          }
        }
        return false;
      })();
      if (hasCorruptCache) issues.push("Phát hiện cache localStorage lỗi JSON — bấm Làm mới cache.");
      const ovTotal = ($("cf-unrated-count") && Number($("cf-unrated-count").textContent)) || 0;
      if (ovTotal > subs.length && subs.length > 0) {
        issues.push(`Số bài Unrated (${ovTotal}) lớn hơn tổng submission trong cache (${subs.length}).`);
      }

      anomalyEl.innerHTML = issues.length
        ? issues.map((msg) => `<div class="vip-anomaly-warn">⚠ ${esc(msg)}</div>`).join("")
        : `<div class="vip-anomaly-ok">✓ Không phát hiện xung đột dữ liệu giữa cache localStorage và thống kê.</div>`;
    }

    renderSessionLog();
  }

  function logSessionEvent(type, detail) {
    const logs = readJson("hsg_vip_sessions", []);
    logs.unshift({ time: new Date().toLocaleTimeString("vi-VN"), type, detail });
    writeJson("hsg_vip_sessions", logs.slice(0, 25));
    renderSessionLog();
  }

  function renderSessionLog() {
    const el = $("vip-session-log");
    if (!el) return;
    const logs = readJson("hsg_vip_sessions", []);
    if (!logs.length) {
      el.innerHTML = `<p class="field-hint">Chưa có sự kiện nào. Khi bấm Focus Timer, Run hoặc AI Grader, hệ thống sẽ tự ghi nhật ký tại đây.</p>`;
      return;
    }
    el.innerHTML = logs.slice(0, 8).map((l) => `
      <div class="vip-session-row">
        <span><strong class="mono" style="color:#22D3EE;">${esc(l.time)}</strong> · ${esc(l.type)}</span>
        <span class="field-hint">${esc(l.detail)}</span>
      </div>
    `).join("");
  }

  function initOverviewVip() {
    renderOverviewVip();
    const fixBtn = $("vip-btn-fix-cache");
    if (fixBtn) {
      fixBtn.addEventListener("click", () => {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith("hsg_cf_cache_") || k.startsWith("hsg_vnoj_cache_")) localStorage.removeItem(k);
        });
        renderOverviewVip();
        if (typeof window.showToast === "function") window.showToast("Đã làm mới cache CF/VNOJ!", "info");
      });
    }
    const clearBtn = $("vip-btn-clear-sessions");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        localStorage.removeItem("hsg_vip_sessions");
        renderSessionLog();
      });
    }
    // Auto-log key practice actions
    const hooks = [
      ["focus-timer-toggle", "Focus Timer", "Bắt đầu / tạm dừng phiên"],
      ["btn-run", "Run C++", "Chạy mã nguồn Sandbox"],
      ["btn-analyze", "AI Grader", "Mở chấm bài AI"]
    ];
    hooks.forEach(([id, type, detail]) => {
      const b = $(id);
      if (b) b.addEventListener("click", () => logSessionEvent(type, detail));
    });
  }

  /* ========================================================================
     TAB 2: SANDBOX — GUARDS, ERROR DECODER, DIFF, RESOURCE BAR, STRESS SCHEMA
     ======================================================================== */
  function initSandboxVip() {
    const editor = $("code-editor");
    const out = $("stdout-output");
    const guardBar = $("vip-freopen-guard");
    const guardText = $("vip-freopen-guard-text");
    const cleanBtn = $("vip-btn-clean-oj");
    const endlWarn = $("vip-endl-warning");
    const errDecoder = $("vip-error-decoder");

    function inspectCode() {
      if (!editor) return;
      const code = editor.value || "";
      // freopen Guard
      const hasFreopen = /freopen\s*\(/.test(code);
      const hasFopen = /fopen\s*\(/.test(code);
      if (guardBar && guardText) {
        if (hasFreopen && !hasFopen) {
          guardBar.hidden = false;
          guardText.textContent = "⚠ Đang dùng freopen() chưa bọc if (fopen(...)) — có thể lỗi khi nộp Online Judge!";
        } else if (hasFreopen) {
          guardBar.hidden = false;
          guardText.textContent = "ℹ Phát hiện freopen() (đã bọc fopen). Nhấn nút bên cạnh để copy bản sạch cho CF/OJ.";
        } else {
          guardBar.hidden = true;
        }
      }
      // endl inside loop warning
      if (endlWarn) {
        const hasLoopEndl = /(for|while)\s*\([^)]*\)[^{;]*\{[^}]*\bendl\b/s.test(code);
        endlWarn.hidden = !hasLoopEndl;
      }
    }

    if (cleanBtn && editor) {
      cleanBtn.addEventListener("click", async () => {
        let clean = (editor.value || "")
          .replace(/\s*if\s*\(\s*fopen\s*\([^)]*\)\s*\)\s*\{[^}]*freopen[^}]*\}\s*/g, "\n")
          .replace(/^\s*freopen\s*\([^;]+;\s*$/gm, "");
        try {
          await navigator.clipboard.writeText(clean);
          if (typeof window.showToast === "function") window.showToast("Đã sao chép code sạch (không freopen) cho CF/OJ!", "success");
        } catch (_) {
          editor.value = clean;
          editor.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
    }

    if (editor) {
      let t = 0;
      editor.addEventListener("input", () => {
        clearTimeout(t);
        t = setTimeout(inspectCode, 220);
      });
      inspectCode();
    }

    // Compiler Error Decoder + Gutter Jump + Resource Budget Bar
    function explainGppError(msg) {
      const m = msg.toLowerCase();
      if (m.includes("was not declared")) return "Biến/hàm chưa khai báo hoặc thiếu header (#include).";
      if (m.includes("expected ';'")) return "Thiếu dấu chấm phẩy ';' ở dòng trên hoặc cuối lệnh.";
      if (m.includes("non-void function") || m.includes("control reaches end")) return "Hàm có kiểu trả về nhưng thiếu lệnh return ở mọi nhánh.";
      if (m.includes("no matching function")) return "Sai chữ ký hàm / kiểu tham số không khớp.";
      if (m.includes("overflow") || m.includes("narrowing")) return "Nguy cơ tràn kiểu số — kiểm tra dùng long long.";
      return "Kiểm tra cú pháp C++17 tại dòng được báo lỗi.";
    }

    function jumpToLine(lineNo) {
      if (!editor) return;
      const lines = (editor.value || "").split("\n");
      let pos = 0;
      for (let i = 0; i < Math.min(lineNo - 1, lines.length); i += 1) pos += lines[i].length + 1;
      editor.focus();
      editor.setSelectionRange(pos, pos + (lines[lineNo - 1] || "").length);
    }

    function inspectOutput() {
      if (!out) return;
      const text = out.textContent || "";
      // Resource Budget Bar
      const tMatch = text.match(/(\d+(?:\.\d+)?)\s*ms/i);
      const mMatch = text.match(/(\d+(?:\.\d+)?)\s*(KB|MB)/i);
      const tMs = tMatch ? Number(tMatch[1]) : 0;
      const tPct = Math.min(100, Math.round((tMs / 1000) * 100));
      let mMb = 0;
      if (mMatch) mMb = mMatch[2].toUpperCase() === "KB" ? Number(mMatch[1]) / 1024 : Number(mMatch[1]);
      const mPct = Math.min(100, Math.round((mMb / 256) * 100));
      if ($("vip-res-time-fill")) $("vip-res-time-fill").style.width = `${tPct}%`;
      if ($("vip-res-time-label")) $("vip-res-time-label").textContent = `${tPct}%`;
      if ($("vip-res-mem-fill")) $("vip-res-mem-fill").style.width = `${mPct}%`;
      if ($("vip-res-mem-label")) $("vip-res-mem-label").textContent = `${mPct}%`;

      // Error Decoder
      if (errDecoder) {
        const matches = Array.from(text.matchAll(/:(\d+):(\d+):\s*(?:fatal\s+)?error:\s*(.+)/gi)).slice(0, 5);
        if (!matches.length) {
          errDecoder.hidden = true;
          return;
        }
        errDecoder.hidden = false;
        errDecoder.innerHTML = matches.map((m) => `
          <div class="vip-err-line" data-jump-line="${m[1]}">
            <span class="mono" style="font-weight:700;">Dòng ${m[1]}:</span>
            <span>${esc(explainGppError(m[3]))} <span class="field-hint">(${esc(m[3].slice(0, 60))})</span></span>
          </div>
        `).join("");
        errDecoder.querySelectorAll("[data-jump-line]").forEach((el) => {
          el.addEventListener("click", () => jumpToLine(Number(el.getAttribute("data-jump-line"))));
        });
      }
    }

    if (out) {
      new MutationObserver(inspectOutput).observe(out, { childList: true, characterData: true, subtree: true });
      inspectOutput();
    }

    // Multi-Test & Diff Inspector
    const copyInpBtn = $("vip-btn-copy-inp");
    const runBatchBtn = $("vip-btn-run-batch");
    const expectedEl = $("vip-expected-output");
    const diffView = $("vip-diff-view");
    const ignoreWs = $("vip-ignore-ws");

    if (copyInpBtn) {
      copyInpBtn.addEventListener("click", async () => {
        const txt = ($("stdin-input") && $("stdin-input").value) || "";
        try {
          await navigator.clipboard.writeText(txt);
          if (typeof window.showToast === "function") window.showToast("Đã copy stdin theo định dạng .INP!", "success");
        } catch (_) {}
      });
    }

    function computeDiff() {
      if (!expectedEl || !diffView || !out) return;
      const norm = (s) => (ignoreWs && ignoreWs.checked ? s.replace(/[ \t]+$/gm, "").trim() : s);
      const expLines = norm(expectedEl.value || "").split("\n");
      const actLines = norm((out.textContent || "").replace(/^Chưa có kết quả thực thi\.$/, "")).split("\n");
      if (!expectedEl.value.trim()) {
        diffView.textContent = "Dán Expected Output để so sánh từng dòng.";
        return;
      }
      const maxLen = Math.max(expLines.length, actLines.length);
      let diffs = 0;
      const html = [];
      for (let i = 0; i < Math.min(maxLen, 30); i += 1) {
        const a = actLines[i] ?? "";
        const e = expLines[i] ?? "";
        if (a === e) html.push(`<div class="vip-diff-ok">=${i + 1}: ${esc(a)}</div>`);
        else {
          diffs += 1;
          html.push(`<div class="vip-diff-miss">✗${i + 1}: got "${esc(a)}" | exp "${esc(e)}"</div>`);
        }
      }
      diffView.innerHTML = diffs === 0
        ? `<div class="vip-diff-ok">✅ AC — Khớp toàn bộ ${maxLen} dòng!</div>`
        : html.join("");
    }

    if (runBatchBtn) {
      runBatchBtn.addEventListener("click", () => {
        const r = $("btn-run");
        if (r) r.click();
        setTimeout(computeDiff, 900);
      });
    }
    if (expectedEl) expectedEl.addEventListener("input", computeDiff);
    if (ignoreWs) ignoreWs.addEventListener("change", computeDiff);

    // Stress Test Studio Schema Selector + Save Counterexample
    const schemaSel = $("vip-stress-schema");
    const genInput = $("stress-gen-input");
    const saveCounterBtn = $("vip-btn-save-counterex");
    const stressRes = $("stress-result");
    const SCHEMAS = {
      array: "const n = 1 + Math.floor(Math.random()*15);\nconst a = Array.from({length:n}, () => Math.floor(Math.random()*201) - 100);\nreturn n + '\\n' + a.join(' ');",
      nonneg: "const n = 1 + Math.floor(Math.random()*15);\nconst a = Array.from({length:n}, () => Math.floor(Math.random()*100));\nreturn n + '\\n' + a.join(' ');",
      tree: "const n = 2 + Math.floor(Math.random()*10);\nconst edges = [];\nfor (let i=2;i<=n;i++) edges.push((1+Math.floor(Math.random()*(i-1))) + ' ' + i);\nreturn n + '\\n' + edges.join('\\n');",
      graph: "const n = 3 + Math.floor(Math.random()*7), m = n + Math.floor(Math.random()*n);\nconst e = [];\nfor (let i=0;i<m;i++){ const u=1+Math.floor(Math.random()*n), v=1+Math.floor(Math.random()*n); if(u!==v) e.push(u+' '+v); }\nreturn n + ' ' + e.length + '\\n' + e.join('\\n');"
    };
    if (schemaSel && genInput) {
      schemaSel.addEventListener("change", () => {
        if (SCHEMAS[schemaSel.value]) genInput.value = SCHEMAS[schemaSel.value];
      });
    }
    if (stressRes && saveCounterBtn) {
      new MutationObserver(() => {
        const txt = stressRes.textContent || "";
        saveCounterBtn.disabled = !txt.includes("--- INPUT ---");
      }).observe(stressRes, { childList: true, characterData: true, subtree: true });
      saveCounterBtn.addEventListener("click", () => {
        const txt = stressRes.textContent || "";
        const m = txt.match(/--- INPUT ---\n([\s\S]*?)\n--- CODE CHÍNH ---/);
        if (m && $("stdin-input")) {
          $("stdin-input").value = m[1].trim();
          if (typeof window.showToast === "function") window.showToast("Đã lưu counterexample vào ô Input (stdin)!", "success");
        }
      });
    }
  }

  /* ========================================================================
     TAB 3: CP TRACKER — RADAR UPSOLVE
     ======================================================================== */
  function initTrackerVip() {
    const TAXONOMIES = ["Overflow", "Off-by-one", "TLE", "Edge Case", "Wrong Alg"];
    const chipsEl = $("vip-taxonomy-chips");
    const taxListEl = $("vip-taxonomy-list");
    const srEl = $("vip-sr-queue");
    const masteryEl = $("vip-tag-mastery");
    let activeTax = "";

    function renderTaxonomy() {
      if (!chipsEl || !taxListEl) return;
      const store = readJson("hsg_vip_failure_tags", {});
      chipsEl.innerHTML = [`<button type="button" class="vip-chip ${activeTax === "" ? "is-active" : ""}" data-tax="">Tất cả</button>`]
        .concat(TAXONOMIES.map((t) => `<button type="button" class="vip-chip ${activeTax === t ? "is-active" : ""}" data-tax="${t}">${t}</button>`))
        .join("");
      chipsEl.querySelectorAll("[data-tax]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeTax = btn.getAttribute("data-tax");
          renderTaxonomy();
        });
      });

      const subs = getSyncedCfSubmissions().filter((s) => !isAc(s.verdict));
      const seen = new Set();
      const stuck = [];
      subs.forEach((s) => {
        const pid = s.problemKey || `${s.contestId || ""}${s.index || ""}`;
        if (pid && !seen.has(pid)) {
          seen.add(pid);
          stuck.push({ pid, name: s.problemName || pid, tag: store[pid] || "" });
        }
      });
      const shown = stuck.filter((p) => !activeTax || p.tag === activeTax).slice(0, 6);
      if (!shown.length) {
        taxListEl.innerHTML = `<p class="field-hint">${stuck.length ? "Không có bài nào gắn nhãn này." : "Đồng bộ Codeforces để gắn nhãn phân loại lỗi."}</p>`;
        return;
      }
      taxListEl.innerHTML = shown.map((p) => `
        <div class="vip-sr-row">
          <span class="mono" style="color:#22D3EE;">${esc(p.pid)}</span>
          <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.name)}</span>
          <select class="select select--xs" data-tax-pid="${esc(p.pid)}" style="width:112px;">
            <option value="">-- Lỗi --</option>
            ${TAXONOMIES.map((t) => `<option value="${t}" ${p.tag === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
      `).join("");
      taxListEl.querySelectorAll("[data-tax-pid]").forEach((sel) => {
        sel.addEventListener("change", () => {
          const s = readJson("hsg_vip_failure_tags", {});
          s[sel.getAttribute("data-tax-pid")] = sel.value;
          writeJson("hsg_vip_failure_tags", s);
          renderTaxonomy();
        });
      });
    }

    function renderSpacedRepetition() {
      if (!srEl) return;
      const INTERVALS = [1, 3, 7, 21];
      const srState = readJson("hsg_vip_sr_state", {});
      const subs = getSyncedCfSubmissions().filter((s) => !isAc(s.verdict));
      const seen = new Set();
      const items = [];
      subs.forEach((s) => {
        const pid = s.problemKey || `${s.contestId || ""}${s.index || ""}`;
        if (!pid || seen.has(pid)) return;
        seen.add(pid);
        const st = srState[pid] || { tier: 0, nextDay: Date.now() };
        items.push({ pid, name: s.problemName || pid, tier: st.tier, days: INTERVALS[Math.min(3, st.tier)] });
      });
      if (!items.length) {
        srEl.innerHTML = `<p class="field-hint">Chưa có bài WA/CE nào trong hàng đợi Spaced Repetition.</p>`;
        return;
      }
      srEl.innerHTML = items.slice(0, 6).map((it) => `
        <div class="vip-sr-row">
          <div>
            <span class="mono" style="color:#22D3EE;">${esc(it.pid)}</span>
            <span class="attempt-badge">${it.days}d</span>
          </div>
          <div class="action-cluster">
            <button type="button" class="btn btn--ghost btn--xs" data-sr-snooze="${esc(it.pid)}" title="Hoãn +1 bậc chu kỳ">Snooze</button>
            <button type="button" class="btn btn--secondary btn--xs" data-sr-open="${esc(it.pid)}" data-sr-name="${esc(it.name)}">Mở</button>
          </div>
        </div>
      `).join("");
      srEl.querySelectorAll("[data-sr-snooze]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pid = btn.getAttribute("data-sr-snooze");
          const s = readJson("hsg_vip_sr_state", {});
          const cur = s[pid] || { tier: 0 };
          cur.tier = Math.min(3, cur.tier + 1);
          cur.nextDay = Date.now() + INTERVALS[cur.tier] * 86400000;
          s[pid] = cur;
          writeJson("hsg_vip_sr_state", s);
          renderSpacedRepetition();
        });
      });
      srEl.querySelectorAll("[data-sr-open]").forEach((btn) => {
        btn.addEventListener("click", () => switchToSandbox(`Spaced Repetition: ${btn.getAttribute("data-sr-open")} — ${btn.getAttribute("data-sr-name")}`));
      });
    }

    function renderMasteryMatrix() {
      if (!masteryEl) return;
      // 8 balanced HSG topics -> symmetric 2x4 grid (zero orphan card!)
      const topics = [
        { tag: "implementation", pre: "Nền tảng" },
        { tag: "math", pre: "Số học cơ bản" },
        { tag: "greedy", pre: "Cần sorting" },
        { tag: "binary search", pre: "Cần monotonic" },
        { tag: "data structures", pre: "Cần stack/map" },
        { tag: "strings", pre: "Xử lý xâu / Hashing" },
        { tag: "dp", pre: "Cần prefix sum / đệ quy" },
        { tag: "graphs", pre: "Cần BFS/DFS" }
      ];
      const subs = getSyncedCfSubmissions();
      masteryEl.innerHTML = topics.map((tp) => {
        const match = subs.filter((s) => Array.isArray(s.tags) && s.tags.includes(tp.tag));
        const ac = match.filter((s) => isAc(s.verdict)).length;
        const total = match.length;
        const pct = total ? Math.round((ac / total) * 100) : 0;
        const barColor = total === 0
          ? "#475569"
          : (pct >= 70 ? "#10B981" : (pct >= 40 ? "#F59E0B" : "#F43F5E"));
        const mutedClass = total === 0 ? " is-unpracticed" : "";
        const statusText = total === 0 ? "Chưa luyện" : `${ac}/${total} (${pct}%)`;
        return `
          <button type="button" class="vip-mastery-card${mutedClass}" data-filter-tag="${esc(tp.tag)}" title="Bấm để lọc danh sách Codeforces theo tag ${esc(tp.tag)}">
            <div style="display:flex;justify-content:space-between;align-items:center;width:100%;font-size:12px;">
              <strong>${esc(tp.tag)}</strong>
              <span class="mono field-hint" style="color:${total === 0 ? "#64748B" : barColor};">${statusText}</span>
            </div>
            <div class="vip-prog" style="width:100%;"><div class="vip-prog-fill" style="width:${total ? pct : 0}%;background:${barColor} !important;"></div></div>
            <span class="field-hint" style="font-size:10.5px;">Gợi ý: ${esc(tp.pre)}</span>
          </button>
        `;
      }).join("");

      // Update Streak badge
      const streakEl = $("vip-cf-streak-badge");
      if (streakEl) {
        const days = new Set(subs.map((s) => String(s.submittedAt || s.date || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
        let streak = 0;
        const d = new Date();
        for (let i = 0; i < 365; i += 1) {
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          if (days.has(key)) streak += 1;
          else if (i > 0) break;
          d.setDate(d.getDate() - 1);
        }
        streakEl.textContent = `Streak: ${streak}d`;
      }
    }

    // Event delegation: click any Tag Mastery card -> filter CF table by that tag!
    if (masteryEl) {
      masteryEl.addEventListener("click", (e) => {
        const card = e.target.closest("[data-filter-tag]");
        if (!card) return;
        const tag = card.getAttribute("data-filter-tag");
        const sel = $("cf-filter-tag");
        if (sel) {
          if (!Array.from(sel.options).some((o) => o.value === tag)) {
            const opt = document.createElement("option");
            opt.value = tag;
            opt.textContent = tag;
            sel.appendChild(opt);
          }
          sel.value = tag;
        }
        const btn = $("btn-cf-filter");
        if (btn) btn.click();
        const tbl = $("cf-submissions");
        if (tbl) tbl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }

    // Random Upsolve button -> pick 1 stuck WA/TLE/RE/CE problem & open in Sandbox
    const randUpsolveBtn = $("btn-random-upsolve");
    if (randUpsolveBtn) {
      randUpsolveBtn.addEventListener("click", () => {
        const subs = getSyncedCfSubmissions();
        const acSet = new Set(subs.filter((s) => isAc(s.verdict)).map((s) => s.problemKey || `${s.contestId || ""}${s.index || ""}`));
        const stuck = subs.filter((s) => !isAc(s.verdict) && !acSet.has(s.problemKey || `${s.contestId || ""}${s.index || ""}`));
        if (!stuck.length) {
          if (typeof window.showToast === "function") window.showToast("Không còn bài WA/TLE/RE chưa AC để chọn!", "info");
          return;
        }
        const pick = stuck[Math.floor(Math.random() * stuck.length)];
        const pid = pick.problemKey || `${pick.contestId || ""}${pick.index || ""}`;
        switchToSandbox(`Random Upsolve hôm nay: ${pid} — ${pick.problemName || pid}`);
      });
    }

    // Quick Backup JSON button -> open existing Data Modal
    const backupBtn = $("btn-tracker-backup-json");
    if (backupBtn) {
      backupBtn.addEventListener("click", () => {
        const m = $("btn-data-modal");
        if (m) m.click();
      });
    }

    renderTaxonomy();
    renderSpacedRepetition();
    renderMasteryMatrix();

    // Diff-Aware Snapshot inside Data Modal
    const snapBtn = $("vip-btn-create-snapshot");
    if (snapBtn) {
      snapBtn.addEventListener("click", () => {
        const snaps = readJson("hsg_vip_snapshots", []);
        snaps.unshift({
          at: new Date().toISOString(),
          keys: Object.keys(localStorage).length
        });
        writeJson("hsg_vip_snapshots", snaps.slice(0, 5));
        if (typeof window.showToast === "function") window.showToast(`Đã tạo Snapshot #${snaps.length} (${Object.keys(localStorage).length} khóa dữ liệu).`, "success");
      });
    }
  }


  /* ========================================================================
     EXTRA: USER HSG TEMPLATE (prefix: hsg + Tab), SNIPPETS, INLINE AI THINKING TIMER, AUTO-SAVE
     ======================================================================== */
  function initSnippetsAndWatchdog() {
    const sel = $("vip-snippet-select");
    const editor = $("code-editor");

    const HSG_TEMPLATE = [
      "#include <bits/stdc++.h>",
      "using namespace std;",
      "#define FAST_IO ios_base::sync_with_stdio(false); cin.tie(NULL);",
      "#define ll long long",
      '#define TASK ""',
      "",
      "void solve() {",
      "    ",
      "}",
      "",
      "int main() {",
      "    FAST_IO",
      "    ",
      '    if (fopen(TASK ".INP", "r")) {',
      '        freopen(TASK ".INP", "r", stdin);',
      '        freopen(TASK ".OUT", "w", stdout);',
      "    }",
      "    ",
      "    solve();",
      "    ",
      "    return 0;",
      "}"
    ].join("\n");

    const SNIPPETS = {
      hsg: HSG_TEMPLATE,
      dsu: [
        "",
        "struct DSU {",
        "    vector<int> p, sz;",
        "    DSU(int n) : p(n + 1), sz(n + 1, 1) { iota(p.begin(), p.end(), 0); }",
        "    int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); }",
        "    bool unite(int a, int b) {",
        "        a = find(a); b = find(b);",
        "        if (a == b) return false;",
        "        if (sz[a] < sz[b]) swap(a, b);",
        "        p[b] = a; sz[a] += sz[b];",
        "        return true;",
        "    }",
        "};",
        ""
      ].join("\n"),
      segtree: [
        "",
        "struct SegTree {",
        "    int n; vector<long long> st;",
        "    SegTree(int n) : n(n), st(4 * n + 4, 0) {}",
        "    void upd(int id, int l, int r, int p, long long v) {",
        "        if (l == r) { st[id] = v; return; }",
        "        int m = (l + r) / 2;",
        "        if (p <= m) upd(id * 2, l, m, p, v); else upd(id * 2 + 1, m + 1, r, p, v);",
        "        st[id] = st[id * 2] + st[id * 2 + 1];",
        "    }",
        "    long long get(int id, int l, int r, int u, int v) {",
        "        if (v < l || r < u) return 0;",
        "        if (u <= l && r <= v) return st[id];",
        "        int m = (l + r) / 2;",
        "        return get(id * 2, l, m, u, v) + get(id * 2 + 1, m + 1, r, u, v);",
        "    }",
        "};",
        ""
      ].join("\n"),
      dijkstra: [
        "",
        "const long long INF = 4e18;",
        "vector<long long> dijkstra(int s, int n, const vector<vector<pair<int, int>>>& g) {",
        "    vector<long long> d(n + 1, INF); d[s] = 0;",
        "    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;",
        "    pq.push({0, s});",
        "    while (!pq.empty()) {",
        "        auto [du, u] = pq.top(); pq.pop();",
        "        if (du != d[u]) continue;",
        "        for (auto [v, w] : g[u]) if (d[v] > du + w) { d[v] = du + w; pq.push({d[v], v}); }",
        "    }",
        "    return d;",
        "}",
        ""
      ].join("\n"),
      sieve: [
        "",
        "vector<bool> sieve(int n) {",
        "    vector<bool> ok(n + 1, true); ok[0] = ok[1] = false;",
        "    for (int i = 2; 1LL * i * i <= n; ++i) if (ok[i])",
        "        for (int j = i * i; j <= n; j += i) ok[j] = false;",
        "    return ok;",
        "}",
        ""
      ].join("\n"),
      modpow: [
        "",
        "const long long MOD = 1e9 + 7;",
        "long long modpow(long long a, long long e) {",
        "    long long r = 1; a %= MOD;",
        "    while (e > 0) { if (e & 1) r = r * a % MOD; a = a * a % MOD; e >>= 1; }",
        "    return r;",
        "}",
        ""
      ].join("\n"),
      bs: [
        "",
        "auto check = [&](long long mid) -> bool {",
        "    return true;",
        "};",
        "long long lo = 0, hi = 1e18, ans = -1;",
        "while (lo <= hi) {",
        "    long long mid = lo + (hi - lo) / 2;",
        "    if (check(mid)) { ans = mid; hi = mid - 1; } else lo = mid + 1;",
        "}",
        ""
      ].join("\n")
    };

    function insertHsgTemplate(replaceStart, replaceEnd) {
      if (!editor) return;
      const before = editor.value.slice(0, replaceStart);
      const after = editor.value.slice(replaceEnd);
      editor.value = before + HSG_TEMPLATE + after;
      // Place cursor right inside #define TASK ""
      const taskPos = (before + HSG_TEMPLATE).indexOf('#define TASK ""');
      if (taskPos !== -1) {
        const cursor = taskPos + '#define TASK "'.length;
        editor.focus();
        editor.setSelectionRange(cursor, cursor);
      }
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    }

    if (sel && editor) {
      sel.addEventListener("change", () => {
        const key = sel.value;
        if (!key || !SNIPPETS[key]) return;
        if (key === "hsg") {
          insertHsgTemplate(0, editor.value.length);
        } else {
          const pos = editor.selectionStart || 0;
          editor.value = editor.value.slice(0, pos) + SNIPPETS[key] + editor.value.slice(pos);
          editor.dispatchEvent(new Event("input", { bubbles: true }));
        }
        sel.value = "";
        if (typeof window.showToast === "function") {
          window.showToast(key === "hsg" ? "Đã nạp Template HSG (con trỏ sẵn tại TASK)!" : `Đã chèn snippet ${key.toUpperCase()}!`, "success");
        }
      });
    }

    // VS Code-style Tab expansion: type "hsg" + Tab -> expands template
    if (editor) {
      editor.addEventListener("keydown", (e) => {
        if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.metaKey) return;
        const pos = editor.selectionStart;
        if (pos !== editor.selectionEnd) return;
        const before = editor.value.slice(Math.max(0, pos - 4), pos);
        if (before === "hsg" || /\shsg$/.test(before)) {
          e.preventDefault();
          insertHsgTemplate(pos - 3, pos);
          if (typeof window.showToast === "function") window.showToast("Đã bung snippet hsg!", "success");
        }
      });

      // Debounced Auto-Save draft so F5 never loses code
      let draftTimer = 0;
      editor.addEventListener("input", () => {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(() => {
          try { localStorage.setItem("hsg_draft_code", editor.value); } catch (_) {}
        }, 400);
      });
    }

    // Inline AI Thinking Timer inside the AI Review panel (matching Bento theme)
    const aiPanel = $("panel-sandbox-ai") || document.querySelector(".ai-review-panel");
    const analyzeBtn = $("btn-analyze");
    if (aiPanel && analyzeBtn) {
      const bar = document.createElement("div");
      bar.id = "ai-inline-thinking-bar";
      bar.className = "ai-thinking-bar";
      bar.hidden = true;
      bar.innerHTML =
        '<span class="ai-thinking-left"><span class="ai-pulse-dot" aria-hidden="true"></span><span>Gemini đang suy nghĩ và phân tích mã nguồn…</span></span>' +
        '<span id="ai-inline-thinking-time" class="ai-thinking-time">0.0s</span>';
      aiPanel.prepend(bar);

      const timeEl = $("ai-inline-thinking-time");
      let tickId = 0;
      let startedAt = 0;
      let activeMo = null;

      function stopTimer() {
        if (tickId) { clearInterval(tickId); tickId = 0; }
        if (activeMo) { activeMo.disconnect(); activeMo = null; }
        bar.hidden = true;
      }

      function isReviewFinished() {
        const card = aiPanel.querySelector("[data-aura-score-card]");
        if (card) {
          const st = (card.getAttribute("data-status") || "").toLowerCase();
          if (st === "completed" || st === "partial" || st === "error" || st === "cancelled") {
            return true;
          }
        }
        return !analyzeBtn.disabled && (performance.now() - startedAt) > 500;
      }

      analyzeBtn.addEventListener("click", () => {
        stopTimer();
        startedAt = performance.now();
        bar.hidden = false;
        if (timeEl) timeEl.textContent = "0.0s";
        tickId = setInterval(() => {
          const sec = (performance.now() - startedAt) / 1000;
          if (timeEl) timeEl.textContent = `${sec.toFixed(1)}s`;
          if (sec > 0.35 && isReviewFinished()) {
            stopTimer();
            return;
          }
          if (sec >= 65) stopTimer();
        }, 100);

        activeMo = new MutationObserver(() => {
          if ((performance.now() - startedAt) > 250 && isReviewFinished()) {
            stopTimer();
          }
        });
        activeMo.observe(analyzeBtn, { attributes: true, attributeFilter: ["disabled"] });
        activeMo.observe(aiPanel, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-status"] });
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initOverviewVip();
    initSandboxVip();
    initTrackerVip();
    initSnippetsAndWatchdog();
  });
})();
