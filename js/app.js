/**
 * app.js — Điều phối toàn bộ ứng dụng HSG TIN C++ & CP TRACKER (Phase 05).
 * Classic script, không inline onclick, không mock data, tương thích GitHub Pages.
 */

let _appState = null;
let _pendingImportData = null;
let _confirmCallback = null;
let _isRunningCode = false;
let _lastStderr = "";
let _lastTestSummary = "";
let _lastCfRendered = [];
let _seenSuggestionKeys = new Set();
let _pendingImageAttachment = null;
let _findCursor = 0;

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createVerdictBadgeHtml(verdict) {
  const v = String(verdict || "PENDING").toUpperCase();
  const map = {
    AC: { cls: "ac", label: "AC", icon: "ic-check-circle", title: "Accepted — Kết quả đúng" },
    WA: { cls: "wa", label: "WA", icon: "ic-x-circle", title: "Wrong Answer — Sai kết quả" },
    TLE: { cls: "tle", label: "TLE", icon: "ic-clock", title: "Time Limit Exceeded — Quá thời gian" },
    MLE: { cls: "mle", label: "MLE", icon: "ic-cpu", title: "Memory Limit Exceeded — Quá bộ nhớ" },
    CE: { cls: "ce", label: "CE", icon: "ic-alert-triangle", title: "Compilation Error — Lỗi biên dịch" },
    RE: { cls: "re", label: "RE", icon: "ic-bug", title: "Runtime Error — Lỗi khi chạy" },
    RAN: { cls: "pending", label: "RAN", icon: "ic-play", title: "Đã chạy — chưa có expected output" }
  };
  const info = map[v] || { cls: "pending", label: v, icon: "ic-loader", title: v };
  return `<span class="badge-verdict badge-verdict--${info.cls}" title="${escapeHtml(info.title)}" aria-label="${escapeHtml(info.title)}"><svg class="badge-icon" aria-hidden="true"><use href="#${info.icon}"></use></svg>${escapeHtml(info.label)}</span>`;
}

function createEvidenceChipHtml(status) {
  const s = String(status || "AI_INFERRED").toUpperCase();
  const cls = s === "COMPILER_VERIFIED"
    ? "evidence-chip--compiler"
    : s === "TEST_VERIFIED"
      ? "evidence-chip--test"
      : "evidence-chip--ai";
  return `<span class="evidence-chip ${cls}">${escapeHtml(s)}</span>`;
}

let _cfSearchTimer = null;
function debouncedCfFilter() {
  if (_cfSearchTimer) clearTimeout(_cfSearchTimer);
  _cfSearchTimer = setTimeout(() => {
    renderCfFilteredTable();
  }, 180);
}

function formatRelativeDate(isoStr) {
  if (!isoStr) return "--";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return escapeHtml(isoStr);
  return d.toISOString().slice(0, 10);
}

/**
 * Hiển thị thông báo Toast tại #toast-container.
 */
function showToast(message, type, durationMs) {
  const container = $("toast-container");
  if (!container) return;

  const toastType = type || "info";
  const toast = document.createElement("div");
  toast.className = `toast toast--${toastType}`;
  toast.setAttribute("role", toastType === "error" ? "alert" : "status");

  const text = document.createElement("span");
  text.className = "toast-text";
  text.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Đóng thông báo");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => toast.remove());

  toast.appendChild(text);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  const timeout = typeof durationMs === "number" ? durationMs : (toastType === "error" ? 6500 : 4000);
  if (timeout > 0) {
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, timeout);
  }
}

/**
 * Cập nhật trạng thái runner trên Header (#status-local-runner / #status-cloud-runner).
 */
function updateRunnerStatus(runner, status, detail) {
  const el = runner === "local" ? $("status-local-runner") : $("status-cloud-runner");
  if (!el) return;

  const normalized = String(status || "idle").toLowerCase();
  el.classList.remove("status-pill--checking", "status-pill--online", "status-pill--offline", "status-pill--error", "status-pill--idle");
  el.dataset.status = normalized;

  const textEl = el.querySelector(".status-text");
  if (normalized === "online" || normalized === "available") {
    el.classList.add("status-pill--online");
    if (textEl) textEl.textContent = runner === "local" ? "Online" : "Available";
  } else if (normalized === "checking") {
    el.classList.add("status-pill--checking");
    if (textEl) textEl.textContent = "Checking";
  } else if (normalized === "offline" || normalized === "unavailable") {
    el.classList.add("status-pill--offline");
    if (textEl) textEl.textContent = runner === "local" ? "Offline" : "Unavailable";
  } else if (normalized === "error") {
    el.classList.add("status-pill--error");
    if (textEl) textEl.textContent = "Error";
  } else {
    el.classList.add("status-pill--idle");
    if (textEl) textEl.textContent = "Ready";
  }

  const label = runner === "local" ? "Local Runner (g++)" : "Cloud Runner (Wandbox)";
  el.title = detail ? `${label}: ${detail}` : `${label}: ${status}`;
  el.setAttribute("aria-label", el.title);
}

/**
 * Hộp thoại xác nhận dùng chung (#modal-confirm).
 */
function openConfirmDialog(message, onConfirm) {
  const modal = $("modal-confirm");
  const msgEl = $("confirm-modal-message");
  if (!modal || !msgEl) return;
  msgEl.textContent = message;
  _confirmCallback = onConfirm;
  modal.hidden = false;
  const cancelBtn = $("btn-confirm-cancel");
  if (cancelBtn) cancelBtn.focus();
}

function closeConfirmDialog() {
  const modal = $("modal-confirm");
  if (modal) modal.hidden = true;
  _confirmCallback = null;
}

/**
 * Đồng bộ trạng thái vào localStorage (chịu lỗi quota).
 */
function persistState() {
  if (!_appState) return;
  _appState.settings = getConfig();
  const res = saveData(_appState);
  if (!res.ok) {
    showToast(res.error, "error");
  }
}

/**
 * Chuyển đổi workspace chính.
 */
function switchWorkspace(viewId) {
  const validViews = ["view-overview", "view-sandbox", "view-tracker"];
  const target = validViews.includes(viewId) ? viewId : "view-overview";

  for (const id of validViews) {
    const sec = $(id);
    if (sec) sec.hidden = id !== target;
  }

  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
    const active = btn.dataset.target === target;
    btn.classList.toggle("nav-item--active", active && btn.classList.contains("nav-item"));
    btn.classList.toggle("mobile-nav-item--active", active && btn.classList.contains("mobile-nav-item"));
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  const breadcrumb = $("header-breadcrumb");
  if (breadcrumb) {
    const labels = {
      "view-overview": "Overview",
      "view-sandbox": "C++ Sandbox",
      "view-tracker": "CP Tracker"
    };
    breadcrumb.textContent = labels[target] || "Overview";
  }

  if (_appState && _appState.preferences) {
    _appState.preferences.activeView = target;
    persistState();
  }
}

/**
 * Nhảy từ tag ở Overview sang CP Tracker và lọc theo tag.
 */
function jumpToCfTag(tag) {
  if (!tag) return;
  switchWorkspace("view-tracker");
  switchTrackerTab("cf");
  const select = $("cf-filter-tag");
  if (select) {
    const hasOption = Array.from(select.options).some((opt) => opt.value === tag);
    if (!hasOption) {
      const opt = document.createElement("option");
      opt.value = tag;
      opt.textContent = tag;
      select.appendChild(opt);
    }
    select.value = tag;
  }
  renderCfFilteredTable();
  showToast(`Đang lọc Codeforces theo tag: ${tag}`, "info", 2500);
}

/**
 * Gắn sự kiện điều hướng + chuyển khoảng thời gian Activity Chart.
 */
function bindNavigation() {
  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchWorkspace(btn.dataset.target);
    });
  });

  document.querySelectorAll(".range-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const range = btn.dataset.range || "30d";
      document.querySelectorAll(".range-btn").forEach((b) => {
        b.classList.toggle("range-btn--active", b === btn);
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      if (_appState) {
        if (!_appState.preferences) _appState.preferences = {};
        _appState.preferences.activityRange = range;
        persistState();
        renderOverview(_appState);
      }
    });
  });

  const localBtn = $("status-local-runner");
  if (localBtn) {
    localBtn.addEventListener("click", () => refreshRunnerStatuses());
  }
  const cloudBtn = $("status-cloud-runner");
  if (cloudBtn) {
    cloudBtn.addEventListener("click", () => openSettingsModal());
  }
}

/**
 * Kiểm tra trạng thái Local Runner (không bịa trạng thái Online).
 */
async function refreshRunnerStatuses() {
  const cfg = getConfig();
  updateRunnerStatus("local", "checking", "Đang kiểm tra kết nối...");
  const local = await checkLocalRunner(cfg.localRunnerEndpoint);
  updateRunnerStatus("local", local.status, local.detail);
  updateRunnerStatus("cloud", "ready", "Sẵn sàng fallback Wandbox API khi cần.");
}

/**
 * Cập nhật số dòng gutter cho #code-editor.
 */
function updateEditorGutter() {
  const editor = $("code-editor");
  const gutter = document.querySelector(".editor-gutter");
  if (!editor || !gutter) return;
  const lineCount = Math.max(1, editor.value.split("\n").length);
  gutter.textContent = Array.from({ length: lineCount }, (_, i) => i + 1).join("\n");
  if (typeof updateCodeHighlight === "function") updateCodeHighlight();
}

function setSandboxRunningState(running) {
  _isRunningCode = running;
  const btnRun = $("btn-run");
  const btnStop = $("btn-stop");
  const btnEdge = $("btn-edge-test");
  if (btnRun) btnRun.disabled = running;
  if (btnStop) btnStop.disabled = !running;
  if (btnEdge) btnEdge.disabled = running;
}

function switchSandboxTab(tabName) {
  const tabs = [
    { key: "compiler", btn: "tab-sandbox-compiler", panel: "panel-sandbox-compiler" },
    { key: "tests", btn: "tab-sandbox-tests", panel: "panel-sandbox-tests" },
    { key: "problem", btn: "tab-sandbox-problem", panel: "panel-sandbox-problem" },
    { key: "ai", btn: "tab-sandbox-ai", panel: "panel-sandbox-ai" }
  ];
  for (const t of tabs) {
    const active = t.key === tabName;
    const btnEl = $(t.btn);
    const panelEl = $(t.panel);
    if (btnEl) {
      btnEl.classList.toggle("tab-btn--active", active);
      btnEl.setAttribute("aria-selected", active ? "true" : "false");
    }
    if (panelEl) panelEl.hidden = !active;
  }
}

function readProblemMetaFromForm() {
  return {
    name: ($("prob-name")?.value || "").trim(),
    timeLimit: ($("prob-time-limit")?.value || "").trim(),
    memoryLimit: ($("prob-mem-limit")?.value || "").trim(),
    statement: $("prob-statement")?.value || "",
    inputFormat: $("prob-input-fmt")?.value || "",
    outputFormat: $("prob-output-fmt")?.value || "",
    constraints: $("prob-constraints")?.value || "",
    sampleIO: $("prob-sample")?.value || ""
  };
}

function writeProblemMetaToForm(meta) {
  const m = meta || {};
  if ($("prob-name")) $("prob-name").value = m.name || "";
  if ($("prob-time-limit")) $("prob-time-limit").value = m.timeLimit || "";
  if ($("prob-mem-limit")) $("prob-mem-limit").value = m.memoryLimit || "";
  if ($("prob-statement")) $("prob-statement").value = m.statement || "";
  if ($("prob-input-fmt")) $("prob-input-fmt").value = m.inputFormat || "";
  if ($("prob-output-fmt")) $("prob-output-fmt").value = m.outputFormat || "";
  if ($("prob-constraints")) $("prob-constraints").value = m.constraints || "";
  if ($("prob-sample")) $("prob-sample").value = m.sampleIO || "";
}

/**
 * Gắn sự kiện cho C++ Sandbox (#view-sandbox).
 */

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function updateProblemAttachmentUI(att) {
  const chip = $("ps-file-status");
  const info = $("ps-file-info");
  const preview = $("ps-image-preview");
  if (chip) {
    chip.className = "ps-status-chip";
    if (!att || !att.fileName) {
      chip.classList.add("ps-status-chip--idle");
      chip.textContent = "Chưa có tệp";
    } else if (att.status === "read") {
      chip.classList.add("ps-status-chip--ok");
      chip.textContent = att.pagesRead ? `Đã đọc (${att.pagesRead} trang)` : "Đã đọc";
    } else if (att.status === "vision_ready") {
      chip.classList.add("ps-status-chip--vision");
      chip.textContent = "Ảnh sẵn sàng (Vision)";
    } else {
      chip.classList.add("ps-status-chip--err");
      chip.textContent = "Lỗi đọc tệp";
    }
  }
  if (info) {
    info.textContent = att && att.fileName ? `${att.fileName}${att.fileSize ? ` · ${formatFileSize(att.fileSize)}` : ""}` : "";
  }
  if (preview) {
    if (_pendingImageAttachment && _pendingImageAttachment.dataUrl) {
      preview.hidden = false;
      preview.innerHTML = `<img src="${_pendingImageAttachment.dataUrl}" alt="Ảnh đề bài đính kèm"><span class="field-hint">Ảnh sẽ được gửi kèm model Gemini có hỗ trợ Vision khi bạn nhấn Analyze.</span>`;
    } else {
      preview.hidden = true;
      preview.innerHTML = "";
    }
  }
}

async function handleProblemFileUpload(file) {
  if (!file) return;
  const maxMb = getConfig().maxProblemFileSizeMb || 15;
  const maxBytes = maxMb * 1024 * 1024;
  if (file.size > maxBytes) {
    const att = { fileName: file.name, fileSize: file.size, fileType: file.type, status: "error", statusDetail: `Vượt giới hạn ${maxMb} MB`, pagesRead: 0, failedPages: [] };
    _appState.sandbox.problemAttachment = att;
    updateProblemAttachmentUI(att);
    showToast(`Tệp vượt giới hạn ${maxMb} MB (hiện tại: ${formatFileSize(file.size)}).`, "error");
    return;
  }

  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (["txt", "md", "cpp"].includes(ext)) {
    try {
      const text = await file.text();
      _pendingImageAttachment = null;
      if ($("ps-statement")) $("ps-statement").value = text;
      if ($("prob-statement")) $("prob-statement").value = text;
      if ($("ps-problem-name") && !$("ps-problem-name").value.trim()) {
        const cleanName = file.name.replace(/\.(txt|md|cpp)$/i, "");
        $("ps-problem-name").value = cleanName;
        if ($("prob-name")) $("prob-name").value = cleanName;
      }
      const att = { fileName: file.name, fileSize: file.size, fileType: ext, status: "read", statusDetail: "UTF-8", pagesRead: 0, failedPages: [] };
      _appState.sandbox.problemAttachment = att;
      _appState.sandbox.problemMeta = { ...(_appState.sandbox.problemMeta || {}), name: $("ps-problem-name")?.value || "", statement: text };
      _appState.sandbox.problemStatement = text;
      persistState();
      updateProblemAttachmentUI(att);
      showToast(`Đã đọc tệp ${file.name} (${formatFileSize(file.size)}).`, "success");
    } catch {
      const att = { fileName: file.name, fileSize: file.size, fileType: ext, status: "error", statusDetail: "Không đọc được UTF-8", pagesRead: 0, failedPages: [] };
      updateProblemAttachmentUI(att);
      showToast("Không thể đọc nội dung tệp văn bản.", "error");
    }
    return;
  }

  if (["png", "jpg", "jpeg"].includes(ext)) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
      const mimeType = file.type || (ext === "png" ? "image/png" : "image/jpeg");
      _pendingImageAttachment = { dataUrl, base64, mimeType, fileName: file.name };
      const att = { fileName: file.name, fileSize: file.size, fileType: mimeType, status: "vision_ready", statusDetail: "Đính kèm ảnh Vision", pagesRead: 0, failedPages: [] };
      _appState.sandbox.problemAttachment = att;
      persistState();
      updateProblemAttachmentUI(att);
      showToast(`Đã đính kèm ảnh đề bài ${file.name}. Dùng model Gemini hỗ trợ Vision để chấm.`, "success");
    };
    reader.onerror = () => {
      showToast("Không thể đọc tệp ảnh.", "error");
    };
    reader.readAsDataURL(file);
    return;
  }

  if (ext === "pdf") {
    if (!window.pdfjsLib || typeof window.pdfjsLib.getDocument !== "function") {
      const att = { fileName: file.name, fileSize: file.size, fileType: "pdf", status: "error", statusDetail: "Chưa có PDF.js", pagesRead: 0, failedPages: [] };
      _appState.sandbox.problemAttachment = att;
      updateProblemAttachmentUI(att);
      showToast("Chế độ offline/GitHub Pages hiện chưa nạp thư viện PDF.js. Vui lòng copy/dán đề bài hoặc tải file .txt/.md/ảnh.", "warning", 6500);
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const texts = [];
      const failedPages = [];
      for (let p = 1; p <= pdf.numPages; p += 1) {
        try {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          texts.push(content.items.map((it) => it.str).join(" "));
        } catch {
          failedPages.push(p);
        }
      }
      const extracted = texts.join("\n\n");
      if ($("ps-statement")) $("ps-statement").value = extracted;
      if ($("prob-statement")) $("prob-statement").value = extracted;
      const att = { fileName: file.name, fileSize: file.size, fileType: "pdf", status: "read", statusDetail: `${pdf.numPages - failedPages.length}/${pdf.numPages} trang`, pagesRead: pdf.numPages - failedPages.length, failedPages };
      _appState.sandbox.problemAttachment = att;
      _appState.sandbox.problemMeta = { ...(_appState.sandbox.problemMeta || {}), statement: extracted };
      _appState.sandbox.problemStatement = extracted;
      persistState();
      updateProblemAttachmentUI(att);
      showToast(`Đã đọc ${att.pagesRead}/${pdf.numPages} trang PDF${failedPages.length ? ` (lỗi trang: ${failedPages.join(", ")})` : ""}.`, failedPages.length ? "warning" : "success");
    } catch {
      const att = { fileName: file.name, fileSize: file.size, fileType: "pdf", status: "error", statusDetail: "Lỗi trích xuất PDF", pagesRead: 0, failedPages: [] };
      updateProblemAttachmentUI(att);
      showToast("Không thể trích xuất nội dung PDF.", "error");
    }
    return;
  }

  showToast(`Định dạng .${ext} chưa được hỗ trợ. Chỉ chấp nhận .txt, .md, .cpp, .pdf, .png, .jpg, .jpeg.`, "warning");
}

function bindSandboxEvents() {
  const editor = $("code-editor");
  const stdin = $("stdin-input");
  if (editor) {
    editor.addEventListener("input", () => {
      updateEditorGutter();
      _appState.sandbox.code = editor.value;
      persistState();
    });
    editor.addEventListener("scroll", () => {
      const gutter = document.querySelector(".editor-gutter");
      if (gutter) gutter.scrollTop = editor.scrollTop;
      if (typeof updateCodeHighlight === "function") updateCodeHighlight();
    });
    editor.addEventListener("click", () => {
      if (typeof updateCodeHighlight === "function") updateCodeHighlight();
    });
    editor.addEventListener("keyup", () => {
      if (typeof updateCodeHighlight === "function") updateCodeHighlight();
    });
    editor.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        handleRunCode();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !e.isComposing) {
        e.preventDefault();
        const bar = $("editor-find-bar");
        if (bar) { bar.hidden = false; $("editor-find-input")?.focus(); }
        return;
      }
      if (typeof handleEditorKeydownEnhancements === "function") {
        handleEditorKeydownEnhancements(e, () => {
          updateEditorGutter();
          _appState.sandbox.code = editor.value;
          persistState();
        });
      }
    });
  }

  if (stdin) {
    stdin.addEventListener("input", () => {
      _appState.sandbox.stdin = stdin.value;
      persistState();
    });
  }

  $("tab-sandbox-compiler")?.addEventListener("click", () => switchSandboxTab("compiler"));
  $("tab-sandbox-tests")?.addEventListener("click", () => switchSandboxTab("tests"));
  $("tab-sandbox-problem")?.addEventListener("click", () => switchSandboxTab("problem"));
  $("tab-sandbox-ai")?.addEventListener("click", () => switchSandboxTab("ai"));

  // Problem Statement actions (Phase 05)
  $("btn-save-problem")?.addEventListener("click", () => {
    const meta = readProblemMetaFromForm();
    _appState.sandbox.problemMeta = meta;
    _appState.sandbox.problemStatement = meta.statement;
    _appState.sandbox.constraints = meta.constraints;
    persistState();
    showToast("Đã lưu thông tin đề bài vào bộ nhớ cục bộ.", "success");
  });

  $("btn-clear-problem")?.addEventListener("click", () => {
    openConfirmDialog("Xóa toàn bộ nội dung đề bài hiện tại?", () => {
      const emptyMeta = typeof createDefaultProblemMeta === "function"
        ? createDefaultProblemMeta()
        : { name: "", timeLimit: "", memoryLimit: "", statement: "", inputFormat: "", outputFormat: "", constraints: "", sampleIO: "" };
      _appState.sandbox.problemMeta = emptyMeta;
      _appState.sandbox.problemStatement = "";
      _appState.sandbox.constraints = "";
      writeProblemMetaToForm(emptyMeta);
      persistState();
      showToast("Đã xóa đề bài.", "info");
    });
  });

  $("btn-upload-problem")?.addEventListener("click", () => {
    $("input-problem-file")?.click();
  });

  $("input-problem-file")?.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const content = await file.text();
      if ($("prob-statement")) {
        $("prob-statement").value = content;
      }
      if ($("prob-name") && !$("prob-name").value.trim()) {
        $("prob-name").value = file.name.replace(/\.(txt|md)$/i, "");
      }
      const meta = readProblemMetaFromForm();
      _appState.sandbox.problemMeta = meta;
      _appState.sandbox.problemStatement = meta.statement;
      persistState();
      showToast(`Đã nạp đề bài từ ${file.name}.`, "success");
    } catch {
      showToast("Không thể đọc tệp đề bài.", "error");
    } finally {
      e.target.value = "";
    }
  });


  // Phase 05.1: Problem Statement prominent collapsible panel
  $("problem-statement-panel")?.addEventListener("toggle", (e) => {
    if (_appState && _appState.preferences) {
      _appState.preferences.problemPanelOpen = e.target.open;
      persistState();
    }
  });
  $("ps-problem-name")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("prob-name")) $("prob-name").value = val;
    _appState.sandbox.problemMeta = { ...(_appState.sandbox.problemMeta || {}), name: val };
    persistState();
  });
  $("ps-statement")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("prob-statement")) $("prob-statement").value = val;
    _appState.sandbox.problemMeta = { ...(_appState.sandbox.problemMeta || {}), statement: val };
    _appState.sandbox.problemStatement = val;
    persistState();
  });
  $("btn-ps-upload")?.addEventListener("click", () => $("input-ps-file")?.click());
  $("input-ps-file")?.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) await handleProblemFileUpload(file);
    e.target.value = "";
  });
  $("btn-ps-paste")?.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) { showToast("Clipboard trống.", "warning"); return; }
      if ($("ps-statement")) $("ps-statement").value = text;
      if ($("prob-statement")) $("prob-statement").value = text;
      _appState.sandbox.problemMeta = { ...(_appState.sandbox.problemMeta || {}), statement: text };
      _appState.sandbox.problemStatement = text;
      persistState();
      showToast("Đã dán đề bài từ clipboard.", "success", 2000);
    } catch {
      showToast("Trình duyệt không cho phép đọc clipboard trực tiếp. Hãy dùng Ctrl+V.", "warning");
    }
  });
  $("btn-ps-clear")?.addEventListener("click", () => {
    openConfirmDialog("Xóa đề bài và tệp đính kèm hiện tại?", () => {
      _pendingImageAttachment = null;
      const emptyMeta = typeof createDefaultProblemMeta === "function" ? createDefaultProblemMeta() : { name: "", timeLimit: "", memoryLimit: "", statement: "", inputFormat: "", outputFormat: "", constraints: "", sampleIO: "" };
      _appState.sandbox.problemMeta = emptyMeta;
      _appState.sandbox.problemStatement = "";
      _appState.sandbox.constraints = "";
      _appState.sandbox.problemAttachment = typeof createDefaultProblemAttachment === "function" ? createDefaultProblemAttachment() : { fileName: "", fileSize: 0, status: "idle" };
      if ($("ps-problem-name")) $("ps-problem-name").value = "";
      if ($("ps-statement")) $("ps-statement").value = "";
      writeProblemMetaToForm(emptyMeta);
      updateProblemAttachmentUI(_appState.sandbox.problemAttachment);
      persistState();
      showToast("Đã xóa đề bài.", "info");
    });
  });

  // Phase 05.1: Editor toolbar controls
  $("btn-editor-format")?.addEventListener("click", () => {
    const ed = $("code-editor");
    if (!ed || !ed.value.trim()) { showToast("Chưa có mã nguồn để format.", "warning"); return; }
    if (typeof formatCppCodeBasic === "function") {
      ed.value = formatCppCodeBasic(ed.value);
      updateEditorGutter();
      _appState.sandbox.code = ed.value;
      persistState();
      showToast("Đã định dạng thụt lề C++17 cơ bản.", "success", 2000);
    }
  });
  $("btn-explain-selection")?.addEventListener("click", () => {
    const ed = $("code-editor");
    const sel = ed ? ed.value.slice(ed.selectionStart, ed.selectionEnd).trim() : "";
    if (!sel) {
      showToast("Hãy bôi đen đoạn code muốn AI giải thích trước.", "warning");
      return;
    }
    handleAnalyzeCode({ quickAction: "explain_selection", selectedCode: sel, skipStandalonePrompt: true });
  });
  $("btn-toggle-find")?.addEventListener("click", () => {
    const bar = $("editor-find-bar");
    if (!bar) return;
    bar.hidden = !bar.hidden;
    if (!bar.hidden) $("editor-find-input")?.focus();
  });
  $("btn-close-find")?.addEventListener("click", () => { if ($("editor-find-bar")) $("editor-find-bar").hidden = true; });
  $("btn-find-next")?.addEventListener("click", () => {
    const ed = $("code-editor");
    const q = $("editor-find-input")?.value || "";
    if (!ed || !q) return;
    let idx = ed.value.indexOf(q, _findCursor);
    if (idx === -1) idx = ed.value.indexOf(q, 0);
    if (idx === -1) { showToast(`Không tìm thấy "${q}".`, "warning", 2000); return; }
    ed.focus();
    ed.setSelectionRange(idx, idx + q.length);
    _findCursor = idx + q.length;
    updateCodeHighlight();
  });
  $("btn-replace-all")?.addEventListener("click", () => {
    const ed = $("code-editor");
    const q = $("editor-find-input")?.value || "";
    const rep = $("editor-replace-input")?.value || "";
    if (!ed || !q) return;
    const parts = ed.value.split(q);
    if (parts.length <= 1) { showToast(`Không tìm thấy "${q}".`, "warning", 2000); return; }
    ed.value = parts.join(rep);
    updateEditorGutter();
    _appState.sandbox.code = ed.value;
    persistState();
    showToast(`Đã thay thế ${parts.length - 1} vị trí.`, "success", 2500);
  });
  $("btn-editor-wrap")?.addEventListener("click", (e) => {
    const cfg = getConfig();
    const nextWrap = !(cfg.editor && cfg.editor.wordWrap);
    updateConfig({ editor: { ...cfg.editor, wordWrap: nextWrap } });
    e.currentTarget.setAttribute("aria-pressed", nextWrap ? "true" : "false");
    e.currentTarget.classList.toggle("btn-flag--active", nextWrap);
    if (typeof applyEditorAppearance === "function") applyEditorAppearance(getConfig().editor);
    persistState();
  });
  $("editor-font-size")?.addEventListener("change", (e) => {
    const cfg = getConfig();
    updateConfig({ editor: { ...cfg.editor, fontSize: Number(e.target.value) } });
    if (typeof applyEditorAppearance === "function") applyEditorAppearance(getConfig().editor);
    persistState();
  });
  $("editor-theme-select")?.addEventListener("change", (e) => {
    const cfg = getConfig();
    updateConfig({ editor: { ...cfg.editor, theme: e.target.value } });
    if (typeof applyEditorAppearance === "function") applyEditorAppearance(getConfig().editor);
    persistState();
  });

  // Phase 05.1: AI Quick Actions
  document.querySelectorAll(".ai-quick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.aiAction || "";
      if (action === "explain_compiler_error" && !_lastStderr) {
        showToast("Chưa có Compiler Log. Hãy bấm Run trước hoặc dùng Find Bugs.", "warning");
        return;
      }
      handleAnalyzeCode({ quickAction: action, skipStandalonePrompt: true });
    });
  });

  $("btn-run")?.addEventListener("click", handleRunCode);
  const stdSel = $("sandbox-cpp-standard");
  if (stdSel) {
    stdSel.value = getConfig().cppStandard || "c++17";
    stdSel.addEventListener("change", () => {
      updateConfig({ cppStandard: stdSel.value });
      showToast(`Đã chuyển chuẩn biên dịch sang ${stdSel.value.toUpperCase()}.`, "info", 1800);
    });
  }
  $("btn-stop")?.addEventListener("click", async () => {
    await stopExecution();
    setSandboxRunningState(false);
    updateCompilerStatusBar("idle", "Đã gửi lệnh dừng tiến trình.");
    showToast("Đã hủy thực thi.", "warning");
  });

  $("btn-edge-test")?.addEventListener("click", handleRunEdgeTests);
  $("btn-analyze")?.addEventListener("click", handleAnalyzeCode);

  $("btn-copy-code")?.addEventListener("click", async () => {
    const code = $("code-editor")?.value || "";
    if (!code.trim()) {
      showToast("Chưa có mã nguồn để sao chép.", "warning");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      showToast("Đã sao chép mã nguồn C++.", "success", 2000);
    } catch {
      showToast("Trình duyệt từ chối quyền sao chép clipboard.", "error");
    }
  });

  $("btn-upload-code")?.addEventListener("click", () => {
    $("input-cpp-file")?.click();
  });

  $("input-cpp-file")?.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const content = await file.text();
      if ($("code-editor")) {
        $("code-editor").value = content;
        updateEditorGutter();
        _appState.sandbox.code = content;
        persistState();
        showToast(`Đã nạp tệp ${file.name}.`, "success");
      }
    } catch {
      showToast("Không thể đọc tệp mã nguồn.", "error");
    } finally {
      e.target.value = "";
    }
  });

  $("btn-download-code")?.addEventListener("click", () => {
    const code = $("code-editor")?.value || "";
    if (!code.trim()) {
      showToast("Chưa có mã nguồn để tải xuống.", "warning");
      return;
    }
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "main.cpp";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Đã tải xuống main.cpp.", "success");
  });

  $("btn-clear-code")?.addEventListener("click", () => {
    openConfirmDialog("Đặt lại mã nguồn trong C++ Sandbox về trống?", () => {
      if ($("code-editor")) $("code-editor").value = "";
      updateEditorGutter();
      _appState.sandbox.code = "";
      persistState();
      showToast("Đã xóa mã nguồn.", "info");
    });
  });
}

function updateCompilerStatusBar(state, message) {
  const statusEl = $("compiler-status");
  if (!statusEl) return;
  const dotClass =
    state === "online" || state === "ac" ? "status-dot--ok"
      : state === "error" || state === "ce" || state === "re" ? "status-dot--err"
        : state === "running" || state === "tle" ? "status-dot--warn"
          : "status-dot--idle";
  statusEl.innerHTML = `<span class="status-dot ${dotClass}" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`;
}

async function handleRunCode() {
  if (_isRunningCode) return;
  const code = $("code-editor")?.value || "";
  const stdin = $("stdin-input")?.value || "";
  if (!code.trim()) {
    showToast("Vui lòng nhập mã nguồn C++17 trước khi chạy.", "warning");
    return;
  }

  setSandboxRunningState(true);
  updateCompilerStatusBar("running", "Đang kiểm tra runner và biên dịch...");
  if ($("stdout-output")) $("stdout-output").textContent = "Đang chạy...";
  if ($("stderr-output")) $("stderr-output").textContent = "";

  const res = await executeCodeHybrid(code, stdin, getConfig());
  setSandboxRunningState(false);

  if (res.runner === "local") {
    updateRunnerStatus("local", res.ok ? "online" : "offline", res.ok ? "g++ (c++17)" : res.stderr);
  } else if (res.runner === "wandbox") {
    updateRunnerStatus("cloud", res.ok ? "available" : "unavailable", res.ok ? "Wandbox API" : res.stderr);
  }

  _lastStderr = res.stderr || "";
  if ($("stdout-output")) {
    $("stdout-output").textContent = res.stdout || (res.compileSuccess ? "(Không có output)" : "");
  }
  if ($("stderr-output")) {
    $("stderr-output").textContent = res.stderr || "Không có cảnh báo hoặc lỗi.";
  }

  const rtEl = $("runtime-display");
  if (rtEl) {
    const cMs = res.compileTimeMs !== null && res.compileTimeMs !== undefined ? `${res.compileTimeMs} ms` : "-- ms";
    const rMs = res.executionTimeMs !== null && res.executionTimeMs !== undefined ? `${res.executionTimeMs} ms` : "-- ms";
    const mem = typeof res.memoryKb === "number" ? `${res.memoryKb} KB` : "-- KB";
    rtEl.textContent = `Compile: ${cMs} · Run: ${rMs} · Mem: ${mem}`;
  }

  if (res.verdict === "CE") {
    switchSandboxTab("compiler");
    updateCompilerStatusBar("ce", `Compilation Error (${res.runner})`);
  } else if (res.verdict === "AC") {
    updateCompilerStatusBar("ac", `Hoàn tất — AC (${res.runner})`);
  } else if (res.verdict === "TLE") {
    updateCompilerStatusBar("tle", `Time Limit Exceeded (${res.runner})`);
  } else if (res.verdict === "RE") {
    switchSandboxTab("compiler");
    updateCompilerStatusBar("re", `Runtime Error (${res.runner})`);
  } else {
    switchSandboxTab("compiler");
    updateCompilerStatusBar("error", `Lỗi thực thi (${res.runner || "none"})`);
  }
}

async function handleRunEdgeTests() {
  const code = $("code-editor")?.value || "";
  const stdin = $("stdin-input")?.value || "";
  if (!code.trim()) {
    showToast("Vui lòng nhập mã nguồn C++17 trước khi chạy Edge Test.", "warning");
    return;
  }

  switchSandboxTab("tests");
  const container = $("test-results");
  if (!container) return;

  const userCases = (_appState.sandbox.testCases || []).length > 0
    ? _appState.sandbox.testCases
    : [{ label: "Custom Input hiện tại", input: stdin, expected: "" }];

  container.innerHTML = `<div class="panel-meta">Đang chạy ${userCases.length} test case...</div>`;
  setSandboxRunningState(true);
  const results = await runEdgeTests(code, userCases, {
    config: getConfig(),
    whitespaceMode: getConfig().whitespaceMode
  });
  setSandboxRunningState(false);

  _lastTestSummary = results
    .map((r) => `#${r.index} (${r.label}): ${r.verdict}${typeof r.runtimeMs === "number" ? ` ${r.runtimeMs}ms` : ""}`)
    .join("; ");

  const rowsHtml = results.map((r) => `
    <tr>
      <td class="mono">${r.index}</td>
      <td>${escapeHtml(r.label)}</td>
      <td>${createVerdictBadgeHtml(r.verdict)}</td>
      <td class="mono">${escapeHtml(r.expected || "(chưa nhập)")}</td>
      <td class="mono">${escapeHtml(r.actual.slice(0, 120))}</td>
      <td class="col-num">${typeof r.runtimeMs === "number" ? `${r.runtimeMs} ms` : "--"}</td>
    </tr>
  `).join("");

  container.innerHTML = `
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Nhóm test</th>
            <th>Verdict</th>
            <th>Expected</th>
            <th>Actual</th>
            <th class="col-num">Runtime</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <p class="field-hint" style="margin-top:8px;">Lưu ý: Không tự sinh expected output giả. Chỉ so sánh AC/WA khi bạn nhập expected output.</p>
  `;
}

async function handleAnalyzeCode(opts) {
  const analyzeOpts = opts && typeof opts === "object" && !opts.target ? opts : {};
  const code = $("code-editor")?.value || "";
  if (!code.trim()) {
    showToast("Vui lòng nhập mã nguồn C++17 trước khi phân tích.", "warning");
    return;
  }

  const formMeta = readProblemMetaFromForm();
  const psName = ($("ps-problem-name")?.value || "").trim();
  const psStatement = $("ps-statement")?.value || "";
  const problemMeta = {
    ...(_appState.sandbox.problemMeta || {}),
    ...formMeta,
    name: psName || formMeta.name || (_appState.sandbox.problemMeta?.name || ""),
    statement: psStatement || formMeta.statement || (_appState.sandbox.problemMeta?.statement || "")
  };

  const hasProblem = Boolean(problemMeta.statement.trim() || (_pendingImageAttachment && _pendingImageAttachment.base64));
  if (!hasProblem && !analyzeOpts.skipStandalonePrompt) {
    openConfirmDialog(
      "Chưa nhập Problem Statement. Vẫn phân tích code độc lập? (Độ chính xác sẽ bị giới hạn vì thiếu đề bài.)",
      () => handleAnalyzeCode({ ...analyzeOpts, skipStandalonePrompt: true })
    );
    return;
  }

  switchSandboxTab("ai");
  const target = $("ai-analysis");
  if (target) {
    target.innerHTML = `
      <div id="aura-score-mount"></div>
      <div class="empty-state empty-state--compact" style="margin-top:8px;">
        <div class="sse-live-badge" id="ai-sse-badge">LIVE SSE</div>
        <p class="empty-state-desc" id="ai-progress-msg">Đang chuẩn bị phân tích 7 nhóm bằng Gemini AI...</p>
        <p class="field-hint mono" id="ai-stream-counter" style="margin-top:4px;"></p>
        <button type="button" class="btn btn--secondary btn--sm" id="btn-cancel-analyze" style="margin-top:8px;">Hủy yêu cầu</button>
      </div>
    `;
    if (typeof AiScoreCard !== "undefined" && $("aura-score-mount")) {
      AiScoreCard.mountOrUpdate($("aura-score-mount"), {
        status: "analyzing",
        score: null,
        verdict: "Analyzing...",
        summary: ""
      });
    }
    $("btn-cancel-analyze")?.addEventListener("click", () => {
      cancelAnalysis();
      showToast("Đã gửi lệnh hủy phân tích AI.", "warning");
    });
  }

  const res = await analyzeCppCode(code, {
    stderr: _lastStderr,
    testSummary: _lastTestSummary,
    problemMeta,
    problemStatement: problemMeta.statement || _appState.sandbox.problemStatement,
    constraints: problemMeta.constraints || _appState.sandbox.constraints,
    explanationStyle: getConfig().aiBehavior?.explanationStyle || "direct",
    responseLanguage: getConfig().aiBehavior?.responseLanguage || "vi",
    quickAction: analyzeOpts.quickAction || "",
    selectedCode: analyzeOpts.selectedCode || "",
    imageAttachment: _pendingImageAttachment,
    cache: _appState.aiCache || {},
    config: getConfig(),
    onProgress: (msg) => {
      const pEl = $("ai-progress-msg");
      if (pEl) pEl.textContent = msg;
    },
    onStreamDelta: (_delta, total, model) => {
      const cEl = $("ai-stream-counter");
      if (cEl) cEl.textContent = `Streaming (${model}): đã nhận ${total.length} ký tự UTF-8...`;
    }
  });

  if (!res.ok) {
    if (target) {
      const partialNote = res.partialText
        ? `<details style="margin-top:8px;"><summary class="field-hint">Xem phần dữ liệu đã nhận trước khi dừng</summary><pre class="io-output">${escapeHtml(res.partialText.slice(0, 2000))}</pre></details>`
        : "";
      target.innerHTML = `
        <div id="aura-score-mount"></div>
        <div class="notice-banner notice-banner--warning" role="alert" style="margin-top:8px;">
          <span>${escapeHtml(res.error)}</span>
        </div>
        ${partialNote}
      `;
      if (typeof AiScoreCard !== "undefined" && $("aura-score-mount")) {
        AiScoreCard.mountOrUpdate($("aura-score-mount"), {
          status: res.partialText ? "partial" : "failed",
          score: null,
          verdict: res.partialText ? "Chưa hoàn chỉnh" : "Phân tích thất bại",
          summary: res.partialText ? "Đã giữ lại phần dữ liệu nhận được trước khi dừng." : ""
        });
      }
    }
    return;
  }

  // Cache kết quả mới theo hash (giới hạn số lượng để tránh tràn localStorage)
  if (!res.cached && res.cacheKey) {
    if (!_appState.aiCache || typeof _appState.aiCache !== "object") _appState.aiCache = {};
    _appState.aiCache[res.cacheKey] = {
      data: res.data,
      initialModel: res.initialModel,
      modelUsed: res.modelUsed,
      fallbackReason: res.fallbackReason || "",
      cachedAt: new Date().toISOString()
    };
    const keys = Object.keys(_appState.aiCache);
    if (keys.length > 20) {
      delete _appState.aiCache[keys[0]];
    }
    persistState();
  }

  const d = res.data;
  const ce = parseCounterExample(d);
  const renderList = (arr) => arr && arr.length
    ? `<ul class="analysis-list">${arr.map((item) => `<li>${(typeof ContentRenderer !== "undefined" && ContentRenderer.renderRichContent) ? ContentRenderer.renderRichContent(String(item || "")) : escapeHtml(item)}</li>`).join("")}</ul>`
    : `<p class="field-hint">Không ghi nhận.</p>`;

  const scoreText = d.score !== null && d.score !== undefined ? `${d.score}/10` : "--/10";
  const fbNote = res.fallbackReason ? ` (fallback từ ${res.initialModel}: ${res.fallbackReason})` : "";
  const latNote = typeof res.latencyMs === "number" ? ` · ${res.latencyMs}ms` : "";
  const metaLine = `Model thực tế: ${res.modelUsed || "unknown"}${res.cached ? " · Cached" : ""}${latNote}${fbNote}`;

  const renderMd = (text) => (typeof ContentRenderer !== "undefined" && ContentRenderer.renderRichContent)
    ? ContentRenderer.renderRichContent(String(text || ""))
    : `<p>${escapeHtml(String(text || ""))}</p>`;

  const sec = d.sections || null;
  if (target && sec) {
    const bugItems = Array.isArray(sec.bugs?.structured_items) ? sec.bugs.structured_items : [];
    const bugsHtml = bugItems.length
      ? bugItems.map((b) => {
          const item = typeof b === "string" ? { category: "Logic", severity: "medium", root_cause: b, explanation: b } : b;
          const sev = String(item.severity || "medium").toLowerCase();
          return `
            <div class="ai-bug-card ai-bug-card--${escapeHtml(sev)}">
              <div class="ai-bug-card-head">
                <span class="model-cat-chip">${escapeHtml(item.category || "Logic")}</span>
                <span class="ai-sev-badge">${escapeHtml(sev.toUpperCase())}</span>
                ${item.location ? `<span class="field-hint mono">${escapeHtml(item.location)}</span>` : ""}
              </div>
              <div class="md-body">${renderMd(item.root_cause || item.explanation || "")}</div>
              ${item.fix ? `<div class="ai-bug-fix"><strong>Gợi ý sửa:</strong> ${renderMd(item.fix)}</div>` : ""}
            </div>
          `;
        }).join("")
      : `<p class="field-hint">Không phát hiện lỗi tiềm ẩn nào trong phản hồi AI.</p>`;

    const transportLabel = res.transport === "server_sse"
      ? "SSE Stream"
      : (res.cached ? "Cache" : "REST Direct");

    target.innerHTML = `
      <div class="ai-review-shell">
        <div id="aura-score-mount"></div>
        <div class="ai-review-evidence-bar">
          ${createEvidenceChipHtml(d.evidenceStatus || "AI_INFERRED")}
          ${_lastStderr ? createEvidenceChipHtml("COMPILER_VERIFIED") : ""}
          ${_lastTestSummary ? createEvidenceChipHtml("TEST_VERIFIED") : ""}
          ${fbNote ? `<span class="field-hint mono">${escapeHtml(fbNote.trim())}</span>` : ""}
        </div>

        <div class="ai-complexity-compare" aria-label="So sánh độ phức tạp">
          <div class="ai-cpx-box">
            <div class="ai-cpx-label">Thời gian hiện tại</div>
            <div class="ai-cpx-val">${renderMd(sec.complexity?.time_latex || d.complexity.time || "O(?)")}</div>
          </div>
          <div class="ai-cpx-box">
            <div class="ai-cpx-label">Bộ nhớ / Space</div>
            <div class="ai-cpx-val">${renderMd(sec.complexity?.space_latex || d.complexity.space || "O(?)")}</div>
          </div>
        </div>

        <div class="ai-review-tabs" role="tablist" aria-label="7 mục AI Code Review">
          <button type="button" class="ai-review-tab is-active" role="tab" aria-selected="true" data-ai-rtab="overview">Tổng quan</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="algorithm">Thuật toán</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="complexity">Độ phức tạp</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="bugs">Phát hiện lỗi</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="optimization">Tối ưu</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="code_review">Code Review</button>
          <button type="button" class="ai-review-tab" role="tab" aria-selected="false" data-ai-rtab="cp_tracker">CP Tracker</button>
        </div>

        <div class="ai-review-panels">
          <div class="ai-review-panel" data-ai-rpanel="overview">
            <div class="md-body">${renderMd(sec.overview?.content || d.summary || "Chưa có kết luận tổng quan.")}</div>
            ${sec.overview?.correctness ? `<div class="analysis-block"><div class="analysis-block-title">Tính đúng đắn</div><div class="md-body">${renderMd(sec.overview.correctness)}</div></div>` : ""}
            ${sec.overview?.test_status ? `<div class="analysis-block"><div class="analysis-block-title">Trạng thái test</div><div class="md-body">${renderMd(sec.overview.test_status)}</div></div>` : ""}
            ${(sec.overview?.critical_issues || []).length ? `<div class="analysis-block"><div class="analysis-block-title">Vấn đề nghiêm trọng</div>${renderList(sec.overview.critical_issues)}</div>` : ""}
            <div class="analysis-block"><div class="analysis-block-title">Khuyến nghị</div>${renderList(sec.overview?.recommendations || d.learningRecommendations)}</div>
          </div>

          <div class="ai-review-panel" data-ai-rpanel="algorithm" hidden>
            <div class="analysis-block"><div class="analysis-block-title">Ý tưởng chính</div><div class="md-body">${renderMd(sec.algorithm?.idea || "Chưa có dữ liệu.")}</div></div>
            ${sec.algorithm?.walkthrough ? `<div class="analysis-block"><div class="analysis-block-title">Walkthrough</div><div class="md-body">${renderMd(sec.algorithm.walkthrough)}</div></div>` : ""}
            ${(sec.algorithm?.steps || []).length ? `<div class="analysis-block"><div class="analysis-block-title">Các bước thực hiện</div>${renderList(sec.algorithm.steps)}</div>` : ""}
            ${sec.algorithm?.proof ? `<div class="analysis-block"><div class="analysis-block-title">Chứng minh / Tính đúng đắn</div><div class="md-body">${renderMd(sec.algorithm.proof)}</div></div>` : ""}
            <div class="analysis-block"><div class="analysis-block-title">Edge Cases</div>${renderList(sec.algorithm?.edge_cases || d.edgeCases)}</div>
            ${sec.algorithm?.problem_fit ? `<div class="analysis-block"><div class="analysis-block-title">Mức độ phù hợp đề bài</div><div class="md-body">${renderMd(sec.algorithm.problem_fit)}</div></div>` : ""}
          </div>

          <div class="ai-review-panel" data-ai-rpanel="complexity" hidden>
            <div class="analysis-block">
              <div class="analysis-block-title">Time Complexity</div>
              <div class="md-body">${renderMd(sec.complexity?.time_latex || d.complexity.time)}</div>
            </div>
            <div class="analysis-block">
              <div class="analysis-block-title">Space Complexity</div>
              <div class="md-body">${renderMd(sec.complexity?.space_latex || d.complexity.space)}</div>
            </div>
            <div class="analysis-block">
              <div class="analysis-block-title">Phân tích vòng lặp / đệ quy</div>
              <div class="md-body">${renderMd(sec.complexity?.breakdown || d.complexity.explanation || "Chưa có chi tiết.")}</div>
            </div>
            ${sec.complexity?.limit_evaluation ? `<div class="analysis-block"><div class="analysis-block-title">Đánh giá so với giới hạn</div><div class="md-body">${renderMd(sec.complexity.limit_evaluation)}</div></div>` : ""}
          </div>

          <div class="ai-review-panel" data-ai-rpanel="bugs" hidden>
            ${sec.bugs?.summary ? `<div class="md-body" style="margin-bottom:8px;">${renderMd(sec.bugs.summary)}</div>` : ""}
            ${bugsHtml}
            ${(d.overflowWarnings || []).length ? `<div class="analysis-block"><div class="analysis-block-title">Cảnh báo tràn số</div>${renderList(d.overflowWarnings)}</div>` : ""}
            <div class="analysis-block">
              <div class="analysis-block-title">Counter-example ${ce ? createEvidenceChipHtml(ce.source) : ""}</div>
              ${ce ? `<pre class="io-output">Input:
${escapeHtml(ce.input)}
Expected: ${escapeHtml(ce.expected)}
Lý do: ${escapeHtml(ce.actualReason)}</pre>` : `<p class="field-hint">Không có counter-example.</p>`}
            </div>
          </div>

          <div class="ai-review-panel" data-ai-rpanel="optimization" hidden>
            ${sec.optimization?.bottleneck ? `<div class="analysis-block"><div class="analysis-block-title">Điểm nghẽn (Bottleneck)</div><div class="md-body">${renderMd(sec.optimization.bottleneck)}</div></div>` : ""}
            ${sec.optimization?.improvement ? `<div class="analysis-block"><div class="analysis-block-title">Hướng cải tiến</div><div class="md-body">${renderMd(sec.optimization.improvement)}</div></div>` : ""}
            ${(sec.optimization?.data_structures || []).length ? `<div class="analysis-block"><div class="analysis-block-title">Cấu trúc dữ liệu đề xuất</div>${renderList(sec.optimization.data_structures)}</div>` : ""}
            ${sec.optimization?.before_after ? `<div class="analysis-block"><div class="analysis-block-title">So sánh Trước / Sau</div><div class="md-body">${renderMd(sec.optimization.before_after)}</div></div>` : ""}
            ${sec.optimization?.tradeoff ? `<div class="analysis-block"><div class="analysis-block-title">Trade-off Time / Space</div><div class="md-body">${renderMd(sec.optimization.tradeoff)}</div></div>` : ""}
            <div class="analysis-block"><div class="analysis-block-title">Gợi ý tối ưu cụ thể</div>${renderList(sec.optimization?.optimizations || d.optimizations)}</div>
          </div>

          <div class="ai-review-panel" data-ai-rpanel="code_review" hidden>
            ${sec.code_review?.structure ? `<div class="analysis-block"><div class="analysis-block-title">Cấu trúc mã nguồn</div><div class="md-body">${renderMd(sec.code_review.structure)}</div></div>` : ""}
            ${sec.code_review?.naming ? `<div class="analysis-block"><div class="analysis-block-title">Đặt tên biến / hàm</div><div class="md-body">${renderMd(sec.code_review.naming)}</div></div>` : ""}
            ${sec.code_review?.decomposition ? `<div class="analysis-block"><div class="analysis-block-title">Tách hàm / module</div><div class="md-body">${renderMd(sec.code_review.decomposition)}</div></div>` : ""}
            <div class="analysis-block"><div class="analysis-block-title">Khả năng đọc & bảo trì</div><div class="md-body">${renderMd(sec.code_review?.readability || d.codeStyle || "Chưa có nhận xét.")}</div></div>
            ${sec.code_review?.improved_snippet ? `<div class="analysis-block"><div class="analysis-block-title">Đoạn code cải thiện gợi ý</div><div class="md-body">${renderMd("```cpp\n" + sec.code_review.improved_snippet.replace(/^```[a-z]*\n?|```$/gi, "") + "\n```")}</div></div>` : ""}
          </div>

          <div class="ai-review-panel" data-ai-rpanel="cp_tracker" hidden>
            <div class="analysis-block">
              <div class="analysis-block-title">Tóm tắt kỹ năng (Chỉ đồng bộ field hỗ trợ)</div>
              <p class="field-hint">Chủ đề: <strong>${escapeHtml(sec.cp_tracker?.topic || "Chưa xác định")}</strong></p>
              <p class="field-hint">Kỹ năng: <strong>${escapeHtml(sec.cp_tracker?.skill || "Chưa xác định")}</strong></p>
              <p class="field-hint">Mức độ: <strong>${escapeHtml(sec.cp_tracker?.mastery || "Chưa đánh giá")}</strong></p>
            </div>
            <div class="analysis-block"><div class="analysis-block-title">Điểm mạnh</div>${renderList(sec.cp_tracker?.strengths)}</div>
            <div class="analysis-block"><div class="analysis-block-title">Cần cải thiện</div>${renderList(sec.cp_tracker?.areas_to_improve)}</div>
            <button type="button" class="btn btn--secondary btn--sm" id="btn-sync-ai-tracker">Đồng bộ ghi chú vào CP Tracker</button>
          </div>
        </div>
      </div>
    `;

    if (typeof AiScoreCard !== "undefined" && $("aura-score-mount")) {
      AiScoreCard.mountOrUpdate($("aura-score-mount"), {
        status: d.score !== null && d.score !== undefined ? "completed" : "partial",
        score: d.score,
        verdict: d.verdict,
        latencyMs: res.latencyMs,
        modelUsed: res.modelUsed || "",
        transport: res.cached ? "cache" : (res.transport || ""),
        sections: sec,
        data: d,
        summary: ""
      });
    }

    target.querySelectorAll("[data-ai-rtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.aiRtab;
        target.querySelectorAll("[data-ai-rtab]").forEach((b) => {
          const active = b.dataset.aiRtab === key;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        target.querySelectorAll("[data-ai-rpanel]").forEach((p) => {
          p.hidden = p.dataset.aiRpanel !== key;
        });
      });
    });

    $("btn-sync-ai-tracker")?.addEventListener("click", () => {
      const probKey = String(problemMeta.name || "sandbox_current").trim().toLowerCase().replace(/\s+/g, "_");
      if (!_appState.problemNotes || typeof _appState.problemNotes !== "object") _appState.problemNotes = {};
      const existing = _appState.problemNotes[probKey] || "";
      const summaryLine = `[AI ${new Date().toLocaleDateString("vi-VN")}] Topic: ${sec.cp_tracker?.topic || "N/A"} | Skill: ${sec.cp_tracker?.skill || "N/A"} | Improve: ${(sec.cp_tracker?.areas_to_improve || []).join(", ") || "N/A"}`;
      if (!existing.includes(summaryLine)) {
        _appState.problemNotes[probKey] = existing ? `${existing}\n${summaryLine}` : summaryLine;
        persistState();
        showToast("Đã đồng bộ ghi chú kỹ năng vào CP Tracker (không ghi đè lịch sử).", "success");
      } else {
        showToast("Ghi chú này đã tồn tại trong CP Tracker.", "info");
      }
    });
    return;
  }

  if (target) {
    target.innerHTML = `
      <div class="analysis-stack">
        <div class="analysis-block">
          <div class="grader-score-box">
            <div>
              <div class="grader-score-num mono">${escapeHtml(scoreText)}</div>
              <div class="field-hint">${escapeHtml(d.completionLevel || d.verdict)}</div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
              ${createEvidenceChipHtml(d.evidenceStatus || "AI_INFERRED")}
              ${_lastStderr ? createEvidenceChipHtml("COMPILER_VERIFIED") : ""}
              ${_lastTestSummary ? createEvidenceChipHtml("TEST_VERIFIED") : ""}
              <span class="field-hint mono">${escapeHtml(metaLine)}</span>
            </div>
          </div>
          <p style="margin-top:8px;">${escapeHtml(d.summary || "Không có tóm tắt.")}</p>
        </div>
        ${d.algorithmReview ? `
        <div class="analysis-block">
          <div class="analysis-block-title">Đánh giá thuật toán ${createEvidenceChipHtml("AI_INFERRED")}</div>
          <p>${escapeHtml(d.algorithmReview)}</p>
        </div>` : ""}
        <div class="analysis-block">
          <div class="analysis-block-title">Độ phức tạp</div>
          <p class="mono">Time: ${escapeHtml(d.complexity.time)} · Space: ${escapeHtml(d.complexity.space)}</p>
          <p class="field-hint">${escapeHtml(d.complexity.explanation)}</p>
        </div>
        <div class="analysis-block">
          <div class="analysis-block-title">Lỗi tiềm ẩn / Logic</div>
          ${renderList(d.bugs)}
        </div>
        <div class="analysis-block">
          <div class="analysis-block-title">Edge cases cần kiểm tra</div>
          ${renderList(d.edgeCases)}
        </div>
        <div class="analysis-block">
          <div class="analysis-block-title">Cảnh báo tràn số</div>
          ${renderList(d.overflowWarnings)}
        </div>
        <div class="analysis-block">
          <div class="analysis-block-title">Counter-example ${ce ? createEvidenceChipHtml(ce.source) : ""}</div>
          ${ce
            ? `<pre class="io-output">Input:\n${escapeHtml(ce.input)}\nExpected: ${escapeHtml(ce.expected)}\nLý do: ${escapeHtml(ce.actualReason)}</pre>`
            : `<p class="field-hint">Không có counter-example.</p>`}
        </div>
        ${d.codeStyle ? `
        <div class="analysis-block">
          <div class="analysis-block-title">Code style & Khả năng đọc</div>
          <p>${escapeHtml(d.codeStyle)}</p>
        </div>` : ""}
        <div class="analysis-block">
          <div class="analysis-block-title">Đề xuất tối ưu</div>
          ${renderList(d.optimizations)}
        </div>
        ${d.learningRecommendations && d.learningRecommendations.length ? `
        <div class="analysis-block">
          <div class="analysis-block-title">Gợi ý học tập tiếp theo</div>
          ${renderList(d.learningRecommendations)}
        </div>` : ""}
      </div>
    `;
  }
}

/**
 * Gắn sự kiện CP Tracker (Codeforces + VNOJ).
 */
function bindTrackerEvents() {
  $("tab-tracker-cf")?.addEventListener("click", () => switchTrackerTab("cf"));
  $("tab-tracker-vnoj")?.addEventListener("click", () => switchTrackerTab("vnoj"));

  $("btn-cf-sync")?.addEventListener("click", handleCfSync);
  $("btn-cf-filter")?.addEventListener("click", renderCfFilteredTable);
  $("cf-filter-rating")?.addEventListener("change", renderCfFilteredTable);
  $("cf-filter-tag")?.addEventListener("change", renderCfFilteredTable);
  $("cf-search")?.addEventListener("input", debouncedCfFilter);
  $("btn-cf-view-code")?.addEventListener("click", handleCfViewCode);
  $("btn-cf-suggest")?.addEventListener("click", handleCfSuggest);
  $("btn-random-practice")?.addEventListener("click", handleRandomPractice);
  $("cf-submissions")?.addEventListener("click", (e) => {
    const bm = e.target.closest("[data-bookmark-key]");
    if (bm) {
      const key = bm.dataset.bookmarkKey;
      const list = _appState.bookmarks || [];
      const idx = list.indexOf(key);
      if (idx === -1) list.push(key); else list.splice(idx, 1);
      _appState.bookmarks = list;
      persistState();
      renderCfFilteredTable();
      return;
    }
    const rv = e.target.closest("[data-review-key]");
    if (rv) {
      const key = rv.dataset.reviewKey;
      const list = _appState.reviewFlags || [];
      const idx = list.indexOf(key);
      if (idx === -1) list.push(key); else list.splice(idx, 1);
      _appState.reviewFlags = list;
      persistState();
      renderCfFilteredTable();
      return;
    }
    const infoBtn = e.target.closest("[data-detail-key]");
    if (infoBtn) {
      const key = infoBtn.dataset.detailKey;
      const found = (_appState?.codeforces?.submissions || []).find((x) => x.problemKey === key);
      if (found) openProblemDrawer(found);
      return;
    }
    const noteBtn = e.target.closest("[data-note-key]");
    if (noteBtn) {
      const key = noteBtn.dataset.noteKey;
      const existing = (_appState.problemNotes && _appState.problemNotes[key]) || "";
      const next = window.prompt(`Ghi chú cá nhân cho bài ${key}:`, existing);
      if (next === null) return;
      if (!_appState.problemNotes) _appState.problemNotes = {};
      if (next.trim()) _appState.problemNotes[key] = next.trim();
      else delete _appState.problemNotes[key];
      persistState();
      renderCfFilteredTable();
      showToast(`Đã lưu ghi chú cho ${key}.`, "success", 2000);
    }
  });

  $("btn-vnoj-sync")?.addEventListener("click", handleVnojSync);
  $("vnoj-manual-form")?.addEventListener("submit", handleVnojManualAdd);
  $("btn-vnoj-filter")?.addEventListener("click", renderVnojTable);
  $("vnoj-filter-verdict")?.addEventListener("change", renderVnojTable);

  $("vnoj-submissions")?.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-vnoj-delete]");
    if (!delBtn) return;
    const id = delBtn.dataset.vnojDelete;
    openConfirmDialog("Xóa bản ghi VNOJ này?", () => {
      _appState.manualSubmissions = _appState.manualSubmissions.filter((item) => item.id !== id);
      _appState.vnoj.syncedSubmissions = _appState.vnoj.syncedSubmissions.filter((item) => item.id !== id);
      persistState();
      renderTracker(_appState);
      renderOverview(_appState);
      showToast("Đã xóa bản ghi VNOJ.", "info");
    });
  });
}

function switchTrackerTab(tab) {
  const isCf = tab === "cf";
  $("tab-tracker-cf")?.classList.toggle("tab-btn--active", isCf);
  $("tab-tracker-cf")?.setAttribute("aria-selected", isCf ? "true" : "false");
  $("tab-tracker-vnoj")?.classList.toggle("tab-btn--active", !isCf);
  $("tab-tracker-vnoj")?.setAttribute("aria-selected", !isCf ? "true" : "false");

  if ($("panel-tracker-cf")) $("panel-tracker-cf").hidden = !isCf;
  if ($("panel-tracker-vnoj")) $("panel-tracker-vnoj").hidden = isCf;

  if (_appState && _appState.preferences) {
    _appState.preferences.activeTrackerTab = tab;
    persistState();
  }
}

async function handleCfViewCode() {
  const cfg = getConfig();
  if (!cfg.corsProxyUrl) {
    showToast("Codeforces public API không trả về mã nguồn. Cấu hình CORS Proxy trong Settings để xem trang submission.", "warning");
    return;
  }
  const first = _lastCfRendered && _lastCfRendered[0];
  if (!first || !first.contestId || !first.submissionId) {
    showToast("Chưa có submission Codeforces để xem mã nguồn.", "warning");
    return;
  }
  try {
    const code = await fetchSubmissionCode(first.contestId, first.submissionId, { corsProxyUrl: cfg.corsProxyUrl });
    if ($("code-editor")) {
      $("code-editor").value = code;
      updateEditorGutter();
      switchWorkspace("view-sandbox");
      showToast(`Đã nạp source code bài ${first.problemKey} vào C++ Sandbox.`, "success");
    }
  } catch (err) {
    showToast(err ? err.message : "Không thể tải source code.", "error");
  }
}

async function handleCfSync() {
  const handle = ($("cf-handle")?.value || "").trim();
  if (!handle) {
    showToast("Vui lòng nhập Codeforces handle.", "warning");
    return;
  }

  const btn = $("btn-cf-sync");
  if (btn) btn.disabled = true;

  try {
    const res = await syncCodeforces(handle, { count: 300 });
    _appState.codeforces = {
      handle: res.handle,
      profile: res.profile,
      submissions: res.submissions,
      lastSyncedAt: res.lastSyncedAt
    };
    _seenSuggestionKeys.clear();
    updateConfig({ codeforcesHandle: res.handle });
    persistState();
    renderTracker(_appState);
    renderOverview(_appState);
    showToast(`Đã đồng bộ ${res.submissions.length} submissions (${res.stats.uniqueSolved} bài AC) cho ${res.handle}.`, "success");
  } catch (err) {
    showToast(err ? err.message : "Lỗi đồng bộ Codeforces.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}


function handleRandomPractice() {
  const cfSubs = _appState?.codeforces?.submissions || [];
  if (cfSubs.length === 0) {
    showToast("Chưa có dữ liệu Codeforces. Hãy đồng bộ handle trước khi dùng Random Practice.", "warning");
    return;
  }
  const acSet = new Set(cfSubs.filter((s) => s.verdict === "AC").map((s) => s.problemKey));
  const filtered = filterSubmissions(cfSubs, {
    rating: $("cf-filter-rating")?.value || "",
    tag: $("cf-filter-tag")?.value || "",
    query: $("cf-search")?.value || ""
  });
  const unseenMap = new Map();
  filtered.forEach((s) => {
    if (!acSet.has(s.problemKey) && !unseenMap.has(s.problemKey)) {
      unseenMap.set(s.problemKey, s);
    }
  });
  const pool = Array.from(unseenMap.values());
  if (pool.length === 0) {
    showToast("Không còn bài chưa AC nào khớp bộ lọc hiện tại.", "warning");
    return;
  }
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const container = $("cf-suggestions");
  if (container) {
    container.innerHTML = `
      <div class="suggestion-list">
        <div class="suggestion-item">
          <div>
            <span class="chip">Random Practice</span>
            <a href="${escapeHtml(pick.problemUrl)}" target="_blank" rel="noopener noreferrer" class="suggestion-link mono">${escapeHtml(pick.problemKey)}</a>
            <span class="suggestion-name">${escapeHtml(pick.problemName)}</span>
            <span class="chip chip--mono">${escapeHtml(pick.rating ?? "unrated")}</span>
          </div>
          <div class="field-hint">Bài chưa AC từ dữ liệu đã đồng bộ — <a href="${escapeHtml(pick.problemUrl)}" target="_blank" rel="noopener noreferrer" class="suggestion-link">Open Problem</a></div>
        </div>
      </div>
    `;
  }
  showToast(`Random Practice: ${pick.problemKey} — ${pick.problemName}`, "info", 3500);
}

async function handleCfSuggest() {
  const cf = _appState.codeforces || {};
  if (!cf.submissions || cf.submissions.length === 0) {
    showToast("Chưa đủ dữ liệu. Hãy đồng bộ Codeforces handle trước.", "warning");
    return;
  }

  const btn = $("btn-cf-suggest");
  if (btn) btn.disabled = true;
  const container = $("cf-suggestions");
  if (container) {
    container.innerHTML = `<p class="field-hint">Đang tìm bài phù hợp từ Codeforces problemset...</p>`;
  }

  try {
    const stats = computeCodeforcesStats(cf.submissions);
    const items = await getNextProblems(stats.solvedSet, cf.profile, stats.weakTags, _seenSuggestionKeys);
    if (!container) return;
    if (items.length === 0) {
      container.innerHTML = `<p class="field-hint">Không tìm thấy bài phù hợp trong dải rating hiện tại.</p>`;
      return;
    }
    items.forEach((p) => _seenSuggestionKeys.add(p.problemKey));
    container.innerHTML = `<div class="suggestion-list">${items.map((p) => `
      <div class="suggestion-item">
        <div>
          <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="suggestion-link mono">${escapeHtml(p.problemKey)}</a>
          <span class="suggestion-name">${escapeHtml(p.name)}</span>
          <span class="chip chip--mono">${escapeHtml(p.rating)}</span>
        </div>
        <div class="field-hint">${escapeHtml(p.reason)}</div>
      </div>
    `).join("")}</div>`;
  } catch (err) {
    if (container) {
      container.innerHTML = `<div class="notice-banner notice-banner--warning">${escapeHtml(err ? err.message : "Lỗi tải problemset.")}</div>`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function updateVnojProxyBanner(text) {
  const banner = $("vnoj-proxy-banner");
  if (banner) {
    banner.innerHTML = `<span>${escapeHtml(text)}</span>`;
  }
}

async function handleVnojSync() {
  const username = ($("vnoj-username")?.value || "").trim();
  const btn = $("btn-vnoj-sync");
  if (btn) btn.disabled = true;

  try {
    const cfg = getConfig();
    const defaultWorker = "https://sweet-mountain-242d.trannb-tanvinh.workers.dev";
    const res = await syncVNOJ(username, { vnojWorkerUrl: cfg.vnojWorkerUrl || cfg.corsProxyUrl || defaultWorker, corsProxyUrl: cfg.corsProxyUrl || defaultWorker, forceRefresh: true });
    if (!res.success) {
      updateVnojProxyBanner(res.error);
      showToast(res.error, "warning");
      return;
    }
    _appState.vnoj = {
      username,
      syncedSubmissions: res.submissions,
      lastSyncedAt: res.lastSyncedAt
    };
    updateConfig({ vnojUsername: username });
    persistState();
    renderTracker(_appState);
    renderOverview(_appState);
    updateVnojProxyBanner(`Connected — Đã đồng bộ ${res.submissions.length} bản ghi từ VNOJ.`);
    showToast(`Đã đồng bộ ${res.submissions.length} bài VNOJ.`, "success");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleVnojManualAdd(e) {
  e.preventDefault();
  const res = addManualSubmission({
    problemName: $("vnoj-problem-name")?.value,
    url: $("vnoj-problem-url")?.value,
    verdict: $("vnoj-verdict")?.value,
    date: $("vnoj-date")?.value,
    tags: $("vnoj-tags")?.value,
    note: $("vnoj-note")?.value
  });

  if (!res.ok) {
    showToast(res.error, "warning");
    return;
  }

  _appState.manualSubmissions.unshift(res.item);
  persistState();
  e.target.reset();
  if ($("vnoj-date")) $("vnoj-date").value = new Date().toISOString().slice(0, 10);
  renderTracker(_appState);
  renderOverview(_appState);
  showToast(`Đã thêm bài VNOJ: ${res.item.problemName}.`, "success");
}

function populateModelsDatalist(models) {
  const dl = $("gemini-models-datalist");
  if (!dl) return;
  const regIds = (typeof ModelRegistry !== "undefined" && ModelRegistry.getModelSuggestionsList)
    ? ModelRegistry.getModelSuggestionsList()
    : [];
  const passedIds = (models || []).map((m) => (typeof m === "string" ? m : m.id)).filter(Boolean);
  const ids = Array.from(new Set([...passedIds, ...regIds]));
  dl.innerHTML = ids.map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
}

/**
 * Settings Modal (#settings-modal) — Phase 05 Multi-Model Gemini + Proxy Diagnostics.
 */
function openSettingsModal() {
  const cfg = getConfig();
  if ($("setting-gemini-key")) $("setting-gemini-key").value = cfg.geminiApiKey || "";
  if ($("setting-gemini-model")) $("setting-gemini-model").value = cfg.geminiModel || (typeof ModelRegistry !== "undefined" ? ModelRegistry.getDefaultModelId() : "gemini-3.8-flash");
  if ($("setting-gemini-fb1")) $("setting-gemini-fb1").value = cfg.geminiFallback1 || "";
  if ($("setting-gemini-fb2")) $("setting-gemini-fb2").value = cfg.geminiFallback2 || "";
  if ($("setting-gemini-fb3")) $("setting-gemini-fb3").value = cfg.geminiFallback3 || "";
  if ($("setting-gemini-fb4")) $("setting-gemini-fb4").value = cfg.geminiFallback4 || "";
  if ($("setting-model-explain")) $("setting-model-explain").value = cfg.geminiModelExplain || "";
  if ($("setting-model-grade")) $("setting-model-grade").value = cfg.geminiModelGrade || "";
  if ($("setting-model-vision")) $("setting-model-vision").value = cfg.geminiModelVision || "";
  if ($("setting-max-file-mb")) $("setting-max-file-mb").value = cfg.maxProblemFileSizeMb || 15;
  if ($("setting-wandbox-endpoint")) $("setting-wandbox-endpoint").value = cfg.wandboxEndpoint || "";
  if ($("setting-cf-handle")) $("setting-cf-handle").value = cfg.codeforcesHandle || "";
  if ($("setting-vnoj-username")) $("setting-vnoj-username").value = cfg.vnojUsername || "";
  if ($("setting-local-runner")) $("setting-local-runner").value = cfg.localRunnerEndpoint || "";
  if ($("setting-cors-proxy")) $("setting-cors-proxy").value = cfg.corsProxyUrl || "";
  if ($("model-test-status")) $("model-test-status").textContent = "";
  if ($("proxy-test-status")) {
    $("proxy-test-status").textContent = cfg.corsProxyUrl ? "Đã cấu hình — nhấn Test Connection để kiểm tra." : "Not Configured";
  }
  populateModelsDatalist([...(cfg.discoveredModels || []), ...(cfg.customModels || [])]);
  applyAccentTheme(cfg.accent || "sky-cyan");
  if ($("setting-editor-font-family")) $("setting-editor-font-family").value = cfg.editor?.fontFamily || "JetBrains Mono";
  if ($("setting-editor-font-size")) $("setting-editor-font-size").value = String(cfg.editor?.fontSize || 13);
  if ($("setting-editor-tab-width")) $("setting-editor-tab-width").value = String(cfg.editor?.tabWidth || 2);
  if ($("setting-editor-wrap")) $("setting-editor-wrap").checked = Boolean(cfg.editor?.wordWrap);
  if ($("setting-editor-linenums")) $("setting-editor-linenums").checked = cfg.editor?.lineNumbers !== false;
  if ($("setting-editor-activeline")) $("setting-editor-activeline").checked = cfg.editor?.activeLine !== false;
  if ($("setting-editor-autosave")) $("setting-editor-autosave").checked = cfg.editor?.autoSave !== false;
  if ($("setting-editor-brackets")) $("setting-editor-brackets").checked = cfg.editor?.bracketMatching !== false;
  if ($("setting-ai-style")) $("setting-ai-style").value = cfg.aiBehavior?.explanationStyle || "direct";
  if ($("setting-ai-lang")) $("setting-ai-lang").value = cfg.aiBehavior?.responseLanguage || "vi";
  renderPreferredAndCustomModels();
  const modal = $("settings-modal");
  if (modal) modal.hidden = false;
}

function closeSettingsModal() {
  const modal = $("settings-modal");
  if (modal) modal.hidden = true;
}

function bindSettingsEvents() {
  $("btn-settings")?.addEventListener("click", openSettingsModal);
  $("btn-close-settings")?.addEventListener("click", closeSettingsModal);
  $("btn-cancel-settings")?.addEventListener("click", closeSettingsModal);


  // Visual Overhaul: Tabbed Settings Navigation
  document.querySelectorAll(".settings-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.settingsTab;
      document.querySelectorAll(".settings-tab").forEach((t) => {
        const active = t === tab;
        t.classList.toggle("settings-tab--active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      document.querySelectorAll(".settings-pane").forEach((pane) => {
        pane.hidden = pane.dataset.settingsPane !== target;
      });
    });
  });

  // Visual Overhaul: Live Theme Accent Switcher
  document.querySelectorAll(".accent-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const accent = btn.dataset.accentChoice || "sky-cyan";
      applyAccentTheme(accent);
      updateConfig({ accent });
      persistState();
    });
  });

  // Visual Overhaul: Custom Model ID Add
  $("btn-add-custom-model")?.addEventListener("click", () => {
    const raw = ($("custom-model-input")?.value || "").trim().replace(/^models\//, "");
    if (!raw || !/^[A-Za-z0-9._-]+$/.test(raw)) {
      showToast("Model ID không hợp lệ (chỉ gồm chữ, số, dấu chấm, gạch ngang/dưới).", "warning");
      return;
    }
    const next = Array.from(new Set([...(getConfig().customModels || []), raw]));
    updateConfig({ customModels: next });
    persistState();
    if ($("custom-model-input")) $("custom-model-input").value = "";
    populateModelsDatalist([...(getConfig().discoveredModels || []), ...next]);
    renderPreferredAndCustomModels();
    showToast(`Đã thêm Custom Model: ${raw}.`, "success", 2500);
  });

  // Visual Overhaul: Reset Section / Reset All Preferences
  document.querySelectorAll("[data-reset-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = btn.dataset.resetSection;
      if (sec === "appearance") {
        applyAccentTheme("sky-cyan");
        updateConfig({ accent: "sky-cyan" });
      } else if (sec === "editor") {
        updateConfig({ editor: { theme: "midnight-blue", fontSize: 13, fontFamily: "JetBrains Mono", tabWidth: 2, wordWrap: false, lineNumbers: true, activeLine: true, autoSave: true, bracketMatching: true } });
        applyFullEditorErgonomics(getConfig().editor);
      } else if (sec === "ai-behavior") {
        updateConfig({ aiBehavior: { explanationStyle: "direct", responseLanguage: "vi" } });
        if ($("setting-ai-style")) $("setting-ai-style").value = "direct";
        if ($("setting-ai-lang")) $("setting-ai-lang").value = "vi";
      }
      persistState();
      showToast(`Đã đặt lại mục ${sec}.`, "info", 2000);
    });
  });

  $("btn-reset-all-prefs")?.addEventListener("click", () => {
    openConfirmDialog("Đặt lại toàn bộ Workspace Preferences về mặc định? (Giữ nguyên dữ liệu Codeforces/VNOJ đã đồng bộ.)", () => {
      const prevKey = getConfig().geminiApiKey;
      const prevCf = getConfig().codeforcesHandle;
      const prevVnoj = getConfig().vnojUsername;
      const prevWorker = getConfig().vnojWorkerUrl;
      resetConfig();
      updateConfig({ geminiApiKey: prevKey, codeforcesHandle: prevCf, vnojUsername: prevVnoj, vnojWorkerUrl: prevWorker });
      applyAccentTheme("sky-cyan");
      applyFullEditorErgonomics(getConfig().editor);
      applySandboxSplitterPct(58);
      persistState();
      openSettingsModal();
      showToast("Đã đặt lại toàn bộ preferences.", "success");
    });
  });

  $("btn-close-drawer")?.addEventListener("click", () => {
    if ($("problem-detail-drawer")) $("problem-detail-drawer").hidden = true;
  });
  $("problem-detail-drawer")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.hidden = true;
  });

  $("btn-discover-models")?.addEventListener("click", async () => {
    const key = ($("setting-gemini-key")?.value || "").trim();
    const statusEl = $("model-test-status");
    const btn = $("btn-discover-models");
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = "Đang dò danh sách model từ Gemini API...";
    const res = await fetchAvailableGeminiModels(key);
    if (btn) btn.disabled = false;
    if (!res.ok) {
      if (statusEl) statusEl.textContent = res.error;
      showToast(res.error, "warning");
      return;
    }
    const ids = res.models.map((m) => m.id);
    populateModelsDatalist(ids);
    updateConfig({ discoveredModels: ids });
    const box = $("discovered-models-list");
    if (box) {
      box.hidden = false;
      box.innerHTML = res.models.slice(0, 25).map((m) => `
        <div class="model-item">
          <div class="model-item-main">
            <span class="mono">${escapeHtml(m.id)}</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              ${(m.categories || []).slice(0, 3).map((c) => `<span class="model-cat-chip">${escapeHtml(c)}</span>`).join("")}
            </div>
          </div>
          <button type="button" class="btn btn--secondary btn--xs" data-set-primary="${escapeHtml(m.id)}">Set as Primary</button>
        </div>
      `).join("");
      box.querySelectorAll("[data-set-primary]").forEach((b) => {
        b.addEventListener("click", () => {
          if ($("setting-gemini-model")) $("setting-gemini-model").value = b.dataset.setPrimary;
          showToast(`Đã đặt Primary Model: ${b.dataset.setPrimary} (nhấn Save để lưu).`, "info", 2500);
        });
      });
    }
    if (statusEl) statusEl.textContent = `Tìm thấy ${ids.length} model khả dụng (đã lọc model retired).`;
    showToast(`Đã cập nhật ${ids.length} model vào danh sách gợi ý.`, "success");
  });

  $("btn-test-model")?.addEventListener("click", async () => {
    const key = ($("setting-gemini-key")?.value || "").trim();
    const model = ($("setting-gemini-model")?.value || "").trim();
    const statusEl = $("model-test-status");
    const btn = $("btn-test-model");
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = `Đang test ${model}...`;
    const res = await testGeminiModel(key, model);
    if (btn) btn.disabled = false;
    if (!res.ok) {
      if (statusEl) statusEl.textContent = res.error;
      showToast(res.error, "warning");
      return;
    }
    const msg = `Model '${res.model}' phản hồi OK (${res.latencyMs} ms).`;
    if (statusEl) statusEl.textContent = msg;
    showToast(msg, "success");
  });

  $("btn-test-proxy")?.addEventListener("click", async () => {
    const proxyUrl = ($("setting-cors-proxy")?.value || "").trim();
    const username = ($("setting-vnoj-username")?.value || "").trim();
    const statusEl = $("proxy-test-status");
    const btn = $("btn-test-proxy");
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = "Đang kiểm tra kết nối CORS Proxy...";
    const res = await testVnojProxyConnection(proxyUrl, username);
    if (btn) btn.disabled = false;
    if (statusEl) statusEl.textContent = res.message;
    updateVnojProxyBanner(res.message);
    showToast(res.message, res.ok ? "success" : "warning");
  });

  $("btn-save-settings")?.addEventListener("click", () => {
    const candidate = {
      ...getConfig(),
      geminiApiKey: $("setting-gemini-key")?.value || "",
      geminiModel: $("setting-gemini-model")?.value || (typeof ModelRegistry !== "undefined" ? ModelRegistry.getDefaultModelId() : "gemini-3.8-flash"),
      geminiFallback1: $("setting-gemini-fb1")?.value || "",
      geminiFallback2: $("setting-gemini-fb2")?.value || "",
      geminiFallback3: $("setting-gemini-fb3")?.value || "",
      geminiFallback4: $("setting-gemini-fb4")?.value || "",
      geminiModelExplain: $("setting-model-explain")?.value || "",
      geminiModelGrade: $("setting-model-grade")?.value || "",
      geminiModelVision: $("setting-model-vision")?.value || "",
      maxProblemFileSizeMb: Number($("setting-max-file-mb")?.value || 15),
      wandboxEndpoint: $("setting-wandbox-endpoint")?.value || "",
      codeforcesHandle: $("setting-cf-handle")?.value || "",
      vnojUsername: $("setting-vnoj-username")?.value || "",
      localRunnerEndpoint: $("setting-local-runner")?.value || "",
      vnojWorkerUrl: $("setting-cors-proxy")?.value || "",
      corsProxyUrl: $("setting-cors-proxy")?.value || "",
      editor: {
        ...(getConfig().editor || {}),
        fontFamily: $("setting-editor-font-family")?.value || "JetBrains Mono",
        fontSize: Number($("setting-editor-font-size")?.value || 13),
        tabWidth: Number($("setting-editor-tab-width")?.value || 2),
        wordWrap: Boolean($("setting-editor-wrap")?.checked),
        lineNumbers: Boolean($("setting-editor-linenums")?.checked),
        activeLine: Boolean($("setting-editor-activeline")?.checked),
        autoSave: Boolean($("setting-editor-autosave")?.checked),
        bracketMatching: Boolean($("setting-editor-brackets")?.checked)
      },
      aiBehavior: {
        explanationStyle: $("setting-ai-style")?.value === "socratic" ? "socratic" : "direct",
        responseLanguage: $("setting-ai-lang")?.value === "en" ? "en" : "vi"
      }
    };
    const check = validateConfig(candidate);
    if (!check.valid) {
      const firstErr = Object.values(check.errors)[0];
      showToast(firstErr, "error");
      return;
    }
    updateConfig(candidate);
    persistState();
    if ($("cf-handle") && candidate.codeforcesHandle) $("cf-handle").value = candidate.codeforcesHandle;
    if ($("vnoj-username") && candidate.vnojUsername) $("vnoj-username").value = candidate.vnojUsername;
    updateVnojProxyBanner(candidate.corsProxyUrl
      ? "Đã lưu CORS Proxy URL — nhấn Sync VNOJ hoặc Test Connection trong Settings."
      : "Not Configured — Chưa cấu hình CORS Proxy URL. Biểu mẫu nhập thủ công vẫn hoạt động bình thường.");
    applyFullEditorErgonomics(getConfig().editor);
    closeSettingsModal();
    showToast("Đã lưu cài đặt.", "success");
    refreshRunnerStatuses();
  });
}

/**
 * Data Modal (#data-modal) Export / Import JSON.
 */
function openDataModal() {
  _pendingImportData = null;
  if ($("import-preview")) $("import-preview").textContent = "Chưa chọn tệp JSON nào.";
  if ($("btn-confirm-import")) $("btn-confirm-import").disabled = true;
  if ($("input-import-file")) $("input-import-file").value = "";
  const modal = $("data-modal");
  if (modal) modal.hidden = false;
}

function closeDataModal() {
  const modal = $("data-modal");
  if (modal) modal.hidden = true;
  _pendingImportData = null;
}

function bindDataEvents() {
  const doExport = () => {
    const json = exportJSON(_appState, { includeApiKey: false });
    downloadJSONFile(json);
    showToast("Đã xuất tệp sao lưu JSON (đã ẩn API Key).", "success");
  };

  $("btn-data-modal")?.addEventListener("click", openDataModal);
  $("btn-export-json")?.addEventListener("click", doExport);
  $("btn-modal-export-json")?.addEventListener("click", doExport);
  $("btn-import-json")?.addEventListener("click", openDataModal);
  $("btn-close-data-modal")?.addEventListener("click", closeDataModal);
  $("btn-cancel-import")?.addEventListener("click", closeDataModal);

  $("input-import-file")?.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const res = await importJSON(file, { commit: false });
    const preview = $("import-preview");
    const confirmBtn = $("btn-confirm-import");
    if (!res.ok) {
      _pendingImportData = null;
      if (confirmBtn) confirmBtn.disabled = true;
      if (preview) preview.textContent = `Lỗi: ${res.errors.join(" ")}`;
      showToast(res.errors[0], "error");
      return;
    }
    _pendingImportData = res.data;
    if (confirmBtn) confirmBtn.disabled = false;
    if (preview) {
      const cfCount = res.data.codeforces.submissions.length;
      const manCount = res.data.manualSubmissions.length;
      preview.textContent = `Schema v${res.data.schemaVersion} hợp lệ.\n- Codeforces submissions: ${cfCount}\n- VNOJ manual entries: ${manCount}`;
    }
  });

  $("btn-confirm-import")?.addEventListener("click", () => {
    if (!_pendingImportData) return;
    openConfirmDialog("Ghi đè toàn bộ dữ liệu hiện tại bằng bản sao lưu JSON này? (Hệ thống sẽ tạo backup cục bộ trước khi ghi đè.)", () => {
      backupCurrentData();
      _appState = _pendingImportData;
      updateConfig(_appState.settings || {});
      persistState();
      closeDataModal();
      renderOverview(_appState);
      renderSandbox(_appState);
      renderTracker(_appState);
      showToast("Đã khôi phục dữ liệu JSON thành công.", "success");
    });
  });

  $("btn-confirm-cancel")?.addEventListener("click", closeConfirmDialog);
  $("btn-confirm-ok")?.addEventListener("click", () => {
    const cb = _confirmCallback;
    closeConfirmDialog();
    if (typeof cb === "function") cb();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("modal-confirm")?.hidden) closeConfirmDialog();
      else if (!$("settings-modal")?.hidden) closeSettingsModal();
      else if (!$("data-modal")?.hidden) closeDataModal();
    }
  });
}

/**
 * Render Overview Dashboard + Pure SVG Charts (Zero-Fake-Data).
 */
function renderOverview(state) {
  const cfSubs = state.codeforces?.submissions || [];
  const cfStats = computeCodeforcesStats(cfSubs);
  const vnojAll = [...(state.manualSubmissions || []), ...(state.vnoj?.syncedSubmissions || [])];
  const vnojAc = vnojAll.filter((v) => v.verdict === "AC").length;
  const vnojFail = vnojAll.filter((v) => v.verdict === "WA" || v.verdict === "TLE").length;
  const cfFail = cfSubs.filter((s) => s.verdict === "WA" || s.verdict === "TLE").length;

  const hasData = cfSubs.length > 0 || vnojAll.length > 0;
  const totalSolved = cfStats.uniqueSolved + vnojAc;

  const cards = document.querySelectorAll("#view-overview .kpi-grid .metric-card");
  if (cards.length >= 6) {
    cards[0].querySelector(".metric-value").textContent = hasData ? String(totalSolved) : "--";
    cards[0].querySelector(".metric-context").textContent = hasData
      ? `CF: ${cfStats.uniqueSolved} · VNOJ: ${vnojAc}`
      : "Chưa đồng bộ dữ liệu";

    cards[1].querySelector(".metric-value").textContent = hasData ? String(totalSolved) : "--";
    cards[1].querySelector(".metric-context").textContent = cfStats.acRate !== null
      ? `Tỷ lệ AC CF: ${cfStats.acRate}%`
      : "Tỷ lệ AC: --";

    cards[2].querySelector(".metric-value").textContent = hasData ? String(cfFail + vnojFail) : "--";
    cards[3].querySelector(".metric-value").textContent = state.codeforces?.profile?.rating ?? "--";
    cards[3].querySelector(".metric-context").textContent = state.codeforces?.profile?.rank
      ? `Rank: ${state.codeforces.profile.rank}`
      : "Rank: Chưa xác định";

    const dayMap = typeof aggregateActivityByDay === "function"
      ? aggregateActivityByDay(cfSubs, vnojAll)
      : new Map();
    cards[4].querySelector(".metric-value").textContent = hasData ? String(dayMap.size) : "--";

    const target = getConfig().targetSolvedCount || 120;
    const pct = Math.min(100, Math.round((totalSolved / target) * 100));
    cards[5].querySelector(".metric-value").textContent = hasData ? `${pct}%` : "--%";
    const fill = cards[5].querySelector(".progress-fill");
    if (fill) fill.style.width = hasData ? `${pct}%` : "0%";
    cards[5].querySelector(".metric-context").textContent = `Mục tiêu: ${target} bài`;

    // Render Phase 05 SVG Charts
    const range = (state.preferences && state.preferences.activityRange) || "30d";
    document.querySelectorAll(".range-btn").forEach((b) => {
      b.classList.toggle("range-btn--active", b.dataset.range === range);
      b.setAttribute("aria-pressed", b.dataset.range === range ? "true" : "false");
    });

    if (typeof renderActivityChart === "function") {
      renderActivityChart($("chart-activity"), dayMap, range);
    }
    if (typeof renderHeatmapChart === "function") {
      renderHeatmapChart($("chart-heatmap"), dayMap);
    }
    if (typeof renderTagDistributionChart === "function") {
      renderTagDistributionChart($("chart-tags"), cfStats.tagDist, jumpToCfTag);
    }
    if (typeof renderRatingDistributionChart === "function") {
      renderRatingDistributionChart($("chart-rating"), cfStats.ratingDist);
    }
  }

  // Weak Topics list (clickable to filter CF Tracker)
  const weakEl = $("weak-topics-list");
  if (weakEl) {
    const weakTags = cfStats.weakTags || [];
    if (weakTags.length === 0) {
      weakEl.innerHTML = `<div class="empty-state empty-state--compact"><p class="empty-state-desc">Chưa đủ dữ liệu để phân tích chủ đề yếu.</p></div>`;
    } else {
      weakEl.innerHTML = `<div class="weak-list">${weakTags.map((w) => {
        const pct = Math.round((w.acRate || 0) * 100);
        return `
          <button type="button" class="weak-item" data-weak-tag="${escapeHtml(w.tag)}" title="Mở và lọc tag ${escapeHtml(w.tag)}">
            <span>${escapeHtml(w.tag)}</span>
            <span class="mono field-hint">${w.ac} AC / ${w.fail} Fail (${pct}%)</span>
          </button>
        `;
      }).join("")}</div>`;
      weakEl.querySelectorAll("[data-weak-tag]").forEach((btn) => {
        btn.addEventListener("click", () => jumpToCfTag(btn.dataset.weakTag));
      });
    }
  }

  if (typeof renderStuckProblems === "function") renderStuckProblems(state);

  // Recent Activity table
  const recentTbody = document.querySelector("#view-overview .data-table tbody");
  if (recentTbody) {
    const merged = [
      ...cfSubs.slice(0, 8).map((s) => ({
        name: `${s.problemKey} — ${s.problemName}`,
        source: "Codeforces",
        verdict: s.verdict,
        date: formatRelativeDate(s.submittedAt)
      })),
      ...vnojAll.slice(0, 8).map((v) => ({
        name: v.problemName,
        source: "VNOJ",
        verdict: v.verdict,
        date: formatRelativeDate(v.date)
      }))
    ]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 8);

    if (merged.length === 0) {
      recentTbody.innerHTML = `<tr><td colspan="4" class="table-empty-cell">Chưa có hoạt động gần đây. Bắt đầu bằng cách đồng bộ Codeforces hoặc thêm bài VNOJ.</td></tr>`;
    } else {
      recentTbody.innerHTML = merged.map((row) => `
        <tr>
          <td>${escapeHtml(row.name)}</td>
          <td class="mono">${escapeHtml(row.source)}</td>
          <td>${createVerdictBadgeHtml(row.verdict)}</td>
          <td class="col-num">${escapeHtml(row.date)}</td>
        </tr>
      `).join("");
    }
  }
}

function renderSandbox(state) {
  if ($("code-editor") && typeof state.sandbox?.code === "string") {
    $("code-editor").value = state.sandbox.code;
    updateEditorGutter();
  }
  if ($("stdin-input") && typeof state.sandbox?.stdin === "string") {
    $("stdin-input").value = state.sandbox.stdin;
  }
  writeProblemMetaToForm(state.sandbox?.problemMeta || {});
  if ($("ps-problem-name")) $("ps-problem-name").value = state.sandbox?.problemMeta?.name || "";
  if ($("ps-statement")) $("ps-statement").value = state.sandbox?.problemMeta?.statement || state.sandbox?.problemStatement || "";
  if ($("problem-statement-panel") && state.preferences && typeof state.preferences.problemPanelOpen === "boolean") {
    $("problem-statement-panel").open = state.preferences.problemPanelOpen;
  }
  updateProblemAttachmentUI(state.sandbox?.problemAttachment || null);
  const edCfg = getConfig().editor || { theme: "midnight-blue", fontSize: 13, wordWrap: false };
  if ($("editor-theme-select")) $("editor-theme-select").value = edCfg.theme;
  if ($("editor-font-size")) $("editor-font-size").value = String(edCfg.fontSize);
  if ($("btn-editor-wrap")) {
    $("btn-editor-wrap").setAttribute("aria-pressed", edCfg.wordWrap ? "true" : "false");
    $("btn-editor-wrap").classList.toggle("btn-flag--active", Boolean(edCfg.wordWrap));
  }
  if (typeof applyEditorAppearance === "function") applyEditorAppearance(edCfg);
}

function populateCfTagFilterOptions(cfSubs) {
  const select = $("cf-filter-tag");
  if (!select) return;
  const current = select.value;
  const tagSet = new Set();
  (cfSubs || []).forEach((s) => (s.tags || []).forEach((t) => tagSet.add(t)));
  const sorted = Array.from(tagSet).sort();
  if (sorted.length === 0) return;
  const existing = new Set(Array.from(select.options).map((o) => o.value));
  for (const tag of sorted) {
    if (!existing.has(tag)) {
      const opt = document.createElement("option");
      opt.value = tag;
      opt.textContent = tag;
      select.appendChild(opt);
    }
  }
  if (current) select.value = current;
}


/* =========================================================
   GOOGLE-STYLE PAGINATION STATE & HELPERS (CF & VNOJ)
   ========================================================= */
let _cfPage = 1;
let _cfPageSize = 20;
let _vnojPage = 1;
let _vnojPageSize = 20;

function buildGooglePaginationPages(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push("...");
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push("...");
  pages.push(totalPages);
  return pages;
}

function renderGooglePaginationBar(wrapperEl, opts) {
  if (!wrapperEl) return;
  const barId = `${opts.prefix}-pagination-bar`;
  let bar = document.getElementById(barId);
  if (!bar) {
    bar = document.createElement("div");
    bar.id = barId;
    bar.className = "cp-pagination-bar";
    bar.setAttribute("role", "navigation");
    bar.setAttribute("aria-label", `Phân trang ${opts.prefix.toUpperCase()}`);
    wrapperEl.appendChild(bar);
  }

  const total = opts.totalItems;
  if (total === 0) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;

  const totalPages = Math.max(1, Math.ceil(total / opts.pageSize));
  const curPage = Math.max(1, Math.min(opts.currentPage, totalPages));
  const startIdx = (curPage - 1) * opts.pageSize + 1;
  const endIdx = Math.min(total, curPage * opts.pageSize);
  const pages = buildGooglePaginationPages(curPage, totalPages);

  const pageBtns = pages.map((p) => (
    p === "..."
      ? `<span class="cp-page-ellipsis">…</span>`
      : `<button type="button" class="cp-page-btn${p === curPage ? " is-active" : ""}" data-page="${p}" aria-current="${p === curPage ? "page" : "false"}">${p}</button>`
  )).join("");

  bar.innerHTML = `
    <div class="cp-pagination-info">
      <span>Hiển thị <strong>${startIdx}–${endIdx}</strong> / <strong>${total}</strong> bài nộp</span>
      <select class="cp-page-size-select" data-page-size-select aria-label="Số bài mỗi trang">
        ${[10, 20, 30, 50, 100].map((sz) => `<option value="${sz}"${sz === opts.pageSize ? " selected" : ""}>${sz} / trang</option>`).join("")}
      </select>
    </div>
    <div class="cp-pagination-pages">
      <button type="button" class="cp-page-btn" data-page="${curPage - 1}"${curPage <= 1 ? " disabled" : ""} aria-label="Trang trước">‹</button>
      ${pageBtns}
      <button type="button" class="cp-page-btn" data-page="${curPage + 1}"${curPage >= totalPages ? " disabled" : ""} aria-label="Trang sau">›</button>
    </div>
  `;

  bar.querySelectorAll("[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = Number(btn.getAttribute("data-page"));
      if (Number.isInteger(next) && next >= 1 && next <= totalPages && next !== curPage) {
        opts.onPageChange(next);
      }
    });
  });

  bar.querySelector("[data-page-size-select]")?.addEventListener("change", (e) => {
    const nextSize = Number(e.target.value);
    if ([10, 20, 30, 50, 100].includes(nextSize)) {
      opts.onPageSizeChange(nextSize);
    }
  });
}

function renderCfFilteredTable() {
  const cfSubs = _appState?.codeforces?.submissions || [];
  populateCfTagFilterOptions(cfSubs);
  const filtered = filterSubmissions(cfSubs, {
    rating: $("cf-filter-rating")?.value || "",
    tag: $("cf-filter-tag")?.value || "",
    query: $("cf-search")?.value || ""
  });
  _lastCfRendered = filtered;

  const cfHeading = $("cf-submissions-heading");
  const cfMeta = cfHeading && cfHeading.parentElement ? cfHeading.parentElement.querySelector(".panel-meta") : null;
  if (cfMeta) {
    cfMeta.textContent = `${filtered.length} / ${cfSubs.length} bản ghi`;
  }
  const viewCodeBtn = $("btn-cf-view-code");
  if (viewCodeBtn) {
    const canView = Boolean(getConfig().corsProxyUrl && filtered.length > 0);
    viewCodeBtn.disabled = !canView;
    viewCodeBtn.title = canView
      ? "Tải mã nguồn submission đầu tiên vào C++ Sandbox"
      : "Codeforces public API không trả về source code trực tiếp (cần cấu hình CORS Proxy trong Settings)";
  }

  const wrapper = $("cf-submissions");
  if (!wrapper) return;
  const tbody = wrapper.querySelector("tbody");
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty-cell">${cfSubs.length === 0 ? "Nhập Codeforces handle và nhấn Sync Codeforces để tải lịch sử submissions." : "Không có submission phù hợp bộ lọc."}</td></tr>`;
    renderGooglePaginationBar(wrapper, { prefix: "cf", totalItems: 0, currentPage: 1, pageSize: _cfPageSize, onPageChange: () => {}, onPageSizeChange: () => {} });
    return;
  }

  const cfTotalPages = Math.max(1, Math.ceil(filtered.length / _cfPageSize));
  if (_cfPage > cfTotalPages) _cfPage = 1;
  const cfStart = (_cfPage - 1) * _cfPageSize;
  const cfPageItems = filtered.slice(cfStart, cfStart + _cfPageSize);

  renderGooglePaginationBar(wrapper, {
    prefix: "cf",
    totalItems: filtered.length,
    currentPage: _cfPage,
    pageSize: _cfPageSize,
    onPageChange: (p) => { _cfPage = p; renderCfFilteredTable(); wrapper.scrollIntoView({ behavior: "smooth", block: "nearest" }); },
    onPageSizeChange: (sz) => { _cfPageSize = sz; _cfPage = 1; renderCfFilteredTable(); }
  });

  tbody.innerHTML = cfPageItems.map((sub) => `
    <tr>
      <td class="mono"><a href="${escapeHtml(sub.problemUrl)}" target="_blank" rel="noopener noreferrer" class="suggestion-link">${escapeHtml(sub.problemKey)}</a></td>
      <td>${escapeHtml(sub.problemName)}</td>
      <td class="col-num">${sub.rating ?? "--"}</td>
      <td>${sub.tags.slice(0, 2).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join(" ")}${sub.tags.length > 2 ? ` <span class="chip">+${sub.tags.length - 2}</span>` : ""}</td>
      <td>${createVerdictBadgeHtml(sub.verdict)}</td>
      <td class="col-num">${formatRelativeDate(sub.submittedAt)}</td>
      <td>
        <div class="table-action-group">
          <a href="${escapeHtml(sub.problemUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn--ghost btn--xs" title="Open Problem trên Codeforces">Open</a>
          <button type="button" class="btn btn--ghost btn--xs" data-detail-key="${escapeHtml(sub.problemKey)}" title="Chi tiết bài tập">Info</button>
          <button type="button" class="btn btn--ghost btn--xs ${(_appState?.bookmarks || []).includes(sub.problemKey) ? "btn-flag--active" : ""}" data-bookmark-key="${escapeHtml(sub.problemKey)}" title="Bookmark">★</button>
          <button type="button" class="btn btn--ghost btn--xs ${(_appState?.reviewFlags || []).includes(sub.problemKey) ? "btn-flag--active" : ""}" data-review-key="${escapeHtml(sub.problemKey)}" title="Mark for Review">Rev</button>
          <button type="button" class="btn btn--ghost btn--xs ${(_appState?.problemNotes && _appState.problemNotes[sub.problemKey]) ? "btn-flag--active" : ""}" data-note-key="${escapeHtml(sub.problemKey)}" title="${escapeHtml((_appState?.problemNotes && _appState.problemNotes[sub.problemKey]) || "Personal Note")}">Note</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderVnojTable() {
  const all = [...(_appState?.manualSubmissions || []), ...(_appState?.vnoj?.syncedSubmissions || [])];
  const filtered = filterVNOJSubmissions(all, {
    verdict: $("vnoj-filter-verdict")?.value || ""
  });
  const vnojWrapper = $("vnoj-submissions");
  const tbody = vnojWrapper?.querySelector("tbody");
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="table-empty-cell">Chưa ghi nhận bài VNOJ phù hợp bộ lọc.</td></tr>`;
    renderGooglePaginationBar(vnojWrapper, { prefix: "vnoj", totalItems: 0, currentPage: 1, pageSize: _vnojPageSize, onPageChange: () => {}, onPageSizeChange: () => {} });
    return;
  }

  const vnojTotalPages = Math.max(1, Math.ceil(filtered.length / _vnojPageSize));
  if (_vnojPage > vnojTotalPages) _vnojPage = 1;
  const vnojStart = (_vnojPage - 1) * _vnojPageSize;
  const vnojPageItems = filtered.slice(vnojStart, vnojStart + _vnojPageSize);

  renderGooglePaginationBar(vnojWrapper, {
    prefix: "vnoj",
    totalItems: filtered.length,
    currentPage: _vnojPage,
    pageSize: _vnojPageSize,
    onPageChange: (p) => { _vnojPage = p; renderVnojTable(); vnojWrapper.scrollIntoView({ behavior: "smooth", block: "nearest" }); },
    onPageSizeChange: (sz) => { _vnojPageSize = sz; _vnojPage = 1; renderVnojTable(); }
  });

  tbody.innerHTML = vnojPageItems.map((item) => `
    <tr>
      <td>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="suggestion-link">${escapeHtml(item.problemName)}</a>` : escapeHtml(item.problemName)}</td>
      <td>${createVerdictBadgeHtml(item.verdict)}</td>
      <td>${(item.tags || []).slice(0, 2).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join(" ") || "--"}</td>
      <td class="mono">${escapeHtml(item.source)} <button type="button" class="btn btn--ghost btn--sm" data-vnoj-delete="${escapeHtml(item.id)}" aria-label="Xóa ${escapeHtml(item.problemName)}">Xóa</button></td>
      <td class="col-num">${formatRelativeDate(item.date)}</td>
    </tr>
  `).join("");
}

function renderTracker(state) {
  const cf = state.codeforces || {};
  const cfStats = computeCodeforcesStats(cf.submissions || []);

  if ($("cf-handle") && !($("cf-handle").value)) {
    $("cf-handle").value = cf.handle || getConfig().codeforcesHandle || "";
  }
  const cfRatingBox = $("cf-rating");
  if (cfRatingBox) {
    cfRatingBox.querySelector(".metric-value").textContent = cf.profile?.rating ?? "--";
    cfRatingBox.querySelector(".metric-context").textContent = `Max rating: ${cf.profile?.maxRating ?? "--"}`;
  }
  const cfStatCards = document.querySelectorAll("#cf-stats .metric-card .metric-value");
  if (cfStatCards.length >= 4) {
    cfStatCards[0].textContent = cf.submissions?.length ? String(cfStats.uniqueSolved) : "--";
    cfStatCards[1].textContent = cf.submissions?.length ? String(cfStats.totalSubmissions) : "--";
    cfStatCards[2].textContent = cfStats.acRate !== null ? `${cfStats.acRate}%` : "--%";
    cfStatCards[3].textContent = cfStats.maxSolvedRating ?? "--";
  }

  const vnojManual = state.manualSubmissions || [];
  const vnojSynced = state.vnoj?.syncedSubmissions || [];
  const vnojAll = [...vnojManual, ...vnojSynced];
  const vnojAc = vnojAll.filter((x) => x.verdict === "AC").length;
  const vnojActive = vnojAll.filter((x) => ["WA", "TLE", "RE"].includes(x.verdict)).length;

  const vnojCards = document.querySelectorAll("#vnoj-stats .metric-card .metric-value");
  if (vnojCards.length >= 4) {
    vnojCards[0].textContent = vnojAll.length ? String(vnojAll.length) : "--";
    vnojCards[1].textContent = vnojAll.length ? String(vnojAc) : "--";
    vnojCards[2].textContent = vnojAll.length ? String(vnojActive) : "--";
    vnojCards[3].textContent = `${vnojManual.length} / ${vnojSynced.length}`;
  }

  const cfg = getConfig();
  if ($("vnoj-username") && !$("vnoj-username").value) {
    $("vnoj-username").value = state.vnoj?.username || cfg.vnojUsername || "";
  }
  updateVnojProxyBanner(cfg.corsProxyUrl
    ? "Đã khôi phục CORS Proxy URL từ localStorage — nhấn Sync VNOJ hoặc Test Connection trong Settings."
    : "Not Configured — Chưa cấu hình CORS Proxy cho VNOJ. Biểu mẫu nhập thủ công bên dưới vẫn hoạt động bình thường.");

  renderCfFilteredTable();
  renderVnojTable();
}

/**
 * Khởi tạo toàn bộ ứng dụng khi DOM sẵn sàng.
 */

/* ==========================================================================
   VISUAL OVERHAUL — ACCENT, PERSONALIZATION, SPLITTER, STUCK & DRAWER
   ========================================================================== */

function applyAccentTheme(accent) {
  const allowed = ["sky-cyan", "terminal-emerald", "amber-gold", "monochrome"];
  const target = allowed.includes(accent) ? accent : "sky-cyan";
  document.documentElement.setAttribute("data-accent", target);
  document.querySelectorAll(".accent-swatch-btn").forEach((btn) => {
    btn.classList.toggle("accent-swatch-btn--active", btn.dataset.accentChoice === target);
  });
}

function applyFullEditorErgonomics(edCfg) {
  const ed = edCfg || getConfig().editor || {};
  if (typeof applyEditorAppearance === "function") {
    applyEditorAppearance(ed);
  }
  const frame = $("editor-frame");
  const ta = $("code-editor");
  const layer = $("code-highlight-layer");
  const fontStack = `"${ed.fontFamily || "JetBrains Mono"}", "JetBrains Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace`;
  if (ta) {
    ta.style.fontFamily = fontStack;
    ta.style.tabSize = String(ed.tabWidth || 2);
  }
  if (layer) {
    layer.style.fontFamily = fontStack;
    layer.style.tabSize = String(ed.tabWidth || 2);
  }
  if (frame) {
    frame.classList.toggle("editor-frame--no-linenums", ed.lineNumbers === false);
    frame.classList.toggle("editor-frame--no-activeline", ed.activeLine === false);
  }
}

function applySandboxSplitterPct(pct) {
  const clamped = Math.max(30, Math.min(75, Math.round(Number(pct) || 58)));
  const split = document.querySelector(".sandbox-split");
  const splitter = $("sandbox-splitter");
  if (split) split.style.setProperty("--sandbox-left-pct", `${clamped}%`);
  if (splitter) splitter.setAttribute("aria-valuenow", String(clamped));
  return clamped;
}

function bindSandboxSplitter() {
  const splitter = $("sandbox-splitter");
  const split = document.querySelector(".sandbox-split");
  if (!splitter || !split) return;

  let dragging = false;
  splitter.addEventListener("pointerdown", (e) => {
    dragging = true;
    splitter.classList.add("sandbox-splitter--dragging");
    splitter.setPointerCapture(e.pointerId);
  });
  splitter.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = split.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    const applied = applySandboxSplitterPct(pct);
    updateConfig({ layout: { sandboxLeftPct: applied } });
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove("sandbox-splitter--dragging");
    persistState();
  };
  splitter.addEventListener("pointerup", endDrag);
  splitter.addEventListener("pointercancel", endDrag);
  splitter.addEventListener("keydown", (e) => {
    const cur = getConfig().layout?.sandboxLeftPct || 58;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      const applied = applySandboxSplitterPct(cur - 2);
      updateConfig({ layout: { sandboxLeftPct: applied } });
      persistState();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const applied = applySandboxSplitterPct(cur + 2);
      updateConfig({ layout: { sandboxLeftPct: applied } });
      persistState();
    }
  });

  $("btn-reset-layout")?.addEventListener("click", () => {
    applySandboxSplitterPct(58);
    updateConfig({ layout: { sandboxLeftPct: 58 } });
    persistState();
    showToast("Đã đặt lại bố cục split-pane về 58% / 42%.", "info", 2000);
  });
}

function renderStuckProblems(state) {
  const container = $("stuck-problems-list");
  if (!container) return;
  const cfSubs = state.codeforces?.submissions || [];
  const acSet = new Set(cfSubs.filter((s) => s.verdict === "AC").map((s) => s.problemKey));
  const bookmarks = new Set(state.bookmarks || []);
  const reviews = new Set(state.reviewFlags || []);

  const map = new Map();
  cfSubs.forEach((s) => {
    const isStuck = !acSet.has(s.problemKey) && (s.verdict === "WA" || s.verdict === "TLE" || s.verdict === "RE");
    const isFlagged = bookmarks.has(s.problemKey) || reviews.has(s.problemKey);
    if (isStuck || isFlagged) {
      if (!map.has(s.problemKey)) {
        map.set(s.problemKey, {
          ...s,
          reason: isStuck ? "WA/TLE chưa AC" : (reviews.has(s.problemKey) ? "Marked for Review" : "Bookmarked")
        });
      }
    }
  });

  const items = Array.from(map.values()).slice(0, 8);
  if (items.length === 0) {
    container.innerHTML = `<div class="empty-state empty-state--compact"><p class="empty-state-desc">Chưa có bài WA/TLE chưa giải, bài đánh dấu review hoặc bookmark.</p></div>`;
    return;
  }

  container.innerHTML = `<div class="stuck-grid">${items.map((p) => `
    <div class="stuck-card">
      <div class="stuck-card-top">
        <a href="${escapeHtml(p.problemUrl)}" target="_blank" rel="noopener noreferrer" class="suggestion-link mono">${escapeHtml(p.problemKey)}</a>
        ${createVerdictBadgeHtml(p.verdict)}
      </div>
      <div class="suggestion-name">${escapeHtml(p.problemName)}</div>
      <div class="field-hint">${escapeHtml(p.reason)}${p.rating ? ` · Rating ${escapeHtml(p.rating)}` : ""}</div>
    </div>
  `).join("")}</div>`;
}

function openProblemDrawer(sub) {
  const drawer = $("problem-detail-drawer");
  const title = $("drawer-problem-title");
  const body = $("drawer-problem-body");
  if (!drawer || !body || !sub) return;
  if (title) title.textContent = `${sub.problemKey} — ${sub.problemName}`;
  const isBm = (_appState?.bookmarks || []).includes(sub.problemKey);
  const isRv = (_appState?.reviewFlags || []).includes(sub.problemKey);
  const note = (_appState?.problemNotes && _appState.problemNotes[sub.problemKey]) || "";

  body.innerHTML = `
    <div class="form-row-2">
      <div><span class="field-hint">Nguồn</span><div class="mono">Codeforces</div></div>
      <div><span class="field-hint">Rating</span><div class="mono">${sub.rating ?? "--"}</div></div>
    </div>
    <div class="form-row-2">
      <div><span class="field-hint">Verdict</span><div>${createVerdictBadgeHtml(sub.verdict)}</div></div>
      <div><span class="field-hint">Ngày nộp</span><div class="mono">${formatRelativeDate(sub.submittedAt)}</div></div>
    </div>
    <div><span class="field-hint">Tags</span><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">${(sub.tags || []).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join("") || "--"}</div></div>
    <div><span class="field-hint">URL gốc</span><div><a href="${escapeHtml(sub.problemUrl)}" target="_blank" rel="noopener noreferrer" class="suggestion-link mono">${escapeHtml(sub.problemUrl)}</a></div></div>
    <div class="form-field">
      <label for="drawer-note-input" class="field-label">Personal Notes</label>
      <textarea id="drawer-note-input" class="input textarea-sm" rows="4" placeholder="Ghi chú ý tưởng, lỗi sai, edge cases...">${escapeHtml(note)}</textarea>
    </div>
    <div class="panel-header-actions" style="flex-wrap:wrap;">
      <button type="button" id="btn-drawer-save-note" class="btn btn--primary btn--sm">Save Note</button>
      <button type="button" id="btn-drawer-bm" class="btn btn--secondary btn--sm ${isBm ? "btn-flag--active" : ""}">${isBm ? "★ Bookmarked" : "☆ Bookmark"}</button>
      <button type="button" id="btn-drawer-rv" class="btn btn--secondary btn--sm ${isRv ? "btn-flag--active" : ""}">${isRv ? "Reviewed" : "Mark for Review"}</button>
    </div>
  `;
  drawer.hidden = false;

  $("btn-drawer-save-note")?.addEventListener("click", () => {
    const val = $("drawer-note-input")?.value || "";
    if (!_appState.problemNotes) _appState.problemNotes = {};
    if (val.trim()) _appState.problemNotes[sub.problemKey] = val.trim();
    else delete _appState.problemNotes[sub.problemKey];
    persistState();
    renderCfFilteredTable();
    showToast(`Đã lưu ghi chú cho ${sub.problemKey}.`, "success", 2000);
  });
  $("btn-drawer-bm")?.addEventListener("click", () => {
    const list = _appState.bookmarks || [];
    const idx = list.indexOf(sub.problemKey);
    if (idx === -1) list.push(sub.problemKey); else list.splice(idx, 1);
    _appState.bookmarks = list;
    persistState();
    renderCfFilteredTable();
    renderStuckProblems(_appState);
    openProblemDrawer(sub);
  });
  $("btn-drawer-rv")?.addEventListener("click", () => {
    const list = _appState.reviewFlags || [];
    const idx = list.indexOf(sub.problemKey);
    if (idx === -1) list.push(sub.problemKey); else list.splice(idx, 1);
    _appState.reviewFlags = list;
    persistState();
    renderCfFilteredTable();
    renderStuckProblems(_appState);
    openProblemDrawer(sub);
  });
}

function renderPreferredAndCustomModels() {
  const prefBox = $("preferred-models-list");
  if (prefBox && typeof getPreferredGeminiModels === "function") {
    const pref = getPreferredGeminiModels();
    prefBox.innerHTML = pref.map((m) => `
      <div class="model-item">
        <div class="model-item-main">
          <div><strong>${escapeHtml(m.label)}</strong> <span class="mono field-hint">${escapeHtml(m.id)}</span></div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <span class="model-cat-chip">${escapeHtml(m.role)}</span>
            <span class="model-status-chip">Unknown</span>
          </div>
        </div>
        <button type="button" class="btn btn--secondary btn--xs" data-set-primary="${escapeHtml(m.id)}">Set Primary</button>
      </div>
    `).join("");
    prefBox.querySelectorAll("[data-set-primary]").forEach((b) => {
      b.addEventListener("click", () => {
        if ($("setting-gemini-model")) $("setting-gemini-model").value = b.dataset.setPrimary;
        showToast(`Đã chọn Primary Model: ${b.dataset.setPrimary}.`, "info", 2000);
      });
    });
  }

  const customBox = $("custom-models-list");
  const customModels = getConfig().customModels || [];
  if (customBox) {
    if (customModels.length === 0) {
      customBox.hidden = true;
      customBox.innerHTML = "";
    } else {
      customBox.hidden = false;
      customBox.innerHTML = customModels.map((id) => `
        <div class="model-item">
          <div class="model-item-main">
            <span class="mono">${escapeHtml(id)}</span>
            <span class="model-status-chip">Custom</span>
          </div>
          <div class="table-action-group">
            <button type="button" class="btn btn--secondary btn--xs" data-custom-primary="${escapeHtml(id)}">Set Primary</button>
            <button type="button" class="btn btn--ghost btn--xs btn--ghost-danger" data-custom-remove="${escapeHtml(id)}">Remove</button>
          </div>
        </div>
      `).join("");
      customBox.querySelectorAll("[data-custom-primary]").forEach((b) => {
        b.addEventListener("click", () => {
          if ($("setting-gemini-model")) $("setting-gemini-model").value = b.dataset.customPrimary;
        });
      });
      customBox.querySelectorAll("[data-custom-remove]").forEach((b) => {
        b.addEventListener("click", () => {
          const target = b.dataset.customRemove;
          updateConfig({ customModels: (getConfig().customModels || []).filter((x) => x !== target) });
          persistState();
          renderPreferredAndCustomModels();
          showToast(`Đã xóa custom model ${target}.`, "info", 2000);
        });
      });
    }
  }
}


function initApp() {
  _appState = loadData();
  updateConfig(_appState.settings || {});

  if ($("vnoj-date") && !$("vnoj-date").value) {
    $("vnoj-date").value = new Date().toISOString().slice(0, 10);
  }

  bindNavigation();
  bindSandboxEvents();
  bindTrackerEvents();
  bindSettingsEvents();
  bindDataEvents();

  switchWorkspace(_appState.preferences?.activeView || "view-overview");
  switchTrackerTab(_appState.preferences?.activeTrackerTab || "cf");

  renderOverview(_appState);
  renderSandbox(_appState);
  renderTracker(_appState);

  applyAccentTheme(getConfig().accent || "sky-cyan");
  applySandboxSplitterPct(getConfig().layout?.sandboxLeftPct || 58);
  applyFullEditorErgonomics(getConfig().editor);
  bindSandboxSplitter();
  refreshRunnerStatuses();
}

document.addEventListener("DOMContentLoaded", initApp);
