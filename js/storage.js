(function (global) {
  "use strict";

  const HSG = global.HSG;
  const K = HSG.STORAGE_KEYS;

  // ============================================================
  // PREFS
  // ============================================================
  function savePref(key, value) {
    try {
      if (typeof value === "boolean") localStorage.setItem(key, value ? "1" : "0");
      else if (value === "" || value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch (_) {}
  }

  function readPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function readBool(key, fallback) {
    const v = readPref(key, null);
    if (v === null) return fallback;
    return v === "1" || v === "true";
  }

  // ============================================================
  // DRAFT AUTOSAVE — debounce 500ms
  // ============================================================
  const scheduleDraftSave = HSG.utils.debounce(() => {
    HSG.sessions?.saveActiveDebounced?.();
    const dom = HSG.getDom();
    const payload = {
      cppCode: HSG.editor.getCppCode(),
      problemText: dom.problemTextarea?.value || "",
      stdin: dom.compilerStdin?.value || "",
      expected: dom.compilerExpectedOut?.value || "",
      savedAt: Date.now(),
    };
    try {
      localStorage.setItem(K.draft, JSON.stringify(payload));
      if (dom.autoSaveBadge) {
        dom.autoSaveBadge.classList.remove("hidden");
        clearTimeout(scheduleDraftSave._hideId);
        scheduleDraftSave._hideId = setTimeout(() => {
          dom.autoSaveBadge.classList.add("hidden");
        }, 1200);
      }
    } catch (_) {}
  }, 500);

  function restoreDraftFromStorage() {
    try {
      const raw = localStorage.getItem(K.draft);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;

      const dom = HSG.getDom();
      if (data.cppCode) HSG.editor.setCppCode(data.cppCode, true);
      if (data.problemText && dom.problemTextarea) {
        dom.problemTextarea.value = data.problemText;
      }
      if (data.stdin && dom.compilerStdin) {
        dom.compilerStdin.value = data.stdin;
      }
      if (data.expected && dom.compilerExpectedOut) {
        dom.compilerExpectedOut.value = data.expected;
        if (data.expected.trim()) dom.expectedWrap?.classList.remove("hidden");
      }
    } catch (_) {}
  }

  // ============================================================
  // SETTINGS RESTORE
  // ============================================================
  function restoreSettingsFromStorage() {
    const dom = HSG.getDom();

    const apiKey = readPref(K.apiKey, "");
    if (apiKey && dom.geminiApiKeyInput) {
      dom.geminiApiKeyInput.value = apiKey;
      dom.apiSavedBadge?.classList.remove("hidden");
    }
    updateApiStatusIndicator(!!apiKey);

    const savedModel = readPref(K.model, HSG.CONSTANTS.DEFAULT_MODEL_ID);
    if (savedModel && dom.geminiModelSelect) {
      dom.geminiModelSelect.value = savedModel;
    }

    if (dom.cppStandardSelect) {
      dom.cppStandardSelect.value = readPref(K.cppStd, "C++17");
    }
    if (dom.deepThinkCheckbox) {
      dom.deepThinkCheckbox.checked = readBool(K.deepThink, false);
    }
    if (dom.progressiveHintsCheckbox) {
      dom.progressiveHintsCheckbox.checked = readBool(K.hints, false);
    }
    if (dom.genTestCheckbox) {
      dom.genTestCheckbox.checked = readBool(K.genTest, true);
    }

    if (dom.compilerOptCheckbox) {
      dom.compilerOptCheckbox.checked = readBool(K.compilerOpt, false);
    }
    if (dom.compilerStrictCheckbox) {
      dom.compilerStrictCheckbox.checked = readBool(K.compilerStrict, true);
    }
    if (dom.compilerSanitizerCheckbox) {
      dom.compilerSanitizerCheckbox.checked = readBool(K.compilerSanitizer, false);
    }

    if (dom.compilerEndpointInput) {
      dom.compilerEndpointInput.value = readPref(
        K.compilerUrl,
        HSG.CONSTANTS.WANDBOX_ENDPOINT
      );
    }
    if (dom.compilerIdInput) {
      dom.compilerIdInput.value = readPref(
        K.compilerId,
        HSG.CONSTANTS.DEFAULT_COMPILER_ID
      );
    }

    if (dom.compilerModeSelect) {
      const m = readPref(K.compilerMode, "auto");
      dom.compilerModeSelect.value = ["auto", "local", "gcc-head"].includes(m)
        ? m
        : "auto";
    }

    // Code font size (tùy chọn mới)
    const savedFs = parseFloat(
      readPref(K.codeFontSize, String(HSG.CONSTANTS.CODE_FONT_DEFAULT))
    );
    if (isFinite(savedFs)) {
      HSG.editor?.setCodeFontSize?.(savedFs, true);
    }

    HSG.gemini?.updateModelNote?.();
    HSG.gemini?.updateThinkingModeDescription?.();
  }

  function updateApiStatusIndicator(hasKey) {
    const dom = HSG.getDom();
    if (dom.headerApiStatusBtn) {
      dom.headerApiStatusBtn.classList.toggle("has-key", !!hasKey);
    }
    if (dom.headerApiStatusText) {
      dom.headerApiStatusText.textContent = hasKey ? "API OK" : "Chưa có Key";
    }
    if (dom.systemStatusDot) {
      dom.systemStatusDot.classList.toggle("bg-emerald", !!hasKey);
      dom.systemStatusDot.classList.toggle("bg-amber", !hasKey);
    }
    if (dom.systemStatusText) {
      dom.systemStatusText.textContent = hasKey ? "Sẵn sàng" : "Thiếu Key";
    }
  }

  // ============================================================
  // HISTORY MIGRATION (đảm bảo tương thích dữ liệu cũ)
  // ============================================================
  function normalizeHistoryItem(it) {
    if (!it || typeof it !== "object") return null;
    return {
      id: String(it.id || "h_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
      createdAt: it.createdAt || new Date().toISOString(),
      modelId: String(it.modelId || ""),
      score: typeof it.score === "number" && isFinite(it.score) ? it.score : null,
      total: typeof it.total === "number" && isFinite(it.total) ? it.total : 10,
      verdict: String(it.verdict || "—"),
      bigO: String(it.bigO || ""),
      algorithm: String(it.algorithm || ""),
      evaluationType: String(it.evaluationType || ""),
      issueTypes: Array.isArray(it.issueTypes) ? it.issueTypes.map(String) : [],
      topic: String(it.topic || "Khác"),
      problemTitle: String(it.problemTitle || "(không có tiêu đề)"),
      problemPreview: String(it.problemPreview || ""),
      problemText: String(it.problemText || ""),
      cppCode: String(it.cppCode || ""),
      markdownText: String(it.markdownText || ""),
    };
  }

  function saveHistoryToStorage() {
    try {
      const arr = (HSG.state.historyItems || []).slice(
        0,
        HSG.CONSTANTS.MAX_HISTORY_ITEMS
      );
      localStorage.setItem(K.history, JSON.stringify(arr));
    } catch (_) {}
    renderHistoryBadgeAndList();
  }

  function loadHistoryFromStorage() {
    try {
      const raw = localStorage.getItem(K.history);
      const arr = raw ? JSON.parse(raw) : [];
      HSG.state.historyItems = Array.isArray(arr)
        ? arr.map(normalizeHistoryItem).filter(Boolean)
        : [];
    } catch (_) {
      HSG.state.historyItems = [];
    }
    renderHistoryBadgeAndList();
  }

  function deleteHistoryItem(id) {
    const before = HSG.state.historyItems.length;
    HSG.state.historyItems = HSG.state.historyItems.filter((x) => x.id !== id);
    if (HSG.state.historyItems.length !== before) {
      saveHistoryToStorage();
      HSG.utils.showToast("Đã xóa bài khỏi lịch sử.");
    }
  }

  // ============================================================
  // RENDER HISTORY LIST + STATS + MULTI FILTERS
  // ============================================================
  function renderHistoryBadgeAndList() {
    const dom = HSG.getDom();
    const items = HSG.state.historyItems || [];

    if (dom.historyCountBadge) {
      dom.historyCountBadge.textContent = `(${items.length})`;
    }
    if (dom.historyTotalBadge) {
      dom.historyTotalBadge.textContent = `${items.length} bài`;
    }

    // Topic stats strip (giới hạn 8 chip để gọn)
    if (dom.topicStatsStrip) {
      if (!items.length) {
        dom.topicStatsStrip.classList.add("hidden");
        dom.topicStatsStrip.innerHTML = "";
      } else {
        const topicCount = {};
        items.forEach((it) => {
          const t = it.topic || "Khác";
          topicCount[t] = (topicCount[t] || 0) + 1;
        });
        const sorted = Object.entries(topicCount)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8);
        dom.topicStatsStrip.innerHTML = sorted
          .map(
            ([t, c]) =>
              `<span class="topic-stat-chip">${HSG.utils.escapeHtml(t)} · ${c}</span>`
          )
          .join("");
        dom.topicStatsStrip.classList.remove("hidden");
      }
    }

    // Topic filter dropdown
    if (dom.historyTopicFilter) {
      const cur = dom.historyTopicFilter.value || "ALL";
      const topics = Array.from(
        new Set(items.map((it) => it.topic || "Khác"))
      ).sort();
      const opts = [
        `<option value="ALL">Chủ đề (${items.length})</option>`,
      ].concat(
        topics.map((t) => {
          const c = items.filter((it) => (it.topic || "Khác") === t).length;
          return `<option value="${HSG.utils.escapeHtml(t)}">${HSG.utils.escapeHtml(t)} (${c})</option>`;
        })
      );
      dom.historyTopicFilter.innerHTML = opts.join("");
      dom.historyTopicFilter.value =
        topics.includes(cur) || cur === "ALL" ? cur : "ALL";
    }

    if (!dom.historyListContainer) return;

    const q = (dom.historySearchInput?.value || "").trim().toLowerCase();
    const topicFilter = dom.historyTopicFilter?.value || "ALL";
    const scoreFilter = dom.historyScoreFilter?.value || "ALL";
    const timeFilter = dom.historyTimeFilter?.value || "ALL";
    const now = Date.now();

    const filtered = items.filter((it) => {
      if (q) {
        const hay = `${it.problemTitle} ${it.problemPreview} ${it.algorithm} ${it.topic}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (topicFilter !== "ALL" && (it.topic || "Khác") !== topicFilter) return false;

      if (scoreFilter !== "ALL") {
        const sc = typeof it.score === "number" ? it.score : -1;
        if (scoreFilter === "HIGH" && sc < 8) return false;
        if (scoreFilter === "MED" && (sc < 5 || sc >= 8)) return false;
        if (scoreFilter === "LOW" && (sc < 0 || sc >= 5)) return false;
      }

      if (timeFilter !== "ALL" && it.createdAt) {
        const ts = new Date(it.createdAt).getTime();
        if (isFinite(ts)) {
          const diffDays = (now - ts) / 86400000;
          if (timeFilter === "TODAY" && diffDays > 1) return false;
          if (timeFilter === "7D" && diffDays > 7) return false;
          if (timeFilter === "30D" && diffDays > 30) return false;
        }
      }
      return true;
    });

    if (!filtered.length) {
      dom.historyListContainer.innerHTML = items.length
        ? `<div class="muted-sm" style="padding:20px;text-align:center">Không tìm thấy bài phù hợp với bộ lọc hiện tại.</div>`
        : `<div class="muted-sm" style="padding:20px;text-align:center">Chưa có bài nào trong lịch sử luyện tập.</div>`;
      return;
    }

    const esc = HSG.utils.escapeHtml;
    dom.historyListContainer.innerHTML = filtered
      .map((it) => {
        const sc = typeof it.score === "number" ? `${it.score.toFixed(1)}/${it.total || 10}` : "—";
        const v = it.verdict || "—";
        const vCls =
          v === "AC" || v === "EXCELLENT"
            ? "verdict-ac"
            : v === "WA" || v === "WRONG_ANSWER" || v === "TLE"
            ? "verdict-wa"
            : v === "CE" || v === "PARTIAL" || v === "NEEDS_OPTIMIZATION"
            ? "verdict-ce"
            : "verdict-re";
        const date = it.createdAt
          ? new Date(it.createdAt).toLocaleString("vi-VN", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "";
        const algoLabel = it.algorithm || it.bigO || "";
        return `
          <article class="history-item">
            <div class="history-item-top">
              <div class="history-item-meta">
                <span class="verdict-badge ${vCls}">${esc(v)}</span>
                <span class="badge-mono">${esc(sc)}</span>
                <span class="badge-pill badge-cyan">${esc(it.topic || "Khác")}</span>
              </div>
              <span class="muted-sm" style="font-size:0.68rem;white-space:nowrap">${esc(date)}</span>
            </div>
            <div class="history-item-title">${esc(it.problemTitle || "(không có tiêu đề)")}</div>
            <div class="history-item-footer">
              <span class="history-item-algo" title="${esc(algoLabel)}">${esc(algoLabel || "Chưa ghi rõ thuật toán")}</span>
              <div class="history-item-actions">
                <button type="button" class="pill-btn-cyan" data-history-open="${esc(it.id)}" title="Xem lại đánh giá AI">Xem</button>
                <button type="button" class="pill-btn-neutral" data-history-restore-code="${esc(it.id)}" title="Nạp lại code & đề bài">Nạp</button>
                <button type="button" class="icon-btn-xs icon-btn-danger" data-history-delete="${esc(it.id)}" title="Xóa bài này" aria-label="Xóa bài">
                  <i data-lucide="trash-2" class="icon-xs"></i>
                </button>
              </div>
            </div>
          </article>`;
      })
      .join("");

    HSG.utils.refreshIcons();
  }

  // ============================================================
  // EXPORT / IMPORT JSON (tuyệt đối KHÔNG xuất API Key)
  // ============================================================
  function handleExportHistoryJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      items: HSG.state.historyItems,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hsg-cpp-history-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    HSG.utils.showToast(`Đã xuất ${payload.items.length} bài (không kèm API Key).`);
  }

  function handleImportHistoryJson(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        const incomingRaw = Array.isArray(data.items)
          ? data.items
          : Array.isArray(data)
          ? data
          : [];
        const incoming = incomingRaw.map(normalizeHistoryItem).filter(Boolean);
        if (!incoming.length) {
          HSG.utils.showToast("File JSON không có bài nào.");
          return;
        }
        const existing = new Map(
          HSG.state.historyItems.map((it) => [it.id, it])
        );
        incoming.forEach((it) => existing.set(it.id, it));
        HSG.state.historyItems = Array.from(existing.values())
          .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
          .slice(0, HSG.CONSTANTS.MAX_HISTORY_ITEMS);
        saveHistoryToStorage();
        HSG.utils.showToast(`Đã nhập ${incoming.length} bài từ JSON.`);
      } catch (err) {
        HSG.utils.showToast("JSON không hợp lệ: " + (err.message || "lỗi đọc"));
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function clearAllHistory() {
    if (HSG.state.historyItems.length && !global.confirm("Bạn chắc chắn muốn xóa toàn bộ lịch sử luyện tập?")) {
      return;
    }
    HSG.state.historyItems = [];
    saveHistoryToStorage();
    HSG.utils.showToast("Đã xóa toàn bộ lịch sử.");
  }

  const ANALYSIS_TAB_KEY = "hsg_cpp_grader_analysis_tab_v1";
  function saveAnalysisTab(tab) {
    try { if (tab) localStorage.setItem(ANALYSIS_TAB_KEY, tab); } catch (_) {}
  }
  function getSavedAnalysisTab() {
    try { return localStorage.getItem(ANALYSIS_TAB_KEY) || "overview"; }
    catch (_) { return "overview"; }
  }

  
  // ============================================================
  // PERSONAL LEARNING ANALYTICS (100% tính từ dữ liệu lịch sử thật)
  // ============================================================
  function renderLearningAnalytics() {
    const panel = document.getElementById("historyAnalyticsPanel");
    if (!panel) return;
    const items = HSG.state.historyItems || [];
    const esc = HSG.utils.escapeHtml;

    if (!items.length) {
      panel.innerHTML = `<div class="muted-sm" style="padding:20px;text-align:center">Chưa có dữ liệu luyện tập. Hãy chấm ít nhất 1 bài để xem biểu đồ tiến bộ.</div>`;
      return;
    }

    const scored = items.filter((x) => typeof x.score === "number" && isFinite(x.score));
    const avg = scored.length ? scored.reduce((s, x) => s + x.score, 0) / scored.length : 0;
    const best = scored.length ? Math.max(...scored.map((x) => x.score)) : 0;
    const highRate = scored.length ? Math.round((scored.filter((x) => x.score >= 8).length / scored.length) * 100) : 0;

    // SVG Progress Chart (tối đa 12 bài gần nhất theo thứ tự cũ → mới)
    const recent = scored.slice(0, 12).reverse();
    let chartHtml = "";
    if (recent.length >= 2) {
      const w = 380, h = 92, pad = 12;
      const pts = recent.map((it, idx) => {
        const x = pad + (idx / (recent.length - 1)) * (w - pad * 2);
        const y = h - pad - Math.max(0, Math.min(1, it.score / (it.total || 10))) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const dots = recent.map((it, idx) => {
        const x = pad + (idx / (recent.length - 1)) * (w - pad * 2);
        const y = h - pad - Math.max(0, Math.min(1, it.score / (it.total || 10))) * (h - pad * 2);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="#22D3EE"><title>${esc(it.problemTitle)}: ${it.score}/10</title></circle>`;
      }).join("");
      chartHtml = `
        <div class="analytics-card">
          <div class="analytics-card-title">Biểu đồ điểm (${recent.length} bài gần nhất)</div>
          <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:96px;display:block">
            <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="rgba(148,163,184,0.2)" />
            <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="rgba(16,185,129,0.25)" stroke-dasharray="4 4" />
            <polyline fill="none" stroke="#06B6D4" stroke-width="2" points="${pts.join(" ")}" />
            ${dots}
          </svg>
        </div>`;
    }

    // Topic breakdown
    const topicMap = {};
    items.forEach((it) => {
      const t = it.topic || "Khác";
      if (!topicMap[t]) topicMap[t] = { count: 0, sum: 0, scored: 0 };
      topicMap[t].count++;
      if (typeof it.score === "number") { topicMap[t].sum += it.score; topicMap[t].scored++; }
    });
    const topicsHtml = Object.entries(topicMap)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .map(([name, st]) => {
        const pct = Math.round((st.count / items.length) * 100);
        const tAvg = st.scored ? (st.sum / st.scored).toFixed(1) : "—";
        return `<div class="analytics-bar-row">
          <div class="analytics-bar-head"><span>${esc(name)}</span><span>${st.count} bài · TB ${tAvg}</span></div>
          <div class="analytics-bar-track"><div class="analytics-bar-fill" style="width:${pct}%"></div></div>
        </div>`;
      }).join("");

    // Issue types breakdown
    const issueMap = {};
    items.forEach((it) => {
      (it.issueTypes || []).forEach((ty) => {
        issueMap[ty] = (issueMap[ty] || 0) + 1;
      });
    });
    const issuesList = Object.entries(issueMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const issuesHtml = issuesList.length
      ? `<div class="analytics-card">
          <div class="analytics-card-title">Lỗi thường gặp</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${issuesList.map(([ty, c]) => `<span class="badge pill-warn">${esc(ty)} · ${c}</span>`).join("")}
          </div>
        </div>`
      : "";

    panel.innerHTML = `
      <div class="analytics-kpi-grid">
        <div class="analytics-kpi-card"><span class="analytics-kpi-label">Tổng bài</span><span class="analytics-kpi-val">${items.length}</span></div>
        <div class="analytics-kpi-card"><span class="analytics-kpi-label">Điểm TB</span><span class="analytics-kpi-val">${scored.length ? avg.toFixed(1) : "—"}</span></div>
        <div class="analytics-kpi-card"><span class="analytics-kpi-label">Cao nhất</span><span class="analytics-kpi-val text-emerald">${scored.length ? best.toFixed(1) : "—"}</span></div>
        <div class="analytics-kpi-card"><span class="analytics-kpi-label">Tỉ lệ ≥ 8.0</span><span class="analytics-kpi-val text-cyan">${highRate}%</span></div>
      </div>
      ${chartHtml}
      <div class="analytics-card">
        <div class="analytics-card-title">Phân bố chủ đề</div>
        ${topicsHtml}
      </div>
      ${issuesHtml}`;
  }

  HSG.storage = {
    savePref,
    readPref,
    readBool,
    scheduleDraftSave,
    restoreDraftFromStorage,
    restoreSettingsFromStorage,
    updateApiStatusIndicator,
    saveHistoryToStorage,
    loadHistoryFromStorage,
    deleteHistoryItem,
    renderHistoryBadgeAndList,
    renderLearningAnalytics,
    handleExportHistoryJson,
    handleImportHistoryJson,
    clearAllHistory,
    saveAnalysisTab,
    getSavedAnalysisTab,
  };
})(window);
