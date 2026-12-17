(function (global) {
  "use strict";

  const HSG = global.HSG;
  const _applySnapshotStack = [];
  const MAX_SNAPSHOTS = 10;

  let _codeFontSize = HSG.CONSTANTS.CODE_FONT_DEFAULT;

  // ============================================================
  // GET / SET CODE
  // ============================================================
  function getCppCode() {
    if (HSG.state.cmEditor) return HSG.state.cmEditor.getValue();
    const ta = HSG.getDom().cppCodeTextarea;
    return ta ? ta.value : "";
  }

  function setCppCode(code, silent) {
    const safe = String(code == null ? "" : code);
    if (HSG.state.cmEditor) {
      HSG.state.cmEditor.setValue(safe);
      if (!silent) {
        const lastLine = HSG.state.cmEditor.lastLine();
        HSG.state.cmEditor.setCursor({ line: lastLine, ch: 0 });
        HSG.state.cmEditor.focus();
      } else {
        HSG.state.cmEditor.setCursor({ line: 0, ch: 0 });
      }
    } else {
      const ta = HSG.getDom().cppCodeTextarea;
      if (ta) ta.value = safe;
    }
    updateLineCount();
    runLint();
  }

  // ============================================================
  // CODE FONT SIZE (không tái tạo CodeMirror)
  // ============================================================
  function setCodeFontSize(px, skipSave) {
    const clamped = Math.max(
      HSG.CONSTANTS.CODE_FONT_MIN,
      Math.min(HSG.CONSTANTS.CODE_FONT_MAX, Number(px) || HSG.CONSTANTS.CODE_FONT_DEFAULT)
    );
    _codeFontSize = clamped;
    document.documentElement.style.setProperty("--code-font-size", clamped + "px");
    const dom = HSG.getDom();
    if (dom.codeFontVal) dom.codeFontVal.textContent = String(Math.round(clamped * 2) / 2);
    if (!skipSave) {
      HSG.storage?.savePref?.(HSG.STORAGE_KEYS.codeFontSize, String(clamped));
    }
    HSG.utils.refreshCmEditor();
  }

  function getCodeFontSize() {
    return _codeFontSize;
  }

  // ============================================================
  // FORMAT CODE (auto-indent bằng CodeMirror, an toàn, không xóa code)
  // ============================================================
  function formatCppCode() {
    const cm = HSG.state.cmEditor;
    if (!cm) {
      HSG.utils.showToast("Chỉ hỗ trợ tự động căn lề khi CodeMirror đang hoạt động.");
      return;
    }
    const lineCount = cm.lineCount();
    if (lineCount > 2000) {
      HSG.utils.showToast("File quá dài (>2000 dòng) — bỏ qua căn lề tự động.");
      return;
    }
    cm.operation(() => {
      for (let i = 0; i < lineCount; i++) {
        cm.indentLine(i, "smart");
      }
    });
    cm.focus();
    HSG.storage.scheduleDraftSave();
    HSG.utils.showToast("Đã căn lề lại mã nguồn C++.");
  }

  // ============================================================
  // INSERT SNIPPET AT CURSOR
  // ============================================================
  function insertSnippetAtCursor(snippet) {
    const safe = String(snippet == null ? "" : snippet);
    if (!HSG.state.cmEditor) {
      const ta = HSG.getDom().cppCodeTextarea;
      if (ta) ta.value += "\n" + safe;
      updateLineCount();
      runLint();
      return;
    }
    const cm = HSG.state.cmEditor;
    const cur = cm.getCursor();
    const before = cm.getRange({ line: 0, ch: 0 }, cur);
    const prefix = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
    cm.replaceRange(prefix + safe, cur);
    cm.focus();
    updateLineCount();
    runLint();
  }

  // ============================================================
  // LINE COUNT + LINT (debounce khi gõ để mượt CPU)
  // ============================================================
  function updateLineCount() {
    const dom = HSG.getDom();
    if (!dom.lineCountBadge) return;
    if (HSG.state.cmEditor) {
      dom.lineCountBadge.textContent = `${HSG.state.cmEditor.lineCount()} dòng`;
    } else {
      const code = getCppCode();
      dom.lineCountBadge.textContent = `${code ? code.split(/\r?\n/).length : 0} dòng`;
    }
  }

  function runLint() {
    const dom = HSG.getDom();
    const box = dom.lintBadges;
    if (!box) return;
    const code = getCppCode();
    if (!code.trim()) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }

    const warns = [];
    if (!/#include\s*<\s*(bits\/stdc\+\+\.h|iostream|bitset|vector|algorithm)/.test(code)) {
      warns.push("Thiếu #include chuẩn");
    }
    if (/\bint\s+main\s*\(\s*\)/.test(code) && !/return\s+0\s*;/.test(code)) {
      warns.push("main() thiếu return 0;");
    }
    if (/\bgets\s*\(/.test(code)) {
      warns.push("gets() không an toàn");
    }
    if (/\bscanf\s*\([^)]*%s/.test(code)) {
      warns.push("scanf %s có thể tràn buffer");
    }
    if (/\bcin\s*>>/.test(code) && !/sync_with_stdio/.test(code) && !/ios::/.test(code)) {
      warns.push("Chưa tắt sync I/O");
    }
    if (/\bfor\s*\(\s*int\s+\w+\s*=\s*0\s*;\s*\w+\s*<\s*[a-zA-Z_]\w*\.size\s*\(/.test(code)) {
      warns.push("int vs size_t");
    }
    if (/\bstd::endl\b|\bendl\b/.test(code)) {
      warns.push("endl chậm — ưu tiên '\\n'");
    }

    if (!warns.length) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }

    box.innerHTML = warns
      .slice(0, 3)
      .map(
        (w) =>
          `<span class="pill-warn" title="${HSG.utils.escapeHtml(w)}">${HSG.utils.escapeHtml(w)}</span>`
      )
      .join("");
    box.classList.remove("hidden");
  }

  const debouncedLint = HSG.utils.debounce(runLint, 220);

  // ============================================================
  // CODEMIRROR INIT
  // ============================================================
  function initCodeMirror() {
    const ta = HSG.getDom().cppCodeTextarea;
    if (!ta) return;

    if (!global.CodeMirror) {
      HSG.utils.showToast("CodeMirror chưa tải — dùng textarea thường.");
      ta.addEventListener("input", () => {
        updateLineCount();
        debouncedLint();
        HSG.storage.scheduleDraftSave();
      });
      return;
    }

    if (HSG.state.cmEditor) {
      HSG.utils.refreshCmEditor();
      return;
    }

    const cm = global.CodeMirror.fromTextArea(ta, {
      mode: "text/x-c++src",
      theme: "material-darker",
      lineNumbers: true,
      matchBrackets: true,
      autoCloseBrackets: true,
      styleActiveLine: true,
      indentUnit: 4,
      tabSize: 4,
      indentWithTabs: false,
      lineWrapping: false,
      extraKeys: {
        Tab: (editor) => {
          if (editor.somethingSelected()) editor.indentSelection("add");
          else editor.replaceSelection("    ", "end");
        },
        "Shift-Tab": (editor) => editor.indentSelection("subtract"),
      },
    });

    HSG.state.cmEditor = cm;

    cm.on("change", () => {
      updateLineCount();
      debouncedLint();
      HSG.storage.scheduleDraftSave();
    });

    setTimeout(() => cm.refresh(), 60);
  }

  // ============================================================
  // FILE UPLOADS
  // ============================================================
  function handleCppFileUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > HSG.CONSTANTS.MAX_FILE_BYTES) {
      HSG.utils.showToast("File quá lớn (>15MB).");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCppCode(String(reader.result || ""), false);
      HSG.storage.scheduleDraftSave();
      HSG.utils.showToast(`Đã nạp ${file.name}`);
      e.target.value = "";
    };
    reader.readAsText(file, "utf-8");
  }

  function handleProblemFileUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > HSG.CONSTANTS.MAX_FILE_BYTES) {
      HSG.utils.showToast("File quá lớn (>15MB).");
      e.target.value = "";
      return;
    }

    const name = file.name || "file";
    const lower = name.toLowerCase();
    const isText = HSG.CONSTANTS.ALLOWED_TEXT_EXTS.some((ext) => lower.endsWith(ext));
    const isBinary = HSG.CONSTANTS.ALLOWED_BINARY_MIMES.has(file.type);

    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        const dom = HSG.getDom();
        if (dom.problemTextarea) dom.problemTextarea.value = String(reader.result || "");
        HSG.state.attachedFile = null;
        renderAttachedFileCard();
        HSG.storage.scheduleDraftSave();
        HSG.utils.showToast(`Đã nạp đề từ ${name}`);
        e.target.value = "";
      };
      reader.readAsText(file, "utf-8");
    } else if (isBinary) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const base64 = dataUrl.split(",")[1] || "";
        HSG.state.attachedFile = { name, mimeType: file.type, size: file.size, base64, dataUrl };
        renderAttachedFileCard();
        HSG.utils.showToast(`Đã đính kèm ${name} (${(file.size / 1024).toFixed(1)} KB)`);
        e.target.value = "";
      };
      reader.readAsDataURL(file);
    } else {
      HSG.utils.showToast("Chỉ hỗ trợ .txt, .md, ảnh (png/jpg/webp) hoặc PDF.");
      e.target.value = "";
    }
  }

  function renderAttachedFileCard() {
    const dom = HSG.getDom();
    const file = HSG.state.attachedFile;
    if (!file) {
      dom.attachedFileCard?.classList.add("hidden");
      dom.imagePreviewContainer?.classList.add("hidden");
      if (dom.imagePreviewEl) dom.imagePreviewEl.src = "";
      return;
    }
    if (dom.attachedFileName) dom.attachedFileName.textContent = file.name;
    if (dom.attachedFileMeta) {
      dom.attachedFileMeta.textContent = `${file.mimeType} · ${(file.size / 1024).toFixed(1)} KB`;
    }
    if (dom.attachedFileIcon) {
      const isImg = file.mimeType.startsWith("image/");
      dom.attachedFileIcon.setAttribute("data-lucide", isImg ? "image" : "file-text");
    }
    dom.attachedFileCard?.classList.remove("hidden");
    if (file.mimeType.startsWith("image/") && dom.imagePreviewContainer && dom.imagePreviewEl) {
      dom.imagePreviewEl.src = file.dataUrl;
      dom.imagePreviewContainer.classList.remove("hidden");
    } else {
      dom.imagePreviewContainer?.classList.add("hidden");
    }
    HSG.utils.refreshIcons();
  }

  // ============================================================
  // APPLY OPTIMIZED CODE + UNDO SNAPSHOT
  // ============================================================
  function takeSnapshot() {
    const cm = HSG.state.cmEditor;
    if (!cm) return { code: getCppCode(), cursor: { line: 0, ch: 0 }, ts: Date.now() };
    return { code: cm.getValue(), cursor: { ...cm.getCursor() }, ts: Date.now() };
  }

  function syncUndoBtn() {
    const btn = HSG.getDom().undoApplyCodeBtn;
    if (btn) btn.classList.toggle("hidden", _applySnapshotStack.length === 0);
  }

  function applyOptimizedCode(optimizedCode, opts) {
    const options = opts || {};
    const safe = String(optimizedCode == null ? "" : optimizedCode);
    if (!safe.trim()) {
      HSG.utils.showToast("Code tối ưu rỗng — không thể áp dụng.");
      return false;
    }
    _applySnapshotStack.push(takeSnapshot());
    if (_applySnapshotStack.length > MAX_SNAPSHOTS) _applySnapshotStack.shift();

    setCppCode(safe, false);
    if (HSG.state.cmEditor) {
      HSG.state.cmEditor.setCursor({ line: 0, ch: 0 });
      HSG.state.cmEditor.scrollTo(0, 0);
    }
    HSG.storage.scheduleDraftSave();
    syncUndoBtn();
    if (!options.silent) {
      HSG.utils.showToast("Đã áp dụng code tối ưu. Bạn có thể bấm Hoàn tác nếu muốn.");
    }
    return true;
  }

  function undoApplyOptimizedCode() {
    if (!_applySnapshotStack.length) {
      HSG.utils.showToast("Không có bản sao nào để hoàn tác.");
      return false;
    }
    const snap = _applySnapshotStack.pop();
    setCppCode(snap.code || "", true);
    if (HSG.state.cmEditor && snap.cursor) {
      try { HSG.state.cmEditor.setCursor(snap.cursor); } catch (_) {}
      HSG.state.cmEditor.focus();
    }
    HSG.storage.scheduleDraftSave();
    syncUndoBtn();
    HSG.utils.showToast("Đã hoàn tác về code trước đó.");
    return true;
  }

  HSG.editor = {
    initCodeMirror,
    getCppCode,
    setCppCode,
    setCodeFontSize,
    getCodeFontSize,
    formatCppCode,
    insertSnippetAtCursor,
    updateLineCount,
    runLint,
    handleCppFileUpload,
    handleProblemFileUpload,
    renderAttachedFileCard,
    applyOptimizedCode,
    undoApplyOptimizedCode,
    canUndoApply: () => _applySnapshotStack.length > 0,
  };
})(window);
