/**
 * tracker-vnoj.js — Phase 05.1: VNOJ Cloudflare Worker CORS Proxy Diagnostics & Sync
 * Tương thích worker-vnoj/worker.js (dùng ?path=/submissions/user/<username>/ và /health).
 * Không gửi Gemini API Key qua Worker. Manual submission luôn hoạt động độc lập.
 */

async function testVnojProxyConnection(workerUrl, username) {
  const base = (workerUrl || "").trim().replace(/\/+$/, "");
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
  const workerBase = (opts.vnojWorkerUrl || opts.corsProxyUrl || "").trim().replace(/\/+$/, "");
  if (!workerBase) {
    return {
      success: false,
      errorCode: "NOT_CONFIGURED",
      submissions: [],
      error: "Not Configured: Chưa cấu hình VNOJ Worker URL trong Settings (xem worker-vnoj/README.md). Biểu mẫu nhập thủ công bên dưới vẫn hoạt động bình thường."
    };
  }

  const VNOJ_CACHE_TTL_MS = 5 * 60 * 1000;
  const cacheKey = `hsg_vnoj_cache_${cleanUser.toLowerCase()}`;
  if (!opts.forceRefresh) {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.savedAt && Date.now() - parsed.savedAt <= VNOJ_CACHE_TTL_MS && parsed.payload) {
          return Object.assign({}, parsed.payload, { fromCache: true });
        }
      }
    } catch (_) {}
  }
  if (window._activeVnojAbort) {
    try { window._activeVnojAbort.abort(); } catch (_) {}
  }
  const targetPath = `/submissions/user/${encodeURIComponent(cleanUser)}/`;
  const controller = new AbortController();
  window._activeVnojAbort = controller;
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(`${workerBase}?path=${encodeURIComponent(targetPath)}`, {
      method: "GET",
      signal: controller.signal
    });
    if (res.status === 401 || res.status === 403) {
      return {
        success: false,
        errorCode: "HTTP_AUTH_ERROR",
        submissions: [],
        error: `Lỗi quyền/Origin (HTTP ${res.status}): Kiểm tra ALLOWED_ORIGINS trong Cloudflare Worker hoặc dùng biểu mẫu nhập tay.`
      };
    }
    if (!res.ok) {
      return {
        success: false,
        errorCode: "HTTP_ERROR",
        submissions: [],
        error: `Lỗi HTTP ${res.status} từ Cloudflare Worker khi tải dữ liệu VNOJ. Hãy dùng biểu mẫu nhập tay.`
      };
    }

    const html = await res.text();
    const parsed = parseVNOJSubmissions(html);
    if (!parsed.ok) {
      return {
        success: false,
        errorCode: "PARSE_ERROR",
        submissions: [],
        error: parsed.error
      };
    }

    return {
      success: true,
      errorCode: null,
      submissions: parsed.items,
      lastSyncedAt: new Date().toISOString()
    };
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      success: false,
      errorCode: isTimeout ? "TIMEOUT" : "CORS_OR_NETWORK",
      submissions: [],
      error: isTimeout
        ? "Lỗi Timeout: Hết thời gian chờ phản hồi từ Cloudflare Worker."
        : "Offline / CORS: Không thể kết nối Cloudflare Worker. Dữ liệu nhập tay không bị ảnh hưởng."
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseVNOJSubmissions(rawResponse) {
  if (typeof rawResponse !== "string" || !rawResponse.trim()) {
    return { ok: false, items: [], error: "Lỗi Parser: Nội dung HTML trả về rỗng." };
  }

  const doc = new DOMParser().parseFromString(rawResponse, "text/html");
  const rows = doc.querySelectorAll("table.submissions-table tbody tr, .submission-row");
  if (!rows || rows.length === 0) {
    return {
      ok: false,
      items: [],
      error: "Lỗi Parser: Không tìm thấy bảng submissions hợp lệ (cấu trúc HTML VNOJ đã thay đổi hoặc trang yêu cầu đăng nhập)."
    };
  }

  const items = [];
  rows.forEach((row) => {
    const problemLink = row.querySelector('a[href*="/problem/"]');
    const statusEl = row.querySelector(".sub-result, .status, td:nth-child(2)");
    const dateEl = row.querySelector("time, .time-with-rel, td:nth-child(1)");

    if (!problemLink) return;
    const rawVerdict = (statusEl ? statusEl.textContent : "").trim().toUpperCase();
    let verdict = "OTHER";
    if (rawVerdict.includes("AC")) verdict = "AC";
    else if (rawVerdict.includes("WA")) verdict = "WA";
    else if (rawVerdict.includes("TLE")) verdict = "TLE";
    else if (rawVerdict.includes("MLE")) verdict = "MLE";
    else if (rawVerdict.includes("CE")) verdict = "CE";
    else if (rawVerdict.includes("RE") || rawVerdict.includes("RTE")) verdict = "RE";

    const href = problemLink.getAttribute("href") || "";
    const fullUrl = href.startsWith("http") ? href : `https://oj.vnoi.info${href}`;
    const name = problemLink.textContent.trim();

    items.push({
      id: `vnoj_sync_${name}_${(dateEl ? dateEl.textContent : "").trim()}`.replace(/\s+/g, "_"),
      problemId: href.split("/").filter(Boolean).pop() || name,
      problemName: name,
      url: fullUrl,
      verdict,
      tags: [],
      note: "",
      date: dateEl ? (dateEl.getAttribute("datetime") || dateEl.textContent.trim()) : new Date().toISOString().slice(0, 10),
      source: "sync"
    });
  });

  if (items.length === 0) {
    return { ok: false, items: [], error: "Lỗi Parser: Không trích xuất được bản ghi VNOJ nào từ HTML." };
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
