(function (global, document) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});
  let _overlay = null;
  let _input = null;
  let _list = null;
  let _activeIndex = 0;
  let _filtered = [];

  function getCommands() {
    return [
      { id: "run", label: "Chạy code C++ (RUN)", shortcut: "Ctrl+Enter", group: "Thao tác", run: () => HSG.compiler.runSingleTest() },
      { id: "grade", label: "Chấm bài bằng Gemini AI", shortcut: "Ctrl+Shift+Enter", group: "Thao tác", run: () => HSG.gemini.handleGradeSubmit() },
      { id: "format", label: "Tự động căn lề code C++", shortcut: "", group: "Editor", run: () => HSG.editor.formatCppCode() },
      { id: "new_tab", label: "Thêm tab bài làm mới", shortcut: "", group: "Editor", run: () => HSG.sessions?.addSession?.() },
      { id: "template", label: "Chèn khung code HSG mẫu", shortcut: "", group: "Editor", run: () => { HSG.editor.setCppCode(HSG.DEFAULT_TEMPLATE, false); HSG.storage.scheduleDraftSave(); } },
      { id: "font_inc", label: "Tăng cỡ chữ code", shortcut: "", group: "Editor", run: () => HSG.editor.setCodeFontSize(HSG.editor.getCodeFontSize() + 1) },
      { id: "font_dec", label: "Giảm cỡ chữ code", shortcut: "", group: "Editor", run: () => HSG.editor.setCodeFontSize(HSG.editor.getCodeFontSize() - 1) },
      { id: "history", label: "Mở Lịch sử & Thống kê học tập", shortcut: "", group: "Dữ liệu", run: () => HSG.renderer.setHistoryPanelOpen(true) },
      { id: "complexity", label: "Ước lượng độ phức tạp Big-O / TLE / MLE", shortcut: "", group: "Công cụ", run: () => HSG.complexity?.open?.() },
      { id: "print", label: "In / Xuất báo cáo PDF", shortcut: "", group: "Dữ liệu", run: () => global.print() },
      { id: "api", label: "Mở cài đặt Gemini API Key", shortcut: "", group: "Cài đặt", run: () => HSG.gemini.setApiAccordionOpen(true) },
      { id: "focus_ed", label: "Chế độ Focus Editor", shortcut: "Ctrl+Shift+F", group: "Giao diện", run: () => document.getElementById("focusEditorBtn")?.click() },
      { id: "focus_ai", label: "Chế độ Focus AI Analysis", shortcut: "", group: "Giao diện", run: () => document.getElementById("focusAiBtn")?.click() },
      { id: "focus_off", label: "Thoát Focus Mode", shortcut: "Esc", group: "Giao diện", run: () => document.getElementById("focusRestoreBtn")?.click() },
      { id: "snip_dsu", label: "Chèn Snippet: DSU (Disjoint Set Union)", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.dsu) },
      { id: "snip_bit", label: "Chèn Snippet: Fenwick Tree (BIT)", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.bit) },
      { id: "snip_seg", label: "Chèn Snippet: Segment Tree", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.segtree) },
      { id: "snip_dij", label: "Chèn Snippet: Dijkstra", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.dijkstra) },
      { id: "snip_mod", label: "Chèn Snippet: ModPow (Lũy thừa nhị phân)", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.modpow) },
      { id: "snip_sieve", label: "Chèn Snippet: Sàng nguyên tố", shortcut: "", group: "Snippet", run: () => HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS.sieve) },
    ];
  }

  function renderList() {
    if (!_list) return;
    const esc = HSG.utils.escapeHtml;
    if (!_filtered.length) {
      _list.innerHTML = `<div class="palette-empty">Không tìm thấy lệnh phù hợp.</div>`;
      return;
    }
    _list.innerHTML = _filtered
      .map(
        (cmd, idx) => `
        <button type="button" class="palette-item${idx === _activeIndex ? " active" : ""}" data-cmd-idx="${idx}">
          <span class="palette-item-group">${esc(cmd.group)}</span>
          <span class="palette-item-label">${esc(cmd.label)}</span>
          ${cmd.shortcut ? `<kbd class="palette-kbd">${esc(cmd.shortcut)}</kbd>` : ""}
        </button>`
      )
      .join("");
  }

  function filter(q) {
    const query = String(q || "").trim().toLowerCase();
    const all = getCommands();
    _filtered = query
      ? all.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(query))
      : all;
    _activeIndex = 0;
    renderList();
  }

  function open() {
    if (!_overlay) return;
    _overlay.classList.remove("hidden");
    _overlay.setAttribute("aria-hidden", "false");
    if (_input) {
      _input.value = "";
      filter("");
      setTimeout(() => _input.focus(), 20);
    }
  }

  function close() {
    if (!_overlay) return;
    _overlay.classList.add("hidden");
    _overlay.setAttribute("aria-hidden", "true");
  }

  function isOpen() {
    return !!(_overlay && !_overlay.classList.contains("hidden"));
  }

  function execute(idx) {
    const cmd = _filtered[idx];
    if (!cmd) return;
    close();
    try { cmd.run(); } catch (_) {}
  }

  function init() {
    _overlay = document.getElementById("commandPaletteOverlay");
    _input = document.getElementById("commandPaletteInput");
    _list = document.getElementById("commandPaletteList");
    if (!_overlay || !_input || !_list) return;

    document.getElementById("openPaletteBtn")?.addEventListener("click", open);
    document.getElementById("commandPaletteBackdrop")?.addEventListener("click", close);

    _input.addEventListener("input", () => filter(_input.value));
    _input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        _activeIndex = (_activeIndex + 1) % Math.max(1, _filtered.length);
        renderList();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        _activeIndex = (_activeIndex - 1 + Math.max(1, _filtered.length)) % Math.max(1, _filtered.length);
        renderList();
      } else if (e.key === "Enter") {
        e.preventDefault();
        execute(_activeIndex);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });

    _list.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmd-idx]");
      if (btn) execute(Number(btn.getAttribute("data-cmd-idx")));
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (isOpen()) close();
        else open();
      }
    });
  }

  HSG.palette = { init, open, close, isOpen };
})(window, document);
