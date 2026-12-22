/**
 * config.js — Cấu hình ứng dụng (Refactored Single Source of Truth cho AI Models).
 * Sử dụng ModelRegistry (js/model-registry.js) làm nguồn dữ liệu model duy nhất.
 * Hỗ trợ: Theme Accent Switcher, Editor Ergonomics, AI Behavior (Socratic/Direct, vi/en),
 * Custom Model IDs, 5-tier fallback, VNOJ Cloudflare Worker.
 */

const _DEFAULT_MODEL_FALLBACK_ID = "gemini-3.8-flash";

function _getRegistryRef() {
  return (typeof ModelRegistry !== "undefined" && ModelRegistry) ? ModelRegistry : null;
}

const DEFAULT_CONFIG = Object.freeze({
  geminiApiKey: "",
  geminiModel: _getRegistryRef() ? _getRegistryRef().getDefaultModelId() : _DEFAULT_MODEL_FALLBACK_ID,
  geminiFallback1: "gemini-3.6-flash",
  geminiFallback2: "gemini-3.5-flash-lite",
  geminiFallback3: "gemini-3.1-flash-lite",
  geminiFallback4: "gemini-3.1-pro-preview",
  geminiModelExplain: "",
  geminiModelGrade: "",
  geminiModelVision: "",
  discoveredModels: [],
  customModels: [],
  localRunnerEndpoint: "http://127.0.0.1:3000",
  wandboxEndpoint: "https://wandbox.org/api/compile.json",
  wandboxCompiler: "gcc-head",
  codeforcesHandle: "",
  vnojUsername: "",
  vnojWorkerUrl: "",
  corsProxyUrl: "",
  targetSolvedCount: 120,
  targetRating: 1400,
  cppStandard: "c++17",
  whitespaceMode: "trim-lines",
  timeLimitMs: 3000,
  maxProblemFileSizeMb: 15,
  allowStoreApiKey: true,
  accent: "sky-cyan",
  editor: {
    theme: "midnight-blue",
    fontSize: 13,
    fontFamily: "JetBrains Mono",
    tabWidth: 2,
    wordWrap: false,
    lineNumbers: true,
    activeLine: true,
    autoSave: true,
    bracketMatching: true
  },
  aiBehavior: {
    explanationStyle: "direct", // "socratic" | "direct"
    responseLanguage: "vi"      // "vi" | "en"
  },
  layout: {
    sandboxLeftPct: 65
  },
  preferences: {
    compactTables: true,
    autoFallbackToCloud: true,
    activityRange: "30d"
  }
});

let _activeConfig = cloneConfigObject(DEFAULT_CONFIG);

function cloneConfigObject(source) {
  const src = source || {};
  const workerUrl = typeof src.vnojWorkerUrl === "string" && src.vnojWorkerUrl.trim()
    ? src.vnojWorkerUrl
    : (typeof src.corsProxyUrl === "string" ? src.corsProxyUrl : "");
  return {
    ...DEFAULT_CONFIG,
    ...src,
    vnojWorkerUrl: workerUrl,
    corsProxyUrl: workerUrl,
    discoveredModels: Array.isArray(src.discoveredModels) ? [...src.discoveredModels] : [],
    customModels: Array.isArray(src.customModels) ? [...src.customModels] : [],
    editor: {
      ...DEFAULT_CONFIG.editor,
      ...(src.editor || {})
    },
    aiBehavior: {
      ...DEFAULT_CONFIG.aiBehavior,
      ...(src.aiBehavior || {})
    },
    layout: {
      ...DEFAULT_CONFIG.layout,
      ...(src.layout || {})
    },
    preferences: {
      ...DEFAULT_CONFIG.preferences,
      ...(src.preferences || {})
    }
  };
}

function normalizeEndpointUrl(url) {
  if (typeof url !== "string") return "";
  return url.trim().replace(/\/+$/, "");
}

function isValidHttpUrl(value) {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function getConfig() {
  return cloneConfigObject(_activeConfig);
}

/**
 * Lấy danh sách model ưu tiên trực tiếp từ ModelRegistry (không hardcode bản sao).
 */
function getPreferredGeminiModels() {
  const reg = _getRegistryRef();
  if (reg && typeof reg.getCanonicalModels === "function") {
    return reg.getCanonicalModels().map((m) => ({
      id: m.id,
      label: m.name,
      role: m.role || "",
      categories: [...(m.categories || [])],
      is_default: Boolean(m.is_default),
      status: m.status,
      availability: m.availability
    }));
  }
  return [];
}

function getModelFallbackChain(config, preferredModel) {
  const cfg = config || _activeConfig;
  const reg = _getRegistryRef();
  const clean = (m) => reg ? reg.normalizeModelId(m) : (typeof m === "string" ? m.trim().replace(/^models\//, "") : "");
  const raw = [
    preferredModel,
    cfg.geminiModel,
    cfg.geminiFallback1,
    cfg.geminiFallback2,
    cfg.geminiFallback3,
    cfg.geminiFallback4
  ];
  const seen = new Set();
  const chain = [];
  for (const m of raw) {
    const id = clean(m);
    if (id && !seen.has(id)) {
      if (reg && reg.isRetiredOrNonTextModel(id)) continue;
      seen.add(id);
      chain.push(id);
    }
  }
  if (chain.length === 0) {
    chain.push(reg ? reg.getDefaultModelId() : _DEFAULT_MODEL_FALLBACK_ID);
  }
  return chain;
}

function updateConfig(partialConfig) {
  if (!partialConfig || typeof partialConfig !== "object") {
    return getConfig();
  }

  const reg = _getRegistryRef();
  const next = cloneConfigObject({
    ..._activeConfig,
    ...partialConfig,
    editor: { ..._activeConfig.editor, ...(partialConfig.editor || {}) },
    aiBehavior: { ..._activeConfig.aiBehavior, ...(partialConfig.aiBehavior || {}) },
    layout: { ..._activeConfig.layout, ...(partialConfig.layout || {}) },
    preferences: { ..._activeConfig.preferences, ...(partialConfig.preferences || {}) }
  });

  next.geminiApiKey = typeof next.geminiApiKey === "string" ? next.geminiApiKey.trim() : "";
  const cleanModel = (v) => reg ? reg.normalizeModelId(v) : (typeof v === "string" ? v.trim().replace(/^models\//, "") : "");
  next.geminiModel = cleanModel(next.geminiModel) || (reg ? reg.getDefaultModelId() : DEFAULT_CONFIG.geminiModel);
  next.geminiFallback1 = cleanModel(next.geminiFallback1);
  next.geminiFallback2 = cleanModel(next.geminiFallback2);
  next.geminiFallback3 = cleanModel(next.geminiFallback3);
  next.geminiFallback4 = cleanModel(next.geminiFallback4);
  next.geminiModelExplain = cleanModel(next.geminiModelExplain);
  next.geminiModelGrade = cleanModel(next.geminiModelGrade);
  next.geminiModelVision = cleanModel(next.geminiModelVision);

  next.customModels = Array.from(new Set(
    (Array.isArray(next.customModels) ? next.customModels : [])
      .map(cleanModel)
      .filter((id) => id && /^[A-Za-z0-9._-]+$/.test(id))
  ));

  next.discoveredModels = Array.from(new Set(
    (Array.isArray(next.discoveredModels) ? next.discoveredModels : [])
      .map(cleanModel)
      .filter((id) => id && /^[A-Za-z0-9._-]+$/.test(id))
  ));

  next.localRunnerEndpoint = normalizeEndpointUrl(next.localRunnerEndpoint) || DEFAULT_CONFIG.localRunnerEndpoint;
  next.wandboxEndpoint = normalizeEndpointUrl(next.wandboxEndpoint) || DEFAULT_CONFIG.wandboxEndpoint;
  next.codeforcesHandle = typeof next.codeforcesHandle === "string" ? next.codeforcesHandle.trim() : "";
  next.vnojUsername = typeof next.vnojUsername === "string" ? next.vnojUsername.trim() : "";

  const normalizedWorker = normalizeEndpointUrl(next.vnojWorkerUrl || next.corsProxyUrl || "");
  next.vnojWorkerUrl = normalizedWorker;
  next.corsProxyUrl = normalizedWorker;

  const allowedAccents = ["sky-cyan", "terminal-emerald", "amber-gold", "monochrome"];
  next.accent = allowedAccents.includes(next.accent) ? next.accent : "sky-cyan";

  const parsedTarget = Number(next.targetSolvedCount);
  next.targetSolvedCount = Number.isFinite(parsedTarget) && parsedTarget > 0 ? Math.floor(parsedTarget) : DEFAULT_CONFIG.targetSolvedCount;

  const parsedRating = Number(next.targetRating);
  next.targetRating = Number.isFinite(parsedRating) && parsedRating >= 800 ? Math.floor(parsedRating) : DEFAULT_CONFIG.targetRating;

  const parsedLimit = Number(next.timeLimitMs);
  next.timeLimitMs = Number.isFinite(parsedLimit) && parsedLimit >= 200 && parsedLimit <= 10000 ? Math.floor(parsedLimit) : DEFAULT_CONFIG.timeLimitMs;

  const parsedMaxFile = Number(next.maxProblemFileSizeMb);
  next.maxProblemFileSizeMb = Number.isFinite(parsedMaxFile) && parsedMaxFile >= 1 && parsedMaxFile <= 50 ? Math.round(parsedMaxFile) : DEFAULT_CONFIG.maxProblemFileSizeMb;

  const allowedThemes = ["midnight-blue", "dracula", "github-dark", "monokai"];
  next.editor.theme = allowedThemes.includes(next.editor.theme) ? next.editor.theme : "midnight-blue";
  const fz = Number(next.editor.fontSize);
  next.editor.fontSize = Number.isFinite(fz) && fz >= 13 && fz <= 18 ? Math.round(fz) : 13;
  const allowedFonts = ["JetBrains Mono", "Fira Code", "Cascadia Code"];
  next.editor.fontFamily = allowedFonts.includes(next.editor.fontFamily) ? next.editor.fontFamily : "JetBrains Mono";
  next.editor.tabWidth = Number(next.editor.tabWidth) === 4 ? 4 : 2;
  next.editor.wordWrap = Boolean(next.editor.wordWrap);
  next.editor.lineNumbers = next.editor.lineNumbers !== false;
  next.editor.activeLine = next.editor.activeLine !== false;
  next.editor.autoSave = next.editor.autoSave !== false;
  next.editor.bracketMatching = next.editor.bracketMatching !== false;

  next.aiBehavior.explanationStyle = next.aiBehavior.explanationStyle === "socratic" ? "socratic" : "direct";
  next.aiBehavior.responseLanguage = next.aiBehavior.responseLanguage === "en" ? "en" : "vi";

  const pct = Number(next.layout.sandboxLeftPct);
  next.layout.sandboxLeftPct = Number.isFinite(pct) && pct >= 35 && pct <= 75 ? Math.round(pct) : 65;

  _activeConfig = next;

  if (reg && typeof reg.syncModelRegistry === "function") {
    reg.syncModelRegistry({
      discoveredModels: next.discoveredModels,
      customModels: next.customModels
    });
  }

  return getConfig();
}

function resetConfig() {
  _activeConfig = cloneConfigObject(DEFAULT_CONFIG);
  const reg = _getRegistryRef();
  if (reg && typeof reg.syncModelRegistry === "function") {
    reg.syncModelRegistry({ discoveredModels: [], customModels: [], status: "idle", lastError: "" });
  }
  return getConfig();
}

function validateConfig(config) {
  const errors = {};
  const cfg = config || {};

  if (!isValidHttpUrl(cfg.localRunnerEndpoint)) {
    errors.localRunnerEndpoint = "Local Runner endpoint phải là URL http:// hoặc https:// hợp lệ.";
  }

  if (!isValidHttpUrl(cfg.wandboxEndpoint)) {
    errors.wandboxEndpoint = "Wandbox endpoint phải là URL http:// hoặc https:// hợp lệ.";
  }

  const workerUrl = cfg.vnojWorkerUrl || cfg.corsProxyUrl || "";
  if (workerUrl && !isValidHttpUrl(workerUrl)) {
    errors.vnojWorkerUrl = "VNOJ Worker URL không hợp lệ (để trống nếu chưa deploy Cloudflare Worker).";
  }

  if (!cfg.geminiModel || !/^[A-Za-z0-9._-]+$/.test(cfg.geminiModel)) {
    errors.geminiModel = "Tên Primary Model không hợp lệ.";
  }

  if (cfg.codeforcesHandle && !/^[A-Za-z0-9_.-]{1,24}$/.test(cfg.codeforcesHandle)) {
    errors.codeforcesHandle = "Codeforces handle chỉ chứa chữ, số, dấu gạch dưới, dấu chấm hoặc gạch ngang (tối đa 24 ký tự).";
  }

  if (cfg.vnojUsername && !/^[A-Za-z0-9_.-]{1,40}$/.test(cfg.vnojUsername)) {
    errors.vnojUsername = "VNOJ username không hợp lệ.";
  }

  if (cfg.geminiApiKey && cfg.geminiApiKey.length < 16) {
    errors.geminiApiKey = "Gemini API Key quá ngắn hoặc không hợp lệ.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}
