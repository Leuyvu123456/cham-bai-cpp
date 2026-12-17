(function (global, document) {
  "use strict";

  const HSG = global.HSG;

  // ============================================================
  // LAYOUT & RESIZERS (gộp sạch từ inline script cũ, bỏ trùng lặp)
  // ============================================================
  function loadSavedLayout() {
    try {
      const raw = localStorage.getItem(HSG.STORAGE_KEYS.layout);
      if (!raw) return;
      const data = JSON.parse(raw);
      const wb = HSG.getDom().workspaceSplitGrid;
      const ep = HSG.getDom().editorPane;
      const ioBox = HSG.getDom().ioSplitContainer;
      if (wb && data.leftPct) wb.style.setProperty("--left-col-w", data.leftPct);
      if (wb && data.rightPct) wb.style.setProperty("--right-col-w", data.rightPct);
      if (ep && data.terminalPct) ep.style.setProperty("--terminal-height", data.terminalPct);
      if (ioBox && data.stdinPct) ioBox.style.setProperty("--stdin-height", data.stdinPct);
    } catch (_) {}
  }

  function saveLayout() {
    try {
      const dom = HSG.getDom();
      if (!dom.workspaceSplitGrid) return;
      localStorage.setItem(
        HSG.STORAGE_KEYS.layout,
        JSON.stringify({
          leftPct: dom.workspaceSplitGrid.style.getPropertyValue("--left-col-w") || "",
          rightPct: dom.workspaceSplitGrid.style.getPropertyValue("--right-col-w") || "",
          terminalPct: dom.editorPane?.style.getPropertyValue("--terminal-height") || "",
          stdinPct: dom.ioSplitContainer?.style.getPropertyValue("--stdin-height") || "",
        })
      );
    } catch (_) {}
  }

  function bindPointerDrag(resizerEl, onStart, onMove) {
    if (!resizerEl) return;
    let dragging = false, rafId = 0, lastX = 0, lastY = 0;

    resizerEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      onStart(e);
      document.body.classList.add("is-resizing");
      resizerEl.classList.add("active");
      try { resizerEl.setPointerCapture(e.pointerId); } catch (_) {}
    });

    resizerEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (dragging) onMove(lastX, lastY);
        });
      }
    });

    const stop = (e) => {
      if (!dragging) return;
      dragging = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      document.body.classList.remove("is-resizing");
      resizerEl.classList.remove("active");
      try { resizerEl.releasePointerCapture(e.pointerId); } catch (_) {}
      saveLayout();
      HSG.utils.refreshCmEditor();
    };
    resizerEl.addEventListener("pointerup", stop);
    resizerEl.addEventListener("pointercancel", stop);
  }

  function initResizers(dom) {
    const wb = dom.workspaceSplitGrid;
    const leftCol = dom.leftProblemCol;
    const rightCol = dom.rightResultCol;
    const centerCol = dom.editorPane;

    if (dom.splitLeftResizer && wb && leftCol && rightCol) {
      let sX = 0, sLW = 0, avail = 0, fixedR = 0;
      bindPointerDrag(
        dom.splitLeftResizer,
        (e) => {
          sX = e.clientX;
          sLW = leftCol.getBoundingClientRect().width;
          fixedR = rightCol.getBoundingClientRect().width;
          avail = wb.getBoundingClientRect().width - 32;
        },
        (x) => {
          const minL = 240;
          const maxL = Math.max(minL, avail - fixedR - 320);
          const c = Math.max(minL, Math.min(maxL, sLW + (x - sX)));
          wb.style.setProperty("--left-col-w", ((c / avail) * 100).toFixed(2) + "%");
        }
      );
    }

    if (dom.splitColResizer && wb && leftCol && rightCol) {
      let sX = 0, sRW = 0, avail = 0, fixedL = 0;
      bindPointerDrag(
        dom.splitColResizer,
        (e) => {
          sX = e.clientX;
          sRW = rightCol.getBoundingClientRect().width;
          fixedL = leftCol.getBoundingClientRect().width;
          avail = wb.getBoundingClientRect().width - 32;
        },
        (x) => {
          const minR = 260;
          const maxR = Math.max(minR, avail - fixedL - 320);
          const c = Math.max(minR, Math.min(maxR, sRW - (x - sX)));
          wb.style.setProperty("--right-col-w", ((c / avail) * 100).toFixed(2) + "%");
        }
      );
    }

    if (dom.splitIoResizer && dom.ioSplitContainer && dom.stdinPane) {
      let sY = 0, sSH = 0, ioH = 0;
      bindPointerDrag(
        dom.splitIoResizer,
        (e) => {
          sY = e.clientY;
          ioH = dom.ioSplitContainer.getBoundingClientRect().height - 8;
          sSH = dom.stdinPane.getBoundingClientRect().height;
        },
        (_x, y) => {
          const minS = 76;
          const maxS = Math.max(minS, ioH - 96);
          const c = Math.max(minS, Math.min(maxS, sSH + (y - sY)));
          dom.ioSplitContainer.style.setProperty("--stdin-height", ((c / ioH) * 100).toFixed(2) + "%");
        }
      );
    }

    if (dom.splitEditorTerminalResizer && centerCol) {
      let sY = 0, sTH = 0, epH = 0;
      bindPointerDrag(
        dom.splitEditorTerminalResizer,
        (e) => {
          sY = e.clientY;
          epH = centerCol.getBoundingClientRect().height - 8;
          const tc = centerCol.querySelector(".terminal-card");
          sTH = tc ? tc.getBoundingClientRect().height : 220;
        },
        (_x, y) => {
          const minT = 120;
          const maxT = Math.max(minT, epH - 160);
          const c = Math.max(minT, Math.min(maxT, sTH - (y - sY)));
          centerCol.style.setProperty("--terminal-height", ((c / epH) * 100).toFixed(2) + "%");
        }
      );
    }
  }

  // ============================================================
  // UI HELPERS
  // ============================================================
  function closeUtilityMenu() {
    const dom = HSG.getDom();
    dom.utilityMenu?.classList.add("hidden");
    dom.utilityMenuBtn?.setAttribute("aria-expanded", "false");
  }

  function closePopovers() {
    const dom = HSG.getDom();
    dom.snippetMenu?.classList.add("hidden");
    dom.flagsMenu?.classList.add("hidden");
  }

  function setFocusMode(mode) {
    const dom = HSG.getDom();
    const wb = dom.workspaceSplitGrid;
    if (!wb) return;
    wb.classList.remove("focus-editor", "focus-problem", "focus-ai");
    if (mode) {
      wb.classList.add("focus-" + mode);
      dom.focusRestoreBtn?.classList.remove("hidden");
    } else {
      dom.focusRestoreBtn?.classList.add("hidden");
    }
    HSG.state.focusMode = mode || null;
    closeUtilityMenu();
    HSG.utils.refreshCmEditor();
  }

  function activateTerminalTab(tab) {
    document.querySelectorAll("[data-terminal-tab]").forEach((b) => {
      const on = b.getAttribute("data-terminal-tab") === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    const showStdin = tab === "both" || tab === "stdin";
    const showOutput = tab === "both" || tab === "output";
    document.querySelectorAll("[data-terminal-pane]").forEach((el) => {
      const pane = el.getAttribute("data-terminal-pane");
      if (pane === "stdin") el.classList.toggle("hidden", !showStdin);
      if (pane === "output") el.classList.toggle("hidden", !showOutput);
      if (pane === "resizer") el.classList.toggle("hidden", tab !== "both");
    });
    HSG.getDom().ioSplitContainer?.classList.toggle("single-mode", tab !== "both");
  }

  function activateMobilePane(pane) {
    document.querySelectorAll("[data-mobile-pane]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-mobile-pane") === pane);
    });
    const dom = HSG.getDom();
    dom.leftProblemCol?.classList.toggle("mobile-active", pane === "problem");
    dom.editorPane?.classList.toggle("mobile-active", pane === "editor");
    dom.rightResultCol?.classList.toggle("mobile-active", pane === "ai");
    if (pane === "editor") HSG.utils.refreshCmEditor();
  }

  // ============================================================
  // PROBLEM EDIT / PREVIEW TOGGLE (Markdown + KaTeX)
  // ============================================================
  function setupProblemMode(dom) {
    const setMode = (mode) => {
      const isPreview = mode === "preview";
      dom.problemEditBtn?.classList.toggle("active", !isPreview);
      dom.problemPreviewBtn?.classList.toggle("active", isPreview);
      dom.problemTextarea?.classList.toggle("hidden", isPreview);
      dom.problemPreview?.classList.toggle("hidden", !isPreview);
      if (isPreview && dom.problemPreview) {
        const text = dom.problemTextarea?.value || "";
        if (text.trim()) {
          HSG.renderer.renderMarkdownToHtml(dom.problemPreview, text);
        } else {
          dom.problemPreview.innerHTML = `<p class="muted-sm">Chưa có nội dung đề bài để xem trước.</p>`;
        }
      }
    };
    dom.problemEditBtn?.addEventListener("click", () => setMode("edit"));
    dom.problemPreviewBtn?.addEventListener("click", () => setMode("preview"));
  }

  // ============================================================
  // TIMER (cập nhật icon Play / Pause)
  // ============================================================
  function setupTimer(dom) {
    let seconds = 0;
    let countdown = false;
    let intervalId = null;

    const setToggleIcon = (running) => {
      if (!dom.timerToggleBtn) return;
      dom.timerToggleBtn.innerHTML = `<i data-lucide="${running ? "pause" : "play"}" class="icon-xs"></i>`;
      HSG.utils.refreshIcons();
    };

    const render = () => {
      if (!dom.timerDisplay) return;
      const abs = Math.max(0, seconds);
      const h = String(Math.floor(abs / 3600)).padStart(2, "0");
      const m = String(Math.floor((abs % 3600) / 60)).padStart(2, "0");
      const s = String(abs % 60).padStart(2, "0");
      dom.timerDisplay.textContent = `${h}:${m}:${s}`;
      dom.timerDisplay.classList.remove("warn", "danger");
      if (countdown && seconds <= 300 && seconds > 60) dom.timerDisplay.classList.add("warn");
      if (countdown && seconds <= 60) dom.timerDisplay.classList.add("danger");
    };

    const stop = () => {
      if (intervalId) { clearInterval(intervalId); intervalId = null; }
      setToggleIcon(false);
    };

    dom.timerSelect?.addEventListener("change", () => {
      stop();
      if (dom.timerSelect.value === "stopwatch") {
        countdown = false;
        seconds = 0;
      } else {
        countdown = true;
        seconds = Number(dom.timerSelect.value) || 2700;
      }
      render();
    });

    dom.timerToggleBtn?.addEventListener("click", () => {
      if (intervalId) return stop();
      setToggleIcon(true);
      intervalId = setInterval(() => {
        if (countdown) {
          if (seconds > 0) seconds -= 1;
          else stop();
        } else {
          seconds += 1;
        }
        render();
      }, 1000);
    });

    dom.timerResetBtn?.addEventListener("click", () => {
      stop();
      seconds = dom.timerSelect?.value && dom.timerSelect.value !== "stopwatch"
        ? Number(dom.timerSelect.value)
        : 0;
      render();
    });

    render();
  }

  // ============================================================
  // BIND ALL EVENTS
  // ============================================================
  function bindAllEvents(dom) {
    const K = HSG.STORAGE_KEYS;

    // Header Utility Menu
    dom.utilityMenuBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = dom.utilityMenu?.classList.contains("hidden");
      dom.utilityMenu?.classList.toggle("hidden", !willOpen);
      dom.utilityMenuBtn.setAttribute("aria-expanded", String(!!willOpen));
    });

    // History Drawer
    dom.toggleHistoryBtn?.addEventListener("click", () => {
      HSG.renderer.setHistoryPanelOpen(true);
      closeUtilityMenu();
    });
    dom.closeHistoryDrawerBtn?.addEventListener("click", () => HSG.renderer.setHistoryPanelOpen(false));
    dom.historyDrawerBackdrop?.addEventListener("click", () => HSG.renderer.setHistoryPanelOpen(false));

    // Focus Modes
    dom.focusEditorBtn?.addEventListener("click", () => setFocusMode("editor"));
    dom.focusProblemBtn?.addEventListener("click", () => setFocusMode("problem"));
    dom.focusAiBtn?.addEventListener("click", () => setFocusMode("ai"));
    dom.focusRestoreBtn?.addEventListener("click", () => setFocusMode(null));

    // Expand Right Col
    dom.expandRightColBtn?.addEventListener("click", () => {
      const wb = dom.workspaceSplitGrid;
      if (!wb) return;
      const expanded = wb.classList.toggle("right-expanded");
      dom.expandRightColBtn.classList.toggle("active", expanded);
      const lbl = dom.expandRightColBtn.querySelector("span");
      if (lbl) lbl.textContent = expanded ? "Thu gọn" : "Mở rộng";
      HSG.utils.refreshCmEditor();
    });

    // Popovers
    dom.toggleSnippetMenuBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = dom.snippetMenu?.classList.contains("hidden");
      closePopovers();
      if (willOpen) dom.snippetMenu?.classList.remove("hidden");
    });
    dom.snippetMenu?.querySelectorAll("[data-snippet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-snippet");
        if (HSG.SNIPPETS?.[key]) {
          HSG.editor.insertSnippetAtCursor(HSG.SNIPPETS[key]);
          HSG.utils.showToast(`Đã chèn snippet ${key.toUpperCase()}`);
        }
        closePopovers();
      });
    });

    dom.toggleFlagsBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = dom.flagsMenu?.classList.contains("hidden");
      closePopovers();
      if (willOpen) dom.flagsMenu?.classList.remove("hidden");
    });
    dom.flagsMenu?.addEventListener("click", (e) => {
      if (e.target.closest("input")) return;
      e.stopPropagation();
    });

    // Global click delegation
    document.addEventListener("click", (e) => {
      const tt = e.target.closest("[data-terminal-tab]");
      if (tt) activateTerminalTab(tt.getAttribute("data-terminal-tab"));

      const at = e.target.closest("[data-analysis-tab]");
      if (at) HSG.renderer.activateAnalysisTab(at.getAttribute("data-analysis-tab"));

      const dt = e.target.closest("[data-drawer-tab]");
      if (dt) {
        const mode = dt.getAttribute("data-drawer-tab");
        document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
          const on = b.getAttribute("data-drawer-tab") === mode;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        const isAnalytics = mode === "analytics";
        document.getElementById("historyAnalyticsPanel")?.classList.toggle("hidden", !isAnalytics);
        document.getElementById("historyListWrap")?.classList.toggle("hidden", isAnalytics);
        if (isAnalytics) HSG.storage.renderLearningAnalytics();
      }

      const mp = e.target.closest("[data-mobile-pane]");
      if (mp) activateMobilePane(mp.getAttribute("data-mobile-pane"));

      if (!e.target.closest(".utility-dropdown")) closeUtilityMenu();
      if (!e.target.closest(".dropdown-anchor")) closePopovers();
    });

    // API Key Controls
    dom.headerApiStatusBtn?.addEventListener("click", () => {
      HSG.gemini.setApiAccordionOpen(!HSG.gemini.isApiAccordionOpen());
    });
    dom.toggleApiPanelBtn?.addEventListener("click", () => {
      HSG.gemini.setApiAccordionOpen(!HSG.gemini.isApiAccordionOpen());
      closeUtilityMenu();
    });
    dom.toggleApiKeyBtn?.addEventListener("click", () => {
      if (!dom.geminiApiKeyInput) return;
      dom.geminiApiKeyInput.type = dom.geminiApiKeyInput.type === "password" ? "text" : "password";
    });
    dom.saveApiKeyBtn?.addEventListener("click", () => {
      const val = dom.geminiApiKeyInput?.value.trim() || "";
      HSG.storage.savePref(K.apiKey, val);
      dom.apiSavedBadge?.classList.toggle("hidden", !val);
      HSG.storage.updateApiStatusIndicator(!!val);
      HSG.utils.showToast(val ? "Đã lưu Gemini API Key." : "Đã xóa API Key.");
      if (val) HSG.gemini.scheduleModelRefresh();
    });
    dom.clearApiKeyBtn?.addEventListener("click", () => {
      if (dom.geminiApiKeyInput) dom.geminiApiKeyInput.value = "";
      HSG.storage.savePref(K.apiKey, "");
      dom.apiSavedBadge?.classList.add("hidden");
      HSG.storage.updateApiStatusIndicator(false);
      HSG.utils.showToast("Đã xóa Gemini API Key.");
    });

    // Model & Toggles
    dom.refreshModelsBtn?.addEventListener("click", () => HSG.gemini.refreshModelList(false));
    dom.geminiModelSelect?.addEventListener("change", () => {
      HSG.storage.savePref(K.model, dom.geminiModelSelect.value);
      HSG.gemini.updateModelNote();
      HSG.gemini.updateThinkingModeDescription();
    });
    dom.deepThinkCheckbox?.addEventListener("change", () => {
      HSG.storage.savePref(K.deepThink, dom.deepThinkCheckbox.checked);
      HSG.gemini.updateThinkingModeDescription();
    });
    dom.progressiveHintsCheckbox?.addEventListener("change", () => {
      HSG.storage.savePref(K.hints, dom.progressiveHintsCheckbox.checked);
    });
    dom.genTestCheckbox?.addEventListener("change", () => {
      HSG.storage.savePref(K.genTest, dom.genTestCheckbox.checked);
    });

    // Editor Controls
    dom.cppStandardSelect?.addEventListener("change", () => HSG.storage.savePref(K.cppStd, dom.cppStandardSelect.value));
    dom.codeFontDecBtn?.addEventListener("click", () => HSG.editor.setCodeFontSize(HSG.editor.getCodeFontSize() - 1));
    dom.codeFontIncBtn?.addEventListener("click", () => HSG.editor.setCodeFontSize(HSG.editor.getCodeFontSize() + 1));
    dom.formatCodeBtn?.addEventListener("click", () => HSG.editor.formatCppCode());
    dom.insertTemplateBtn?.addEventListener("click", () => {
      HSG.editor.setCppCode(HSG.DEFAULT_TEMPLATE, false);
      HSG.storage.scheduleDraftSave();
      HSG.utils.showToast("Đã chèn template HSG.");
    });
    dom.clearCodeBtn?.addEventListener("click", () => {
      if (HSG.editor.getCppCode().trim() && !global.confirm("Xóa toàn bộ code trong editor?")) return;
      HSG.editor.setCppCode("", false);
      HSG.storage.scheduleDraftSave();
    });
    dom.cppFileInput?.addEventListener("change", (e) => HSG.editor.handleCppFileUpload(e));

    // Problem Controls
    dom.problemTextarea?.addEventListener("input", () => HSG.storage.scheduleDraftSave());
    dom.problemFileInput?.addEventListener("change", (e) => HSG.editor.handleProblemFileUpload(e));
    dom.removeAttachedFileBtn?.addEventListener("click", () => {
      HSG.state.attachedFile = null;
      HSG.editor.renderAttachedFileCard();
    });

    // Compiler Flags & Drawers
    dom.compilerModeSelect?.addEventListener("change", () => HSG.storage.savePref(K.compilerMode, dom.compilerModeSelect.value));
    dom.compilerOptCheckbox?.addEventListener("change", () => HSG.storage.savePref(K.compilerOpt, dom.compilerOptCheckbox.checked));
    dom.compilerStrictCheckbox?.addEventListener("change", () => HSG.storage.savePref(K.compilerStrict, dom.compilerStrictCheckbox.checked));
    dom.compilerSanitizerCheckbox?.addEventListener("change", () => HSG.storage.savePref(K.compilerSanitizer, dom.compilerSanitizerCheckbox.checked));
    dom.compilerEndpointInput?.addEventListener("change", () => HSG.storage.savePref(K.compilerUrl, dom.compilerEndpointInput.value.trim()));
    dom.compilerIdInput?.addEventListener("change", () => HSG.storage.savePref(K.compilerId, dom.compilerIdInput.value.trim()));
    dom.resetCompilerConfigBtn?.addEventListener("click", () => {
      if (dom.compilerEndpointInput) dom.compilerEndpointInput.value = HSG.CONSTANTS.WANDBOX_ENDPOINT;
      if (dom.compilerIdInput) dom.compilerIdInput.value = HSG.CONSTANTS.DEFAULT_COMPILER_ID;
      HSG.storage.savePref(K.compilerUrl, HSG.CONSTANTS.WANDBOX_ENDPOINT);
      HSG.storage.savePref(K.compilerId, HSG.CONSTANTS.DEFAULT_COMPILER_ID);
      HSG.utils.showToast("Đã khôi phục cấu hình Wandbox gcc-head.");
    });
    dom.toggleCompilerConfigBtn?.addEventListener("click", () => {
      dom.compilerConfigBox?.classList.toggle("hidden");
      closePopovers();
    });
    dom.toggleStressBtn?.addEventListener("click", () => {
      dom.stressTestBox?.classList.toggle("hidden");
      if (dom.stressGenCode && !dom.stressGenCode.value) dom.stressGenCode.value = HSG.DEFAULT_STRESS_GEN;
      if (dom.stressBruteCode && !dom.stressBruteCode.value) dom.stressBruteCode.value = HSG.DEFAULT_STRESS_BRUTE;
      closePopovers();
    });

    // Run & I/O
    dom.runCompilerBtn?.addEventListener("click", () => HSG.compiler.runSingleTest());
    dom.runAllTestsBtn?.addEventListener("click", () => HSG.compiler.runAllExtractedTests());
    dom.runStressBtn?.addEventListener("click", () => HSG.compiler.runStressTest());
    dom.compilerTestSelect?.addEventListener("change", (e) => HSG.compiler.selectTestSource(e.target.value));
    dom.compilerStdin?.addEventListener("input", () => HSG.storage.scheduleDraftSave());
    dom.compilerExpectedOut?.addEventListener("input", () => HSG.storage.scheduleDraftSave());
    dom.toggleExpectedBtn?.addEventListener("click", () => dom.expectedWrap?.classList.toggle("hidden"));
    dom.clearCompilerIoBtn?.addEventListener("click", () => HSG.compiler.clearIo());
    dom.copyStdoutBtn?.addEventListener("click", () => {
      HSG.utils.copyToClipboard(dom.compilerStdout?.textContent || "", "Đã sao chép Stdout.");
    });

    // Grade
    dom.gradeBtn?.addEventListener("click", () => {
      activateMobilePane("ai");
      HSG.gemini.handleGradeSubmit();
    });
    dom.cancelBtn?.addEventListener("click", () => HSG.state.abortController?.abort());

    // AI Actions
    dom.copySampleCodeBtn?.addEventListener("click", () => {
      if (HSG.state.sampleCppCode) HSG.utils.copyToClipboard(HSG.state.sampleCppCode, "Đã sao chép Code 10/10.");
      else HSG.utils.showToast("Chưa có code 10/10.");
    });
    dom.copyAllMarkdownBtn?.addEventListener("click", () => {
      if (HSG.state.rawMarkdownResult) HSG.utils.copyToClipboard(HSG.state.rawMarkdownResult, "Đã sao chép báo cáo Markdown.");
    });
    dom.copyCodeViewerBtn?.addEventListener("click", () => {
      if (HSG.state.lastOptimizedCode) HSG.utils.copyToClipboard(HSG.state.lastOptimizedCode, "Đã sao chép code tối ưu.");
    });
    document.getElementById("printReportBtn")?.addEventListener("click", () => global.print());
    dom.toggleCodeDiffBtn?.addEventListener("click", () => HSG.renderer.toggleCodeDiff());
    dom.applyCodeBtn?.addEventListener("click", () => {
      const code = HSG.state.lastOptimizedCode || "";
      if (code.trim()) HSG.editor.applyOptimizedCode(code);
    });
    dom.undoApplyCodeBtn?.addEventListener("click", () => HSG.editor.undoApplyOptimizedCode());

    // History Filters (có debounce tìm kiếm)
    const debouncedHistoryRender = HSG.utils.debounce(() => HSG.storage.renderHistoryBadgeAndList(), 180);
    dom.historySearchInput?.addEventListener("input", debouncedHistoryRender);
    dom.historyTopicFilter?.addEventListener("change", () => HSG.storage.renderHistoryBadgeAndList());
    dom.historyScoreFilter?.addEventListener("change", () => HSG.storage.renderHistoryBadgeAndList());
    dom.historyTimeFilter?.addEventListener("change", () => HSG.storage.renderHistoryBadgeAndList());

    dom.historyListContainer?.addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-history-open]");
      const codeBtn = e.target.closest("[data-history-restore-code]");
      const delBtn = e.target.closest("[data-history-delete]");

      if (delBtn) {
        HSG.storage.deleteHistoryItem(delBtn.getAttribute("data-history-delete"));
        return;
      }
      if (openBtn) {
        const item = HSG.state.historyItems.find((x) => x.id === openBtn.getAttribute("data-history-open"));
        if (item) {
          HSG.renderer.renderEvaluationResult(item.markdownText, { silent: false });
          HSG.renderer.setHistoryPanelOpen(false);
          activateMobilePane("ai");
        }
      } else if (codeBtn) {
        const item = HSG.state.historyItems.find((x) => x.id === codeBtn.getAttribute("data-history-restore-code"));
        if (item) {
          HSG.editor.setCppCode(item.cppCode || "", true);
          if (dom.problemTextarea) dom.problemTextarea.value = item.problemText || "";
          HSG.storage.scheduleDraftSave();
          HSG.renderer.setHistoryPanelOpen(false);
          activateMobilePane("editor");
          HSG.utils.showToast("Đã nạp lại code & đề bài từ lịch sử.");
        }
      }
    });

    // Export / Import / Clear History
    dom.exportJsonBtn?.addEventListener("click", () => {
      HSG.storage.handleExportHistoryJson();
      closeUtilityMenu();
    });
    dom.importJsonInput?.addEventListener("change", (e) => {
      HSG.storage.handleImportHistoryJson(e);
      closeUtilityMenu();
    });
    dom.clearHistoryBtn?.addEventListener("click", () => {
      HSG.storage.clearAllHistory();
      closeUtilityMenu();
    });

    // Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        HSG.renderer.setHistoryPanelOpen(false);
        closeUtilityMenu();
        closePopovers();
        if (HSG.state.focusMode) setFocusMode(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "F" || e.key === "f")) {
        e.preventDefault();
        setFocusMode(HSG.state.focusMode === "editor" ? null : "editor");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        HSG.gemini.handleGradeSubmit();
        return;
      }
      if (((e.ctrlKey || e.metaKey) && e.key === "Enter") || e.key === "F9") {
        e.preventDefault();
        HSG.compiler.runSingleTest();
      }
    });
  }

  // ============================================================
  // BOOT
  // ============================================================
  document.addEventListener("DOMContentLoaded", () => {
    const dom = HSG.getDom();

    loadSavedLayout();
    initResizers(dom);

    HSG.gemini.populateModelSelect();
    HSG.editor.initCodeMirror();
    HSG.storage.restoreSettingsFromStorage();
    HSG.storage.loadHistoryFromStorage();
    HSG.sessions?.init?.();
    HSG.palette?.init?.();
    HSG.complexity?.init?.();

    if (!HSG.editor.getCppCode().trim()) {
      HSG.editor.setCppCode(HSG.DEFAULT_TEMPLATE, true);
    }

    setupProblemMode(dom);
    setupTimer(dom);
    bindAllEvents(dom);

    if (dom.applyCodeBtn) dom.applyCodeBtn.disabled = true;
    if (dom.copyCodeViewerBtn) dom.copyCodeViewerBtn.disabled = true;
    if (dom.copySampleCodeBtn) dom.copySampleCodeBtn.disabled = true;

    activateMobilePane("editor");
    HSG.utils.refreshIcons();
  });
})(window, document);
