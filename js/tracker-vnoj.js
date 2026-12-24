const DEFAULT_VNOJ_WORKER_URL = "https://sweet-mountain-242d.trannb-tanvinh.workers.dev";
/**
 * tracker-vnoj.js — Phase 05.1: VNOJ Cloudflare Worker CORS Proxy Diagnostics & Sync
 * Tương thích worker-vnoj/worker.js (dùng ?path=/submissions/user/<username>/ và /health).
 * Không gửi Gemini API Key qua Worker. Manual submission luôn hoạt động độc lập.
 */

async function testVnojProxyConnection(workerUrl, username) {
  const base = normalizeWorkerUrl((workerUrl || "").trim() || DEFAULT_VNOJ_WORKER_URL);
  if (!base) {
    return {
      ok: false,
      state: "not_configured",
      errorCode: "NOT_CONFIGURED",
      message: "Not Configured — Chưa cấu hình VNOJ Worker URL. Xem worker-vnoj/README.md để triển khai Cloudflare Worker."
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const start = performance.now();

  try {
    // Ưu tiên kiểm tra /health của worker-vnoj/worker.js
    const healthUrl = `${base}/health`;
    const res = await fetch(healthUrl, {
      method: "GET",
      signal: controller.signal
    });
    const latencyMs = Math.round(performance.now() - start);
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        state: "error",
        errorCode: "HTTP_AUTH_ERROR",
        latencyMs,
        message: `Error — Worker từ chối Origin hoặc quyền truy cập (HTTP ${res.status}). Kiểm tra ALLOWED_ORIGINS.`
      };
    }
    if (res.ok) {
      return {
        ok: true,
        state: "connected",
        errorCode: null,
        latencyMs,
        message: `Connected — Cloudflare Worker phản hồi HTTP ${res.status} (${latencyMs} ms).`
      };
    }

    // Fallback kiểm tra root path nếu người dùng dùng worker tùy biến
    const targetPath = username
      ? `/submissions/user/${encodeURIComponent(username.trim())}/`
      : "/";
    const res2 = await fetch(`${base}?path=${encodeURIComponent(targetPath)}`, {
      method: "GET",
      signal: controller.signal
    });
    const latency2 = Math.round(performance.now() - start);
    if (!res2.ok) {
      return {
        ok: false,
        state: "error",
        errorCode: res2.status === 403 || res2.status === 401 ? "HTTP_AUTH_ERROR" : "HTTP_ERROR",
        latencyMs: latency2,
        message: `Error — Worker trả về HTTP ${res2.status}.`
      };
    }
    return {
      ok: true,
      state: "connected",
      errorCode: null,
      latencyMs: latency2,
      message: `Connected — Cloudflare Worker phản hồi HTTP ${res2.status} (${latency2} ms).`
    };
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      ok: false,
      state: isTimeout ? "error" : "offline",
      errorCode: isTimeout ? "TIMEOUT" : "CORS_OR_NETWORK",
      message: isTimeout
        ? "Error — Quá thời gian chờ Cloudflare Worker (Timeout)."
        : "Offline — Không kết nối được Cloudflare Worker (chưa deploy, bị chặn CORS hoặc lỗi mạng)."
    };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeWorkerUrl(rawUrl) {
  let u = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  // Strip accidental /health suffix if user pasted the health check URL
  u = u.replace(/\/health$/i, "");
  return u;
}

async function syncVNOJ(username, options) {
  const cleanUser = (username || "").trim();
  if (!cleanUser) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      submissions: [],
      error: "Vui lòng nhập VNOJ username trước khi đồng bộ."
    };
  }

  const opts = options || {};
  // Read Worker URL from options or fallback directly to localStorage config
  let rawWorker = opts.vnojWorkerUrl || opts.corsProxyUrl || "";
  if (!rawWorker) {
    try {
      const savedCfg = JSON.parse(localStorage.getItem("hsg_cpp_grader_config") || localStorage.getItem("hsg_config") || "{}");
      rawWorker = savedCfg.vnojWorkerUrl || savedCfg.corsProxyUrl || "";
    } catch (_) {}
  }
  const workerBase = normalizeWorkerUrl(rawWorker || DEFAULT_VNOJ_WORKER_URL);
  if (!workerBase) {
    return {
      success: false,
      errorCode: "NOT_CONFIGURED",
      submissions: [],
      error: "Not Configured: Chưa cấu hình VNOJ Worker URL trong Settings. Biểu mẫu nhập thủ công bên dưới vẫn hoạt động bình thường."
    };
  }

  const VNOJ_CACHE_TTL_MS = 5 * 60 * 1000;
  const cacheKey = `hsg_vnoj_cache_${cleanUser.toLowerCase()}`;
  if (!opts.forceRefresh) {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.savedAt && Date.now() - parsed.savedAt <= VNOJ_CACHE_TTL_MS && parsed.payload && parsed.payload.success) {
          console.info("[VNOJ Sync] Trả về từ cache TTL:", cacheKey);
          return Object.assign({}, parsed.payload, { fromCache: true });
        }
      }
    } catch (_) {}
  }

  if (window._activeVnojAbort) {
    try { window._activeVnojAbort.abort(); } catch (_) {}
  }
  const targetPath = `/submissions/user/${encodeURIComponent(cleanUser)}/`;
  const requestUrl = `${workerBase}?path=${encodeURIComponent(targetPath)}`;
  const controller = new AbortController();
  window._activeVnojAbort = controller;
  const timer = setTimeout(() => controller.abort(), 14000);

  console.log("[VNOJ Sync] Fetching URL:", requestUrl);

  try {
    const res = await fetch(requestUrl, {
      method: "GET",
      signal: controller.signal
    });
    const html = await res.text();
    console.log(`[VNOJ Sync] HTTP ${res.status} (${html.length} chars) — Preview 500 chars:`, html.slice(0, 500));

    if (res.status === 401 || res.status === 403) {
      return {
        success: false,
        errorCode: "HTTP_AUTH_ERROR",
        submissions: [],
        error: `Lỗi Worker/CORS (HTTP ${res.status}) khi gọi ${requestUrl}. Kiểm tra ALLOWED_ORIGINS hoặc xem log Worker.`
      };
    }
    if (!res.ok) {
      return {
        success: false,
        errorCode: "HTTP_ERROR",
        submissions: [],
        error: `Lỗi HTTP ${res.status} từ Worker khi gọi ${requestUrl}.`
      };
    }

    const parsed = parseVNOJSubmissions(html);
    if (!parsed.ok) {
      return {
        success: false,
        errorCode: parsed.errorCode || "PARSE_ERROR",
        submissions: [],
        error: parsed.error
      };
    }

    const result = {
      success: true,
      errorCode: null,
      submissions: parsed.items,
      lastSyncedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), payload: result }));
    } catch (_) {}
    return result;
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    console.error("[VNOJ Sync] Request error:", requestUrl, err);
    return {
      success: false,
      errorCode: isTimeout ? "TIMEOUT" : "CORS_OR_NETWORK",
      submissions: [],
      error: isTimeout
        ? `Lỗi Timeout (14s) khi gọi ${requestUrl}.`
        : `Lỗi Worker/CORS/Mạng khi gọi ${requestUrl}. Kiểm tra Console/Network tab.`
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseVNOJSubmissions(rawResponse) {
  if (typeof rawResponse !== "string" || !rawResponse.trim()) {
    return { ok: false, errorCode: "EMPTY_HTML", items: [], error: "Lỗi Parser: Nội dung HTML trả về rỗng." };
  }

  // (b) Detect Cloudflare Challenge / Bot Block / Login Page BEFORE DOM parsing
  const lower = rawResponse.toLowerCase();
  const isCloudflare =
    lower.includes("just a moment") ||
    lower.includes("cf-browser-verification") ||
    lower.includes("cf-challenge") ||
    lower.includes("challenge-platform");
  const isLoginPage =
    lower.includes('action="/accounts/login') ||
    (lower.includes("csrfmiddlewaretoken") && lower.includes("password") && lower.includes("login"));

  if (isCloudflare || isLoginPage) {
    return {
      ok: false,
      errorCode: "BLOCKED_OR_LOGIN",
      items: [],
      error: isCloudflare
        ? "VNOJ đang chặn request tự động (Cloudflare Challenge). Hãy thử lại sau hoặc dùng biểu mẫu nhập tay."
        : "VNOJ yêu cầu đăng nhập để xem trang submissions này. Vui lòng dùng biểu mẫu nhập tay."
    };
  }

  const doc = new DOMParser().parseFromString(rawResponse, "text/html");
  // Flexible DMOJ selectors (table or div/list layouts)
  let rows = Array.from(doc.querySelectorAll(
    "#submissions-table tbody tr, table.submissions-table tbody tr, .submissions-table tbody tr, #submissions .submission-row, .submission-row, [class*='submission-row']"
  ));
  if (rows.length === 0) {
    // Fallback: any table row or container holding a link to /problem/ and /submission/
    rows = Array.from(doc.querySelectorAll("tr, div.submission, li.submission")).filter(
      (el) => el.querySelector('a[href*="/problem/"]')
    );
  }

  if (rows.length === 0) {
    const diagTags = Array.from(doc.querySelectorAll("table, [id*='sub'], [class*='sub']"))
      .slice(0, 10)
      .map((el) => `${el.tagName.toLowerCase()}#${el.id || ""}.${(el.className || "").toString().split(" ").join(".")}`);
    console.warn("[VNOJ Parser] Không khớp selector. Các thẻ liên quan tìm thấy:", diagTags);
    return {
      ok: false,
      errorCode: "SELECTOR_MISMATCH",
      items: [],
      error: `HTML tải được nhưng selector không khớp (đã log ${diagTags.length} thẻ liên quan ra Console).`
    };
  }

  const items = [];
  const seenIds = new Set();
  rows.forEach((row, idx) => {
    const problemLink = row.querySelector('a[href*="/problem/"]');
    if (!problemLink) return;

    const statusEl = row.querySelector(
      ".sub-result, .status, .result, [class*='sub-result'], span.AC, span.WA, span.TLE, span.MLE, span.CE, span.RTE, td:nth-child(2)"
    );
    const dateEl = row.querySelector("time, .time-with-rel, [data-iso], td:nth-child(1)");
    const rawVerdict = ((statusEl ? statusEl.textContent : "") || row.textContent || "").trim().toUpperCase();

    let verdict = "OTHER";
    if (/\bAC\b|ACCEPTED/.test(rawVerdict)) verdict = "AC";
    else if (/\bWA\b|WRONG ANSWER/.test(rawVerdict)) verdict = "WA";
    else if (/\bTLE\b|TIME LIMIT/.test(rawVerdict)) verdict = "TLE";
    else if (/\bMLE\b|MEMORY LIMIT/.test(rawVerdict)) verdict = "MLE";
    else if (/\bCE\b|COMPILE ERROR/.test(rawVerdict)) verdict = "CE";
    else if (/\bRE\b|\bRTE\b|RUNTIME/.test(rawVerdict)) verdict = "RE";

    const href = problemLink.getAttribute("href") || "";
    const fullUrl = href.startsWith("http") ? href : `https://oj.vnoi.info${href.startsWith("/") ? "" : "/"}${href}`;
    const name = problemLink.textContent.trim();
    const dateStr = dateEl ? (dateEl.getAttribute("datetime") || dateEl.getAttribute("data-iso") || dateEl.textContent.trim()) : new Date().toISOString().slice(0, 10);
    const id = `vnoj_sync_${name}_${dateStr}_${idx}`.replace(/\s+/g, "_");
    if (seenIds.has(id)) return;
    seenIds.add(id);

    items.push({
      id,
      problemId: href.split("/").filter(Boolean).pop() || name,
      problemName: name,
      url: fullUrl,
      verdict,
      tags: [],
      note: "",
      date: dateStr,
      source: "sync"
    });
  });

  if (items.length === 0) {
    return {
      ok: false,
      errorCode: "EMPTY_ITEMS",
      items: [],
      error: "Tìm thấy khối HTML nhưng không trích xuất được dòng bài nộp VNOJ nào (xem Console log)."
    };
  }
  return { ok: true, items };
}

function addManualSubmission(entry) {
  const data = entry || {};
  const problemName = (data.problemName || "").trim();
  if (!problemName) {
    return { ok: false, error: "Vui lòng nhập Mã hoặc Tên bài." };
  }

  const allowedVerdicts = ["AC", "WA", "TLE", "MLE", "CE", "RE", "OTHER"];
  const verdict = allowedVerdicts.includes(data.verdict) ? data.verdict : "OTHER";

  const tags = typeof data.tags === "string"
    ? data.tags.split(",").map((t) => t.trim()).filter(Boolean)
    : (Array.isArray(data.tags) ? data.tags : []);

  return {
    ok: true,
    item: {
      id: `vnoj_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      problemId: (data.problemId || problemName).trim(),
      problemName,
      url: (data.url || "").trim(),
      verdict,
      tags,
      language: (data.language || "C++17").trim(),
      note: (data.note || "").trim(),
      date: (data.date || new Date().toISOString().slice(0, 10)).trim(),
      source: "manual"
    }
  };
}

function filterVNOJSubmissions(submissions, filters) {
  const list = Array.isArray(submissions) ? submissions : [];
  const f = filters || {};
  const query = (f.query || "").trim().toLowerCase();

  return list.filter((item) => {
    if (f.verdict) {
      if (f.verdict === "OTHER") {
        if (["AC", "WA", "TLE", "MLE", "CE", "RE"].includes(item.verdict)) return false;
      } else if (item.verdict !== f.verdict) {
        return false;
      }
    }
    if (query) {
      const hay = `${item.problemId || ""} ${item.problemName || ""} ${(item.tags || []).join(" ")} ${item.note || ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}
