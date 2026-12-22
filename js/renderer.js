/**
 * renderer.js — Unified Safe Markdown + LaTeX Rendering Pipeline.
 *
 * Tính năng:
 * - Dùng Marked.js (nếu nạp được từ CDN) + KaTeX (nếu nạp được từ CDN).
 * - Có bộ fallback thuần JS an toàn khi offline / không có internet (vẫn render heading, list,
 *   bold/italic, inline code, fenced code block, table, blockquote, và hiển thị công thức toán rõ ràng).
 * - Bảo mật: Escape HTML trước khi render, KHÔNG bao giờ thực thi HTML/JS do AI sinh ra.
 * - Hỗ trợ LaTeX inline \\(...\\) hoặc $...$ và block $$...$$ / \\[...\\].
 * - Tự động giải double-escaped backslash trong JSON (vd: \\\\log -> \\log).
 */

(function (global) {
  "use strict";

  function escapeHtmlSafe(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "";
    if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
    return "";
  }

  /**
   * Chuẩn hóa LaTeX bị double-escape khi đi qua JSON.
   */
  function normalizeLatexText(raw) {
    return String(raw ?? "")
      .replace(/\\\\([a-zA-Z]+|\{|\}|\(|\)|\[|\]|_|\^)/g, "\\$1");
  }

  /**
   * Render 1 biểu thức LaTeX bằng KaTeX (nếu có), ngược lại fallback sang thẻ <code>/<pre> rõ ràng.
   */
  function renderLatexExpr(expr, displayMode) {
    const cleanExpr = normalizeLatexText(expr).trim();
    if (!cleanExpr) return "";
    if (global.katex && typeof global.katex.renderToString === "function") {
      try {
        return global.katex.renderToString(cleanExpr, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: "ignore",
          trust: false
        });
      } catch {
        // Fallback nếu biểu thức lỗi cú pháp LaTeX
      }
    }
    const cls = displayMode ? "math-fallback math-fallback--block" : "math-fallback math-fallback--inline";
    return displayMode
      ? `<div class="${cls}"><code>${escapeHtmlSafe(cleanExpr)}</code></div>`
      : `<code class="${cls}">${escapeHtmlSafe(cleanExpr)}</code>`;
  }

  /**
   * Tách tạm các khối toán LaTeX ($$...$$, \[...\], \(...\), $...$) và code blocks ra khỏi Markdown
   * để tránh Markdown parser làm hỏng dấu _ hoặc *.
   */
  function extractMathAndCode(source) {
    const tokens = [];
    const pushToken = (html) => {
      const key = `@@RENDER_TOKEN_${tokens.length}@@`;
      tokens.push(html);
      return key;
    };

    let text = String(source ?? "");

    // 1. Bảo vệ fenced code block trước
    text = text.replace(/```([A-Za-z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const safeLang = escapeHtmlSafe((lang || "").toLowerCase());
      const safeCode = escapeHtmlSafe(code.replace(/\n$/, ""));
      return pushToken(`<pre class="md-code-block"><code class="language-${safeLang}">${safeCode}</code></pre>`);
    });

    // 2. Bảo vệ inline code `...`
    text = text.replace(/`([^`\n]+)`/g, (_, code) => {
      return pushToken(`<code class="md-inline-code">${escapeHtmlSafe(code)}</code>`);
    });

    // 3. Block math $$...$$
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
      return pushToken(renderLatexExpr(expr, true));
    });

    // 4. Block math \[...\]
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => {
      return pushToken(renderLatexExpr(expr, true));
    });

    // 5. Inline math \(...\)
    text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => {
      return pushToken(renderLatexExpr(expr, false));
    });

    // 6. Inline math $...$ (tránh khớp nhầm tiền tệ $100)
    text = text.replace(/(?<!\$)\$(?!\s)([^\$\n]+?)(?<!\s)\$(?!\$)/g, (match, expr) => {
      if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return match;
      return pushToken(renderLatexExpr(expr, false));
    });

    return { text, tokens };
  }

  function restoreTokens(html, tokens) {
    return String(html || "").replace(/@@RENDER_TOKEN_(\d+)@@/g, (_, idx) => {
      const n = Number(idx);
      return Number.isInteger(n) && tokens[n] !== undefined ? tokens[n] : "";
    });
  }

  function renderInlineMarkdownFallback(escapedLine) {
    let out = escapedLine;
    // Links [text](url) — chỉ cho phép http/https/mailto
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawUrl) => {
      const safe = sanitizeUrl(rawUrl);
      if (!safe) return `${label} (${rawUrl})`;
      return `<a href="${escapeHtmlSafe(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    // Bold **text**
    out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    // Italic *text*
    out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");
    return out;
  }

  function renderMarkdownFallback(safeInput) {
    const lines = String(safeInput || "").replace(/\r\n/g, "\n").split("\n");
    const html = [];
    let i = 0;
    let guardSteps = 0;
    const maxSteps = lines.length + 24;

    while (i < lines.length) {
      guardSteps += 1;
      if (guardSteps > maxSteps) break;
      const prevI = i;
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Token đứng riêng 1 dòng (code block hoặc display math)
      if (/^@@RENDER_TOKEN_\d+@@$/.test(trimmed)) {
        html.push(trimmed);
        i += 1;
        continue;
      }

      // Heading
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(4, Math.max(2, headingMatch[1].length + 1));
        html.push(`<h${level} class="md-heading">${renderInlineMarkdownFallback(headingMatch[2])}</h${level}>`);
        i += 1;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith("&gt; ")) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith("&gt; ")) {
          quoteLines.push(renderInlineMarkdownFallback(lines[i].trim().slice(5)));
          i += 1;
        }
        html.push(`<blockquote class="md-quote">${quoteLines.join("<br>")}</blockquote>`);
        continue;
      }

      // Markdown Table
      if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])) {
        const parseCells = (row) =>
          row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        const headers = parseCells(lines[i]);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].trim().includes("|")) {
          bodyRows.push(parseCells(lines[i]));
          i += 1;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${renderInlineMarkdownFallback(h)}</th>`).join("")}</tr></thead>`;
        const tbody = `<tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdownFallback(c)}</td>`).join("")}</tr>`).join("")}</tbody>`;
        html.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
        continue;
      }

      // Unordered List
      if (/^[-*+]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          items.push(`<li>${renderInlineMarkdownFallback(lines[i].trim().replace(/^[-*+]\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ul class="md-list">${items.join("")}</ul>`);
        continue;
      }

      // Ordered List
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(`<li>${renderInlineMarkdownFallback(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ol class="md-list md-list--ordered">${items.join("")}</ol>`);
        continue;
      }

      // Paragraph
      const para = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (
          !t ||
          /^@@RENDER_TOKEN_\d+@@$/.test(t) ||
          /^(#{1,4})\s+/.test(t) ||
          t.startsWith("&gt; ") ||
          /^[-*+]\s+/.test(t) ||
          /^\d+\.\s+/.test(t)
        ) {
          break;
        }
        para.push(renderInlineMarkdownFallback(lines[i]));
        i += 1;
      }
      if (para.length > 0) {
        html.push(`<p class="md-paragraph">${para.join("<br>")}</p>`);
      }
      if (i === prevI) i += 1;
    }

    return html.join("");
  }

  /**
   * Lọc an toàn các thẻ HTML nguy hiểm (dùng sau Marked.js để chặn XSS tuyệt đối).
   */
  function stripUnsafeHtml(html) {
    return String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<(iframe|object|embed|form|input|button|textarea|select|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/(href|src)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '$1="#"');
  }

  /**
   * Render Markdown + LaTeX thành HTML an toàn.
   */
  const _renderCache = new Map();
  const _MAX_CACHE_ENTRIES = 80;

  function renderRichContent(markdownText) {
    let input = String(markdownText ?? "");
    if (!input.trim()) return "";
    if (input.length > 60000) {
      input = input.slice(0, 60000) + "\n\n*(Nội dung quá dài, đã rút gọn để giữ giao diện mượt.)*";
    }
    if (_renderCache.has(input)) {
      return _renderCache.get(input);
    }

    try {
      const { text, tokens } = extractMathAndCode(input);
      // Escape HTML trước khi chuyển qua Marked/fallback để không bao giờ thực thi HTML raw từ AI.
      const safeText = escapeHtmlSafe(text);

      let rendered = "";
      if (global.marked && typeof global.marked.parse === "function") {
        try {
          rendered = global.marked.parse(safeText, { breaks: true, gfm: true });
          rendered = stripUnsafeHtml(rendered);
        } catch {
          rendered = renderMarkdownFallback(safeText);
        }
      } else {
        rendered = renderMarkdownFallback(safeText);
      }

      const finalHtml = restoreTokens(rendered, tokens);
      if (_renderCache.size >= _MAX_CACHE_ENTRIES) {
        const firstKey = _renderCache.keys().next().value;
        _renderCache.delete(firstKey);
      }
      _renderCache.set(input, finalHtml);
      return finalHtml;
    } catch (_) {
      return `<p class="md-paragraph">${escapeHtmlSafe(input).replace(/\n/g, "<br>")}</p>`;
    }
  }

  function renderMathOnly(expr, displayMode) {
    return renderLatexExpr(expr, displayMode);
  }

  const api = {
    escapeHtmlSafe,
    normalizeLatexText,
    renderRichContent,
    renderMathOnly
  };

  global.ContentRenderer = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
