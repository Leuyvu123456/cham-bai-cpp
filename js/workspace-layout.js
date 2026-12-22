/**
 * workspace-layout.js — Three-Panel Coding Workspace Controller (Master Prompt V3).
 *
 * Bố cục mặc định BẮT BUỘC:
 *   CỘT 1 (TRÁI, 27%):  Đề bài | Lịch sử (liên kết trực tiếp CP Tracker / aiCache)
 *   CỘT 2 (GIỮA, 46%):  Code Editor (70% cao) ── horizontal divider ── Input/Output (30% cao)
 *   CỘT 3 (PHẢI, 27%):  AI Review (Aura Circular Score + 7 Tab nhận xét + Compiler/Tests)
 *
 * Tính năng:
 * - 2 divider dọc + 1 divider ngang kéo mượt bằng pointer events, hover sáng #3B82F6.
 * - Focus Mode: balanced | problem | editor | ai (Alt+0 / Alt+1 / Alt+2 / Alt+3).
 * - Click lỗi ở Cột 3 -> jump chính xác đến dòng trong Code Editor ở Cột 2 (chỉ khi có line number rõ ràng).
 * - Performance-first: Chỉ lưu thông số layout nhỏ vào localStorage, không re-init editor, không làm mất SSE/IO.
 */

(function (global) {
  "use strict";

  const STORAGE_KEY = "hsg_v3_workspace_layout";
  const DEFAULT_LAYOUT = Object.freeze({
    leftPct: 27,
    rightPct: 27,
    centerEditorPct: 70,
    focusMode: "balanced"
  });

  let _state = { ...DEFAULT_LAYOUT };
  let _initialized = false;
  let _root = null;

  function clamp(num, min, max) {
    const n = Number(num);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
  }

  function loadLayout() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_LAYOUT };
      const parsed = JSON.parse(raw);
      return {
        leftPct: clamp(parsed.leftPct, 16, 42),
        rightPct: clamp(parsed.rightPct, 18, 44),
        centerEditorPct: clamp(parsed.centerEditorPct, 35, 85),
        focusMode: ["balanced", "problem", "editor", "ai"].includes(parsed.focusMode)
          ? parsed.focusMode
          : "balanced"
      };
    } catch {
      return { ...DEFAULT_LAYOUT };
    }
  }

  function saveLayout() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          leftPct: _state.leftPct,
          rightPct: _state.rightPct,
          centerEditorPct: _state.centerEditorPct,
          focusMode: _state.focusMode
        }));
      }
    } catch {
      // ignore storage quota
    }
  }

  function normalizeColumnPcts(left, right) {
    let l = clamp(left, 16, 42);
    let r = clamp(right, 18, 44);
    const minCenter = 28;
    if (l + r > 100 - minCenter) {
      const overflow = (l + r) - (100 - minCenter);
      if (l >= r) l = clamp(l - overflow, 16, 42);
      else r = clamp(r - overflow, 18, 44);
    }
    return { leftPct: l, rightPct: r };
  }

  function applyLayoutToDom() {
    if (!_root) return;
    _root.setAttribute("data-focus-mode", _state.focusMode);
    _root.style.setProperty("--v3-left-pct", `${_state.leftPct}%`);
    _root.style.setProperty("--v3-right-pct", `${_state.rightPct}%`);
    _root.style.setProperty("--v3-center-editor-pct", `${_state.centerEditorPct}%`);

    document.querySelectorAll("[data-v3-focus]").forEach((btn) => {
      const active = btn.getAttribute("data-v3-focus") === _state.focusMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const dLeft = document.getElementById("v3-divider-left");
    const dRight = document.getElementById("v3-divider-right");
    const dHoriz = document.getElementById("v3-divider-horiz");
    if (dLeft) dLeft.setAttribute("aria-valuenow", String(Math.round(_state.leftPct)));
    if (dRight) dRight.setAttribute("aria-valuenow", String(Math.round(_state.rightPct)));
    if (dHoriz) dHoriz.setAttribute("aria-valuenow", String(Math.round(_state.centerEditorPct)));
  }

  function setFocusMode(mode) {
    const valid = ["balanced", "problem", "editor", "ai"].includes(mode) ? mode : "balanced";
    _state.focusMode = valid;
    applyLayoutToDom();
    saveLayout();
  }

  function resetLayout() {
    _state = { ...DEFAULT_LAYOUT };
    applyLayoutToDom();
    saveLayout();
  }

  /**
   * Trích xuất số dòng rõ ràng từ chuỗi vị trí lỗi do AI trả về (vd: "line 14", "dòng 14", "L14", ":14").
   * Không bao giờ đoán nếu không có số dòng cụ thể.
   */
  function extractExplicitLineNumber(locationText) {
    const s = String(locationText || "");
    if (!s) return null;
    const patterns = [
      /(?:line|dòng|dong)\s*#?\s*(\d{1,5})/i,
      /\bL(\d{1,5})\b/,
      /:(\d{1,5})\b/
    ];
    for (const rx of patterns) {
      const m = s.match(rx);
      if (m && m[1]) {
        const n = Number(m[1]);
        if (Number.isInteger(n) && n >= 1 && n <= 100000) return n;
      }
    }
    return null;
  }

  /**
   * Chuyển con trỏ và cuộn mượt Code Editor tới đúng dòng lỗi được chọn.
   */
  function jumpToEditorLine(lineNumber) {
    const editor = document.getElementById("code-editor");
    if (!editor || !Number.isInteger(lineNumber) || lineNumber < 1) return false;
    const lines = String(editor.value || "").split("\n");
    const targetLine = Math.min(lineNumber, Math.max(1, lines.length));
    let charIndex = 0;
    for (let i = 0; i < targetLine - 1; i += 1) {
      charIndex += lines[i].length + 1;
    }
    const lineLen = (lines[targetLine - 1] || "").length;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(charIndex, charIndex + lineLen);

    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 21;
    editor.scrollTop = Math.max(0, (targetLine - 4) * lineHeight);

    const highlightLayer = document.getElementById("code-highlight-layer");
    if (highlightLayer) highlightLayer.scrollTop = editor.scrollTop;
    const gutter = document.querySelector(".editor-gutter");
    if (gutter) gutter.scrollTop = editor.scrollTop;

    const activeLine = document.getElementById("editor-active-line");
    if (activeLine) {
      activeLine.classList.add("is-jump-flash");
      setTimeout(() => activeLine.classList.remove("is-jump-flash"), 900);
    }

    if (_state.focusMode === "ai" || _state.focusMode === "problem") {
      setFocusMode("balanced");
    }
    return true;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Render danh sách lịch sử ở Cột 1 (Tab Lịch sử) từ dữ liệu thật có sẵn trong appState / localStorage.
   * Không tạo dữ liệu giả, không tạo kho lưu trữ song song.
   */
  function renderLeftHistoryList(container) {
    if (!container) return;
    let stateObj = null;
    try {
      const raw = global.localStorage && global.localStorage.getItem("hsg_tin_tracker_state_v1");
      if (raw) stateObj = JSON.parse(raw);
    } catch {
      stateObj = null;
    }
    if (!stateObj && global._appState) stateObj = global._appState;

    const aiCache = (stateObj && stateObj.aiCache && typeof stateObj.aiCache === "object") ? stateObj.aiCache : {};
    const notes = (stateObj && stateObj.problemNotes && typeof stateObj.problemNotes === "object") ? stateObj.problemNotes : {};
    const bookmarks = (stateObj && Array.isArray(stateObj.bookmarks)) ? stateObj.bookmarks : [];

    const cacheEntries = Object.entries(aiCache)
      .map(([key, entry]) => ({ key, ...(entry || {}) }))
      .sort((a, b) => String(b.cachedAt || "").localeCompare(String(a.cachedAt || "")));

    const noteKeys = Object.keys(notes);

    if (cacheEntries.length === 0 && noteKeys.length === 0 && bookmarks.length === 0) {
      container.innerHTML = `
        <div class="v3-history-empty">
          <p class="v3-history-empty-title">Chưa có lịch sử chấm bài</p>
          <p class="field-hint">Sau khi chạy <strong>Analyze</strong> hoặc lưu ghi chú trong CP Tracker, các phiên làm bài thật sẽ hiển thị tại đây.</p>
        </div>
      `;
      return;
    }

    const aiRows = cacheEntries.map((item) => {
      const score = item.data && item.data.score !== null && item.data.score !== undefined
        ? `${item.data.score}/10`
        : "--/10";
      const verdict = (item.data && item.data.verdict) ? item.data.verdict : "AI_INFERRED";
      const model = item.modelUsed || "unknown";
      const timeStr = item.cachedAt ? new Date(item.cachedAt).toLocaleString("vi-VN") : "";
      const summary = (item.data && item.data.summary) ? item.data.summary.slice(0, 110) : "Không có tóm tắt.";
      return `
        <div class="v3-history-item">
          <div class="v3-history-item-head">
            <span class="v3-history-score mono">${escapeHtml(score)}</span>
            <span class="v3-history-verdict">${escapeHtml(verdict)}</span>
          </div>
          <p class="v3-history-summary">${escapeHtml(summary)}</p>
          <div class="v3-history-meta mono">
            <span>${escapeHtml(model)}</span>
            ${timeStr ? `<span>${escapeHtml(timeStr)}</span>` : ""}
          </div>
        </div>
      `;
    }).join("");

    const noteRows = noteKeys.map((k) => `
      <div class="v3-history-item v3-history-item--note">
        <div class="v3-history-item-head">
          <span class="v3-history-note-title">${escapeHtml(k)}</span>
          <span class="v3-history-verdict">CP Note</span>
        </div>
        <p class="v3-history-summary">${escapeHtml(String(notes[k] || "").slice(0, 140))}</p>
      </div>
    `).join("");

    container.innerHTML = `
      <div class="v3-history-stats">
        <span>AI Sessions: <strong>${cacheEntries.length}</strong></span>
        <span>Notes: <strong>${noteKeys.length}</strong></span>
        <span>Bookmarks: <strong>${bookmarks.length}</strong></span>
      </div>
      <div class="v3-history-list">${aiRows}${noteRows}</div>
    `;
  }

  function bindDividerDrag(divider, onMove) {
    if (!divider) return;
    let dragging = false;

    const handleMove = (e) => {
      if (!dragging) return;
      onMove(e);
    };

    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      divider.classList.remove("is-dragging");
      document.body.classList.remove("v3-resizing");
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", stopDrag);
      saveLayout();
    };

    divider.addEventListener("pointerdown", (e) => {
      if (window.innerWidth <= 980) return;
      e.preventDefault();
      dragging = true;
      divider.classList.add("is-dragging");
      document.body.classList.add("v3-resizing");
      if (_state.focusMode !== "balanced") _state.focusMode = "balanced";
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", stopDrag);
    });
  }

  /**
   * Tái cấu trúc #view-sandbox thành đúng Three-Panel Workspace:
   *   Cột 1 (Trái): Đề bài + Lịch sử
   *   Cột 2 (Giữa): Code Editor (70% cao) + Input/Output (30% cao)
   *   Cột 3 (Phải): AI Review + Compiler/Tests
   * Không xóa hay đổi tên bất kỳ ID hiện có nào.
   */
  function initThreePanelWorkspace() {
    if (_initialized) return;
    const shell = document.querySelector("#view-sandbox .sandbox-shell");
    const split = shell && shell.querySelector(".sandbox-split");
    const probPanel = document.getElementById("problem-statement-panel");
    const editorPane = split && split.querySelector(".sandbox-editor-pane");
    const sidePane = split && split.querySelector(".sandbox-side-pane");
    const ioGrid = sidePane && sidePane.querySelector(".sandbox-io-grid");
    const inspector = sidePane && sidePane.querySelector(".inspector-panel");
    const oldSplitter = document.getElementById("sandbox-splitter");
    const statusBar = shell && shell.querySelector(".sandbox-statusbar");

    if (!shell || !split || !probPanel || !editorPane || !ioGrid || !inspector) return;

    _state = loadLayout();
    _root = shell;
    shell.classList.add("v3-three-panel-shell");

    // 1. Focus Mode controls inside existing sandbox toolbar
    const utilsGroup = shell.querySelector(".sandbox-toolbar-group--utils");
    if (utilsGroup && !document.getElementById("v3-focus-controls")) {
      const focusWrap = document.createElement("div");
      focusWrap.id = "v3-focus-controls";
      focusWrap.className = "v3-focus-controls";
      focusWrap.setAttribute("role", "group");
      focusWrap.setAttribute("aria-label", "Chế độ Focus Workspace");
      focusWrap.innerHTML = `
        <button type="button" class="v3-focus-btn" data-v3-focus="problem" title="Focus Đề bài (Alt+1)">Đề bài</button>
        <button type="button" class="v3-focus-btn" data-v3-focus="editor" title="Focus Code Editor (Alt+2)">Editor</button>
        <button type="button" class="v3-focus-btn" data-v3-focus="ai" title="Focus AI Review (Alt+3)">AI</button>
        <button type="button" class="v3-focus-btn is-active" data-v3-focus="balanced" title="Cân bằng 27:46:27 (Alt+0)">3 Cột</button>
      `;
      utilsGroup.insertBefore(focusWrap, utilsGroup.firstChild);

      focusWrap.querySelectorAll("[data-v3-focus]").forEach((btn) => {
        btn.addEventListener("click", () => setFocusMode(btn.getAttribute("data-v3-focus")));
      });
    }

    // 2. Build 3-column container
    const grid = document.createElement("div");
    grid.id = "v3-workspace-grid";
    grid.className = "v3-workspace-grid";

    // CỘT 1 — TRÁI (27%): Đề bài + Lịch sử
    const colLeft = document.createElement("aside");
    colLeft.id = "v3-col-left";
    colLeft.className = "v3-col v3-col--left";
    colLeft.setAttribute("aria-label", "Đề bài và lịch sử làm bài");
    colLeft.innerHTML = `
      <div class="v3-col-tabs" role="tablist" aria-label="Cột trái: Đề bài và lịch sử">
        <button type="button" class="v3-col-tab is-active" role="tab" aria-selected="true" data-v3-left-tab="problem">Đề bài</button>
        <button type="button" class="v3-col-tab" role="tab" aria-selected="false" data-v3-left-tab="history">Lịch sử</button>
        <button type="button" class="v3-col-focus-icon" data-v3-col-expand="problem" title="Mở rộng cột Đề bài" aria-label="Mở rộng cột Đề bài">⤢</button>
      </div>
      <div class="v3-col-body">
        <div id="v3-left-problem" class="v3-left-panel" role="tabpanel"></div>
        <div id="v3-left-history" class="v3-left-panel" role="tabpanel" hidden></div>
      </div>
      <div class="v3-col-footer">
        <button type="button" id="v3-btn-grade-cta" class="v3-grade-cta" title="Gửi bài cho AI chấm (Ctrl+Shift+Enter)">
          <span>⚡ CHẤM BÀI</span>
        </button>
      </div>
    `;

    // Divider 1
    const divLeft = document.createElement("div");
    divLeft.id = "v3-divider-left";
    divLeft.className = "v3-divider v3-divider--vertical";
    divLeft.setAttribute("role", "separator");
    divLeft.setAttribute("aria-orientation", "vertical");
    divLeft.setAttribute("aria-label", "Kéo để thay đổi kích thước cột Đề bài và Code Editor");
    divLeft.setAttribute("aria-valuemin", "16");
    divLeft.setAttribute("aria-valuemax", "42");
    divLeft.tabIndex = 0;

    // CỘT 2 — GIỮA (46%): Code Editor (70%) + Horizontal Divider + Input/Output (30%)
    const colCenter = document.createElement("section");
    colCenter.id = "v3-col-center";
    colCenter.className = "v3-col v3-col--center";
    colCenter.setAttribute("aria-label", "Trình soạn thảo C++ và Input/Output");

    const divHoriz = document.createElement("div");
    divHoriz.id = "v3-divider-horiz";
    divHoriz.className = "v3-divider v3-divider--horizontal";
    divHoriz.setAttribute("role", "separator");
    divHoriz.setAttribute("aria-orientation", "horizontal");
    divHoriz.setAttribute("aria-label", "Kéo để thay đổi chiều cao Code Editor và Input/Output");
    divHoriz.setAttribute("aria-valuemin", "35");
    divHoriz.setAttribute("aria-valuemax", "85");
    divHoriz.tabIndex = 0;

    // Divider 2
    const divRight = document.createElement("div");
    divRight.id = "v3-divider-right";
    divRight.className = "v3-divider v3-divider--vertical";
    divRight.setAttribute("role", "separator");
    divRight.setAttribute("aria-orientation", "vertical");
    divRight.setAttribute("aria-label", "Kéo để thay đổi kích thước cột Code Editor và AI Review");
    divRight.setAttribute("aria-valuemin", "18");
    divRight.setAttribute("aria-valuemax", "44");
    divRight.tabIndex = 0;

    // CỘT 3 — PHẢI (27%): AI Review + Inspector
    const colRight = document.createElement("aside");
    colRight.id = "v3-col-right";
    colRight.className = "v3-col v3-col--right";
    colRight.setAttribute("aria-label", "AI Code Review và bảng kiểm tra");

    // Mount live nodes cleanly (preserves all event listeners & editor state)
    probPanel.setAttribute("open", "open");
    colLeft.querySelector("#v3-left-problem").appendChild(probPanel);
    colCenter.appendChild(editorPane);
    colCenter.appendChild(divHoriz);
    colCenter.appendChild(ioGrid);
    colRight.appendChild(inspector);

    // Keep legacy #sandbox-splitter hidden inside DOM so any old selector never throws null
    if (oldSplitter) oldSplitter.hidden = true;

    grid.appendChild(colLeft);
    grid.appendChild(divLeft);
    grid.appendChild(colCenter);
    grid.appendChild(divRight);
    grid.appendChild(colRight);

    // Insert grid before status bar & remove empty wrapper
    if (statusBar) shell.insertBefore(grid, statusBar);
    else shell.appendChild(grid);
    split.remove();

    // Left tab switcher
    colLeft.querySelectorAll("[data-v3-left-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.getAttribute("data-v3-left-tab");
        colLeft.querySelectorAll("[data-v3-left-tab]").forEach((b) => {
          const active = b.getAttribute("data-v3-left-tab") === tab;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        colLeft.querySelector("#v3-left-problem").hidden = tab !== "problem";
        const histEl = colLeft.querySelector("#v3-left-history");
        histEl.hidden = tab !== "history";
        if (tab === "history") renderLeftHistoryList(histEl);
      });
    });

    colLeft.querySelector("[data-v3-col-expand]")?.addEventListener("click", () => {
      setFocusMode(_state.focusMode === "problem" ? "balanced" : "problem");
    });

    // Divider drag bindings
    bindDividerDrag(divLeft, (e) => {
      const rect = grid.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawLeft = ((e.clientX - rect.left) / rect.width) * 100;
      const norm = normalizeColumnPcts(rawLeft, _state.rightPct);
      _state.leftPct = norm.leftPct;
      _state.rightPct = norm.rightPct;
      applyLayoutToDom();
    });

    bindDividerDrag(divRight, (e) => {
      const rect = grid.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawRight = ((rect.right - e.clientX) / rect.width) * 100;
      const norm = normalizeColumnPcts(_state.leftPct, rawRight);
      _state.leftPct = norm.leftPct;
      _state.rightPct = norm.rightPct;
      applyLayoutToDom();
    });

    bindDividerDrag(divHoriz, (e) => {
      const rect = colCenter.getBoundingClientRect();
      if (rect.height <= 0) return;
      const rawTop = ((e.clientY - rect.top) / rect.height) * 100;
      _state.centerEditorPct = clamp(rawTop, 35, 85);
      applyLayoutToDom();
    });

    // Pinned CHẤM BÀI CTA -> triggers existing #btn-analyze
    colLeft.querySelector("#v3-btn-grade-cta")?.addEventListener("click", () => {
      document.getElementById("btn-analyze")?.click();
    });

    // Reset layout button hook
    document.getElementById("btn-reset-layout")?.addEventListener("click", resetLayout);

    // Click-to-jump-to-line delegation on AI Bug Cards in Column 3
    colRight.addEventListener("click", (e) => {
      const jumpEl = e.target.closest("[data-jump-line]");
      if (jumpEl) {
        const line = Number(jumpEl.getAttribute("data-jump-line"));
        jumpToEditorLine(line);
        return;
      }
      const locBadge = e.target.closest(".ai-bug-card-head .field-hint");
      if (locBadge) {
        const line = extractExplicitLineNumber(locBadge.textContent);
        if (line) jumpToEditorLine(line);
      }
    });

    // Keyboard shortcuts: Alt+1/2/3/0 for Focus Modes
    document.addEventListener("keydown", (e) => {
      const sandbox = document.getElementById("view-sandbox");
      if (!sandbox || sandbox.hidden || !e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "1") { e.preventDefault(); setFocusMode("problem"); }
      else if (e.key === "2") { e.preventDefault(); setFocusMode("editor"); }
      else if (e.key === "3") { e.preventDefault(); setFocusMode("ai"); }
      else if (e.key === "0") { e.preventDefault(); setFocusMode("balanced"); }
    });

    applyLayoutToDom();
    _initialized = true;
  }

  const api = {
    DEFAULT_LAYOUT,
    normalizeColumnPcts,
    extractExplicitLineNumber,
    jumpToEditorLine,
    setFocusMode,
    resetLayout,
    renderLeftHistoryList,
    initThreePanelWorkspace
  };

  global.ThreePanelWorkspace = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        // Đợi js/app.js gắn event listeners xong trước khi di chuyển node live
        setTimeout(initThreePanelWorkspace, 0);
      });
    } else {
      setTimeout(initThreePanelWorkspace, 0);
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
