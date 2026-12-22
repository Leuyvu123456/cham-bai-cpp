/**
 * storage.js — Lưu trữ cục bộ (schemaVersion 3, tương thích ngược v1 & v2) và Export/Import JSON.
 * Bảo toàn toàn bộ dữ liệu localStorage cũ thông qua migration tự động.
 */

const STORAGE_KEY = "hsg_tin_cp_tracker_data_v1";
const BACKUP_KEY = "hsg_tin_cp_tracker_backup_v1";
const SCHEMA_VERSION = 3;
const SUPPORTED_IMPORT_VERSIONS = [1, 2, 3];
const MAX_STORAGE_BYTES = 4.2 * 1024 * 1024;
const MAX_AI_CACHE_ENTRIES = 20;

function createDefaultProblemMeta() {
  return {
    name: "",
    timeLimit: "",
    memoryLimit: "",
    inputFormat: "",
    outputFormat: "",
    constraints: "",
    sampleIO: "",
    statement: ""
  };
}

function createDefaultProblemAttachment() {
  return {
    fileName: "",
    fileSize: 0,
    fileType: "",
    status: "idle", // idle | read | vision_ready | error
    statusDetail: "",
    pagesRead: 0,
    failedPages: []
  };
}

function createDefaultAppData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: null,
    settings: typeof getConfig === "function" ? getConfig() : {},
    codeforces: {
      handle: "",
      profile: null,
      submissions: [],
      lastSyncedAt: null
    },
    vnoj: {
      username: "",
      syncedSubmissions: [],
      lastSyncedAt: null
    },
    manualSubmissions: [],
    bookmarks: [],
    reviewFlags: [],
    problemNotes: {},
    sandbox: {
      code: "",
      stdin: "",
      problemStatement: "",
      constraints: "",
      problemMeta: createDefaultProblemMeta(),
      problemAttachment: createDefaultProblemAttachment(),
      testCases: []
    },
    aiCache: {},
    practiceHistory: [],
    preferences: {
      activeView: "view-overview",
      activeTrackerTab: "cf",
      activeSandboxTab: "compiler",
      activityRange: "30d",
      problemPanelOpen: true
    }
  };
}

function estimateByteSize(str) {
  try {
    return new Blob([str]).size;
  } catch {
    return str.length * 2;
  }
}

/**
 * Migration dữ liệu cũ (schemaVersion 1 / 2) lên schemaVersion 3 không mất dữ liệu.
 */
function migrateAppData(data) {
  const base = createDefaultAppData();
  const src = data && typeof data === "object" ? data : {};
  const srcSettings = src.settings && typeof src.settings === "object" ? src.settings : {};
  const srcSandbox = src.sandbox && typeof src.sandbox === "object" ? src.sandbox : {};
  const srcMeta = srcSandbox.problemMeta && typeof srcSandbox.problemMeta === "object"
    ? srcSandbox.problemMeta
    : {};
  const srcAtt = srcSandbox.problemAttachment && typeof srcSandbox.problemAttachment === "object"
    ? srcSandbox.problemAttachment
    : {};

  const mergedMeta = {
    ...createDefaultProblemMeta(),
    ...srcMeta,
    statement: srcMeta.statement || srcSandbox.problemStatement || "",
    constraints: srcMeta.constraints || srcSandbox.constraints || ""
  };

  const mergedSettings = {
    ...base.settings,
    ...srcSettings
  };
  if (!mergedSettings.vnojWorkerUrl && mergedSettings.corsProxyUrl) {
    mergedSettings.vnojWorkerUrl = mergedSettings.corsProxyUrl;
  }

  const rawCache = src.aiCache && typeof src.aiCache === "object" && !Array.isArray(src.aiCache)
    ? src.aiCache
    : {};
  const trimmedCache = {};
  Object.keys(rawCache).slice(-MAX_AI_CACHE_ENTRIES).forEach((k) => {
    trimmedCache[k] = rawCache[k];
  });

  return {
    ...base,
    ...src,
    schemaVersion: SCHEMA_VERSION,
    settings: mergedSettings,
    codeforces: {
      ...base.codeforces,
      ...(src.codeforces || {}),
      submissions: Array.isArray(src.codeforces && src.codeforces.submissions)
        ? src.codeforces.submissions
        : []
    },
    vnoj: {
      ...base.vnoj,
      ...(src.vnoj || {}),
      syncedSubmissions: Array.isArray(src.vnoj && src.vnoj.syncedSubmissions)
        ? src.vnoj.syncedSubmissions
        : []
    },
    manualSubmissions: Array.isArray(src.manualSubmissions) ? src.manualSubmissions : [],
    bookmarks: Array.isArray(src.bookmarks) ? src.bookmarks : [],
    reviewFlags: Array.isArray(src.reviewFlags) ? src.reviewFlags : [],
    problemNotes: src.problemNotes && typeof src.problemNotes === "object" && !Array.isArray(src.problemNotes)
      ? src.problemNotes
      : {},
    sandbox: {
      ...base.sandbox,
      ...srcSandbox,
      problemStatement: mergedMeta.statement,
      constraints: mergedMeta.constraints,
      problemMeta: mergedMeta,
      problemAttachment: {
        ...createDefaultProblemAttachment(),
        ...srcAtt,
        failedPages: Array.isArray(srcAtt.failedPages) ? srcAtt.failedPages : []
      },
      testCases: Array.isArray(srcSandbox.testCases) ? srcSandbox.testCases : []
    },
    aiCache: trimmedCache,
    practiceHistory: Array.isArray(src.practiceHistory) ? src.practiceHistory : [],
    preferences: {
      ...base.preferences,
      ...(src.preferences || {})
    }
  };
}

function mergeWithDefaultSchema(data) {
  return migrateAppData(data);
}

function loadData(key) {
  const targetKey = key || STORAGE_KEY;
  try {
    const raw = window.localStorage.getItem(targetKey);
    if (!raw) return createDefaultAppData();
    const parsed = JSON.parse(raw);
    const check = validateImportData(parsed);
    if (!check.valid) return createDefaultAppData();
    return migrateAppData(parsed);
  } catch {
    return createDefaultAppData();
  }
}

function saveData(data, key) {
  const targetKey = key || STORAGE_KEY;
  try {
    const normalized = migrateAppData(data || {});
    normalized.updatedAt = new Date().toISOString();

    if (normalized.settings && normalized.settings.allowStoreApiKey === false) {
      normalized.settings = { ...normalized.settings, geminiApiKey: "" };
    }

    const serialized = JSON.stringify(normalized);
    if (estimateByteSize(serialized) > MAX_STORAGE_BYTES) {
      return {
        ok: false,
        error: "Dữ liệu vượt giới hạn dung lượng lưu trữ trình duyệt (~4.2 MB). Hãy xuất JSON và giảm bớt bản ghi cũ."
      };
    }

    window.localStorage.setItem(targetKey, serialized);
    return { ok: true };
  } catch (err) {
    const isQuota = err && (err.name === "QuotaExceededError" || err.code === 22);
    return {
      ok: false,
      error: isQuota
        ? "Bộ nhớ localStorage đã đầy. Hãy xuất bản sao lưu JSON trước khi tiếp tục."
        : "Không thể lưu dữ liệu vào localStorage."
    };
  }
}

function backupCurrentData() {
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) window.localStorage.setItem(BACKUP_KEY, current);
    return true;
  } catch {
    return false;
  }
}

function exportJSON(data, options) {
  const opts = options || {};
  const normalized = migrateAppData(data || loadData());
  const payload = {
    ...normalized,
    exportedAt: new Date().toISOString(),
    settings: {
      ...normalized.settings,
      geminiApiKey: opts.includeApiKey ? (normalized.settings.geminiApiKey || "") : ""
    }
  };
  return JSON.stringify(payload, null, 2);
}

function downloadJSONFile(jsonText, filename) {
  const safeName = filename || `hsg-tin-cp-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validateImportData(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, errors: ["Dữ liệu JSON phải là một object hợp lệ."] };
  }

  if (!SUPPORTED_IMPORT_VERSIONS.includes(payload.schemaVersion)) {
    errors.push(`Phiên bản schema không được hỗ trợ (hỗ trợ v${SUPPORTED_IMPORT_VERSIONS.join(", v")}).`);
  }

  const optionalObjectKeys = ["settings", "codeforces", "vnoj", "sandbox", "preferences", "aiCache", "problemNotes"];
  for (const key of optionalObjectKeys) {
    if (key in payload && payload[key] !== null && (typeof payload[key] !== "object" || Array.isArray(payload[key]))) {
      errors.push(`Trường "${key}" phải là object.`);
    }
  }

  const optionalArrayKeys = ["practiceHistory", "manualSubmissions", "bookmarks", "reviewFlags"];
  for (const key of optionalArrayKeys) {
    if (key in payload && !Array.isArray(payload[key])) {
      errors.push(`Trường "${key}" phải là mảng.`);
    }
  }

  if (payload.codeforces && "submissions" in payload.codeforces && !Array.isArray(payload.codeforces.submissions)) {
    errors.push('Trường "codeforces.submissions" phải là mảng.');
  }

  if (payload.vnoj && "syncedSubmissions" in payload.vnoj && !Array.isArray(payload.vnoj.syncedSubmissions)) {
    errors.push('Trường "vnoj.syncedSubmissions" phải là mảng.');
  }

  return { valid: errors.length === 0, errors };
}

async function importJSON(fileOrJsonString, options) {
  const opts = options || {};
  let rawText = "";
  try {
    if (typeof fileOrJsonString === "string") {
      rawText = fileOrJsonString;
    } else if (fileOrJsonString && typeof fileOrJsonString.text === "function") {
      if (fileOrJsonString.size > MAX_STORAGE_BYTES) {
        return { ok: false, errors: ["Tệp JSON vượt quá kích thước cho phép (~4.2 MB)."] };
      }
      rawText = await fileOrJsonString.text();
    } else {
      return { ok: false, errors: ["Không nhận diện được nguồn dữ liệu JSON."] };
    }

    const parsed = JSON.parse(rawText);
    const validation = validateImportData(parsed);
    if (!validation.valid) {
      return { ok: false, errors: validation.errors };
    }

    const normalized = migrateAppData(parsed);
    if (opts.commit) {
      backupCurrentData();
      const saved = saveData(normalized);
      if (!saved.ok) return { ok: false, errors: [saved.error] };
    }

    return { ok: true, data: normalized, migratedFrom: parsed.schemaVersion };
  } catch {
    return { ok: false, errors: ["Tệp JSON không hợp lệ hoặc bị hỏng cú pháp."] };
  }
}
