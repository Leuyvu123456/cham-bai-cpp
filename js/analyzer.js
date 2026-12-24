/**
 * analyzer.js — Refactored AI Code Review Engine (7 Independent Sections + Real SSE Streaming).
 *
 * Tính năng:
 * - Sử dụng ModelRegistry (js/model-registry.js) làm Single Source of Truth.
 * - Real SSE Streaming qua server.py (/api/ai/review/stream) -> Gemini streamGenerateContent?alt=sse.
 * - Tự động fallback sang direct browser SSE / REST generateContent nếu server.py chưa chạy.
 * - Bộ parser SSE chuẩn chịu lỗi split chunks, multi-event chunks, UTF-8 tiếng Việt.
 * - Chặn request trùng lặp đồng thời (in-flight lock), hỗ trợ AbortController, giữ nội dung đã nhận khi mất kết nối.
 * - Wiring explanationStyle (socratic/direct) và responseLanguage (vi/en) vào prompt.
 * - Structured JSON 7 nhóm độc lập: overview, algorithm, complexity, bugs, optimization, code_review, cp_tracker.
 * - KHÔNG mặc định điểm 10/10 khi thiếu dữ liệu. KHÔNG dùng eval(). KHÔNG ghi API Key ra console.
 */

let _analyzeAbortController = null;
let _analyzeInFlightRequestId = null;

function _reg() {
  return (typeof ModelRegistry !== "undefined" && ModelRegistry) ? ModelRegistry : null;
}

function isRetiredOrNonTextModel(modelId) {
  const reg = _reg();
  return reg ? reg.isRetiredOrNonTextModel(modelId) : false;
}

function classifyGeminiModel(modelId, displayName) {
  const reg = _reg();
  return reg ? reg.classifyModel(modelId, displayName) : ["Balanced"];
}

function hashGradingKey(parts) {
  const input = (Array.isArray(parts) ? parts : [parts]).join("||");
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return `g2_${(hash >>> 0).toString(16)}`;
}

/**
 * Khám phá danh sách Gemini model thực tế qua ListModels API (ưu tiên trực tiếp hoặc proxy server.py).
 * Không bao giờ xóa các model cấu hình hợp lệ trước đó khi API lỗi tạm thời.
 */
async function fetchAvailableGeminiModels(apiKey, options) {
  const key = (apiKey || "").trim();
  const reg = _reg();
  if (!key) {
    if (reg) reg.setRegistryStatus("error", "Chưa nhập Gemini API Key.");
    return { ok: false, models: [], error: "Vui lòng nhập Gemini API Key trước khi làm mới danh sách model." };
  }

  if (reg) reg.setRegistryStatus("loading", "");

  const opts = options || {};
  const cfg = opts.config || (typeof getConfig === "function" ? getConfig() : {});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  let rawModels = null;
  let lastErr = "";

  // 1. Thử trực tiếp Gemini ListModels API
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) {
      lastErr = res.status === 400 || res.status === 401 || res.status === 403
        ? "API Key không hợp lệ hoặc bị từ chối quyền."
        : `Gemini API trả về HTTP ${res.status}.`;
    } else {
      const data = await res.json();
      rawModels = Array.isArray(data && data.models) ? data.models : [];
    }
  } catch (err) {
    lastErr = err && err.name === "AbortError"
      ? "Hết thời gian chờ khi dò danh sách model."
      : "Không thể kết nối trực tiếp Gemini API.";
  }

  // 2. Fallback qua local server.py /api/models nếu có và chưa bị lỗi 401/403
  if (rawModels === null && cfg.localRunnerEndpoint && !/không hợp lệ|từ chối quyền/i.test(lastErr)) {
    try {
      const proxyRes = await fetch(`${cfg.localRunnerEndpoint}/api/models`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ apiKey: key })
      });
      if (proxyRes.ok) {
        const proxyData = await proxyRes.json();
        if (proxyData && proxyData.ok && Array.isArray(proxyData.models)) {
          rawModels = proxyData.models;
        }
      }
    } catch {
      // giữ nguyên lastErr
    }
  }

  clearTimeout(timer);

  if (rawModels === null) {
    if (reg) reg.setRegistryStatus("error", lastErr || "Không thể lấy danh sách model.");
    return {
      ok: false,
      models: [],
      error: lastErr || "Không thể kết nối Gemini API để lấy danh sách model."
    };
  }

  const usable = rawModels
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => {
      const id = reg ? reg.normalizeModelId(m.name) : String(m.name || "").replace(/^models\//, "");
      const displayName = m.displayName || id;
      const caps = reg ? reg.inferCapabilities(id, displayName) : ["text", "code"];
      return {
        id,
        displayName,
        name: displayName,
        inputTokenLimit: typeof m.inputTokenLimit === "number" ? m.inputTokenLimit : null,
        categories: classifyGeminiModel(id, displayName),
        capabilities: caps,
        supportsVision: caps.includes("vision")
      };
    })
    .filter((m) => m.id && !isRetiredOrNonTextModel(m.id));

  usable.sort((a, b) => {
    const rank = (id) => {
      if (/gemini-3\.8-flash/i.test(id)) return 1;
      if (/gemini-3\.6-flash/i.test(id)) return 2;
      if (/gemini-3\.5-flash/i.test(id)) return 3;
      if (/gemini-3\.1-pro/i.test(id)) return 4;
      if (/gemini-3\./i.test(id)) return 5;
      if (/gemini-4/i.test(id)) return 6;
      if (/gemini-2\.5/i.test(id)) return 8;
      return 10;
    };
    return rank(a.id) - rank(b.id) || a.id.localeCompare(b.id);
  });

  if (usable.length === 0) {
    if (reg) reg.setRegistryStatus("error", "Không tìm thấy model khả dụng nào hỗ trợ generateContent.");
    return { ok: false, models: [], error: "Không tìm thấy model khả dụng nào hỗ trợ generateContent." };
  }

  if (reg) {
    reg.syncModelRegistry({
      discoveredModels: usable.map((m) => m.id),
      discoveredMeta: usable,
      customModels: cfg.customModels || [],
      status: "ready",
      lastError: ""
    });
  }

  return { ok: true, models: usable };
}

/**
 * Kiểm tra nhanh 1 model cụ thể bằng request thực tế.
 */
async function testGeminiModel(apiKey, modelName) {
  const key = (apiKey || "").trim();
  const reg = _reg();
  const model = reg ? reg.normalizeModelId(modelName) : (modelName || "").trim().replace(/^models\//, "");
  if (!key) return { ok: false, error: "Chưa nhập Gemini API Key." };
  if (!model) return { ok: false, error: "Chưa chọn tên model." };

  const start = performance.now();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Trả về đúng chữ OK." }] }],
        generationConfig: { maxOutputTokens: 8 }
      })
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return { ok: false, model, latencyMs, error: `Model '${model}' trả về HTTP ${res.status}.` };
    }
    return { ok: true, model, latencyMs };
  } catch (err) {
    return {
      ok: false,
      model,
      latencyMs: Math.round(performance.now() - start),
      error: err && err.name === "AbortError" ? "Quá thời gian phản hồi." : "Lỗi kết nối khi test model."
    };
  } finally {
    clearTimeout(timer);
  }
}

function cancelAnalysis() {
  if (_analyzeAbortController) {
    _analyzeAbortController.abort();
    _analyzeAbortController = null;
  }
  _analyzeInFlightRequestId = null;
}

function isAnalysisInFlight() {
  return Boolean(_analyzeInFlightRequestId);
}

const QUICK_ACTION_PROMPTS = {
  explain_algorithm: "Tập trung GIẢI THÍCH THUẬT TOÁN trong mã nguồn C++ hiện tại: ý tưởng chính, từng bước hoạt động, bất biến (invariant), và vì sao đúng hoặc sai so với đề bài.",
  find_bugs: "Tập trung TÌM LỖI (Compilation, Runtime, Logic, Boundary, Overflow, UB, WA Risk, Performance Risk).",
  analyze_complexity: "Tập trung PHÂN TÍCH ĐỘ PHỨC TẠP thời gian & bộ nhớ bằng LaTeX (ví dụ $$O(N \\log N)$$), phân tích vòng lặp/đệ quy và đánh giá giới hạn.",
  generate_edge_cases: "Tập trung SINH CÁC EDGE CASES nguy hiểm (N nhỏ nhất, lớn nhất, giá trị âm/0/trùng, đồ thị không liên thông, tràn số) kèm lý do.",
  suggest_optimization: "Tập trung ĐỀ XUẤT TỐI ƯU thuật toán và hằng số C++ (bottleneck, cấu trúc dữ liệu, độ phức tạp trước/sau, trade-off).",
  explain_compiler_error: "Tập trung GIẢI THÍCH LỖI BIÊN DỊCH / RUNTIME ERROR từ Compiler Log (COMPILER_VERIFIED) và hướng dẫn sửa cụ thể.",
  explain_selection: "Tập trung GIẢI THÍCH ĐOẠN CODE ĐƯỢC CHỌN (Selected Snippet) trong ngữ cảnh toàn bài và đề bài hiện tại."
};

function buildAnalysisPrompt(code, context) {
  const ctx = context || {};
  const cfg = ctx.config || (typeof getConfig === "function" ? getConfig() : {});
  const aiBehavior = cfg.aiBehavior || {};
  const style = ctx.explanationStyle || aiBehavior.explanationStyle || "direct";
  const lang = ctx.responseLanguage || aiBehavior.responseLanguage || "vi";

  const meta = ctx.problemMeta || {};
  const clip = (text, max) => String(text || "").slice(0, max);
  const statementText = meta.statement || ctx.problemStatement || "";
  const hasProblem = Boolean(statementText.trim() || (ctx.imageAttachment && ctx.imageAttachment.base64));
  const quickActionKey = ctx.quickAction || "";
  const actionDirective = QUICK_ACTION_PROMPTS[quickActionKey] || "";

  const styleInstruction = style === "socratic"
    ? "Phong cách phản hồi: SOCRATIC (đặt câu hỏi gợi mở từng bước trước khi kết luận hướng sửa, giúp học sinh tự tư duy)."
    : "Phong cách phản hồi: DIRECT (trực tiếp, rõ ràng, súc tích, chỉ rõ lỗi và cách khắc phục ngay).";

  const langInstruction = lang === "en"
    ? "Ngôn ngữ phản hồi: English (giữ nguyên tên thuật toán, Big-O LaTeX và thuật ngữ C++ chuẩn)."
    : "Ngôn ngữ phản hồi: Tiếng Việt tự nhiên, chuẩn xác có dấu đầy đủ (giữ nguyên thuật ngữ CP/C++ và công thức LaTeX).";

  return [
    "Bạn là giám khảo Olympic Tin học / Competitive Programming (C++).",
    styleInstruction,
    langInstruction,
    actionDirective
      ? `CHẾ ĐỘ PHÂN TÍCH NHANH (${quickActionKey}): ${actionDirective}`
      : "Phân tích toàn diện mã nguồn C++ theo 7 nhóm độc lập: Tổng quan, Thuật toán, Độ phức tạp, Phát hiện lỗi, Tối ưu thuật toán, Code Review, CP Tracker.",
    hasProblem
      ? "Đã cung cấp đề bài (văn bản và/hoặc ảnh đính kèm)."
      : "CẢNH BÁO: Chưa có đề bài! Ghi rõ đánh giá chỉ dựa trên code độc lập nên độ chính xác bị giới hạn.",
    "NGUYÊN TẮC BẮT BUỘC:",
    "- Không khẳng định AC tuyệt đối nếu chưa có bằng chứng chạy test thực tế.",
    "- Không tự bịa kết quả chạy test, thời gian chạy hay bộ nhớ.",
    "- Trường overview.score PHẢI là số thực từ 0 đến 10 phản ánh chất lượng giải pháp thực tế (vd 8.5). Chỉ để null khi không có code hoặc hoàn toàn không thể đánh giá.",
    "- Mọi công thức độ phức tạp viết bằng LaTeX (vd: $$O(N \\log N)$$ hoặc \\(O(N)\\)).",
    "- CHỈ trả về JSON hợp lệ theo đúng schema sau (không thêm text ngoài JSON):",
    "{",
    '  "overview": { "status": "completed", "score": 8.5, "verdict": "POTENTIAL_AC | POTENTIAL_BUG | POTENTIAL_TLE | COMPILE_RISK | INSUFFICIENT_INFO", "conclusion": "string", "correctness": "string", "test_status": "string", "critical_issues": ["string"], "recommendations": ["string"] },',
    '  "algorithm": { "status": "completed", "idea": "string", "walkthrough": "string", "steps": ["string"], "proof": "string", "edge_cases": ["string"], "problem_fit": "string" },',
    '  "complexity": { "status": "completed", "time_latex": "$$O(...)$$", "space_latex": "$$O(...)$$", "breakdown": "string", "limit_evaluation": "string" },',
    '  "bugs": { "status": "completed", "summary": "string", "structured_items": [{ "category": "Compilation | Runtime | Logic | Boundary | Overflow | UB | WA Risk | Performance Risk", "severity": "critical | high | medium | low", "location": "string", "root_cause": "string", "explanation": "string", "fix": "string" }] },',
    '  "optimization": { "status": "completed", "bottleneck": "string", "improvement": "string", "data_structures": ["string"], "before_after": "string", "tradeoff": "string", "optimizations": ["string"] },',
    '  "code_review": { "status": "completed", "structure": "string", "naming": "string", "decomposition": "string", "readability": "string", "maintainability": "string", "improved_snippet": "string" },',
    '  "cp_tracker": { "status": "completed", "topic": "string", "skill": "string", "mastery": "beginner | intermediate | strong", "strengths": ["string"], "areas_to_improve": ["string"] },',
    '  "counterExamples": [{ "input": "string", "expected": "string", "actualReason": "string", "source": "AI_INFERRED" }],',
    '  "overflowWarnings": ["string"]',
    "}",
    "",
    `Chuẩn C++: ${ctx.language || cfg.cppStandard || "C++17"}`,
    meta.name ? `Tên bài: ${clip(meta.name, 120)}` : "",
    (meta.timeLimit || meta.memoryLimit) ? `Giới hạn: TL=${clip(meta.timeLimit, 40)} | ML=${clip(meta.memoryLimit, 40)}` : "",
    statementText ? `Đề bài:\n${clip(statementText, 6000)}` : "(Không có nội dung đề bài văn bản)",
    meta.inputFormat ? `Input Format:\n${clip(meta.inputFormat, 800)}` : "",
    meta.outputFormat ? `Output Format:\n${clip(meta.outputFormat, 800)}` : "",
    (meta.constraints || ctx.constraints) ? `Constraints:\n${clip(meta.constraints || ctx.constraints, 800)}` : "",
    meta.sampleIO ? `Sample I/O:\n${clip(meta.sampleIO, 1200)}` : "",
    ctx.stderr ? `Compiler/Runtime Log (COMPILER_VERIFIED):\n${clip(ctx.stderr, 1500)}` : "",
    ctx.testSummary ? `Kết quả test thực tế (TEST_VERIFIED):\n${clip(ctx.testSummary, 800)}` : "Chưa có bằng chứng chạy bộ test tự động.",
    ctx.selectedCode ? `Đoạn code người dùng đang chọn:\n${clip(ctx.selectedCode, 3000)}` : "",
    `Mã nguồn C++:\n${clip(code, 12000)}`
  ].filter(Boolean).join("\n");
}

function escapeControlCharsInsideJsonStrings(input) {
  let out = "";
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inStr) {
      if (escaped) {
        // Keep valid JSON escape, otherwise double-escape backslash for LaTeX (e.g. \log, \le)
        if ('"\\/bfnrtu'.indexOf(ch) === -1) {
          out += "\\" + ch;
        } else {
          out += ch;
        }
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inStr = false;
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out;
}

function decodeHtmlEntitiesInSnippet(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function repairJsonText(str) {
  if (typeof str !== "string") return "";
  let s = str.trim();
  if (s.length > 120000) s = s.slice(0, 120000);
  // Strip markdown code fences if present
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) s = fence[1].trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start !== -1 && end > start) s = s.slice(start, end + 1);
  // State-machine pass: escape raw newlines/tabs & invalid LaTeX escapes INSIDE JSON strings only
  s = escapeControlCharsInsideJsonStrings(s);
  // Remove trailing commas before } or ]
  s = s.replace(/,\s*([}\]])/g, "$1");
  return s;
}

function safeParseJsonObject(rawText) {
  if (typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const candidates = [trimmed, repairJsonText(trimmed)];
  for (const cand of candidates) {
    if (!cand) continue;
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const cleanDeep = (val) => {
          if (typeof val === "string") return decodeHtmlEntitiesInSnippet(val);
          if (Array.isArray(val)) return val.map(cleanDeep);
          if (val && typeof val === "object") {
            const next = {};
            for (const k of Object.keys(val)) next[k] = cleanDeep(val[k]);
            return next;
          }
          return val;
        };
        return cleanDeep(parsed);
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function makeSectionState(status, content, structuredItems, errors) {
  const safeStatus = ["completed", "partial", "failed", "empty"].includes(status) ? status : "completed";
  return {
    status: safeStatus,
    content: typeof content === "string" ? content : "",
    structured_items: Array.isArray(structuredItems) ? structuredItems : [],
    errors: Array.isArray(errors) ? errors : [],
    completion_state: safeStatus
  };
}

/**
 * Chuẩn hóa cả schema 7-tab mới và schema legacy Phase 05 thành cùng 1 object thống nhất.
 * KHÔNG bao giờ mặc định điểm 10/10 khi thiếu hoặc sai kiểu.
 */
function validateAnalysisResponse(response) {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return { valid: false, error: "Phản hồi AI không đúng cấu trúc JSON object." };
  }

  const ov = (response.overview && typeof response.overview === "object") ? response.overview : {};
  const alg = (response.algorithm && typeof response.algorithm === "object") ? response.algorithm : {};
  const cpx = (response.complexity && typeof response.complexity === "object") ? response.complexity : {};
  const bugsObj = (response.bugs && typeof response.bugs === "object" && !Array.isArray(response.bugs)) ? response.bugs : {};
  const opt = (response.optimization && typeof response.optimization === "object") ? response.optimization : {};
  const cr = (response.code_review && typeof response.code_review === "object") ? response.code_review : {};
  const cpt = (response.cp_tracker && typeof response.cp_tracker === "object") ? response.cp_tracker : {};

  // Score: tuyệt đối không mặc định 10/10
  const rawScore = ov.score !== undefined ? ov.score : response.score;
  const parsedScore = rawScore === null || rawScore === "" || rawScore === undefined ? NaN : Number(rawScore);
  const clampedScore = Number.isFinite(parsedScore)
    ? Math.max(0, Math.min(10, Math.round(parsedScore * 10) / 10))
    : null;

  const verdict = String(ov.verdict || response.verdict || "INSUFFICIENT_INFO");
  const conclusion = String(ov.conclusion || response.summary || "");
  const criticalIssues = Array.isArray(ov.critical_issues) ? ov.critical_issues.map(String) : [];
  const recommendations = Array.isArray(ov.recommendations)
    ? ov.recommendations.map(String)
    : (Array.isArray(response.learningRecommendations) ? response.learningRecommendations.map(String) : []);

  const rawBugItems = Array.isArray(bugsObj.structured_items)
    ? bugsObj.structured_items
    : (Array.isArray(response.bugs)
      ? response.bugs.map((b) => (typeof b === "string"
        ? { category: "Logic", severity: "medium", location: "", root_cause: b, explanation: b, fix: "" }
        : b))
      : []);

  const timeLatex = String(cpx.time_latex || cpx.time || "Chưa xác định");
  const spaceLatex = String(cpx.space_latex || cpx.space || "Chưa xác định");
  const cpxBreakdown = String(cpx.breakdown || cpx.explanation || "");
  const cpxLimitEval = String(cpx.limit_evaluation || "");

  const edgeCases = Array.isArray(alg.edge_cases)
    ? alg.edge_cases.map(String)
    : (Array.isArray(response.edgeCases) ? response.edgeCases.map(String) : []);

  const optimizations = Array.isArray(opt.optimizations)
    ? opt.optimizations.map(String)
    : (Array.isArray(response.optimizations) ? response.optimizations.map(String) : []);

  const sections = {
    overview: {
      ...makeSectionState(conclusion ? "completed" : "empty", conclusion, recommendations, []),
      score: clampedScore,
      verdict,
      correctness: String(ov.correctness || ""),
      test_status: String(ov.test_status || ""),
      critical_issues: criticalIssues,
      recommendations
    },
    algorithm: {
      ...makeSectionState(
        (alg.idea || alg.walkthrough || response.algorithmReview) ? "completed" : "empty",
        String(alg.idea || response.algorithmReview || ""),
        Array.isArray(alg.steps) ? alg.steps.map(String) : [],
        []
      ),
      idea: String(alg.idea || response.algorithmReview || ""),
      walkthrough: String(alg.walkthrough || ""),
      steps: Array.isArray(alg.steps) ? alg.steps.map(String) : [],
      proof: String(alg.proof || ""),
      edge_cases: edgeCases,
      problem_fit: String(alg.problem_fit || "")
    },
    complexity: {
      ...makeSectionState(cpxBreakdown || timeLatex !== "Chưa xác định" ? "completed" : "empty", cpxBreakdown, [], []),
      time_latex: timeLatex,
      space_latex: spaceLatex,
      breakdown: cpxBreakdown,
      limit_evaluation: cpxLimitEval
    },
    bugs: {
      ...makeSectionState(
        rawBugItems.length > 0 || bugsObj.summary ? "completed" : "empty",
        String(bugsObj.summary || ""),
        rawBugItems,
        []
      ),
      summary: String(bugsObj.summary || "")
    },
    optimization: {
      ...makeSectionState(
        opt.bottleneck || opt.improvement || optimizations.length > 0 ? "completed" : "empty",
        String(opt.improvement || ""),
        optimizations,
        []
      ),
      bottleneck: String(opt.bottleneck || ""),
      improvement: String(opt.improvement || ""),
      data_structures: Array.isArray(opt.data_structures) ? opt.data_structures.map(String) : [],
      before_after: String(opt.before_after || ""),
      tradeoff: String(opt.tradeoff || ""),
      optimizations
    },
    code_review: {
      ...makeSectionState(
        cr.structure || cr.readability || response.codeStyle ? "completed" : "empty",
        String(cr.readability || response.codeStyle || ""),
        [],
        []
      ),
      structure: String(cr.structure || ""),
      naming: String(cr.naming || ""),
      decomposition: String(cr.decomposition || ""),
      readability: String(cr.readability || response.codeStyle || ""),
      maintainability: String(cr.maintainability || ""),
      improved_snippet: String(cr.improved_snippet || "")
    },
    cp_tracker: {
      ...makeSectionState(
        cpt.topic || cpt.skill ? "completed" : "empty",
        String(cpt.topic || ""),
        Array.isArray(cpt.strengths) ? cpt.strengths.map(String) : [],
        []
      ),
      topic: String(cpt.topic || ""),
      skill: String(cpt.skill || ""),
      mastery: String(cpt.mastery || ""),
      strengths: Array.isArray(cpt.strengths) ? cpt.strengths.map(String) : [],
      areas_to_improve: Array.isArray(cpt.areas_to_improve) ? cpt.areas_to_improve.map(String) : []
    }
  };

  return {
    valid: true,
    data: {
      // Backward compatibility fields for existing UI/cache consumers
      summary: conclusion,
      score: clampedScore,
      completionLevel: String(response.completionLevel || ""),
      algorithmReview: sections.algorithm.idea,
      verdict,
      evidenceStatus: "AI_INFERRED",
      bugs: rawBugItems.map((b) => typeof b === "string" ? b : `${b.category || "Logic"}: ${b.root_cause || b.explanation || ""}`),
      complexity: {
        time: timeLatex,
        space: spaceLatex,
        explanation: cpxBreakdown
      },
      overflowWarnings: Array.isArray(response.overflowWarnings) ? response.overflowWarnings.map(String) : [],
      edgeCases,
      counterExamples: Array.isArray(response.counterExamples) ? response.counterExamples : [],
      codeStyle: sections.code_review.readability,
      optimizations,
      learningRecommendations: recommendations,
      // New canonical 7-section structured object
      sections
    }
  };
}

function parseCounterExample(analysisData) {
  if (!analysisData || !Array.isArray(analysisData.counterExamples) || analysisData.counterExamples.length === 0) {
    return null;
  }
  const first = analysisData.counterExamples[0];
  if (!first || typeof first !== "object") return null;
  return {
    input: String(first.input || ""),
    expected: String(first.expected || ""),
    actualReason: String(first.actualReason || ""),
    source: first.source === "COMPILER_VERIFIED" || first.source === "TEST_VERIFIED"
      ? first.source
      : "AI_INFERRED"
  };
}

/**
 * Bộ parser SSE thuần JS chịu split chunks và multi-event chunks.
 * Trả về { events: [{ event, data }], remainder: string }.
 */
function parseSseChunkBuffer(buffer) {
  const normalized = String(buffer || "").replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() || "";
  const events = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith(":")) continue;

    let eventType = "message";
    const dataLines = [];

    for (const line of trimmed.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventType = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      const rawData = dataLines.join("\n");
      let parsed = rawData;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        // giữ nguyên chuỗi raw nếu không phải JSON
      }
      events.push({ event: eventType, data: parsed });
    }
  }

  return { events, remainder };
}

/**
 * Đọc luồng SSE thực từ local server.py (/api/ai/review/stream).
 */
async function readServerSseStream(endpoint, bodyPayload, signal, callbacks) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "text/event-stream"
    },
    signal,
    body: JSON.stringify(bodyPayload)
  });

  if (!res.ok || !res.body || typeof res.body.getReader !== "function") {
    throw new Error(`HTTP_${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let accumulatedText = "";
  let streamError = "";

  const readWithTimeout = (ms) => new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      try { reader.cancel(); } catch (_) {}
      reject(new Error("SSE_IDLE_TIMEOUT"));
    }, ms);
    reader.read().then(
      (res) => { clearTimeout(t); resolve(res); },
      (err) => { clearTimeout(t); reject(err); }
    );
  });

  const streamStartedAt = Date.now();
  let streamFinished = false;
  while (!streamFinished) {
    if (Date.now() - streamStartedAt > 45000) {
      try { reader.cancel(); } catch (_) {}
      throw new Error("SSE_OVERALL_TIMEOUT");
    }
    const { done, value } = await readWithTimeout(18000);
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, remainder } = parseSseChunkBuffer(buffer);
    buffer = remainder;

    for (const ev of events) {
      if (typeof callbacks.onEvent === "function") {
        callbacks.onEvent(ev.event, ev.data);
      }
      const p = (ev.data && typeof ev.data === "object" && ev.data.payload) ? ev.data.payload : ev.data;
      if (ev.event === "section_delta" && p && typeof p.text === "string") {
        accumulatedText += p.text;
        if (typeof callbacks.onDelta === "function") {
          callbacks.onDelta(p.text, accumulatedText);
        }
      } else if (ev.event === "error") {
        streamError = (p && p.message) ? String(p.message) : "Lỗi SSE stream.";
        streamFinished = true;
        break;
      } else if (ev.event === "done") {
        streamFinished = true;
        break;
      }
    }
  }
  if (streamFinished) {
    try { await reader.cancel(); } catch (_) {}
  }

  // Flush remaining bytes if any
  buffer += decoder.decode();
  if (buffer.trim()) {
    const tail = parseSseChunkBuffer(buffer + "\n\n");
    for (const ev of tail.events) {
      const p = (ev.data && typeof ev.data === "object" && ev.data.payload) ? ev.data.payload : ev.data;
      if (ev.event === "section_delta" && p && typeof p.text === "string") {
        accumulatedText += p.text;
        if (typeof callbacks.onDelta === "function") {
          callbacks.onDelta(p.text, accumulatedText);
        }
      }
    }
  }

  return { accumulatedText, streamError };
}

/**
 * Chạy phân tích / AI Code Review 7 tab với:
 * - ModelRegistry Single Source of Truth (không tự ý chuyển model khi chưa báo)
 * - Chặn duplicate concurrent request
 * - Real SSE streaming qua server.py (fallback direct REST nếu local runner chưa bật)
 */
async function analyzeCppCode(code, context) {
  const cleanCode = (code || "").trim();
  if (!cleanCode) {
    return { ok: false, error: "Chưa có mã nguồn C++ để phân tích." };
  }

  if (_analyzeInFlightRequestId) {
    return { ok: false, duplicateBlocked: true, error: "Đang có 1 yêu cầu AI Review chạy. Vui lòng đợi hoặc nhấn Hủy." };
  }

  const ctx = context || {};
  const cfg = ctx.config || (typeof getConfig === "function" ? getConfig() : {});
  const apiKey = (cfg.geminiApiKey || "").trim();

  if (!apiKey) {
    return { ok: false, error: "Chưa cấu hình Gemini API Key. Hãy mở Settings để nhập key." };
  }

  const reg = _reg();
  let preferredModel = "";
  if (ctx.imageAttachment && ctx.imageAttachment.base64 && cfg.geminiModelVision) {
    preferredModel = cfg.geminiModelVision;
  } else if (ctx.quickAction && cfg.geminiModelExplain) {
    preferredModel = cfg.geminiModelExplain;
  } else if (!ctx.quickAction && cfg.geminiModelGrade) {
    preferredModel = cfg.geminiModelGrade;
  }

  const defaultId = reg ? reg.getDefaultModelId() : "gemini-3.8-flash";
  const chain = typeof getModelFallbackChain === "function"
    ? getModelFallbackChain(cfg, preferredModel)
    : [preferredModel || cfg.geminiModel || defaultId];
  const initialModel = chain[0] || defaultId;

  const meta = ctx.problemMeta || {};
  const aiBehavior = cfg.aiBehavior || {};
  const cacheKey = hashGradingKey([
    cleanCode,
    meta.statement || ctx.problemStatement || "",
    meta.constraints || ctx.constraints || "",
    ctx.stderr || "",
    ctx.testSummary || "",
    ctx.quickAction || "grade",
    ctx.selectedCode || "",
    ctx.explanationStyle || aiBehavior.explanationStyle || "direct",
    ctx.responseLanguage || aiBehavior.responseLanguage || "vi",
    ctx.imageAttachment && ctx.imageAttachment.base64 ? ctx.imageAttachment.base64.slice(0, 64) : "",
    initialModel
  ]);

  if (ctx.cache && ctx.cache[cacheKey] && !ctx.skipCache && !(ctx.imageAttachment && ctx.imageAttachment.base64)) {
    const cachedEntry = ctx.cache[cacheKey];
    return {
      ok: true,
      data: cachedEntry.data,
      initialModel: cachedEntry.initialModel || initialModel,
      modelUsed: cachedEntry.modelUsed,
      fallbackReason: cachedEntry.fallbackReason || "",
      transport: "cache",
      cached: true,
      cacheKey
    };
  }

  const prompt = buildAnalysisPrompt(cleanCode, ctx);
  const parts = [{ text: prompt }];
  if (ctx.imageAttachment && ctx.imageAttachment.base64 && ctx.imageAttachment.mimeType) {
    parts.push({
      inlineData: {
        mimeType: ctx.imageAttachment.mimeType,
        data: ctx.imageAttachment.base64
      }
    });
  }

  const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  _analyzeInFlightRequestId = requestId;
  _analyzeAbortController = new AbortController();
  const signal = _analyzeAbortController.signal;
  const errors = [];
  let lastPartialText = "";

  try {
    for (let i = 0; i < chain.length; i += 1) {
      const model = chain[i];
      if (typeof ctx.onProgress === "function") {
        ctx.onProgress(
          i === 0
            ? `Đang phân tích với ${model}...`
            : `Model trước lỗi — thông báo chuyển sang fallback ${model} (${i + 1}/${chain.length})...`
        );
      }

      const start = performance.now();
      let rawText = "";
      let transportUsed = "rest_direct";

      // 1. Ưu tiên Real SSE Streaming qua server.py nếu có endpoint
      if (cfg.localRunnerEndpoint && ctx.preferSse !== false) {
        try {
          const sseRes = await readServerSseStream(
            `${cfg.localRunnerEndpoint}/api/ai/review/stream`,
            {
              apiKey,
              model,
              requestId,
              contents: [{ parts }],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json"
              }
            },
            signal,
            {
              onEvent: ctx.onSseEvent,
              onDelta: (delta, total) => {
                lastPartialText = total;
                if (typeof ctx.onStreamDelta === "function") ctx.onStreamDelta(delta, total, model);
              }
            }
          );

          if (sseRes.streamError && !sseRes.accumulatedText) {
            errors.push(`${model} (SSE): ${sseRes.streamError}`);
            if (/HTTP (400|401|403)/.test(sseRes.streamError)) {
              return { ok: false, initialModel, partialText: lastPartialText, error: sseRes.streamError };
            }
            continue;
          }
          if (sseRes.accumulatedText) {
            rawText = sseRes.accumulatedText;
            transportUsed = "server_sse";
          }
        } catch (err) {
          if (err && err.name === "AbortError") {
            return {
              ok: false,
              aborted: true,
              initialModel,
              partialText: lastPartialText,
              error: "Đã hủy phân tích AI (giữ nguyên phần nội dung đã nhận)."
            };
          }
          // Server.py chưa bật -> fallback sang direct REST Gemini
        }
      }

      // 2. Fallback Direct REST generateContent nếu không đi qua SSE proxy
      if (!rawText) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const modelCtrl = new AbortController();
        const onUserAbort = () => modelCtrl.abort();
        if (signal) signal.addEventListener("abort", onUserAbort, { once: true });
        const timer = setTimeout(() => modelCtrl.abort(), 22000);

        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: modelCtrl.signal,
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json"
              }
            })
          });
          clearTimeout(timer);
          if (signal) signal.removeEventListener("abort", onUserAbort);

          if (!res.ok) {
            const reason = `HTTP ${res.status}`;
            // HTTP 503 / 429: server quá tải tạm thời -> retry nhanh 1 lần (800ms) trước khi fallback
            if ((res.status === 503 || res.status === 429) && !model.includes("__retried")) {
              await new Promise((r) => setTimeout(r, 800));
              if (!signal || !signal.aborted) {
                const retryCtrl = new AbortController();
                const retryTimer = setTimeout(() => retryCtrl.abort(), 16000);
                try {
                  const retryRes = await fetch(endpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    signal: retryCtrl.signal,
                    body: JSON.stringify({
                      contents: [{ parts }],
                      generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
                    })
                  });
                  clearTimeout(retryTimer);
                  if (retryRes.ok) {
                    const retryPayload = await retryRes.json();
                    rawText = retryPayload && retryPayload.candidates && retryPayload.candidates[0] &&
                      retryPayload.candidates[0].content && retryPayload.candidates[0].content.parts
                      ? retryPayload.candidates[0].content.parts.map((p) => p.text || "").join("")
                      : "";
                    if (rawText) {
                      transportUsed = "direct_rest_retry";
                      break;
                    }
                  }
                } catch (_) {
                  clearTimeout(retryTimer);
                }
              }
            }
            errors.push(`${model}: ${reason}${res.status === 503 ? " (máy chủ quá tải tạm thời — đã bỏ qua)" : ""}`);
            if (res.status === 400 || res.status === 401 || res.status === 403) {
              return {
                ok: false,
                initialModel,
                partialText: lastPartialText,
                error: `Dừng fallback do ${model} trả về ${reason} (kiểm tra API key hoặc request).`
              };
            }
            continue;
          }

          const payload = await res.json();
          rawText =
            payload &&
            payload.candidates &&
            payload.candidates[0] &&
            payload.candidates[0].content &&
            payload.candidates[0].content.parts &&
            payload.candidates[0].content.parts[0]
              ? payload.candidates[0].content.parts[0].text
              : "";
          transportUsed = "rest_direct";
        } catch (err) {
          clearTimeout(timer);
          if (err && err.name === "AbortError") {
            return {
              ok: false,
              aborted: true,
              initialModel,
              partialText: lastPartialText,
              error: "Đã hủy yêu cầu phân tích AI hoặc quá thời gian chờ."
            };
          }
          errors.push(`${model}: Lỗi mạng`);
          continue;
        }
      }

      const latencyMs = Math.round(performance.now() - start);
      const parsed = safeParseJsonObject(rawText);
      let validated = validateAnalysisResponse(parsed);
      if (!validated.valid && rawText && rawText.trim().length > 20) {
        // Salvage non-JSON AI response instead of dropping the whole grading output
        validated = validateAnalysisResponse({
          overview: {
            status: "partial",
            score: null,
            verdict: "INSUFFICIENT_INFO",
            conclusion: rawText.trim()
          }
        });
      }
      if (!validated.valid) {
        errors.push(`${model}: Phản hồi rỗng hoặc JSON không hợp lệ`);
        lastPartialText = rawText || lastPartialText;
        continue;
      }

      return {
        ok: true,
        data: validated.data,
        initialModel,
        modelUsed: model,
        fallbackReason: i > 0 ? errors.join(" | ") : "",
        transport: transportUsed,
        latencyMs,
        cached: false,
        cacheKey,
        requestId
      };
    }

    return {
      ok: false,
      initialModel,
      partialText: lastPartialText,
      error: `Tất cả model đều thất bại (${errors.join(" | ")}). Kiểm tra API key hoặc nhấn Refresh Models trong Settings.`
    };
  } finally {
    _analyzeAbortController = null;
    _analyzeInFlightRequestId = null;
  }
}
