(function (global) {
  "use strict";

  const HSG = global.HSG;
  const NO_DATA_MSG = "Chưa có dữ liệu phân tích cho phần này.";

  const esc = (s) => HSG.utils.escapeHtml(s);

  // ============================================================
  // SAFE JSON EXTRACTOR (KHÔNG DÙNG eval())
  // ============================================================
  function tryParseStructuredJson(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    const trimmed = rawText.trim();

    // 1. Thử parse trực tiếp
    if (trimmed.startsWith("{")) {
      try {
        const obj = JSON.parse(trimmed);
        if (obj && typeof obj === "object" && (obj.summary || obj.complexity || obj.issues || obj.improved_code)) {
          return obj;
        }
      } catch (_) {}
    }

    // 2. Thử trích từ code fence ```json ... ```
    const fence = trimmed.match(/```(?:json)?\s*\n([\s\S]*?)\n```/i);
    if (fence && fence[1]) {
      try {
        const obj = JSON.parse(fence[1].trim());
        if (obj && typeof obj === "object" && (obj.summary || obj.complexity || obj.issues || obj.improved_code)) {
          return obj;
        }
      } catch (_) {}
    }

    return null;
  }

  // ============================================================
  // HISTORY DRAWER OPEN/CLOSE (smooth transform)
  // ============================================================
  function setHistoryPanelOpen(open) {
    const dom = HSG.getDom();
    if (!dom.historyDrawer) return;
    if (open) {
      dom.historyDrawer.classList.remove("hidden");
      requestAnimationFrame(() => dom.historyDrawer.classList.add("open"));
      dom.historyDrawer.setAttribute("aria-hidden", "false");
    } else {
      dom.historyDrawer.classList.remove("open");
      dom.historyDrawer.setAttribute("aria-hidden", "true");
      setTimeout(() => {
        if (!dom.historyDrawer.classList.contains("open")) {
          dom.historyDrawer.classList.add("hidden");
        }
      }, 240);
    }
  }

  // ============================================================
  // MATH (KaTeX) + SAFE MARKDOWN
  // ============================================================
  function renderMathIn(container) {
    if (!container) return;
    if (HSG.math && typeof HSG.math.typesetElement === "function") {
      HSG.math.typesetElement(container);
    }
  }

  function mathText(val, isComplexity) {
    if (HSG.math && typeof HSG.math.renderMathTextHtml === "function") {
      return HSG.math.renderMathTextHtml(val, { normalizeComplexity: Boolean(isComplexity) });
    }
    return esc(val);
  }

  function decorateKeywords(container) {
    if (!container) return;
    const dangerRe = /^(TLE|WA|MLE|RE|CE|SAI|LỖI|OVERFLOW|TRÀN\s*SỐ|WRONG)$/i;
    const successRe = /^(AC|ĐẠT|PASS|OK)$/i;
    const complexRe = /^O\s*\(/i;
    container.querySelectorAll("strong, code").forEach((el) => {
      if (el.closest("pre")) return;
      const txt = (el.textContent || "").trim();
      if (!txt) return;
      if (dangerRe.test(txt)) el.classList.add("kw-danger");
      else if (successRe.test(txt)) el.classList.add("kw-success");
      else if (complexRe.test(txt)) el.classList.add("kw-complexity");
      else if (/^(WARN|CẢNH BÁO)$/i.test(txt)) el.classList.add("kw-warn");
    });
  }

  function renderMarkdownToHtml(container, md) {
    if (!container) return;
    if (HSG.math && typeof HSG.math.renderMarkdownWithMath === "function") {
      HSG.math.renderMarkdownWithMath(container, md);
    } else {
      container.innerHTML = `<pre style="white-space:pre-wrap">${esc(md)}</pre>`;
    }
    decorateKeywords(container);
  }

  // ============================================================
  // SIMPLE LINE DIFF (so sánh code cũ ↔ code 10/10)
  // ============================================================
  function buildSimpleDiffHtml(oldCode, newCode) {
    const a = String(oldCode || "").split(/\r?\n/);
    const b = String(newCode || "").split(/\r?\n/);
    const maxLen = Math.max(a.length, b.length);
    if (maxLen > 400) {
      return `<div class="diff-line diff-line-same">Code quá dài (&gt;400 dòng) để diff trực tiếp. Hãy xem toàn bộ code tối ưu.</div>`;
    }
    const rows = [];
    for (let i = 0; i < maxLen; i++) {
      const la = a[i];
      const lb = b[i];
      if (la === lb) {
        rows.push(`<div class="diff-line diff-line-same">  ${esc(la ?? "")}</div>`);
      } else {
        if (la !== undefined) rows.push(`<div class="diff-line diff-line-del">- ${esc(la)}</div>`);
        if (lb !== undefined) rows.push(`<div class="diff-line diff-line-add">+ ${esc(lb)}</div>`);
      }
    }
    return rows.join("");
  }

  // ============================================================
  // SCORE BANNER & COMPLEXITY CARD
  // ============================================================
  function renderScoreBanner(meta) {
    const dom = HSG.getDom();
    if (!dom.scoreSummaryBanner) return;
    if (meta.score == null || !isFinite(meta.score)) {
      dom.scoreSummaryBanner.classList.add("hidden");
      return;
    }
    dom.scoreSummaryBanner.classList.remove("hidden");

    const total = meta.total || 10;
    const pct = Math.max(0, Math.min(1, meta.score / total));
    dom.scoreSummaryBanner.classList.remove("high", "medium", "low");
    const rating = pct >= 0.85 ? "high" : pct >= 0.5 ? "medium" : "low";
    dom.scoreSummaryBanner.classList.add(rating);

    if (dom.extractedScoreText) dom.extractedScoreText.textContent = `${meta.score}/${total}`;

    const C = 2 * Math.PI * 26;
    if (dom.scoreGaugeCircle) {
      dom.scoreGaugeCircle.style.strokeDasharray = String(C);
      dom.scoreGaugeCircle.style.strokeDashoffset = String(C * (1 - pct));
      const color = rating === "high" ? "#10B981" : rating === "medium" ? "#F59E0B" : "#EF4444";
      dom.scoreGaugeCircle.setAttribute("stroke", color);
    }

    if (dom.extractedVerdictBadge) {
      const v = meta.verdict || "—";
      dom.extractedVerdictBadge.textContent = v;
      dom.extractedVerdictBadge.className =
        v === "AC" ? "badge pill-ac"
        : ["WA", "CE", "RE", "TLE", "MLE"].includes(v) ? "badge pill-err"
        : "badge pill-warn";
    }

    if (dom.evalTypeBadge) {
      const isActual = meta.evaluationType === "ACTUAL_TEST";
      dom.evalTypeBadge.textContent = isActual ? "Có kết quả chạy thật" : "Phân tích tĩnh";
      dom.evalTypeBadge.className = isActual ? "badge badge-emerald" : "badge badge-indigo";
    }

    if (dom.confidenceBadge) {
      const confMap = { HIGH: "Tin cậy: Cao", MEDIUM: "Tin cậy: Vừa", LOW: "Tin cậy: Thấp" };
      const c = String(meta.confidence || "").toUpperCase();
      if (confMap[c]) {
        dom.confidenceBadge.textContent = confMap[c];
        dom.confidenceBadge.classList.remove("hidden");
      } else {
        dom.confidenceBadge.classList.add("hidden");
      }
    }

    if (dom.kpiBigO) dom.kpiBigO.innerHTML = meta.bigO ? mathText(meta.bigO, true) : "—";
    if (dom.kpiSpeed) dom.kpiSpeed.textContent = meta.speed || "—";
    if (dom.kpiVerdict) dom.kpiVerdict.textContent = meta.algorithm || meta.topic || "—";
    if (dom.kpiVerdictSub) dom.kpiVerdictSub.textContent = meta.tleRisk ? `· TLE: ${meta.tleRisk}` : "";

    if (dom.scoreBasisNote) {
      if (meta.scoreBasis) {
        dom.scoreBasisNote.textContent = meta.scoreBasis;
        dom.scoreBasisNote.classList.remove("hidden");
      } else {
        dom.scoreBasisNote.classList.add("hidden");
      }
    }
  }

  function renderComplexityCard(current, optimal) {
    const dom = HSG.getDom();
    if (!dom.complexityCard) return;
    if (!current && !optimal) {
      dom.complexityCard.classList.add("hidden");
      return;
    }
    dom.complexityCard.classList.remove("hidden");
    if (dom.complexityCurrent) dom.complexityCurrent.innerHTML = current ? mathText(current, true) : "—";
    if (dom.complexityOptimal) dom.complexityOptimal.innerHTML = optimal ? mathText(optimal, true) : "—";
  }

  // ============================================================
  // CODE VIEWER + DIFF TOGGLE
  // ============================================================
  function renderCodeViewer(code) {
    const dom = HSG.getDom();
    if (!dom.codeViewerCard || !dom.codeViewerCode) return;
    if (!code || !code.trim()) {
      dom.codeViewerCard.classList.add("hidden");
      return;
    }
    dom.codeViewerCard.classList.remove("hidden");
    dom.codeViewerCode.removeAttribute("data-highlighted");
    dom.codeViewerCode.className = "language-cpp";
    dom.codeViewerCode.textContent = code;
    if (global.hljs) {
      try { global.hljs.highlightElement(dom.codeViewerCode); } catch (_) {}
    }
    dom.codeViewerCode.parentElement?.classList.remove("hidden");
    dom.codeDiffView?.classList.add("hidden");
    dom.toggleCodeDiffBtn?.classList.remove("active");
    if (dom.copyCodeViewerBtn) dom.copyCodeViewerBtn.disabled = false;
    if (dom.applyCodeBtn) dom.applyCodeBtn.disabled = false;
  }

  function toggleCodeDiff() {
    const dom = HSG.getDom();
    if (!dom.codeDiffView || !dom.codeViewerCode) return;
    const showDiff = dom.codeDiffView.classList.contains("hidden");
    if (showDiff) {
      const oldCode = HSG.editor.getCppCode();
      const newCode = HSG.state.lastOptimizedCode || "";
      dom.codeDiffView.innerHTML = HSG.diff?.renderDiffHtml
        ? HSG.diff.renderDiffHtml(oldCode, newCode)
        : buildSimpleDiffHtml(oldCode, newCode);
      dom.codeDiffView.classList.remove("hidden");
      dom.codeViewerCode.parentElement?.classList.add("hidden");
      dom.toggleCodeDiffBtn?.classList.add("active");
    } else {
      dom.codeDiffView.classList.add("hidden");
      dom.codeViewerCode.parentElement?.classList.remove("hidden");
      dom.toggleCodeDiffBtn?.classList.remove("active");
    }
  }

  // ============================================================
  // WRONG TESTS (ĐÃ SỬA XSS + THÊM NÚT CHẠY THỬ)
  // ============================================================
  function renderWrongTests(container, wrongTests, fallbackMd) {
    if (!container) return;
    container.innerHTML = "";

    if (!wrongTests || !wrongTests.length) {
      if (fallbackMd && fallbackMd.trim()) {
        const wrap = document.createElement("div");
        wrap.className = "prose-hsg";
        container.appendChild(wrap);
        renderMarkdownToHtml(wrap, fallbackMd);
      } else {
        container.innerHTML = `<p class="muted-sm" style="text-align:center;padding:24px">${NO_DATA_MSG}</p>`;
      }
      return;
    }

    const wtToolbar = document.createElement("div");
    wtToolbar.className = "wt-toolbar";
    const rerunAllBtn = document.createElement("button");
    rerunAllBtn.type = "button";
    rerunAllBtn.className = "btn-outline btn-xs";
    rerunAllBtn.textContent = "Chạy lại tất cả test sai";
    const wtBadges = document.createElement("div");
    wtBadges.className = "wt-batch-badges";
    rerunAllBtn.addEventListener("click", async () => {
      const code = HSG.editor.getCppCode();
      if (!code.trim()) return HSG.utils.showToast("Mã nguồn C++ đang trống.");
      rerunAllBtn.disabled = true;
      rerunAllBtn.textContent = "Đang kiểm tra...";
      wtBadges.innerHTML = "";
      try {
        for (let i = 0; i < wrongTests.length; i++) {
          const r = await HSG.compiler.executeSingle(code, wrongTests[i].input || "", wrongTests[i].expected || "");
          const ok = r.verdict === "AC" || r.verdict === "OK";
          const sp = document.createElement("span");
          sp.className = "verdict-badge " + (ok ? "verdict-ac" : r.verdict === "CE" ? "verdict-ce" : "verdict-wa");
          sp.textContent = `#${i + 1}: ${r.verdict}`;
          wtBadges.appendChild(sp);
          if (r.verdict === "CE") break;
        }
      } catch (err) {
        HSG.utils.showToast(err.message || "Lỗi khi chạy test sai.");
      } finally {
        rerunAllBtn.disabled = false;
        rerunAllBtn.textContent = "Chạy lại tất cả test sai";
      }
    });
    wtToolbar.appendChild(rerunAllBtn);
    wtToolbar.appendChild(wtBadges);
    container.appendChild(wtToolbar);

    wrongTests.forEach((wt) => {
      const card = document.createElement("div");
      card.className = "wrong-test-card";

      const header = document.createElement("div");
      header.className = "wrong-test-header";
      header.innerHTML = `<span class="wrong-test-name"><i data-lucide="alert-triangle" class="icon-xs"></i>${esc(wt.name)}</span>`;

      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.className = "pill-btn-cyan";
      runBtn.textContent = "Nạp chạy thử";
      runBtn.addEventListener("click", () => {
        HSG.compiler.loadTestIntoTerminal(wt.input || "", wt.expected || "");
        document.querySelector('[data-mobile-pane="editor"]')?.click();
        HSG.utils.showToast("Đã nạp test vào Terminal STDIN / Expected.");
      });
      header.appendChild(runBtn);

      const body = document.createElement("div");
      body.className = "wrong-test-body";

      const makeSection = (title, content, danger, success) => {
        const sec = document.createElement("div");
        sec.className = "wt-section";
        const head = document.createElement("div");
        head.className = "wt-section-header" + (danger ? " wt-danger" : success ? " wt-success" : "");
        head.innerHTML = `<span>${esc(title)}</span>`;
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "wt-copy-btn";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", () => HSG.utils.copyToClipboard(content || "", "Đã sao chép."));
        head.appendChild(copyBtn);
        const pre = document.createElement("pre");
        pre.className = "wt-pre";
        pre.textContent = content || "(trống)";
        sec.appendChild(head);
        sec.appendChild(pre);
        return sec;
      };

      body.appendChild(makeSection("Input", wt.input, false, false));
      body.appendChild(makeSection("Output thí sinh / ghi chú", wt.student_output, true, false));
      if (wt.explanation) {
        const exp = document.createElement("div");
        exp.className = "wt-explain";
        // FIX XSS: dùng textContent thay vì innerHTML thô
        exp.textContent = wt.explanation;
        body.appendChild(exp);
      }
      body.appendChild(makeSection("Output đúng (Expected)", wt.expected, false, true));

      card.appendChild(header);
      card.appendChild(body);
      container.appendChild(card);
    });

    HSG.utils.refreshIcons();
  }

  // ============================================================
  // GEN TEST (có nút Nạp vào Stress-Test)
  // ============================================================
  function renderGenTest(container, genCode, trauCode) {
    if (!container) return;
    container.innerHTML = "";
    const hasGen = (genCode || "").trim();
    const hasTrau = (trauCode || "").trim();

    if (!hasGen && !hasTrau) {
      container.innerHTML = `<p class="muted-sm" style="text-align:center;padding:24px">${NO_DATA_MSG}</p>`;
      return;
    }

    const actionBar = document.createElement("div");
    actionBar.style.display = "flex";
    actionBar.style.justifyContent = "flex-end";
    const loadStressBtn = document.createElement("button");
    loadStressBtn.type = "button";
    loadStressBtn.className = "btn-amber btn-xs";
    loadStressBtn.textContent = "Nạp vào Stress-Test";
    loadStressBtn.addEventListener("click", () => {
      const dom = HSG.getDom();
      dom.stressTestBox?.classList.remove("hidden");
      if (hasGen && dom.stressGenCode) dom.stressGenCode.value = genCode;
      if (hasTrau && dom.stressBruteCode) dom.stressBruteCode.value = trauCode;
      document.querySelector('[data-mobile-pane="editor"]')?.click();
      HSG.utils.showToast("Đã nạp gen.cpp & trau.cpp vào Stress-Test.");
    });
    actionBar.appendChild(loadStressBtn);
    container.appendChild(actionBar);

    const makeCard = (title, code) => {
      const card = document.createElement("div");
      card.className = "gentest-card";
      const header = document.createElement("div");
      header.className = "gentest-card-header";
      header.innerHTML = `<span class="gentest-card-title"><i data-lucide="file-code-2" class="icon-xs"></i>${esc(title)}</span>`;
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "wt-copy-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => HSG.utils.copyToClipboard(code, `Đã sao chép ${title}.`));
      header.appendChild(copyBtn);
      const body = document.createElement("div");
      body.className = "gentest-card-body";
      const pre = document.createElement("pre");
      const codeEl = document.createElement("code");
      codeEl.className = "language-cpp";
      codeEl.textContent = code;
      pre.appendChild(codeEl);
      body.appendChild(pre);
      card.appendChild(header);
      card.appendChild(body);
      if (global.hljs) { try { global.hljs.highlightElement(codeEl); } catch (_) {} }
      return card;
    };

    if (hasGen) container.appendChild(makeCard("gen.cpp — Sinh test ngẫu nhiên & biên", genCode));
    if (hasTrau) container.appendChild(makeCard("trau.cpp — Thuật toán trâu (Brute-force)", trauCode));
    HSG.utils.refreshIcons();
  }

  // ============================================================
  // JSON → MARKDOWN EXPORT (cho nút Copy MD)
  // ============================================================
  function structuredReportToMarkdown(r) {
    const s = r.summary || {};
    const c = r.correctness || {};
    const cx = r.complexity || {};
    const lines = [
      `# Báo cáo chấm bài HSG C++`,
      `- **Điểm dự kiến:** ${s.score ?? "—"}/${s.total || 10}`,
      `- **Nhãn:** ${s.verdict || "—"} | **Loại đánh giá:** ${s.evaluation_type === "ACTUAL_TEST" ? "Có kết quả chạy thật" : "Phân tích tĩnh"}`,
      `- **Thuật toán:** ${s.algorithm || "—"}`,
      `- **Độ phức tạp hiện tại:** ${cx.time_current || "—"} | **Kỳ vọng:** ${cx.time_expected || "—"} | **Bộ nhớ:** ${cx.space || "—"}`,
      "",
      `## Đúng đắn & Phân tích thuật toán`,
      c.explanation || "",
      "",
      `## Độ phức tạp`,
      cx.constraint_check || "",
      cx.analysis || "",
      "",
      `## Danh sách lỗi (${(r.issues || []).length})`,
      ...(r.issues || []).map(
        (it) => `- **[${it.severity || "INFO"} | ${it.type || "ISSUE"}]** ${it.title || ""}: ${it.description || ""} → *Gợi ý:* ${it.suggestion || ""}`
      ),
      "",
      `## Subtasks`,
      "| Subtask | Giới hạn | Trạng thái | Lý do |",
      "|---|---|---|---|",
      ...(r.subtasks || []).map(
        (st) => `| ${st.name || ""} | ${st.limit || ""} | ${st.status || ""} | ${st.reason || ""} |`
      ),
      "",
      `## Code cải thiện`,
      "```cpp",
      r.improved_code || "",
      "```",
    ];
    return lines.join("\n");
  }

  // ============================================================
  // RENDER STRUCTURED JSON REPORT (8 PHẦN)
  // ============================================================
  function renderStructuredReport(report) {
    const dom = HSG.getDom();
    const s = report.summary || {};
    const c = report.correctness || {};
    const cx = report.complexity || {};
    const issues = Array.isArray(report.issues) ? report.issues : [];
    const subtasks = Array.isArray(report.subtasks) ? report.subtasks : [];
    const opts = Array.isArray(report.optimization) ? report.optimization : [];
    const lr = report.learning_roadmap || {};
    const hints = Array.isArray(report.progressive_hints) ? report.progressive_hints : [];
    const wrongTests = Array.isArray(report.wrong_tests)
      ? report.wrong_tests.map((t, i) => ({
          name: String(t.name || `Test sai ${i + 1}`),
          input: String(t.input || ""),
          student_output: String(t.student_output || ""),
          expected: String(t.expected || ""),
          explanation: String(t.explanation || ""),
        }))
      : [];
    const gen = report.gen_test || {};
    const sampleTests = Array.isArray(gen.sample_tests)
      ? gen.sample_tests.map((t, i) => ({
          name: String(t.name || `Test ${i + 1}`),
          inp: String(t.in ?? t.input ?? ""),
          out: String(t.out ?? t.output ?? ""),
        }))
      : [];

    const meta = {
      score: typeof s.score === "number" ? s.score : parseFloat(s.score) || null,
      total: typeof s.total === "number" ? s.total : 10,
      verdict: String(s.verdict || "UNKNOWN").toUpperCase(),
      bigO: String(cx.time_current || ""),
      speed: String(s.estimated_speed || ""),
      topic: String(s.topic || "Khác"),
      algorithm: String(s.algorithm || ""),
      evaluationType: String(s.evaluation_type || "STATIC_ANALYSIS"),
      confidence: String(s.confidence || ""),
      scoreBasis: String(s.score_basis || ""),
      tleRisk: String(s.tle_risk || ""),
      issueTypes: Array.from(new Set(issues.map((x) => String(x.type || "")).filter(Boolean))),
    };

    HSG.state.lastOptimizedCode = String(report.improved_code || "");
    HSG.state.sampleCppCode = HSG.state.lastOptimizedCode;
    HSG.state.lastGenCpp = String(gen.gen_cpp || "");
    HSG.state.lastTrauCpp = String(gen.trau_cpp || "");
    HSG.state.rawMarkdownResult = structuredReportToMarkdown(report);
    HSG.state.lastParsedMeta = meta;
    HSG.state.lastParsedReport = report;

    renderScoreBanner(meta);
    renderComplexityCard(cx.time_current || "", cx.time_expected || "");

    if (dom.resultActions) dom.resultActions.classList.remove("hidden");
    if (dom.copySampleCodeBtn) dom.copySampleCodeBtn.disabled = !HSG.state.lastOptimizedCode.trim();
    if (dom.analysisTabsContainer) dom.analysisTabsContainer.classList.remove("hidden");
    dom.markdownOutput?.classList.add("hidden");

    // --- Badge đếm lỗi trên tab Lỗi ---
    if (dom.tabBtnBugs) {
      dom.tabBtnBugs.innerHTML = issues.length
        ? `Lỗi <span class="tab-count-badge">${issues.length}</span>`
        : "Lỗi";
    }

    // --- TAB 1: TỔNG QUAN (Correctness + Subtasks + Optimization + Roadmap + Hints) ---
    if (dom.markdownOverview) {
      const listHtml = (arr) =>
        Array.isArray(arr) && arr.length
          ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
          : "";

      const subtaskStatusBadge = (st) => {
        const u = String(st || "UNKNOWN").toUpperCase();
        if (u === "PASS_VERIFIED") return `<span class="badge pill-ac">Đạt (đã xác minh)</span>`;
        if (u === "LIKELY_PASS") return `<span class="badge badge-cyan">Khả năng đạt</span>`;
        if (u === "FAIL") return `<span class="badge pill-err">Không đạt</span>`;
        return `<span class="badge badge-mono">Chưa đủ dữ liệu</span>`;
      };

      const subtasksHtml = subtasks.length
        ? `
        <div class="ai-section-card" style="margin-top:10px">
          <div class="ai-section-header">
            <span class="ai-section-title"><i data-lucide="layers" class="icon-xs text-cyan"></i>Phân tích Subtasks</span>
          </div>
          <div class="ai-section-body table-scroll-wrap">
            <table class="hsg-table">
              <thead><tr><th>Subtask</th><th>Giới hạn</th><th>Đánh giá</th><th>Lý do</th></tr></thead>
              <tbody>
                ${subtasks.map((st) => `
                  <tr>
                    <td><strong>${esc(st.name)}</strong></td>
                    <td class="mono">${mathText(st.limit)}</td>
                    <td>${subtaskStatusBadge(st.status)}</td>
                    <td>${mathText(st.reason)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>`
        : "";

      const optsHtml = opts.length
        ? opts.map((op) => `
          <details class="ai-collapse" style="margin-top:8px">
            <summary>
              <span>${esc(op.title || op.algorithm || "Hướng tối ưu")}</span>
              <span class="badge badge-emerald">${mathText(op.complexity || "", true)}</span>
            </summary>
            <div class="ai-collapse-body">
              <p><strong>Ý tưởng:</strong> ${esc(op.idea)}</p>
              <p><strong>Thuật toán:</strong> ${esc(op.algorithm)}</p>
              ${Array.isArray(op.pros) && op.pros.length ? `<p><strong>Ưu điểm:</strong> ${esc(op.pros.join("; "))}</p>` : ""}
              ${Array.isArray(op.cons) && op.cons.length ? `<p><strong>Nhược điểm:</strong> ${esc(op.cons.join("; "))}</p>` : ""}
              ${op.when_to_use ? `<p><strong>Khi nào dùng:</strong> ${esc(op.when_to_use)}</p>` : ""}
            </div>
          </details>`).join("")
        : "";

      const roadmapHtml =
        lr.mastered?.length || lr.missing_concepts?.length || lr.topics_to_review?.length || lr.goal
          ? `
        <div class="ai-section-card" style="margin-top:10px">
          <div class="ai-section-header">
            <span class="ai-section-title"><i data-lucide="compass" class="icon-xs text-cyan"></i>Lộ trình học tập</span>
          </div>
          <div class="ai-section-body roadmap-grid">
            ${lr.mastered?.length ? `<div class="roadmap-block"><div class="roadmap-label">Đã làm tốt</div>${listHtml(lr.mastered)}</div>` : ""}
            ${lr.missing_concepts?.length ? `<div class="roadmap-block"><div class="roadmap-label">Cần bổ sung</div>${listHtml(lr.missing_concepts)}</div>` : ""}
            ${lr.topics_to_review?.length ? `<div class="roadmap-block"><div class="roadmap-label">Chủ đề nên ôn</div>${listHtml(lr.topics_to_review)}</div>` : ""}
            ${lr.next_problems?.length ? `<div class="roadmap-block"><div class="roadmap-label">Bài tập gợi ý</div>${listHtml(lr.next_problems)}</div>` : ""}
            ${lr.goal ? `<div class="roadmap-block"><div class="roadmap-label">Mục tiêu lần tới</div><p style="margin:0">${esc(lr.goal)}</p></div>` : ""}
          </div>
        </div>`
          : "";

      const hintsHtml = hints.length
        ? hints.map((h, i) => `
          <details class="ai-collapse" style="margin-top:8px">
            <summary>Gợi ý ${i + 1}</summary>
            <div class="ai-collapse-body">${esc(h)}</div>
          </details>`).join("")
        : "";

      const ambHtml = report.problem_ambiguity && String(report.problem_ambiguity).trim()
        ? `<div class="error-banner" style="margin-bottom:10px;border-color:rgba(245,158,11,0.45);background:rgba(245,158,11,0.10)"><div class="error-title" style="color:#FCD34D">Lưu ý về đề bài</div><div class="error-msg">${esc(report.problem_ambiguity)}</div></div>`
        : "";
      dom.markdownOverview.innerHTML = `${ambHtml}
        <div class="ai-section-card">
          <div class="ai-section-header">
            <span class="ai-section-title"><i data-lucide="brain-circuit" class="icon-xs text-cyan"></i>Phân tích thuật toán</span>
            <span class="badge badge-indigo">${esc(c.status || "—")}</span>
          </div>
          <div class="ai-section-body">
            ${c.idea ? `<p><strong>Ý tưởng:</strong> ${esc(c.idea)}</p>` : ""}
            ${c.how_it_works ? `<p><strong>Cách hoạt động:</strong> ${esc(c.how_it_works)}</p>` : ""}
            ${c.explanation ? `<p><strong>Tính đúng đắn:</strong> ${esc(c.explanation)}</p>` : ""}
            ${c.strengths?.length ? `<p><strong>Điểm mạnh:</strong></p>${listHtml(c.strengths)}` : ""}
            ${c.weaknesses?.length ? `<p><strong>Điểm yếu:</strong></p>${listHtml(c.weaknesses)}` : ""}
            ${c.failure_cases?.length ? `<p><strong>Dễ thất bại khi:</strong></p>${listHtml(c.failure_cases)}` : ""}
          </div>
        </div>
        ${subtasksHtml}
        ${optsHtml ? `<div style="margin-top:10px">${optsHtml}</div>` : ""}
        ${hintsHtml}
        ${roadmapHtml}`;
      renderMathIn(dom.markdownOverview);
    }

    // --- TAB 2: ĐỘ PHỨC TẠP ---
    if (dom.markdownComplexity) {
      dom.markdownComplexity.innerHTML = `
        <div class="ai-section-card">
          <div class="ai-section-header">
            <span class="ai-section-title"><i data-lucide="gauge" class="icon-xs text-cyan"></i>Đánh giá Time & Space</span>
          </div>
          <div class="ai-section-body">
            <p><strong>Time hiện tại:</strong> <span class="hsg-cx-pill kw-complexity">${mathText(cx.time_current || "—", true)}</span></p>
            <p><strong>Time kỳ vọng:</strong> <span class="hsg-cx-pill kw-success">${mathText(cx.time_expected || "—", true)}</span></p>
            <p><strong>Space Complexity:</strong> <span class="hsg-cx-pill kw-complexity">${mathText(cx.space || "—", true)}</span></p>
            ${cx.best_case || cx.worst_case ? `<p><strong>Tốt nhất / Xấu nhất:</strong> ${mathText(cx.best_case || "—", true)} / ${mathText(cx.worst_case || "—", true)}</p>` : ""}
            ${cx.variables_meaning ? `<p><strong>Ý nghĩa biến:</strong> ${mathText(cx.variables_meaning)}</p>` : ""}
            ${cx.constraint_check ? `<p><strong>Đối chiếu ràng buộc:</strong> ${mathText(cx.constraint_check)}</p>` : ""}
            ${cx.analysis ? `<p>${mathText(cx.analysis)}</p>` : ""}
          </div>
        </div>`;
      renderMathIn(dom.markdownComplexity);
    }

    // --- TAB 3: LỖI ---
    if (dom.markdownBugs) {
      if (!issues.length) {
        dom.markdownBugs.innerHTML = `<div class="ai-section-card"><div class="ai-section-body">Không phát hiện lỗi nghiêm trọng nào qua phân tích này.</div></div>`;
      } else {
        dom.markdownBugs.innerHTML = issues.map((it) => {
          const sev = String(it.severity || "MEDIUM").toLowerCase();
          const sevBadge = sev === "critical" || sev === "high" ? "pill-err" : sev === "medium" ? "pill-warn" : "badge-cyan";
          return `
            <div class="issue-card sev-${esc(sev)}">
              <div class="issue-card-head">
                <span class="badge ${sevBadge}">${esc(it.severity || "MEDIUM")}</span>
                <span class="badge badge-mono">${esc(it.type || "ISSUE")}</span>
                ${it.line != null ? `<span class="badge badge-indigo">Dòng ${esc(it.line)}</span>` : ""}
              </div>
              <div class="issue-title">${mathText(it.title || "Vấn đề cần chú ý")}</div>
              <div class="issue-meta">${mathText(it.description || "")}</div>
              ${it.example_case ? `<div class="issue-meta"><strong>Ví dụ gây lỗi:</strong> ${mathText(it.example_case)}</div>` : ""}
              ${it.suggestion ? `<div class="issue-meta"><strong>Cách sửa:</strong> ${mathText(it.suggestion)}</div>` : ""}
              ${it.fix_snippet ? `<pre class="issue-snippet">${esc(it.fix_snippet)}</pre>` : ""}
            </div>`;
        }).join("");
      }
    }

    // --- TAB 4: TEST SAI ---
    renderWrongTests(dom.wrongTestsContainer, wrongTests, "");

    // --- TAB 5: CODE 10/10 ---
    renderCodeViewer(HSG.state.lastOptimizedCode);
    if (dom.markdownCode) {
      const changes = Array.isArray(report.changes_summary) ? report.changes_summary : [];
      if (changes.length) {
        dom.markdownCode.innerHTML = `
          <div class="ai-section-card">
            <div class="ai-section-header"><span class="ai-section-title">Khác biệt chính so với code cũ</span></div>
            <div class="ai-section-body"><ul>${changes.map((x) => `<li>${mathText(x)}</li>`).join("")}</ul></div>
          </div>`;
        dom.markdownCode.classList.remove("hidden");
      } else {
        dom.markdownCode.classList.add("hidden");
      }
    }

    // --- TAB 6: SINH TEST ---
    const hasGenTest = Boolean(HSG.state.lastGenCpp.trim() || HSG.state.lastTrauCpp.trim());
    dom.tabBtnGenTest?.classList.toggle("hidden", !hasGenTest);
    renderGenTest(dom.genTestContainer, HSG.state.lastGenCpp, HSG.state.lastTrauCpp);

    if (sampleTests.length) {
      HSG.compiler.populateExtractedTestsDropdown(sampleTests);
    }

    // Restore tab
    let savedTab = HSG.storage?.getSavedAnalysisTab?.() || "overview";
    if (savedTab === "gentest" && !hasGenTest) savedTab = "overview";
    activateAnalysisTab(savedTab);
    HSG.utils.refreshIcons();

    return { meta, tests: sampleTests, bestCode: HSG.state.lastOptimizedCode, report };
  }

  // ============================================================
  // LEGACY MARKDOWN FALLBACK (cho lịch sử cũ hoặc khi Gemini trả MD)
  // ============================================================
  function parseLegacyMeta(md) {
    const meta = { score: null, total: 10, verdict: "", bigO: "", speed: "", topic: "", evaluationType: "STATIC_ANALYSIS" };
    const mScore = md.match(/\[SCORE\]\s*:\s*([\d.]+)\s*\/\s*([\d.]+)/i);
    if (mScore) { meta.score = parseFloat(mScore[1]); meta.total = parseFloat(mScore[2]) || 10; }
    const mVerdict = md.match(/\[VERDICT\]\s*:\s*([A-Za-z]+)/i);
    if (mVerdict) meta.verdict = mVerdict[1].toUpperCase();
    const mBigO = md.match(/\[BIGO\]\s*:\s*(.+)/i);
    if (mBigO) meta.bigO = mBigO[1].trim();
    const mSpeed = md.match(/\[SPEED\]\s*:\s*(.+)/i);
    if (mSpeed) meta.speed = mSpeed[1].trim();
    const mTopic = md.match(/\[TOPIC\]\s*:\s*(.+)/i);
    if (mTopic) meta.topic = mTopic[1].trim();
    return meta;
  }

  function renderLegacyMarkdown(md) {
    const dom = HSG.getDom();
    const meta = parseLegacyMeta(md);
    const bestMatch = md.match(/```cpp\s*\n([\s\S]*?)\n```/);
    const bestCode = bestMatch ? bestMatch[1] : "";

    HSG.state.rawMarkdownResult = md;
    HSG.state.sampleCppCode = bestCode;
    HSG.state.lastOptimizedCode = bestCode;
    HSG.state.lastParsedMeta = meta;

    renderScoreBanner(meta);
    renderComplexityCard(meta.bigO, "");
    if (dom.resultActions) dom.resultActions.classList.remove("hidden");
    if (dom.copySampleCodeBtn) dom.copySampleCodeBtn.disabled = !bestCode;
    dom.analysisTabsContainer?.classList.add("hidden");

    if (dom.markdownOutput) {
      dom.markdownOutput.classList.remove("hidden");
      renderMarkdownToHtml(dom.markdownOutput, md);
    }
    return { meta, bestCode, tests: [] };
  }

  // ============================================================
  // ERROR / LOADING / STREAM
  // ============================================================
  function clearError() {
    const dom = HSG.getDom();
    dom.errorBox?.classList.add("hidden");
    dom.rateLimitBanner?.classList.add("hidden");
  }

  function showError(title, msg, hint) {
    const dom = HSG.getDom();
    if (!dom.errorBox) return;
    dom.errorBox.classList.remove("hidden");
    if (dom.errorTitle) dom.errorTitle.textContent = title || "Lỗi";
    if (dom.errorMessage) dom.errorMessage.textContent = msg || "";
    if (dom.errorHint) {
      if (hint) { dom.errorHint.textContent = hint; dom.errorHint.classList.remove("hidden"); }
      else dom.errorHint.classList.add("hidden");
    }
  }

  function showLoading(show, text) {
    const dom = HSG.getDom();
    if (!dom.loadingBox) return;
    dom.loadingBox.classList.toggle("hidden", !show);
    if (show && dom.loadingElapsedText) {
      dom.loadingElapsedText.textContent = text || "Đang phân tích bài làm...";
    }
  }

  function showStreamBox(show) { HSG.getDom().streamLiveBox?.classList.toggle("hidden", !show); }

  function setStreamText(raw) {
    const dom = HSG.getDom();
    const s = String(raw || "");
    if (dom.streamCharsCount) dom.streamCharsCount.textContent = `${s.length} ký tự`;
    if (dom.streamRawPreview) {
      dom.streamRawPreview.textContent = s.length > 5000 ? "…" + s.slice(s.length - 5000) : s;
      dom.streamRawPreview.scrollTop = dom.streamRawPreview.scrollHeight;
    }
  }

  
  function resetAiPanelToEmpty() {
    const dom = HSG.getDom();
    clearError();
    showLoading(false);
    showStreamBox(false);
    dom.scoreSummaryBanner?.classList.add("hidden");
    dom.complexityCard?.classList.add("hidden");
    dom.resultActions?.classList.add("hidden");
    dom.analysisTabsContainer?.classList.add("hidden");
    dom.markdownOutput?.classList.add("hidden");
    dom.emptyStateBox?.classList.remove("hidden");
    HSG.state.rawAiText = "";
    HSG.state.rawMarkdownResult = "";
    HSG.state.sampleCppCode = "";
    HSG.state.lastOptimizedCode = "";
    HSG.state.lastGenCpp = "";
    HSG.state.lastTrauCpp = "";
    HSG.state.lastParsedMeta = null;
    HSG.state.lastParsedReport = null;
    HSG.compiler?.populateExtractedTestsDropdown?.([]);
  }

  function hideEmptyState() { HSG.getDom().emptyStateBox?.classList.add("hidden"); }

  function activateAnalysisTab(tab) {
    document.querySelectorAll("[data-analysis-tab]").forEach((b) => {
      const on = b.getAttribute("data-analysis-tab") === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.querySelectorAll("[data-analysis-panel]").forEach((p) => {
      p.classList.toggle("active", p.getAttribute("data-analysis-panel") === tab);
    });
    try { HSG.storage?.saveAnalysisTab?.(tab); } catch (_) {}
  }

  // ============================================================
  // MAIN ENTRY
  // ============================================================
  function renderEvaluationResult(rawText, opts) {
    const options = opts || {};
    clearError();
    hideEmptyState();
    HSG.state.rawAiText = String(rawText || "");

    const structured = tryParseStructuredJson(HSG.state.rawAiText);
    const result = structured
      ? renderStructuredReport(structured)
      : renderLegacyMarkdown(HSG.state.rawAiText);

    if (!options.silent) {
      const scroller = HSG.getDom().rightTabAi?.querySelector(".ai-result-scroll");
      if (scroller) scroller.scrollTop = 0;
    }
    return result;
  }

  HSG.renderer = {
    setHistoryPanelOpen,
    renderEvaluationResult,
    tryParseStructuredJson,
    renderMarkdownToHtml,
    renderMathIn,
    toggleCodeDiff,
    showError,
    clearError,
    showLoading,
    showStreamBox,
    setStreamText,
    hideEmptyState,
    resetAiPanelToEmpty,
    activateAnalysisTab,
  };
})(window);
