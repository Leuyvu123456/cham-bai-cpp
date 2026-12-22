/**
 * score-card.js — Standalone Aura-Inspired Circular AI Score Component.
 *
 * Đặc điểm:
 * - Pure Inline SVG + CSS (stroke-dasharray / stroke-dashoffset) + CSS Variables.
 * - KHÔNG dùng Three.js, WebGL, Canvas, particle hay thư viện animation nặng.
 * - Cập nhật in-place (không re-render toàn bộ AI Review, không ảnh hưởng SSE / KaTeX / Editor).
 * - Hỗ trợ prefers-reduced-motion.
 * - Không bao giờ mặc định 10/10, không tự bịa chỉ số phụ hay tỷ lệ test chưa chạy.
 *
 * States: "pending" | "analyzing" | "partial" | "completed" | "failed"
 */

(function (global) {
  "use strict";

  const RADIUS = 74;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  let _instanceSeq = 0;

  const STATUS_META = {
    pending: { label: "Chưa có kết quả", tone: "idle", short: "Pending" },
    analyzing: { label: "Đang phân tích", tone: "active", short: "Analyzing" },
    partial: { label: "Chưa hoàn chỉnh", tone: "warning", short: "Partial" },
    completed: { label: "Hoàn tất", tone: "success", short: "Completed" },
    failed: { label: "Thất bại", tone: "error", short: "Failed" }
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeScore(raw) {
    if (raw === null || raw === undefined || raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(10, Math.round(n * 10) / 10));
  }

  function computeDashOffset(score) {
    if (score === null) return CIRCUMFERENCE;
    return CIRCUMFERENCE * (1 - score / 10);
  }

  function formatLatency(ms) {
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)} ms`;
  }

  /**
   * Trích xuất tối đa 3 chỉ số Quick Metrics TỪ DỮ LIỆU THẬT của AI.
   * Không tự bịa điểm số nếu section đó không có dữ liệu.
   */
  function extractReliableMetrics(data, sections) {
    const metrics = [];
    const sec = sections || (data && data.sections) || {};

    // 1. Algorithm
    const alg = sec.algorithm || {};
    const algScore = normalizeScore(alg.score);
    const algFit = typeof alg.problem_fit === "string" && alg.problem_fit.trim()
      ? alg.problem_fit.trim()
      : (typeof alg.idea === "string" && alg.idea.trim() ? "Đã phân tích" : "");
    if (algScore !== null || algFit) {
      metrics.push({
        key: "algorithm",
        label: "Algorithm",
        score: algScore,
        text: algScore !== null ? `${algScore}/10` : algFit.slice(0, 34),
        progress: algScore !== null ? Math.round(algScore * 10) : null
      });
    }

    // 2. Efficiency (Complexity)
    const cpx = sec.complexity || {};
    const cpxScore = normalizeScore(cpx.score);
    const timeLabel = typeof cpx.time_latex === "string"
      ? cpx.time_latex.replace(/\$\$|\\\(|\\\)|\\/g, "").trim()
      : "";
    const effText = (timeLabel && timeLabel !== "Chưa xác định") ? timeLabel : "";
    if (cpxScore !== null || effText) {
      metrics.push({
        key: "efficiency",
        label: "Efficiency",
        score: cpxScore,
        text: cpxScore !== null ? `${cpxScore}/10` : effText.slice(0, 28),
        progress: cpxScore !== null ? Math.round(cpxScore * 10) : null
      });
    }

    // 3. Code Quality (Code Review)
    const cr = sec.code_review || {};
    const crScore = normalizeScore(cr.score);
    const crText = (typeof cr.readability === "string" && cr.readability.trim())
      ? cr.readability.trim()
      : (typeof cr.structure === "string" && cr.structure.trim() ? cr.structure.trim() : "");
    if (crScore !== null || crText) {
      metrics.push({
        key: "code_quality",
        label: "Code Quality",
        score: crScore,
        text: crScore !== null ? `${crScore}/10` : crText.slice(0, 34),
        progress: crScore !== null ? Math.round(crScore * 10) : null
      });
    }

    return metrics.slice(0, 3);
  }

  function renderMetricsHtml(metrics) {
    if (!Array.isArray(metrics) || metrics.length === 0) {
      return `
        <div class="aura-metrics-empty">
          Chưa có chỉ số chi tiết từ phản hồi AI.
        </div>
      `;
    }
    return metrics.map((m) => `
      <div class="aura-metric-row" data-metric-key="${escapeHtml(m.key)}">
        <div class="aura-metric-head">
          <span class="aura-metric-label">${escapeHtml(m.label)}</span>
          <span class="aura-metric-val mono">${escapeHtml(m.text)}</span>
        </div>
        ${m.progress !== null ? `
          <div class="aura-metric-track" role="progressbar" aria-valuenow="${m.progress}" aria-valuemin="0" aria-valuemax="100">
            <div class="aura-metric-fill" style="width:${m.progress}%"></div>
          </div>
        ` : `<div class="aura-metric-meta">Dữ liệu định tính · AI_INFERRED</div>`}
      </div>
    `).join("");
  }

  /**
   * Tạo HTML string của Aura Circular AI Score Bento Card (chỉ dùng 1 lần khi mount).
   */
  function buildMarkup(state) {
    _instanceSeq += 1;
    const gradId = `aura-ring-grad-${_instanceSeq}`;
    const glowId = `aura-ring-glow-${_instanceSeq}`;

    const st = STATUS_META[state.status] ? state.status : "pending";
    const meta = STATUS_META[st];
    const score = st === "completed" || st === "partial" ? normalizeScore(state.score) : null;
    const displayScore = score !== null ? (Number.isInteger(score) ? `${score}.0` : `${score}`) : "--";
    const subStatus = state.verdict || meta.label;
    const latencyText = formatLatency(state.latencyMs);
    const modelText = state.modelUsed ? String(state.modelUsed) : "";
    const transportText = state.transport === "server_sse"
      ? "SSE Stream"
      : (state.transport === "cache" ? "Cache" : (state.transport ? "REST Direct" : ""));

    const metrics = Array.isArray(state.metrics)
      ? state.metrics.slice(0, 3)
      : extractReliableMetrics(state.data, state.sections);

    const summaryText = typeof state.summary === "string" ? state.summary.trim() : "";

    return `
      <div class="aura-score-card aura-score-card--${meta.tone}" data-aura-score-card data-status="${st}" data-last-score="${score === null ? "" : score}">
        <div class="aura-score-header">
          <div class="aura-score-eyebrow">
            <span class="aura-eyebrow-dot" aria-hidden="true"></span>
            <span>AI Assessment</span>
          </div>
          <div class="aura-score-header-right">
            <span class="aura-status-pill aura-status-pill--${meta.tone}" data-aura-status>${escapeHtml(meta.short)}</span>
            <span class="aura-meta-time mono" data-aura-latency${latencyText ? "" : " hidden"}>${escapeHtml(latencyText)}</span>
          </div>
        </div>

        <div class="aura-score-bento">
          <div class="aura-ring-wrap">
            <svg class="aura-ring-svg" viewBox="0 0 180 180" role="img" aria-label="AI Score ${escapeHtml(displayScore)} trên 10">
              <defs>
                <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#22D3EE"/>
                  <stop offset="52%" stop-color="#3B82F6"/>
                  <stop offset="100%" stop-color="#6366F1"/>
                </linearGradient>
                <filter id="${glowId}" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="2.5" result="blur"/>
                  <feMerge>
                    <feMergeNode in="blur"/>
                    <feMergeNode in="SourceGraphic"/>
                  </feMerge>
                </filter>
              </defs>
              <circle
                class="aura-ring-track"
                cx="90"
                cy="90"
                r="${RADIUS}"
                fill="none"
                stroke-width="11"
              />
              <circle
                class="aura-ring-progress"
                data-aura-ring
                cx="90"
                cy="90"
                r="${RADIUS}"
                fill="none"
                stroke="url(#${gradId})"
                stroke-width="11"
                stroke-linecap="round"
                stroke-dasharray="${CIRCUMFERENCE.toFixed(2)}"
                stroke-dashoffset="${CIRCUMFERENCE.toFixed(2)}"
                
                transform="rotate(-90 90 90)"
              />
            </svg>

            <div class="aura-ring-center">
              <div class="aura-score-number-row">
                <span class="aura-score-number mono" data-aura-score-val>${escapeHtml(displayScore)}</span>
                <span class="aura-score-denom mono">/10</span>
              </div>
              <span class="aura-score-verdict" data-aura-verdict>${escapeHtml(subStatus)}</span>
            </div>
          </div>

          <div class="aura-metrics-col" data-aura-metrics>
            ${renderMetricsHtml(metrics)}
            ${(modelText || transportText) ? `
              <div class="aura-model-caption mono" data-aura-model-meta>
                ${escapeHtml([modelText, transportText].filter(Boolean).join(" · "))}
              </div>
            ` : `<div class="aura-model-caption mono" data-aura-model-meta hidden></div>`}
          </div>
        </div>

        ${summaryText ? `<div class="aura-score-summary" data-aura-summary>${escapeHtml(summaryText)}</div>` : `<div class="aura-score-summary" data-aura-summary hidden></div>`}
      </div>
    `;
  }

  /**
   * Kích hoạt stroke-dashoffset transition 1 lần bằng requestAnimationFrame.
   * Nếu điểm mới không đổi so với trước đó, không khởi động lại animation.
   */
  function applyRingProgress(cardEl, score, immediate) {
    if (!cardEl) return;
    const ring = cardEl.querySelector("[data-aura-ring]");
    if (!ring) return;

    const targetOffset = computeDashOffset(score).toFixed(2);
    const prevScore = cardEl.getAttribute("data-last-score");
    const nextScoreStr = score === null ? "" : String(score);

    const prefersReduced = typeof global.matchMedia === "function"
      && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (immediate || prefersReduced || (prevScore === nextScoreStr && ring.dataset.animated === "1")) {
      ring.style.transition = "none";
      ring.setAttribute("stroke-dashoffset", targetOffset);
      ring.dataset.animated = "1";
      return;
    }

    ring.style.transition = "";
    const runFrame = () => {
      ring.setAttribute("stroke-dashoffset", targetOffset);
      ring.dataset.animated = "1";
    };
    if (typeof global.requestAnimationFrame === "function") {
      global.requestAnimationFrame(() => global.requestAnimationFrame(runFrame));
    } else {
      runFrame();
    }
  }

  /**
   * Render mới hoặc cập nhật in-place Aura Circular Score Card trong container.
   * Không re-render cả AI Review panel khi chỉ cập nhật điểm.
   */
  function mountOrUpdate(container, state) {
    if (!container) return null;
    const st = STATUS_META[state && state.status] ? state.status : "pending";
    const meta = STATUS_META[st];
    const score = (st === "completed" || st === "partial") ? normalizeScore(state.score) : null;
    const displayScore = score !== null ? (Number.isInteger(score) ? `${score}.0` : `${score}`) : "--";
    const existing = container.querySelector("[data-aura-score-card]");

    if (!existing) {
      container.innerHTML = buildMarkup({ ...state, status: st, score });
      const card = container.querySelector("[data-aura-score-card]");
      if (card) {
        applyRingProgress(card, score, false);
        card.setAttribute("data-last-score", score === null ? "" : String(score));
      }
      return card;
    }

    // In-place update (zero flicker, preserves SVG DOM)
    const prevScoreStr = existing.getAttribute("data-last-score");
    existing.className = `aura-score-card aura-score-card--${meta.tone}`;
    existing.setAttribute("data-status", st);

    const statusEl = existing.querySelector("[data-aura-status]");
    if (statusEl) {
      statusEl.className = `aura-status-pill aura-status-pill--${meta.tone}`;
      statusEl.textContent = meta.short;
    }

    const latEl = existing.querySelector("[data-aura-latency]");
    if (latEl) {
      const latText = formatLatency(state.latencyMs);
      latEl.textContent = latText;
      latEl.hidden = !latText;
    }

    const valEl = existing.querySelector("[data-aura-score-val]");
    if (valEl) valEl.textContent = displayScore;

    const verdictEl = existing.querySelector("[data-aura-verdict]");
    if (verdictEl) verdictEl.textContent = state.verdict || meta.label;

    const svgEl = existing.querySelector(".aura-ring-svg");
    if (svgEl) svgEl.setAttribute("aria-label", `AI Score ${displayScore} trên 10`);

    const metricsEl = existing.querySelector("[data-aura-metrics]");
    if (metricsEl) {
      const metrics = Array.isArray(state.metrics)
        ? state.metrics.slice(0, 3)
        : extractReliableMetrics(state.data, state.sections);
      const captionEl = metricsEl.querySelector("[data-aura-model-meta]");
      const modelText = state.modelUsed ? String(state.modelUsed) : "";
      const transportText = state.transport === "server_sse"
        ? "SSE Stream"
        : (state.transport === "cache" ? "Cache" : (state.transport ? "REST Direct" : ""));
      const captionText = [modelText, transportText].filter(Boolean).join(" · ");

      metricsEl.innerHTML = `${renderMetricsHtml(metrics)}<div class="aura-model-caption mono" data-aura-model-meta${captionText ? "" : " hidden"}>${escapeHtml(captionText)}</div>`;
      if (!captionEl && !captionText) {
        const added = metricsEl.querySelector("[data-aura-model-meta]");
        if (added) added.hidden = true;
      }
    }

    const summaryEl = existing.querySelector("[data-aura-summary]");
    if (summaryEl) {
      const summaryText = typeof state.summary === "string" ? state.summary.trim() : "";
      summaryEl.textContent = summaryText;
      summaryEl.hidden = !summaryText;
    }

    const nextScoreStr = score === null ? "" : String(score);
    applyRingProgress(existing, score, prevScoreStr === nextScoreStr);
    existing.setAttribute("data-last-score", nextScoreStr);
    return existing;
  }

  const api = {
    RADIUS,
    CIRCUMFERENCE,
    normalizeScore,
    computeDashOffset,
    extractReliableMetrics,
    buildMarkup,
    mountOrUpdate
  };

  global.AiScoreCard = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
