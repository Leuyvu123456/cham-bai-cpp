/**
 * tracker-cf.js — Tích hợp Codeforces API công khai.
 * Không hardcode mock data, không đếm trùng bài AC, không hardcode proxy không tin cậy.
 */

const CF_API_BASE = "https://codeforces.com/api";

/**
 * Chuẩn hóa 1 bản ghi submission từ Codeforces user.status.
 */
function normalizeCfSubmission(raw) {
  const problem = raw.problem || {};
  const contestId = raw.contestId || problem.contestId || null;
  const index = problem.index || "";
  const key = contestId && index ? `${contestId}${index}` : `${problem.name || "unknown"}`;

  let verdict = raw.verdict || "PENDING";
  if (verdict === "OK") verdict = "AC";
  else if (verdict === "WRONG_ANSWER") verdict = "WA";
  else if (verdict === "TIME_LIMIT_EXCEEDED") verdict = "TLE";
  else if (verdict === "MEMORY_LIMIT_EXCEEDED") verdict = "MLE";
  else if (verdict === "COMPILATION_ERROR") verdict = "CE";
  else if (verdict === "RUNTIME_ERROR") verdict = "RE";

  return {
    submissionId: raw.id,
    contestId,
    problemIndex: index,
    problemKey: key,
    problemName: problem.name || key,
    rating: typeof problem.rating === "number" ? problem.rating : null,
    tags: Array.isArray(problem.tags) ? problem.tags : [],
    verdict,
    rawVerdict: raw.verdict || "TESTING",
    language: raw.programmingLanguage || "",
    submittedAt: raw.creationTimeSeconds ? new Date(raw.creationTimeSeconds * 1000).toISOString() : null,
    problemUrl: contestId && index
      ? `https://codeforces.com/problemset/problem/${contestId}/${index}`
      : "",
    submissionUrl: contestId && raw.id
      ? `https://codeforces.com/contest/${contestId}/submission/${raw.id}`
      : ""
  };
}

/**
 * Gọi API Codeforces user.status.
 */
async function fetchCodeforcesStatus(handle, options) {
  const cleanHandle = (handle || "").trim();
  if (!cleanHandle) {
    throw new Error("Vui lòng nhập Codeforces handle.");
  }
  const opts = options || {};
  const from = opts.from || 1;
  const count = opts.count || 300;
  const url = `${CF_API_BASE}/user.status?handle=${encodeURIComponent(cleanHandle)}&from=${from}&count=${count}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json();
    if (!res.ok || data.status !== "OK") {
      throw new Error((data && data.comment) || `Codeforces API error (HTTP ${res.status}).`);
    }
    return Array.isArray(data.result) ? data.result.map(normalizeCfSubmission) : [];
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("Codeforces API quá thời gian phản hồi.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gọi API Codeforces user.info để lấy rating & rank thực tế.
 */
async function fetchCodeforcesProfile(handle) {
  const cleanHandle = (handle || "").trim();
  const url = `${CF_API_BASE}/user.info?handles=${encodeURIComponent(cleanHandle)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json();
    if (!res.ok || data.status !== "OK" || !Array.isArray(data.result) || !data.result[0]) {
      throw new Error((data && data.comment) || "Không tìm thấy người dùng Codeforces.");
    }
    const u = data.result[0];
    return {
      handle: u.handle,
      rating: typeof u.rating === "number" ? u.rating : null,
      maxRating: typeof u.maxRating === "number" ? u.maxRating : null,
      rank: u.rank || "unrated",
      maxRank: u.maxRank || "unrated"
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tính toán thống kê chính xác (không đếm trùng bài AC).
 */
function computeCodeforcesStats(submissions) {
  const list = Array.isArray(submissions) ? submissions : [];
  const acSet = new Set();
  const attemptedSet = new Set();
  const ratingDist = { "800-1100": 0, "1200-1500": 0, "1600-1900": 0, "2000+": 0 };
  const tagAc = {};
  const tagFail = {};
  const contestCount = {};
  let maxSolvedRating = null;

  for (const sub of list) {
    attemptedSet.add(sub.problemKey);
    if (sub.contestId) {
      contestCount[sub.contestId] = (contestCount[sub.contestId] || 0) + 1;
    }

    if (sub.verdict === "AC") {
      if (!acSet.has(sub.problemKey)) {
        acSet.add(sub.problemKey);
        if (typeof sub.rating === "number") {
          if (maxSolvedRating === null || sub.rating > maxSolvedRating) {
            maxSolvedRating = sub.rating;
          }
          if (sub.rating <= 1100) ratingDist["800-1100"] += 1;
          else if (sub.rating <= 1500) ratingDist["1200-1500"] += 1;
          else if (sub.rating <= 1900) ratingDist["1600-1900"] += 1;
          else ratingDist["2000+"] += 1;
        }
        for (const t of sub.tags) {
          tagAc[t] = (tagAc[t] || 0) + 1;
        }
      }
    } else if (sub.verdict !== "PENDING") {
      for (const t of sub.tags) {
        tagFail[t] = (tagFail[t] || 0) + 1;
      }
    }
  }

  const uniqueSolved = acSet.size;
  const totalSubmissions = list.length;
  const totalAcSubmissions = list.filter((s) => s.verdict === "AC").length;
  const unsolvedAttempted = Math.max(0, attemptedSet.size - uniqueSolved);

  // Tìm tag yếu dựa trên tỷ lệ thất bại cao / số bài AC ít
  const allTags = new Set([...Object.keys(tagAc), ...Object.keys(tagFail)]);
  const weakTags = [];
  for (const tag of allTags) {
    const ac = tagAc[tag] || 0;
    const fail = tagFail[tag] || 0;
    const total = ac + fail;
    if (total === 0) continue;
    const acRate = ac / total;
    weakTags.push({ tag, ac, fail, acRate });
  }
  weakTags.sort((a, b) => a.acRate - b.acRate || b.fail - a.fail);

  return {
    totalSubmissions,
    uniqueSolved,
    unsolvedAttempted,
    acRate: totalSubmissions > 0 ? Math.round((totalAcSubmissions / totalSubmissions) * 100) : null,
    maxSolvedRating,
    ratingDist,
    tagDist: tagAc,
    weakTags: weakTags.slice(0, 5),
    contestCount,
    solvedSet: acSet
  };
}

/**
 * Đồng bộ profile và submissions từ Codeforces API.
 */
const CF_CACHE_TTL_MS = 5 * 60 * 1000;
let _activeCfAbort = null;

function readCfCache(handle) {
  try {
    const raw = localStorage.getItem(`hsg_cf_cache_${handle.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.savedAt || Date.now() - parsed.savedAt > CF_CACHE_TTL_MS) return null;
    return parsed.payload || null;
  } catch (_) {
    return null;
  }
}

function writeCfCache(handle, payload) {
  try {
    localStorage.setItem(`hsg_cf_cache_${handle.toLowerCase()}`, JSON.stringify({ savedAt: Date.now(), payload }));
  } catch (_) {}
}

async function syncCodeforces(handle, options) {
  const cleanHandle = (handle || "").trim();
  const opts = options || {};
  if (!opts.forceRefresh) {
    const cached = readCfCache(cleanHandle);
    if (cached) {
      return Object.assign({}, cached, { fromCache: true });
    }
  }
  if (_activeCfAbort) {
    try { _activeCfAbort.abort(); } catch (_) {}
  }
  _activeCfAbort = new AbortController();
  const signal = _activeCfAbort.signal;

  const profile = await fetchCodeforcesProfile(cleanHandle);
  if (signal.aborted) throw new Error("Đã hủy lượt đồng bộ Codeforces cũ.");
  // Tôn trọng rate limit Codeforces API (tối thiểu giãn cách ngắn)
  await new Promise((r) => setTimeout(r, 250));
  if (signal.aborted) throw new Error("Đã hủy lượt đồng bộ Codeforces cũ.");
  const submissions = await fetchCodeforcesStatus(cleanHandle, Object.assign({}, opts, { signal }));
  const stats = computeCodeforcesStats(submissions);
  const result = {
    handle: profile.handle,
    profile,
    submissions,
    stats,
    lastSyncedAt: new Date().toISOString()
  };
  writeCfCache(cleanHandle, result);
  return result;
}

/**
 * Lọc danh sách submissions theo rating, tag, verdict, contest, ngày và từ khóa.
 */
function filterSubmissions(submissions, filters) {
  const list = Array.isArray(submissions) ? submissions : [];
  const f = filters || {};
  const query = (f.query || "").trim().toLowerCase();

  return list.filter((sub) => {
    if (f.rating) {
      if (typeof sub.rating !== "number") return false;
      if (f.rating === "800-1100" && (sub.rating < 800 || sub.rating > 1100)) return false;
      if (f.rating === "1200-1500" && (sub.rating < 1200 || sub.rating > 1500)) return false;
      if (f.rating === "1600-1900" && (sub.rating < 1600 || sub.rating > 1900)) return false;
      if (f.rating === "2000+" && sub.rating < 2000) return false;
    }

    if (f.tag && !sub.tags.includes(f.tag)) return false;
    if (f.verdict && sub.verdict !== f.verdict) return false;
    if (f.contestId && String(sub.contestId) !== String(f.contestId)) return false;

    if (query) {
      const hay = `${sub.problemKey} ${sub.problemName} ${sub.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });
}

/**
 * Đề xuất bài Codeforces tiếp theo dựa trên rating hiện tại, bài chưa AC và tag còn yếu.
 */
async function getNextProblems(solvedSet, profile, weakTags, excludeKeys) {
  const excluded = excludeKeys instanceof Set ? excludeKeys : new Set(excludeKeys || []);
  const solved = solvedSet instanceof Set ? solvedSet : new Set(solvedSet || []);
  const baseRating = profile && typeof profile.rating === "number" ? profile.rating : 1000;
  const minR = Math.max(800, Math.floor((baseRating - 100) / 100) * 100);
  const maxR = Math.max(minR + 200, Math.ceil((baseRating + 200) / 100) * 100);

  const primaryWeakTag = Array.isArray(weakTags) && weakTags.length > 0
    ? (typeof weakTags[0] === "string" ? weakTags[0] : weakTags[0].tag)
    : "";

  const url = primaryWeakTag
    ? `${CF_API_BASE}/problemset.problems?tags=${encodeURIComponent(primaryWeakTag)}`
    : `${CF_API_BASE}/problemset.problems`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json();
    if (!res.ok || data.status !== "OK" || !data.result || !Array.isArray(data.result.problems)) {
      throw new Error((data && data.comment) || "Không thể tải Codeforces problemset.");
    }

    const pool = data.result.problems.filter((p) => {
      const key = `${p.contestId}${p.index}`;
      if (solved.has(key)) return false;
      if (typeof p.rating !== "number") return false;
      return p.rating >= minR && p.rating <= maxR;
    });
    const fresh = pool.filter((p) => !excluded.has(`${p.contestId}${p.index}`));
    const candidates = fresh.length > 0 ? fresh : pool;

    candidates.sort((a, b) => (a.rating || 0) - (b.rating || 0));
    return candidates.slice(0, 5).map((p) => ({
      problemKey: `${p.contestId}${p.index}`,
      name: p.name,
      rating: p.rating,
      tags: Array.isArray(p.tags) ? p.tags : [],
      url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
      reason: primaryWeakTag
        ? `Cải thiện tag yếu "${primaryWeakTag}" ở dải rating ${minR}–${maxR}`
        : `Phù hợp dải rating hiện tại (${minR}–${maxR})`
    }));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lấy mã nguồn submission Codeforces thông qua proxy do người dùng tự cấu hình.
 * KHÔNG hardcode CORS proxy công cộng không đáng tin cậy.
 */
async function fetchSubmissionCode(contestId, submissionId, options) {
  const opts = options || {};
  const proxyUrl = (opts.corsProxyUrl || "").trim().replace(/\/+$/, "");
  if (!proxyUrl) {
    throw new Error("Codeforces public API không trả về mã nguồn. Vui lòng cấu hình CORS Proxy riêng trong Settings nếu cần truy xuất trang submission.");
  }
  const targetUrl = `https://codeforces.com/contest/${contestId}/submission/${submissionId}`;
  const res = await fetch(`${proxyUrl}?url=${encodeURIComponent(targetUrl)}`);
  if (!res.ok) {
    throw new Error(`Proxy trả về HTTP ${res.status}.`);
  }
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const codeNode = doc.querySelector("#program-source-text");
  if (!codeNode) {
    throw new Error("Không tìm thấy khối mã nguồn trong HTML trả về.");
  }
  return codeNode.textContent || "";
}
