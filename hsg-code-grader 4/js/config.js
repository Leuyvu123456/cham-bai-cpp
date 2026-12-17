(function (global) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});
  HSG.BT = "`".repeat(3);

  // ============================================================
  // STORAGE KEYS — GIỮ NGUYÊN 100% key cũ để không mất dữ liệu
  // ============================================================
  HSG.STORAGE_KEYS = {
    apiKey: "hsg_cpp_grader_gemini_api_key_v1",
    model: "hsg_cpp_grader_gemini_model_v1",
    cppStd: "hsg_cpp_grader_cpp_std_v1",
    deepThink: "hsg_cpp_grader_deep_think_v1",
    hints: "hsg_cpp_grader_hints_v1",
    genTest: "hsg_cpp_grader_gen_test_v1",
    history: "hsg_cpp_grader_history_v1",
    draft: "hsg_cpp_grader_draft_v1",
    compilerUrl: "hsg_cpp_grader_onlinecompiler_url_v1",
    compilerId: "hsg_cpp_grader_onlinecompiler_id_v1",
    compilerMode: "hsg_cpp_grader_compiler_mode_v1",
    compilerOpt: "hsg_cpp_grader_compiler_opt_v1",
    compilerStrict: "hsg_cpp_grader_compiler_strict_v1",
    compilerSanitizer: "hsg_cpp_grader_compiler_sanitizer_v1",
    layout: "hsg_bento_ide_layout_v2",
    focus: "hsg_bento_ide_focus_v1",
    // Pref mới (tùy chọn, không ảnh hưởng dữ liệu cũ)
    codeFontSize: "hsg_cpp_grader_code_font_size_v1",
  };

  // ============================================================
  // CONSTANTS — GIỮ NGUYÊN Endpoints & Limits
  // ============================================================
  HSG.CONSTANTS = {
    DEFAULT_MODEL_ID: "gemini-3.8-flash",
    GEMINI_API_BASE: "https://generativelanguage.googleapis.com/v1beta/models",
    FALLBACK_CHAIN: [
      "gemini-3.8-flash",
      "gemini-4-hydrogen",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemma-4-31b-it",
    ],
    REQUEST_TIMEOUT_MS: 90000,
    RATE_LIMIT_COOLDOWN_SEC: 45,
    MAX_HISTORY_ITEMS: 50,
    MAX_FILE_BYTES: 15 * 1024 * 1024,
    ALLOWED_TEXT_EXTS: [".txt", ".md"],
    ALLOWED_BINARY_MIMES: new Set([
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/pdf",
    ]),
    LOCAL_HEALTH_URL: "http://localhost:3000/health",
    LOCAL_RUN_URL: "http://localhost:3000/run",
    LOCAL_CONNECT_TIMEOUT_MS: 1200,
    LOCAL_EXEC_TIMEOUT_MS: 6000,
    WANDBOX_ENDPOINT: "https://wandbox.org/api/compile.json",
    DEFAULT_COMPILER_ID: "gcc-head",
    WANDBOX_TIMEOUT_MS: 18000,
    CODE_FONT_MIN: 11,
    CODE_FONT_MAX: 20,
    CODE_FONT_DEFAULT: 13.5,
  };

  // ============================================================
  // GEMINI MODELS
  // ============================================================
  HSG.GEMINI_MODELS = [
    {
      id: "gemini-4-hydrogen",
      group: "gemini",
      label: "Gemini 4 Hydrogen (Mạnh nhất Free Tier)",
      note: "Context 1M token, thinking level low/medium/high/xhigh. Phù hợp phân tích thuật toán khó.",
      supportsThinkingLevel: true,
    },
    {
      id: "gemini-3.8-flash",
      group: "gemini",
      label: "Gemini 3.8 Flash (Cân bằng, mặc định)",
      note: "Model Flash mới nhất, dùng thinking_level cân bằng tốc độ và độ sâu.",
      supportsThinkingLevel: true,
    },
    {
      id: "gemini-3.6-flash",
      group: "gemini",
      label: "Gemini 3.6 Flash (Dự phòng ổn định)",
      note: "Bản Flash đời cận kề, dùng làm fallback sau 3.8 Flash.",
      supportsThinkingLevel: true,
    },
    {
      id: "gemini-3.5-flash-lite",
      group: "gemini",
      label: "Gemini 3.5 Flash-Lite (Siêu nhanh, tiết kiệm quota)",
      note: "Tối ưu tốc độ, hạn mức RPM/RPD thoáng hơn Flash tiêu chuẩn.",
      supportsThinkingLevel: false,
    },
    {
      id: "gemini-3.1-flash-lite",
      group: "gemini",
      label: "Gemini 3.1 Flash-Lite (Gánh tải liên tục)",
      note: "Bản Lite nhẹ, hạn mức cao, phù hợp khi gọi API liên tục.",
      supportsThinkingLevel: false,
    },
    {
      id: "gemini-2.5-flash-lite",
      group: "gemini",
      label: "Gemini 2.5 Flash-Lite (Chỉ tài khoản cũ)",
      note: "Chỉ còn phục vụ tài khoản đã từng gọi model này trước đó.",
      supportsThinkingLevel: false,
    },
    {
      id: "gemma-4-31b-it",
      group: "gemma",
      label: "Gemma 4 31B IT (Suy luận code tốt, quota cao)",
      note: "Open-weight, hạn mức RPM/RPD cao hơn Gemini.",
      supportsThinkingLevel: true,
    },
    {
      id: "gemma-4-26b-a4b-it",
      group: "gemma",
      label: "Gemma 4 26B A4B IT (MoE, cân bằng)",
      note: "MoE 26B, phù hợp chấm nhanh khi Gemini hết quota.",
      supportsThinkingLevel: true,
    },
  ];

  // ============================================================
  // DEFAULT TEMPLATE & SNIPPETS
  // ============================================================
  HSG.DEFAULT_TEMPLATE = [
    "#include <bits/stdc++.h>",
    "using namespace std;",
    "",
    "int main() {",
    "    ios::sync_with_stdio(false);",
    "    cin.tie(nullptr);",
    "",
    "    // Viết code của bạn tại đây",
    "",
    "    return 0;",
    "}",
    "",
  ].join("\n");

  HSG.SNIPPETS = {
    dsu: [
      "struct DSU {",
      "    vector<int> p, sz;",
      "    DSU(int n): p(n+1), sz(n+1, 1) { iota(p.begin(), p.end(), 0); }",
      "    int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); }",
      "    bool unite(int a, int b) {",
      "        a = find(a); b = find(b);",
      "        if (a == b) return false;",
      "        if (sz[a] < sz[b]) swap(a, b);",
      "        p[b] = a; sz[a] += sz[b];",
      "        return true;",
      "    }",
      "};",
      "",
    ].join("\n"),
    bit: [
      "struct BIT {",
      "    int n; vector<long long> t;",
      "    BIT(int n): n(n), t(n+1, 0) {}",
      "    void add(int i, long long v) { for (; i <= n; i += i & -i) t[i] += v; }",
      "    long long sum(int i) { long long s = 0; for (; i > 0; i -= i & -i) s += t[i]; return s; }",
      "    long long range(int l, int r) { return sum(r) - sum(l-1); }",
      "};",
      "",
    ].join("\n"),
    segtree: [
      "struct SegTree {",
      "    int n; vector<long long> t;",
      "    SegTree(const vector<long long>& a) {",
      "        n = (int)a.size(); t.assign(4 * n, 0);",
      "        build(1, 0, n - 1, a);",
      "    }",
      "    void build(int v, int l, int r, const vector<long long>& a) {",
      "        if (l == r) { t[v] = a[l]; return; }",
      "        int m = (l + r) / 2;",
      "        build(2 * v, l, m, a); build(2 * v + 1, m + 1, r, a);",
      "        t[v] = t[2 * v] + t[2 * v + 1];",
      "    }",
      "    void update(int v, int l, int r, int pos, long long val) {",
      "        if (l == r) { t[v] = val; return; }",
      "        int m = (l + r) / 2;",
      "        if (pos <= m) update(2 * v, l, m, pos, val);",
      "        else update(2 * v + 1, m + 1, r, pos, val);",
      "        t[v] = t[2 * v] + t[2 * v + 1];",
      "    }",
      "    long long query(int v, int l, int r, int ql, int qr) {",
      "        if (qr < l || r < ql) return 0;",
      "        if (ql <= l && r <= qr) return t[v];",
      "        int m = (l + r) / 2;",
      "        return query(2 * v, l, m, ql, qr) + query(2 * v + 1, m + 1, r, ql, qr);",
      "    }",
      "};",
      "",
    ].join("\n"),
    dijkstra: [
      "vector<long long> dijkstra(int n, int s, const vector<vector<pair<int,int>>>& g) {",
      "    const long long INF = 4e18;",
      "    vector<long long> d(n + 1, INF);",
      "    priority_queue<pair<long long,int>, vector<pair<long long,int>>, greater<>> pq;",
      "    d[s] = 0; pq.push({0, s});",
      "    while (!pq.empty()) {",
      "        auto [du, u] = pq.top(); pq.pop();",
      "        if (du != d[u]) continue;",
      "        for (auto [v, w] : g[u]) {",
      "            if (d[u] + w < d[v]) {",
      "                d[v] = d[u] + w;",
      "                pq.push({d[v], v});",
      "            }",
      "        }",
      "    }",
      "    return d;",
      "}",
      "",
    ].join("\n"),
    modpow: [
      "long long modpow(long long a, long long e, long long mod) {",
      "    long long r = 1 % mod;",
      "    a %= mod;",
      "    while (e > 0) {",
      "        if (e & 1) r = (__int128)r * a % mod;",
      "        a = (__int128)a * a % mod;",
      "        e >>= 1;",
      "    }",
      "    return r;",
      "}",
      "",
    ].join("\n"),
    sieve: [
      "vector<int> sieve(int n) {",
      "    vector<int> isPrime(n + 1, 1), primes;",
      "    isPrime[0] = isPrime[1] = 0;",
      "    for (int i = 2; i <= n; ++i) {",
      "        if (isPrime[i]) {",
      "            primes.push_back(i);",
      "            for (long long j = 1LL * i * i; j <= n; j += i) isPrime[j] = 0;",
      "        }",
      "    }",
      "    return primes;",
      "}",
      "",
    ].join("\n"),
  };

  HSG.DEFAULT_STRESS_GEN = [
    "#include <bits/stdc++.h>",
    "using namespace std;",
    "int main() {",
    "    mt19937_64 rng(chrono::steady_clock::now().time_since_epoch().count());",
    "    int n = (int)(rng() % 10 + 1);",
    "    cout << n << '\\n';",
    "    for (int i = 0; i < n; ++i) cout << (rng() % 20) << (i + 1 == n ? '\\n' : ' ');",
    "    return 0;",
    "}",
    "",
  ].join("\n");

  HSG.DEFAULT_STRESS_BRUTE = [
    "#include <bits/stdc++.h>",
    "using namespace std;",
    "int main() {",
    "    int n; cin >> n;",
    "    vector<int> a(n);",
    "    for (int& x : a) cin >> x;",
    "    sort(a.begin(), a.end());",
    "    cout << a.back() << '\\n';",
    "    return 0;",
    "}",
    "",
  ].join("\n");

  // ============================================================
  // GLOBAL STATE
  // ============================================================
  HSG.state = {
    cmEditor: null,
    attachedFile: null,
    abortController: null,
    historyItems: [],
    sampleCppCode: "",
    rawMarkdownResult: "",
    rawAiText: "",
    extractedTests: [],
    isGrading: false,
    rateLimitUntil: 0,
    rateLimitTimerId: null,
    focusMode: null,
    lastOptimizedCode: "",
    lastParsedMeta: null,
    lastParsedReport: null,
    lastGenCpp: "",
    lastTrauCpp: "",
    // Bằng chứng chạy compiler thực tế (gửi cho Gemini để tránh bịa kết quả)
    lastRunResult: null,
  };

  // ============================================================
  // UTILS
  // ============================================================
  const utils = {
    escapeHtml(s) {
      return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },

    showToast(msg, ms) {
      const el = document.getElementById("statusToast");
      if (!el) return;
      el.textContent = msg;
      el.classList.remove("hidden");
      clearTimeout(utils._toastId);
      utils._toastId = setTimeout(() => el.classList.add("hidden"), ms || 2400);
    },

    async copyToClipboard(text, okMsg) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        utils.showToast(okMsg || "Đã sao chép.");
      } catch (_) {
        utils.showToast("Không thể sao chép.");
      }
    },

    refreshIcons() {
      if (global.lucide && typeof global.lucide.createIcons === "function") {
        try { global.lucide.createIcons(); } catch (_) {}
      }
    },

    debounce(fn, ms) {
      let id = 0;
      return function (...args) {
        clearTimeout(id);
        id = setTimeout(() => fn.apply(this, args), ms || 200);
      };
    },

    refreshCmEditor() {
      const cm = HSG.state.cmEditor;
      if (cm && typeof cm.refresh === "function") {
        requestAnimationFrame(() => cm.refresh());
      }
    },
  };

  HSG.utils = utils;

  // ============================================================
  // DOM CACHE
  // ============================================================
  let _domCache = null;
  HSG.getDom = function () {
    if (_domCache) return _domCache;
    const $ = (id) => document.getElementById(id);

    const dom = {
      // HEADER
      systemStatusDot: $("systemStatusDot"),
      systemStatusText: $("systemStatusText"),
      modelNote: $("modelNote"),
      geminiModelSelect: $("geminiModelSelect"),
      refreshModelsBtn: $("refreshModelsBtn"),
      deepThinkCheckbox: $("deepThinkCheckbox"),
      progressiveHintsCheckbox: $("progressiveHintsCheckbox"),
      genTestCheckbox: $("genTestCheckbox"),
      timerSelect: $("timerSelect"),
      timerDisplay: $("timerDisplay"),
      timerToggleBtn: $("timerToggleBtn"),
      timerResetBtn: $("timerResetBtn"),
      headerApiStatusBtn: $("headerApiStatusBtn"),
      headerApiStatusText: $("headerApiStatusText"),
      utilityMenuBtn: $("utilityMenuBtn"),
      utilityMenu: $("utilityMenu"),
      toggleHistoryBtn: $("toggleHistoryBtn"),
      historyCountBadge: $("historyCountBadge"),
      toggleApiPanelBtn: $("toggleApiPanelBtn"),
      apiSavedBadge: $("apiSavedBadge"),
      focusEditorBtn: $("focusEditorBtn"),
      focusProblemBtn: $("focusProblemBtn"),
      focusAiBtn: $("focusAiBtn"),
      focusRestoreBtn: $("focusRestoreBtn"),
      exportJsonBtn: $("exportJsonBtn"),
      importJsonInput: $("importJsonInput"),
      clearHistoryBtn: $("clearHistoryBtn"),

      // API ACCORDION
      apiAccordion: $("apiAccordion"),
      geminiApiKeyInput: $("geminiApiKeyInput"),
      toggleApiKeyBtn: $("toggleApiKeyBtn"),
      saveApiKeyBtn: $("saveApiKeyBtn"),
      clearApiKeyBtn: $("clearApiKeyBtn"),
      thinkingModeDesc: $("thinkingModeDesc"),

      // PROBLEM PANEL
      leftProblemCol: $("leftProblemCol"),
      problemTextarea: $("problemTextarea"),
      problemPreview: $("problemPreview"),
      problemEditBtn: $("problemEditBtn"),
      problemPreviewBtn: $("problemPreviewBtn"),
      problemFileInput: $("problemFileInput"),
      attachedFileCard: $("attachedFileCard"),
      attachedFileIcon: $("attachedFileIcon"),
      attachedFileName: $("attachedFileName"),
      attachedFileMeta: $("attachedFileMeta"),
      removeAttachedFileBtn: $("removeAttachedFileBtn"),
      imagePreviewContainer: $("imagePreviewContainer"),
      imagePreviewEl: $("imagePreviewEl"),
      autoSaveBadge: $("autoSaveBadge"),
      gradeBtn: $("gradeBtn"),
      gradeBtnText: $("gradeBtnText"),
      cancelBtn: $("cancelBtn"),

      // EDITOR + TERMINAL
      editorPane: $("editorPane"),
      cppStandardSelect: $("cppStandardSelect"),
      compilerModeSelect: $("compilerModeSelect"),
      lineCountBadge: $("lineCountBadge"),
      lintBadges: $("lintBadges"),
      codeFontDecBtn: $("codeFontDecBtn"),
      codeFontIncBtn: $("codeFontIncBtn"),
      codeFontVal: $("codeFontVal"),
      formatCodeBtn: $("formatCodeBtn"),
      insertTemplateBtn: $("insertTemplateBtn"),
      toggleSnippetMenuBtn: $("toggleSnippetMenuBtn"),
      snippetMenu: $("snippetMenu"),
      cppFileInput: $("cppFileInput"),
      clearCodeBtn: $("clearCodeBtn"),
      toggleFlagsBtn: $("toggleFlagsBtn"),
      flagsMenu: $("flagsMenu"),
      compilerOptCheckbox: $("compilerOptCheckbox"),
      compilerStrictCheckbox: $("compilerStrictCheckbox"),
      compilerSanitizerCheckbox: $("compilerSanitizerCheckbox"),
      toggleStressBtn: $("toggleStressBtn"),
      toggleCompilerConfigBtn: $("toggleCompilerConfigBtn"),
      runCompilerBtn: $("runCompilerBtn"),
      runCompilerBtnText: $("runCompilerBtnText"),
      cppCodeTextarea: $("cppCodeTextarea"),
      splitEditorTerminalResizer: $("splitEditorTerminalResizer"),

      // TERMINAL
      compilerPanel: $("compilerPanel"),
      compilerConfigBox: $("compilerConfigBox"),
      compilerEndpointInput: $("compilerEndpointInput"),
      compilerIdInput: $("compilerIdInput"),
      resetCompilerConfigBtn: $("resetCompilerConfigBtn"),
      stressTestBox: $("stressTestBox"),
      stressRunsInput: $("stressRunsInput"),
      runStressBtn: $("runStressBtn"),
      stressGenCode: $("stressGenCode"),
      stressBruteCode: $("stressBruteCode"),
      stressResultBox: $("stressResultBox"),
      ioSplitContainer: $("ioSplitContainer"),
      stdinPane: $("stdinPane"),
      splitIoResizer: $("splitIoResizer"),
      outputPane: $("outputPane"),
      compilerTestSelect: $("compilerTestSelect"),
      toggleExpectedBtn: $("toggleExpectedBtn"),
      runAllTestsBtn: $("runAllTestsBtn"),
      clearCompilerIoBtn: $("clearCompilerIoBtn"),
      compilerStdin: $("compilerStdin"),
      expectedWrap: $("expectedWrap"),
      compilerExpectedOut: $("compilerExpectedOut"),
      compilerStatusPill: $("compilerStatusPill"),
      compilerEngineBadge: $("compilerEngineBadge"),
      compilerVerdictBadge: $("compilerVerdictBadge"),
      compilerRuntimeMeta: $("compilerRuntimeMeta"),
      copyStdoutBtn: $("copyStdoutBtn"),
      compilerResultBox: $("compilerResultBox"),
      compilerEmptyPlaceholder: $("compilerEmptyPlaceholder"),
      compilerBatchSummary: $("compilerBatchSummary"),
      compilerOutputDiffWrap: $("compilerOutputDiffWrap"),
      compilerStdoutWrap: $("compilerStdoutWrap"),
      compilerStdout: $("compilerStdout"),
      compilerStderrWrap: $("compilerStderrWrap"),
      compilerStderr: $("compilerStderr"),

      // AI DASHBOARD
      rightResultCol: $("rightResultCol"),
      rightTabAi: $("rightTabAi"),
      expandRightColBtn: $("expandRightColBtn"),
      resultActions: $("resultActions"),
      copySampleCodeBtn: $("copySampleCodeBtn"),
      copyAllMarkdownBtn: $("copyAllMarkdownBtn"),
      scoreSummaryBanner: $("scoreSummaryBanner"),
      scoreGaugeCircle: $("scoreGaugeCircle"),
      extractedScoreText: $("extractedScoreText"),
      extractedVerdictBadge: $("extractedVerdictBadge"),
      evalTypeBadge: $("evalTypeBadge"),
      confidenceBadge: $("confidenceBadge"),
      kpiBigO: $("kpiBigO"),
      kpiSpeed: $("kpiSpeed"),
      kpiVerdict: $("kpiVerdict"),
      kpiVerdictSub: $("kpiVerdictSub"),
      scoreBasisNote: $("scoreBasisNote"),
      complexityCard: $("complexityCard"),
      complexityCurrent: $("complexityCurrent"),
      complexityOptimal: $("complexityOptimal"),
      errorBox: $("errorBox"),
      errorTitle: $("errorTitle"),
      errorMessage: $("errorMessage"),
      errorHint: $("errorHint"),
      rateLimitBanner: $("rateLimitBanner"),
      rateLimitCountdownText: $("rateLimitCountdownText"),
      loadingBox: $("loadingBox"),
      loadingElapsedText: $("loadingElapsedText"),
      streamLiveBox: $("streamLiveBox"),
      streamCharsCount: $("streamCharsCount"),
      streamRawPreview: $("streamRawPreview"),
      emptyStateBox: $("emptyStateBox"),
      analysisTabsContainer: $("analysisTabsContainer"),
      tabBtnBugs: $("tabBtnBugs"),
      tabBtnGenTest: $("tabBtnGenTest"),
      markdownOverview: $("markdownOverview"),
      markdownComplexity: $("markdownComplexity"),
      markdownBugs: $("markdownBugs"),
      wrongTestsContainer: $("wrongTestsContainer"),
      markdownCode: $("markdownCode"),
      codeViewerCard: $("codeViewerCard"),
      codeViewerCode: $("codeViewerCode"),
      codeDiffView: $("codeDiffView"),
      toggleCodeDiffBtn: $("toggleCodeDiffBtn"),
      copyCodeViewerBtn: $("copyCodeViewerBtn"),
      applyCodeBtn: $("applyCodeBtn"),
      undoApplyCodeBtn: $("undoApplyCodeBtn"),
      genTestContainer: $("genTestContainer"),
      markdownOutput: $("markdownOutput"),

      // HISTORY DRAWER
      historyDrawer: $("historyDrawer"),
      historyDrawerBackdrop: $("historyDrawerBackdrop"),
      closeHistoryDrawerBtn: $("closeHistoryDrawerBtn"),
      historyPanel: $("historyPanel"),
      historyTotalBadge: $("historyTotalBadge"),
      topicStatsStrip: $("topicStatsStrip"),
      historySearchInput: $("historySearchInput"),
      historyTopicFilter: $("historyTopicFilter"),
      historyScoreFilter: $("historyScoreFilter"),
      historyTimeFilter: $("historyTimeFilter"),
      historyListContainer: $("historyListContainer"),

      // GLOBAL / LAYOUT
      statusToast: $("statusToast"),
      workspaceSplitGrid: $("workspaceSplitGrid"),
      splitLeftResizer: $("splitLeftResizer"),
      splitColResizer: $("splitColResizer"),
    };

    _domCache = dom;
    return dom;
  };

  HSG.resetDomCache = function () { _domCache = null; };
})(window);
