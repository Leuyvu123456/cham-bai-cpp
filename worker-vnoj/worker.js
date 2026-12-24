/**
 * HSG TIN C++ & CP TRACKER — Cloudflare Worker CORS Proxy for VNOJ
 *
 * Strictly scoped proxy: NOT an open proxy.
 * - Allowlists only VNOJ hostname (oj.vnoi.info) and read-only submission paths.
 * - Allowlists configured frontend origins (GitHub Pages + local dev).
 * - Blocks redirects outside allowlist, private IPs, localhost, and non-GET/OPTIONS methods.
 * - Never handles or forwards Gemini API keys.
 */

const ALLOWED_HOSTNAMES = new Set(["oj.vnoi.info"]);
const ALLOWED_METHODS = new Set(["GET", "OPTIONS"]);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const FETCH_TIMEOUT_MS = 10000;

/**
 * Configure allowed frontend origins here (or via env.ALLOWED_ORIGINS comma-separated).
 * Example: "https://your-username.github.io,http://localhost:8000,http://127.0.0.1:3000"
 */
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:5500",
  "http://localhost:8000",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5500",
  "http://127.0.0.1:8000"
];

function getAllowedOrigins(env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS : "";
  if (!raw.trim()) return DEFAULT_ALLOWED_ORIGINS;
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return false;
  const clean = origin.replace(/\/+$/, "");
  if (allowedOrigins.includes(clean)) return true;
  // Support any https://<user>.github.io origin only if explicitly wildcarded via env or match
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "https:" && parsed.hostname.endsWith(".github.io")) {
      return allowedOrigins.includes("https://*.github.io");
    }
  } catch {
    return false;
  }
  return false;
}

function corsHeaders(origin, allowed) {
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400"
  };
  if (allowed && origin) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(payload, status, origin, allowed) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin, allowed)
    }
  });
}

function isAllowedVnojUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "URL không hợp lệ." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Chỉ cho phép giao thức HTTPS." };
  }

  if (!ALLOWED_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
    return { ok: false, error: `Hostname '${parsed.hostname}' không nằm trong allowlist (chỉ cho phép oj.vnoi.info).` };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, error: "Không cho phép credentials hoặc port tùy chỉnh trong URL." };
  }

  // Strictly restrict to health root or read-only user submissions pages
  const path = parsed.pathname || "/";
  const isHealthRoot = path === "/";
  const isUserSubmissions = /^\/submissions\/user\/[A-Za-z0-9_.-]{1,64}\/?$/.test(path);
  const isProblemPage = /^\/problem\/[A-Za-z0-9_.-]{1,64}\/?$/.test(path);

  if (!isHealthRoot && !isUserSubmissions && !isProblemPage) {
    return { ok: false, error: `Endpoint '${path}' không được phép truy cập qua Worker.` };
  }

  return { ok: true, url: parsed.toString() };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = getAllowedOrigins(env);
    const originOk = isOriginAllowed(origin, allowedOrigins);

    if (!ALLOWED_METHODS.has(request.method)) {
      return jsonResponse({ error: "Method Not Allowed. Chỉ hỗ trợ GET và OPTIONS." }, 405, origin, originOk);
    }

    if (request.method === "OPTIONS") {
      if (!originOk) {
        return jsonResponse({ error: "Origin không nằm trong allowlist." }, 403, origin, false);
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin, true) });
    }

    // Reject disallowed browser origins (allow direct curl/server check only without Origin header)
    if (origin && !originOk) {
      return jsonResponse({ error: `Origin '${origin}' không nằm trong allowlist.` }, 403, origin, false);
    }

    const reqUrl = new URL(request.url);

    // Simple health endpoint for Test Connection button
    if (reqUrl.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "vnoj-cors-worker",
        allowedHosts: Array.from(ALLOWED_HOSTNAMES)
      }, 200, origin, originOk);
    }

    const targetParam = reqUrl.searchParams.get("url") || "";
    const pathParam = reqUrl.searchParams.get("path") || "";
    const candidate = targetParam || (pathParam ? `https://oj.vnoi.info${pathParam.startsWith("/") ? pathParam : `/${pathParam}`}` : "");

    if (!candidate) {
      return jsonResponse({
        error: "Thiếu tham số 'url' hoặc 'path'. Ví dụ: ?path=/submissions/user/<username>/"
      }, 400, origin, originOk);
    }

    const check = isAllowedVnojUrl(candidate);
    if (!check.ok) {
      return jsonResponse({ error: check.error }, 403, origin, originOk);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const upstream = await fetch(check.url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; HSG-TIN-CP-Tracker/1.0; +https://leuyvu123456.github.io/cham-bai-cpp/)",
          "Accept": "text/html,application/xhtml+xml;q=0.9"
        }
      });

      // Block redirects outside allowlist
      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get("Location") || "";
        let locAllowed = false;
        try {
          const resolved = new URL(loc, check.url);
          locAllowed = isAllowedVnojUrl(resolved.toString()).ok;
        } catch {
          locAllowed = false;
        }
        return jsonResponse({
          error: locAllowed
            ? `Upstream trả về redirect (${upstream.status}) tới ${loc}. Vui lòng gọi trực tiếp đường dẫn đích.`
            : "Đã chặn redirect ra ngoài domain allowlist."
        }, 502, origin, originOk);
      }

      const contentLength = Number(upstream.headers.get("Content-Length") || 0);
      if (contentLength > MAX_RESPONSE_BYTES) {
        return jsonResponse({ error: "Phản hồi từ VNOJ vượt quá giới hạn kích thước cho phép (2 MB)." }, 502, origin, originOk);
      }

      const text = await upstream.text();
      if (text.length > MAX_RESPONSE_BYTES) {
        return jsonResponse({ error: "Phản hồi từ VNOJ vượt quá giới hạn kích thước cho phép (2 MB)." }, 502, origin, originOk);
      }

      return new Response(text, {
        status: upstream.status,
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") || "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          ...corsHeaders(origin, originOk)
        }
      });
    } catch (err) {
      const isTimeout = err && err.name === "AbortError";
      return jsonResponse({
        error: isTimeout
          ? "Timeout khi kết nối tới VNOJ."
          : "Không thể kết nối tới VNOJ từ Cloudflare Worker."
      }, isTimeout ? 504 : 502, origin, originOk);
    } finally {
      clearTimeout(timer);
    }
  }
};
