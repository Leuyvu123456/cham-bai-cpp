/**
 * model-registry.js — Single Source of Truth cho toàn bộ AI Model trong ứng dụng.
 *
 * Schema thống nhất cho mỗi model:
 * {
 *   id: string,
 *   name: string,
 *   provider: "google" | "custom",
 *   status: "active" | "deprecated" | "retired" | "unknown",
 *   capabilities: string[],         // ["text", "code", "reasoning", "vision", "streaming", "json"]
 *   supported_tasks: string[],      // ["explain", "grade", "vision", "review"]
 *   context_limit: number | null,   // null nếu API không trả về hoặc chưa xác minh
 *   availability: "configured" | "available" | "unavailable" | "loading" | "error",
 *   is_default: boolean,
 *   source: "registry" | "discovered" | "custom"
 * }
 *
 * Nguyên tắc:
 * - Không hardcode danh sách model trùng lặp ở file khác (app.js, analyzer.js, index.html).
 * - Không bịa số lượng model khả dụng hoặc context limit khi chưa xác minh từ API.
 * - Khi API discovery lỗi tạm thời, giữ nguyên các model cấu hình hợp lệ trước đó.
 */

(function (global) {
  "use strict";

  const RETIRED_PATTERNS = [
    /^gemini-4-argon/i,
    /^gemini-3-pro-preview$/i,
    /^gemini-2\.0-flash/i,
    /^gemini-1\.5-/i,
    /^gemini-1\.0/i,
    /embedding/i,
    /imagen/i,
    /lyria/i,
    /robotics/i,
    /computer-use/i,
    /live-translate/i,
    /bidi/i
  ];

  // Danh sách cấu hình mặc định (verified baseline từ Google AI Studio / Gemini API)
  const CANONICAL_MODEL_CATALOG = Object.freeze([
    {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      provider: "google",
      status: "active",
      capabilities: ["text", "code", "vision", "streaming", "json"],
      supported_tasks: ["explain", "grade", "vision", "review"],
      context_limit: null,
      availability: "configured",
      is_default: true,
      source: "registry",
      role: "Default / Fast & Balanced",
      categories: ["Fast", "Balanced"]
    },
    {
      id: "gemini-3.6-flash",
      name: "Gemini 3.6 Flash",
      provider: "google",
      status: "active",
      capabilities: ["text", "code", "vision", "streaming", "json"],
      supported_tasks: ["explain", "grade", "vision", "review"],
      context_limit: null,
      availability: "configured",
      is_default: false,
      source: "registry",
      role: "Code Analysis",
      categories: ["Best Coding", "Balanced"]
    },
    {
      id: "gemini-3.5-flash-lite",
      name: "Gemini 3.5 Flash-Lite",
      provider: "google",
      status: "active",
      capabilities: ["text", "code", "vision", "streaming", "json"],
      supported_tasks: ["explain", "grade", "vision", "review"],
      context_limit: null,
      availability: "configured",
      is_default: false,
      source: "registry",
      role: "Lightweight",
      categories: ["Lightweight", "Fast"]
    },
    {
      id: "gemini-3.1-flash-lite",
      name: "Gemini 3.1 Flash-Lite",
      provider: "google",
      status: "active",
      capabilities: ["text", "code", "vision", "streaming", "json"],
      supported_tasks: ["explain", "grade", "vision", "review"],
      context_limit: null,
      availability: "configured",
      is_default: false,
      source: "registry",
      role: "Fallback",
      categories: ["Lightweight", "Fast"]
    },
    {
      id: "gemini-3.1-pro-preview",
      name: "Gemini 3.1 Pro Preview",
      provider: "google",
      status: "active",
      capabilities: ["text", "code", "reasoning", "vision", "streaming", "json"],
      supported_tasks: ["explain", "grade", "vision", "review"],
      context_limit: null,
      availability: "configured",
      is_default: false,
      source: "registry",
      role: "Deep Reasoning",
      categories: ["Best Reasoning", "Best Coding"]
    }
  ]);

  let _registryState = {
    status: "idle", // "idle" | "loading" | "ready" | "error"
    lastError: "",
    lastUpdatedAt: null,
    models: CANONICAL_MODEL_CATALOG.map((m) => ({
      ...m,
      capabilities: [...m.capabilities],
      supported_tasks: [...m.supported_tasks],
      categories: [...m.categories]
    })),
    audit: {
      configuredRawCount: CANONICAL_MODEL_CATALOG.length,
      duplicateIds: [],
      brokenIds: []
    }
  };

  function normalizeModelId(raw) {
    return typeof raw === "string" ? raw.trim().replace(/^models\//, "") : "";
  }

  function isValidModelId(id) {
    return Boolean(id) && /^[A-Za-z0-9._-]+$/.test(id);
  }

  function isRetiredOrNonTextModel(modelId) {
    const clean = normalizeModelId(modelId);
    if (!clean) return true;
    return RETIRED_PATTERNS.some((rx) => rx.test(clean));
  }

  function classifyModel(modelId, displayName) {
    const id = normalizeModelId(modelId).toLowerCase();
    const text = `${id} ${String(displayName || "").toLowerCase()}`;
    const categories = [];
    if (/carbon|pro|thinking|ultra|reasoning/.test(id)) categories.push("Best Reasoning");
    if (/carbon|neon|pro|coder|3\.6-flash/.test(id)) categories.push("Best Coding");
    if (/neon|helium|3\.8-flash|3\.6-flash/.test(id)) categories.push("Balanced");
    if (/flash|helium/.test(id)) categories.push("Fast");
    if (/lite/.test(id)) categories.push("Lightweight");
    if (/gemini-(4|3|2\.5)|vision|multimodal/.test(text) && !/tts/.test(id)) {
      categories.push("Multimodal / Vision");
    }
    if (categories.length === 0) categories.push("Balanced");
    return Array.from(new Set(categories));
  }

  function inferCapabilities(modelId, displayName) {
    const id = normalizeModelId(modelId).toLowerCase();
    const text = `${id} ${String(displayName || "").toLowerCase()}`;
    const caps = ["text", "code", "streaming", "json"];
    if (/carbon|pro|thinking|ultra/.test(id)) caps.push("reasoning");
    if (/gemini-(4|3|2\.5)|vision|multimodal/.test(text) && !/tts/.test(id)) caps.push("vision");
    return Array.from(new Set(caps));
  }

  function getDefaultModelId() {
    const found = CANONICAL_MODEL_CATALOG.find((m) => m.is_default);
    return found ? found.id : CANONICAL_MODEL_CATALOG[0].id;
  }

  function getCanonicalModels() {
    return CANONICAL_MODEL_CATALOG.map((m) => ({
      ...m,
      capabilities: [...m.capabilities],
      supported_tasks: [...m.supported_tasks],
      categories: [...m.categories]
    }));
  }

  /**
   * Hợp nhất catalog mặc định + discoveredModels + customModels vào Single Source of Truth.
   * Không bao giờ xóa model hợp lệ trong catalog khi discoveredModels rỗng hoặc API lỗi.
   */
  function syncModelRegistry(options) {
    const opts = options || {};
    const discovered = Array.isArray(opts.discoveredModels) ? opts.discoveredModels : [];
    const custom = Array.isArray(opts.customModels) ? opts.customModels : [];
    const discoveredMeta = Array.isArray(opts.discoveredMeta) ? opts.discoveredMeta : [];

    const metaMap = new Map();
    for (const item of discoveredMeta) {
      const id = normalizeModelId(item && item.id);
      if (id) metaMap.set(id, item);
    }

    const rawList = [];
    for (const m of CANONICAL_MODEL_CATALOG) {
      rawList.push({ ...m, source: "registry" });
    }
    for (const d of discovered) {
      const id = normalizeModelId(typeof d === "string" ? d : d && d.id);
      rawList.push({ id, source: "discovered", raw: d });
    }
    for (const c of custom) {
      const id = normalizeModelId(typeof c === "string" ? c : c && c.id);
      rawList.push({ id, source: "custom", raw: c });
    }

    const seen = new Map();
    const duplicateIds = [];
    const brokenIds = [];
    const defaultId = getDefaultModelId();

    for (const entry of rawList) {
      const id = normalizeModelId(entry.id);
      if (!isValidModelId(id)) {
        brokenIds.push(String(entry.id || "(empty)"));
        continue;
      }

      if (seen.has(id)) {
        const existing = seen.get(id);
        // Không coi catalog + discovered cùng 1 model là duplicate xấu, nhưng vẫn ghi nhận nếu từ custom/discovered lặp
        if (entry.source !== "discovered" || existing.source === "discovered") {
          if (!duplicateIds.includes(id)) duplicateIds.push(id);
        }
        if (entry.source === "discovered") {
          const meta = metaMap.get(id);
          existing.availability = isRetiredOrNonTextModel(id) ? "unavailable" : "available";
          if (meta && typeof meta.inputTokenLimit === "number" && meta.inputTokenLimit > 0) {
            existing.context_limit = meta.inputTokenLimit;
          }
          if (meta && meta.displayName) {
            existing.name = meta.displayName;
          }
        }
        continue;
      }

      const retired = isRetiredOrNonTextModel(id);
      if (entry.source === "registry") {
        seen.set(id, {
          ...entry,
          id,
          status: retired ? "retired" : "active",
          availability: retired ? "unavailable" : "configured",
          is_default: id === defaultId,
          capabilities: [...entry.capabilities],
          supported_tasks: [...entry.supported_tasks],
          categories: [...entry.categories]
        });
      } else {
        const meta = metaMap.get(id) || (typeof entry.raw === "object" && entry.raw ? entry.raw : {});
        const name = meta.displayName || meta.name || id;
        const caps = inferCapabilities(id, name);
        seen.set(id, {
          id,
          name,
          provider: entry.source === "custom" ? "custom" : "google",
          status: retired ? "retired" : "active",
          capabilities: caps,
          supported_tasks: caps.includes("vision")
            ? ["explain", "grade", "vision", "review"]
            : ["explain", "grade", "review"],
          context_limit: typeof meta.inputTokenLimit === "number" && meta.inputTokenLimit > 0
            ? meta.inputTokenLimit
            : (typeof meta.context_limit === "number" ? meta.context_limit : null),
          availability: retired ? "unavailable" : (entry.source === "discovered" ? "available" : "configured"),
          is_default: id === defaultId,
          source: entry.source,
          role: entry.source === "custom" ? "Custom Model" : "Discovered from API",
          categories: classifyModel(id, name)
        });
      }
    }

    _registryState.models = Array.from(seen.values());
    _registryState.audit = {
      configuredRawCount: rawList.length,
      duplicateIds,
      brokenIds
    };
    if (opts.status) _registryState.status = opts.status;
    if (typeof opts.lastError === "string") _registryState.lastError = opts.lastError;
    if (opts.status === "ready") _registryState.lastUpdatedAt = new Date().toISOString();

    return getModelRegistrySnapshot();
  }

  function setRegistryStatus(status, errorMessage) {
    _registryState.status = status || "idle";
    _registryState.lastError = typeof errorMessage === "string" ? errorMessage : "";
    return getModelRegistrySnapshot();
  }

  function getModelById(modelId) {
    const clean = normalizeModelId(modelId);
    return _registryState.models.find((m) => m.id === clean) || null;
  }

  function getModelRegistrySnapshot() {
    const models = _registryState.models.map((m) => ({
      ...m,
      capabilities: [...m.capabilities],
      supported_tasks: [...m.supported_tasks],
      categories: [...(m.categories || [])]
    }));
    return {
      status: _registryState.status,
      lastError: _registryState.lastError,
      lastUpdatedAt: _registryState.lastUpdatedAt,
      defaultModel: getDefaultModelId(),
      models
    };
  }

  /**
   * Báo cáo kiểm toán số lượng model thực tế từ Single Source of Truth.
   */
  function getModelRegistryReport() {
    const models = _registryState.models;
    const available = models.filter((m) => m.availability === "available").map((m) => m.id);
    const configured = models.filter((m) => m.availability === "configured").map((m) => m.id);
    const unavailable = models.filter((m) => m.availability === "unavailable" || m.status === "retired").map((m) => m.id);
    return {
      configuredTotal: _registryState.audit.configuredRawCount,
      uniqueIds: models.length,
      availableCount: available.length,
      configuredOnlyCount: configured.length,
      unavailableCount: unavailable.length,
      duplicateIds: [..._registryState.audit.duplicateIds],
      brokenIds: [..._registryState.audit.brokenIds],
      defaultModel: getDefaultModelId(),
      status: _registryState.status,
      lastError: _registryState.lastError,
      lastUpdatedAt: _registryState.lastUpdatedAt
    };
  }

  function getModelSuggestionsList() {
    return _registryState.models
      .filter((m) => m.status !== "retired" && m.availability !== "unavailable")
      .map((m) => m.id);
  }

  const api = {
    CANONICAL_MODEL_CATALOG,
    normalizeModelId,
    isValidModelId,
    isRetiredOrNonTextModel,
    classifyModel,
    inferCapabilities,
    getDefaultModelId,
    getCanonicalModels,
    syncModelRegistry,
    setRegistryStatus,
    getModelById,
    getModelRegistrySnapshot,
    getModelRegistryReport,
    getModelSuggestionsList
  };

  global.ModelRegistry = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
