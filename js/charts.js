/**
 * charts.js — Pure Vanilla JS + SVG Charts cho Overview Dashboard (Phase 05).
 * Không dùng thư viện ngoài, không tạo dữ liệu giả, tương tác tooltip + click lọc tag.
 */

function escapeSvgText(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Gom nhóm hoạt động theo ngày từ dữ liệu thực tế Codeforces + VNOJ.
 * Output: Map<YYYY-MM-DD, { ac: number, nonAc: number, total: number }>
 */
function aggregateActivityByDay(cfSubmissions, vnojAll) {
  const map = new Map();
  const addEntry = (dateIso, isAc) => {
    if (!dateIso) return;
    const day = String(dateIso).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const prev = map.get(day) || { ac: 0, nonAc: 0, total: 0 };
    if (isAc) prev.ac += 1;
    else prev.nonAc += 1;
    prev.total += 1;
    map.set(day, prev);
  };

  (cfSubmissions || []).forEach((s) => addEntry(s.submittedAt, s.verdict === "AC"));
  (vnojAll || []).forEach((v) => addEntry(v.date, v.verdict === "AC"));
  return map;
}

/**
 * Tính streak hiện tại, streak dài nhất và ngày năng suất nhất.
 */
function computeStreakMetrics(dayMap) {
  if (!dayMap || dayMap.size === 0) {
    return { currentStreak: 0, bestStreak: 0, busiestDay: null, busiestCount: 0, activeDays: 0 };
  }

  let busiestDay = null;
  let busiestCount = 0;
  for (const [day, val] of dayMap.entries()) {
    if (val.total > busiestCount) {
      busiestCount = val.total;
      busiestDay = day;
    }
  }

  const sortedDays = Array.from(dayMap.keys()).sort();
  let bestStreak = 0;
  let run = 0;
  let prevTime = null;
  for (const day of sortedDays) {
    const t = new Date(`${day}T00:00:00Z`).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevTime = t;
  }

  let currentStreak = 0;
  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (dayMap.has(key)) {
      currentStreak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      // Cho phép nếu hôm nay chưa làm nhưng hôm qua có làm
      if (currentStreak === 0) {
        cursor.setUTCDate(cursor.getUTCDate() - 1);
        const yKey = cursor.toISOString().slice(0, 10);
        if (dayMap.has(yKey)) {
          currentStreak += 1;
          cursor.setUTCDate(cursor.getUTCDate() - 1);
          continue;
        }
      }
      break;
    }
  }

  return {
    currentStreak,
    bestStreak,
    busiestDay,
    busiestCount,
    activeDays: dayMap.size
  };
}

/**
 * Render Activity Chart (7d / 30d / 12m) — stacked bar SVG (AC xanh lá + chưa AC đỏ nhạt).
 */
function renderActivityChart(container, dayMap, range) {
  if (!container) return;
  if (!dayMap || dayMap.size === 0) {
    container.innerHTML = `
      <div class="empty-state empty-state--compact">
        <p class="empty-state-desc">Chưa có dữ liệu hoạt động. Đồng bộ Codeforces hoặc thêm bài VNOJ để hiển thị biểu đồ.</p>
      </div>`;
    return;
  }

  const buckets = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (range === "12m") {
    for (let i = 11; i >= 0; i -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      let ac = 0;
      let nonAc = 0;
      for (const [day, val] of dayMap.entries()) {
        if (day.startsWith(ym)) {
          ac += val.ac;
          nonAc += val.nonAc;
        }
      }
      buckets.push({ label: ym.slice(2), fullLabel: `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`, ac, nonAc, total: ac + nonAc });
    }
  } else {
    const days = range === "7d" ? 7 : 30;
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today.getTime());
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const val = dayMap.get(key) || { ac: 0, nonAc: 0, total: 0 };
      const label = days === 7 ? key.slice(5) : (i % 5 === 0 || i === 0 ? key.slice(5) : "");
      buckets.push({ label, fullLabel: key, ac: val.ac, nonAc: val.nonAc, total: val.total });
    }
  }

  const maxVal = Math.max(1, ...buckets.map((b) => b.total));
  const width = 680;
  const height = 180;
  const padL = 34;
  const padR = 30;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const step = plotW / buckets.length;
  const barW = Math.max(6, Math.min(28, step * 0.68));

  const gridLines = [0, 0.5, 1].map((t) => {
    const y = padT + plotH * (1 - t);
    const v = Math.round(maxVal * t);
    return `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" class="chart-grid-line" />
      <text x="${padL - 6}" y="${y + 3}" text-anchor="end" class="chart-axis-text">${v}</text>
    `;
  }).join("");

  const baseY = padT + plotH;
  // Build smooth rounded cubic Bézier paths for Total and AC series
  const toSmoothPath = (pts) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const clampY = (y) => Math.max(padT, Math.min(baseY, y));
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  };

  const xAt = (idx) => (buckets.length === 1 ? padL + plotW / 2 : padL + (idx / (buckets.length - 1)) * plotW);
  const totalPts = buckets.map((b, i) => ({ x: xAt(i), y: padT + plotH * (1 - b.total / maxVal), b }));
  const acPts = buckets.map((b, i) => ({ x: xAt(i), y: padT + plotH * (1 - b.ac / maxVal), b }));

  const totalLine = toSmoothPath(totalPts);
  const acLine = toSmoothPath(acPts);
  const totalArea = totalPts.length > 0
    ? `${totalLine} L ${totalPts[totalPts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${totalPts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
    : "";
  const acArea = acPts.length > 0
    ? `${acLine} L ${acPts[acPts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${acPts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
    : "";

  const dotsAndLabels = totalPts.map((pt, idx) => {
    const b = pt.b;
    const tip = `${b.fullLabel}: ${b.total} lượt (AC: ${b.ac}, khác: ${b.nonAc})`;
    return `
      <g>
        <title>${escapeSvgText(tip)}</title>
        <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.2" fill="#22D3EE" stroke="#111827" stroke-width="1.5" />
        <circle cx="${acPts[idx].x.toFixed(1)}" cy="${acPts[idx].y.toFixed(1)}" r="3" fill="#10B981" stroke="#111827" stroke-width="1.5" />
        ${b.label ? `<text x="${pt.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" class="chart-axis-text">${escapeSvgText(b.label)}</text>` : ""}
      </g>
    `;
  }).join("");

  container.innerHTML = `
    <div class="chart-legend">
      <span class="legend-item"><span class="legend-swatch legend-swatch--ac"></span>AC</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#22D3EE;"></span>Tổng lượt nộp</span>
    </div>
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Biểu đồ đường bo tròn hoạt động luyện tập">
      <defs>
        <linearGradient id="overview-total-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#22D3EE" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#6366F1" stop-opacity="0.02"/>
        </linearGradient>
        <linearGradient id="overview-ac-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#10B981" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="#10B981" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${gridLines}
      ${totalArea ? `<path d="${totalArea}" fill="url(#overview-total-grad)" />` : ""}
      ${acArea ? `<path d="${acArea}" fill="url(#overview-ac-grad)" />` : ""}
      ${totalLine ? `<path d="${totalLine}" fill="none" stroke="#22D3EE" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ""}
      ${acLine ? `<path d="${acLine}" fill="none" stroke="#10B981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ""}
      ${dotsAndLabels}
    </svg>
  `;
}

/**
 * Render Contribution Heatmap (GitHub style — 26 tuần gần nhất để vừa đẹp mọi màn hình).
 */
function renderHeatmapChart(container, dayMap) {
  if (!container) return;
  if (!dayMap || dayMap.size === 0) {
    container.innerHTML = `
      <div class="empty-state empty-state--compact">
        <p class="empty-state-desc">Chưa có lịch sử luyện tập theo ngày.</p>
      </div>`;
    return;
  }

  const metrics = computeStreakMetrics(dayMap);
  const weeks = 26;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const totalDays = weeks * 7;
  const start = new Date(today.getTime());
  start.setDate(today.getDate() - totalDays + 1);

  const cells = [];
  for (let i = 0; i < totalDays; i += 1) {
    const d = new Date(start.getTime());
    d.setDate(start.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const entry = dayMap.get(key);
    const count = entry ? entry.total : 0;
    const ac = entry ? entry.ac : 0;
    let level = 0;
    if (count >= 5) level = 4;
    else if (count >= 3) level = 3;
    else if (count === 2) level = 2;
    else if (count === 1) level = 1;
    const title = count === 0 ? `${key}: 0 bài` : `${key}: ${count} lượt nộp (${ac} AC)`;
    cells.push(`<span class="heatmap-cell heatmap-lv-${level}" title="${escapeSvgText(title)}" aria-label="${escapeSvgText(title)}"></span>`);
  }

  container.innerHTML = `
    <div class="heatmap-layout">
      <div class="heatmap-scroll">
        <div class="heatmap-grid" role="img" aria-label="Contribution heatmap ${weeks} tuần gần nhất">${cells.join("")}</div>
        <div class="heatmap-footer">
          <span class="field-hint">${weeks} tuần gần nhất</span>
          <div class="heatmap-scale">
            <span class="field-hint">Less</span>
            <span class="heatmap-cell heatmap-lv-0"></span>
            <span class="heatmap-cell heatmap-lv-1"></span>
            <span class="heatmap-cell heatmap-lv-2"></span>
            <span class="heatmap-cell heatmap-lv-3"></span>
            <span class="heatmap-cell heatmap-lv-4"></span>
            <span class="field-hint">More</span>
          </div>
        </div>
      </div>
      <div class="heatmap-stats">
        <div class="hm-stat"><span class="field-hint">Streak hiện tại</span><strong class="mono">${metrics.currentStreak}d</strong></div>
        <div class="hm-stat"><span class="field-hint">Streak dài nhất</span><strong class="mono">${metrics.bestStreak}d</strong></div>
        <div class="hm-stat"><span class="field-hint">Ngày hoạt động</span><strong class="mono">${metrics.activeDays}</strong></div>
        <div class="hm-stat"><span class="field-hint">Ngày cao nhất</span><strong class="mono">${metrics.busiestDay ? `${metrics.busiestDay} (${metrics.busiestCount})` : "--"}</strong></div>
      </div>
    </div>
  `;
}

/**
 * Render Horizontal Bar Chart phân bố AC theo Tag (click để lọc sang CP Tracker).
 */
function renderTagDistributionChart(container, tagDist, onTagClick) {
  if (!container) return;
  const entries = Object.entries(tagDist || {}).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (entries.length === 0) {
    container.innerHTML = `
      <div class="empty-state empty-state--compact">
        <p class="empty-state-desc">Chưa có thống kê tag (cần ít nhất 1 bài AC có gắn tag).</p>
      </div>`;
    return;
  }

  const maxCount = Math.max(1, entries[0][1]);
  container.innerHTML = `<div class="hbar-list">${entries.map(([tag, count]) => {
    const pct = Math.max(4, Math.round((count / maxCount) * 100));
    return `
      <button type="button" class="hbar-row" data-tag-jump="${escapeSvgText(tag)}" title="Lọc tag ${escapeSvgText(tag)} trong CP Tracker">
        <span class="hbar-label">${escapeSvgText(tag)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${pct}%"></span></span>
        <span class="hbar-val mono tabular-nums">${count}</span>
      </button>
    `;
  }).join("")}</div>`;

  if (typeof onTagClick === "function") {
    container.querySelectorAll("[data-tag-jump]").forEach((btn) => {
      btn.addEventListener("click", () => onTagClick(btn.dataset.tagJump));
    });
  }
}

/**
 * Render Rating Distribution (800–1100, 1200–1500, 1600–1900, 2000+).
 * KHÔNG tự suy đoán rating cho bài thiếu rating.
 */
function renderRatingDistributionChart(container, ratingDist) {
  if (!container) return;
  const keys = ["800-1100", "1200-1500", "1600-1900", "2000+"];
  const values = keys.map((k) => Number((ratingDist && ratingDist[k]) || 0));
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) {
    container.innerHTML = `
      <div class="empty-state empty-state--compact">
        <p class="empty-state-desc">Chưa có thống kê rating (chỉ tính các bài AC có rating thực từ Codeforces).</p>
      </div>`;
    return;
  }

  const maxVal = Math.max(1, ...values);
  const width = 420;
  const height = 165;
  const padL = 32;
  const padR = 26;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const step = plotW / keys.length;
  const barW = Math.min(48, step * 0.6);

  const bars = keys.map((k, idx) => {
    const v = values[idx];
    const x = padL + idx * step + (step - barW) / 2;
    const h = (v / maxVal) * plotH;
    const y = padT + plotH - h;
    return `
      <g>
        <title>Rating ${k}: ${v} bài AC</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="chart-bar-rating" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" class="chart-val-text">${v}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" class="chart-axis-text">${k}</text>
      </g>
    `;
  }).join("");

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Phân bố bài AC theo mức rating">
      <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" class="chart-grid-line" />
      ${bars}
    </svg>
  `;
}

/* Lazy ResizeObserver + rAF chart redraw helper */
window.ChartPerf = (function () {
  let rafId = 0;
  let observer = null;
  const callbacks = new Set();

  function trigger() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      const activeOverview = document.getElementById("view-overview");
      if (activeOverview && activeOverview.hidden) return;
      callbacks.forEach((fn) => {
        try { fn(); } catch (_) {}
      });
    });
  }

  function register(container, fn) {
    if (!container || typeof fn !== "function") return;
    callbacks.add(fn);
    if (typeof ResizeObserver === "function" && !observer) {
      observer = new ResizeObserver(() => trigger());
    }
    if (observer) observer.observe(container);
  }

  return { register, trigger };
})();
