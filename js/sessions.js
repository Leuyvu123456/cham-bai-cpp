(function (global) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});
  const SESSIONS_KEY = "hsg_cpp_grader_sessions_v1";
  const MAX_SESSIONS = 12;

  let _sessions = [];
  let _activeId = null;

  function makeId() {
    return "s_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  function createSessionObject(name, data) {
    return {
      id: makeId(),
      name: String(name || "main.cpp").slice(0, 28),
      cppCode: String(data?.cppCode ?? HSG.DEFAULT_TEMPLATE),
      problemText: String(data?.problemText ?? ""),
      stdin: String(data?.stdin ?? ""),
      expected: String(data?.expected ?? ""),
      aiRawText: String(data?.aiRawText ?? ""),
      updatedAt: Date.now(),
    };
  }

  function persist() {
    try {
      localStorage.setItem(
        SESSIONS_KEY,
        JSON.stringify({ activeId: _activeId, sessions: _sessions })
      );
    } catch (_) {}
  }

  function captureActiveIntoMemory() {
    const cur = _sessions.find((s) => s.id === _activeId);
    if (!cur) return;
    const dom = HSG.getDom();
    cur.cppCode = HSG.editor.getCppCode();
    cur.problemText = dom.problemTextarea?.value || "";
    cur.stdin = dom.compilerStdin?.value || "";
    cur.expected = dom.compilerExpectedOut?.value || "";
    cur.aiRawText = HSG.state.rawAiText || "";
    cur.updatedAt = Date.now();
  }

  function applySessionToUI(session) {
    if (!session) return;
    const dom = HSG.getDom();
    HSG.editor.setCppCode(session.cppCode || "", true);
    if (dom.problemTextarea) dom.problemTextarea.value = session.problemText || "";
    if (dom.compilerStdin) dom.compilerStdin.value = session.stdin || "";
    if (dom.compilerExpectedOut) dom.compilerExpectedOut.value = session.expected || "";
    if (dom.expectedWrap) {
      dom.expectedWrap.classList.toggle("hidden", !(session.expected || "").trim());
    }
    HSG.state.lastRunResult = null;
    // Khôi phục hoặc làm sạch trạng thái Terminal & AI Dashboard theo đúng tab
    dom.compilerStdoutWrap?.classList.add("hidden");
    dom.compilerStderrWrap?.classList.add("hidden");
    dom.compilerOutputDiffWrap?.classList.add("hidden");
    dom.compilerBatchSummary?.classList.add("hidden");
    dom.compilerVerdictBadge?.classList.add("hidden");
    dom.compilerEngineBadge?.classList.add("hidden");
    dom.compilerEmptyPlaceholder?.classList.remove("hidden");
    if (dom.compilerRuntimeMeta) dom.compilerRuntimeMeta.textContent = "";
    if (dom.compilerStatusPill) dom.compilerStatusPill.textContent = "Sẵn sàng";
    if (session.aiRawText && session.aiRawText.trim()) {
      try { HSG.renderer?.renderEvaluationResult?.(session.aiRawText, { silent: true }); } catch (_) {}
    } else {
      HSG.renderer?.resetAiPanelToEmpty?.();
    }
    HSG.utils.refreshCmEditor();
  }

  function renderTabs() {
    const bar = document.getElementById("sessionTabsBar");
    if (!bar) return;
    const esc = HSG.utils.escapeHtml;

    const tabsHtml = _sessions
      .map((s) => {
        const active = s.id === _activeId ? " active" : "";
        const canClose = _sessions.length > 1;
        return `
          <div class="session-tab${active}" data-session-id="${esc(s.id)}" role="tab" aria-selected="${s.id === _activeId}" title="Nhấp đúp để đổi tên bài">
            <i data-lucide="file-code-2" class="icon-xs"></i>
            <span class="session-tab-name">${esc(s.name)}</span>
            ${canClose ? `<button type="button" class="session-tab-close" data-session-close="${esc(s.id)}" title="Đóng tab" aria-label="Đóng tab">×</button>` : ""}
          </div>`;
      })
      .join("");

    bar.innerHTML =
      tabsHtml +
      (_sessions.length < MAX_SESSIONS
        ? `<button type="button" id="addSessionTabBtn" class="session-tab-add" title="Thêm bài mới (tối đa ${MAX_SESSIONS} tab)" aria-label="Thêm bài mới">+</button>`
        : "");

    HSG.utils.refreshIcons();
  }

  function switchTo(id) {
    if (id === _activeId) return;
    const target = _sessions.find((s) => s.id === id);
    if (!target) return;
    captureActiveIntoMemory();
    _activeId = target.id;
    applySessionToUI(target);
    persist();
    renderTabs();
  }

  function addSession() {
    if (_sessions.length >= MAX_SESSIONS) {
      HSG.utils.showToast(`Đã đạt tối đa ${MAX_SESSIONS} bài mở cùng lúc.`);
      return;
    }
    captureActiveIntoMemory();
    const nextNum = _sessions.length + 1;
    const s = createSessionObject(`bai${nextNum}.cpp`, { cppCode: HSG.DEFAULT_TEMPLATE });
    _sessions.push(s);
    _activeId = s.id;
    applySessionToUI(s);
    persist();
    renderTabs();
    HSG.utils.showToast(`Đã tạo bài mới: ${s.name}`);
  }

  function closeSession(id) {
    if (_sessions.length <= 1) return;
    const idx = _sessions.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const target = _sessions[idx];
    if (target.cppCode.trim() && target.cppCode.trim() !== HSG.DEFAULT_TEMPLATE.trim()) {
      if (!global.confirm(`Đóng tab "${target.name}"? Code trong tab này sẽ bị bỏ.`)) return;
    }
    _sessions.splice(idx, 1);
    if (_activeId === id) {
      const next = _sessions[Math.max(0, idx - 1)];
      _activeId = next.id;
      applySessionToUI(next);
    }
    persist();
    renderTabs();
  }

  function renameSession(id) {
    const target = _sessions.find((s) => s.id === id);
    if (!target) return;
    const next = global.prompt("Nhập tên bài / file C++:", target.name);
    if (!next || !next.trim()) return;
    target.name = next.trim().slice(0, 28);
    persist();
    renderTabs();
  }

  const saveActiveDebounced = HSG.utils.debounce(() => {
    captureActiveIntoMemory();
    persist();
  }, 600);

  function bindEvents() {
    const bar = document.getElementById("sessionTabsBar");
    if (!bar) return;

    bar.addEventListener("click", (e) => {
      const closeBtn = e.target.closest("[data-session-close]");
      if (closeBtn) {
        e.stopPropagation();
        closeSession(closeBtn.getAttribute("data-session-close"));
        return;
      }
      if (e.target.closest("#addSessionTabBtn")) {
        addSession();
        return;
      }
      const tab = e.target.closest("[data-session-id]");
      if (tab) switchTo(tab.getAttribute("data-session-id"));
    });

    bar.addEventListener("dblclick", (e) => {
      const tab = e.target.closest("[data-session-id]");
      if (tab) renameSession(tab.getAttribute("data-session-id"));
    });
  }

  function init() {
    try {
      const raw = localStorage.getItem(SESSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sessions) && parsed.sessions.length) {
          _sessions = parsed.sessions.slice(0, MAX_SESSIONS);
          _activeId = _sessions.some((s) => s.id === parsed.activeId)
            ? parsed.activeId
            : _sessions[0].id;
        }
      }
    } catch (_) {}

    // Migration an toàn từ draft cũ nếu chưa có sessions
    if (!_sessions.length) {
      let legacyDraft = null;
      try {
        const dRaw = localStorage.getItem(HSG.STORAGE_KEYS.draft);
        if (dRaw) legacyDraft = JSON.parse(dRaw);
      } catch (_) {}
      const first = createSessionObject("main.cpp", legacyDraft || {});
      _sessions = [first];
      _activeId = first.id;
      persist();
    }

    const active = _sessions.find((s) => s.id === _activeId);
    applySessionToUI(active);
    renderTabs();
    bindEvents();
  }

  HSG.sessions = {
    init,
    saveActiveDebounced,
    addSession,
    switchTo,
    getActiveName: () => (_sessions.find((s) => s.id === _activeId) || {}).name || "main.cpp",
    setActiveAiResult: (raw) => {
      const cur = _sessions.find((s) => s.id === _activeId);
      if (cur) { cur.aiRawText = String(raw || ""); cur.updatedAt = Date.now(); persist(); }
    },
  };
})(window);
