(function (global) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});

  function escapeHtml(s) {
    if (HSG.utils && typeof HSG.utils.escapeHtml === "function") {
      return HSG.utils.escapeHtml(s);
    }
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ============================================================
  // 1. RENDER SINGLE LATEX EXPRESSION WITH KATEX (SAFE, NO eval)
  // ============================================================
  function renderLatexToHtml(tex, displayMode) {
    const clean = String(tex ?? "").trim();
    if (!clean) return "";

    const cls = displayMode ? "hsg-math-block" : "hsg-math-inline";

    if (global.katex && typeof global.katex.renderToString === "function") {
      try {
        const rendered = global.katex.renderToString(clean, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false,
          output: "html",
        });
        // Check if KaTeX produced an error node
        const hasErr = rendered.includes("katex-error");
        const errAttr = hasErr ? ` data-math-error="1" title="Công thức LaTeX không hợp lệ"` : "";
        return displayMode
          ? `<div class="${cls}" data-math-rendered="1"${errAttr}>${rendered}</div>`
          : `<span class="${cls}" data-math-rendered="1"${errAttr}>${rendered}</span>`;
      } catch (err) {
        return `<span class="${cls} hsg-math-error" data-math-rendered="1" title="${escapeHtml(err && err.message ? err.message : "Lỗi LaTeX")}">${escapeHtml(clean)}</span>`;
      }
    }

    // Fallback when KaTeX CDN is unavailable (offline)
    return displayMode
      ? `<div class="${cls} hsg-math-fallback" data-math-rendered="0"><code>${escapeHtml(clean)}</code></div>`
      : `<span class="${cls} hsg-math-fallback" data-math-rendered="0"><code>${escapeHtml(clean)}</code></span>`;
  }

  // ============================================================
  // 2. EXTRACT MATH TOKENS FROM RAW TEXT (RESPECTS ESCAPED \$)
  //    Supports: $$...$$, \[...\], \(...\), $...$
  // ============================================================
  function extractMathTokens(text, onMath) {
    const src = String(text ?? "");
    let out = "";
    let i = 0;
    const len = src.length;

    while (i < len) {
      const ch = src[i];

      // Escaped dollar sign \$ -> literal $
      if (ch === "\\" && src[i + 1] === "$") {
        out += "$";
        i += 2;
        continue;
      }

      // Block math: $$ ... $$ (supports multi-line)
      if (ch === "$" && src[i + 1] === "$") {
        const end = findClosing(src, i + 2, "$$");
        if (end !== -1) {
          const tex = src.slice(i + 2, end);
          if (tex.trim().length > 0) {
            out += onMath(tex, true);
            i = end + 2;
            continue;
          }
        }
        out += "$$";
        i += 2;
        continue;
      }

      // Block math: \[ ... \] (supports multi-line)
      if (ch === "\\" && src[i + 1] === "[") {
        const end = findClosing(src, i + 2, "\\]");
        if (end !== -1) {
          const tex = src.slice(i + 2, end);
          if (tex.trim().length > 0) {
            out += onMath(tex, true);
            i = end + 2;
            continue;
          }
        }
        out += "\\[";
        i += 2;
        continue;
      }

      // Inline math: \( ... \)
      if (ch === "\\" && src[i + 1] === "(") {
        const end = findClosing(src, i + 2, "\\)");
        if (end !== -1) {
          const tex = src.slice(i + 2, end);
          if (tex.trim().length > 0) {
            out += onMath(tex, false);
            i = end + 2;
            continue;
          }
        }
        out += "\\(";
        i += 2;
        continue;
      }

      // Inline math: $ ... $ (single line, avoids bare currency like "$50 and $60")
      if (ch === "$") {
        const next = src[i + 1];
        if (next && next !== " " && next !== "\t" && next !== "\n" && next !== "$") {
          const end = findInlineDollarClose(src, i + 1);
          if (end !== -1) {
            const tex = src.slice(i + 1, end);
            if (isLikelyInlineLatex(tex)) {
              out += onMath(tex, false);
              i = end + 1;
              continue;
            }
          }
        }
      }

      out += ch;
      i++;
    }

    return out;
  }

  function findClosing(src, start, closeDelim) {
    let idx = start;
    while (idx < src.length) {
      const pos = src.indexOf(closeDelim, idx);
      if (pos === -1) return -1;
      // Check if delimiter is escaped by odd number of backslashes
      let bs = 0;
      let k = pos - 1;
      while (k >= start && src[k] === "\\") {
        bs++;
        k--;
      }
      if (bs % 2 === 0) return pos;
      idx = pos + closeDelim.length;
    }
    return -1;
  }

  function findInlineDollarClose(src, start) {
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (c === "\n") return -1; // inline $...$ cannot span blank lines/newlines
      if (c === "\\") {
        i++; // skip escaped character
        continue;
      }
      if (c === "$") {
        const prev = src[i - 1];
        if (prev === " " || prev === "\t") return -1;
        return i;
      }
    }
    return -1;
  }

  function isLikelyInlineLatex(tex) {
    if (!tex || !tex.trim()) return false;
    const t = tex.trim();
    // Skip bare currency numbers like "$100" followed by text and another "$200"
    if (/^\d+(?:[.,]\d+)?$/.test(t)) return false;
    return true;
  }

  // ============================================================
  // 3. NORMALIZE RAW COMPLEXITY TEXT (e.g. "O(N^2 * sqrt(max(A_i)))")
  //    ONLY used on dedicated Big-O/complexity fields, NEVER on C++ code.
  // ============================================================
  function replaceBalancedSqrt(str) {
    let input = str;
    let guard = 0;
    while (guard++ < 16) {
      const m = /(?<!\\)\bsqrt\s*\(/i.exec(input);
      if (!m) break;
      const openIdx = m.index + m[0].length - 1;
      let depth = 0;
      let closeIdx = -1;
      for (let i = openIdx; i < input.length; i++) {
        if (input[i] === "(") depth++;
        else if (input[i] === ")") {
          depth--;
          if (depth === 0) { closeIdx = i; break; }
        }
      }
      if (closeIdx === -1) break;
      const inner = replaceBalancedSqrt(input.slice(openIdx + 1, closeIdx));
      input = input.slice(0, m.index) + "\\sqrt{" + inner + "}" + input.slice(closeIdx + 1);
    }
    return input;
  }

  function hasMathDelimiters(text) {
    const s = String(text ?? "");
    return /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+\$/.test(s);
  }

  function normalizeComplexityToLatex(raw) {
    let s = String(raw ?? "").trim();
    if (!s || s === "—" || s === "-") return s;
    if (hasMathDelimiters(s)) return s;

    // Only convert if it clearly looks like a Big-O / Theta / Omega / T(N) / complexity expression
    const looksLikeComplexity = /^(?:[OΘΩT]\s*\(|[ΘΩ]|\\Theta|\\Omega|\\mathcal\{O\}|O\s*\(|S\s*\()/i.test(s)
      || /sqrt\s*\(|log\s*\(|\\sqrt|\\log|\^[0-9a-zA-Z{]|\b[A-Z]_[a-zA-Z0-9]+|max\s*\(|min\s*\(/i.test(s);

    if (!looksLikeComplexity) return s;

    // Convert common Unicode symbols first
    s = s
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/·/g, " \\cdot ")
      .replace(/×/g, " \\times ")
      .replace(/≤/g, " \\leq ")
      .replace(/≥/g, " \\geq ")
      .replace(/≠/g, " \\neq ")
      .replace(/∞/g, " \\infty ")
      .replace(/Θ/g, "\\Theta")
      .replace(/Ω/g, "\\Omega")
      .replace(/√\s*\(([^()]+)\)/g, "\\sqrt{$1}")
      .replace(/√\s*([A-Za-z0-9_]+)/g, "\\sqrt{$1}");

    // Convert balanced sqrt(...) -> \sqrt{...} (supports arbitrarily nested parens!)
    s = replaceBalancedSqrt(s);

    // Convert math keywords when not already backslash-escaped
    s = s
      .replace(/(?<!\\)\blog_?(\d+)\b/g, "\\log_{$1}")
      .replace(/(?<!\\)\blog\b/g, "\\log")
      .replace(/(?<!\\)\bmax\b/g, "\\max")
      .replace(/(?<!\\)\bmin\b/g, "\\min")
      .replace(/(?<!\\)\binfty\b/g, "\\infty")
      .replace(/(?<!\\)\bleq\b/g, "\\leq")
      .replace(/(?<!\\)\bgeq\b/g, "\\geq")
      .replace(/\s*\*\s*/g, " \\cdot ");

    // Collapse double spaces
    s = s.replace(/\s{2,}/g, " ").trim();

    return `$${s}$`;
  }

  // ============================================================
  // 4. SAFE INLINE TEXT -> HTML WITH KATEX (NO MARKDOWN)
  //    Used for JSON string fields (issues, hints, overview, etc.)
  // ============================================================
  function renderMathTextHtml(rawText, options) {
    const text = String(rawText ?? "");
    if (!text) return "";

    const opts = options || {};
    const input = opts.normalizeComplexity ? normalizeComplexityToLatex(text) : text;

    const tokens = [];
    const replaced = extractMathTokens(input, (tex, display) => {
      const id = tokens.length;
      tokens.push({ tex, display });
      return `\u0000HSGMATH${id}\u0000`;
    });

    let safe = escapeHtml(replaced);
    safe = safe.replace(/\u0000HSGMATH(\d+)\u0000/g, (_, idx) => {
      const t = tokens[Number(idx)];
      return t ? renderLatexToHtml(t.tex, t.display) : "";
    });

    return safe;
  }

  // ============================================================
  // 5. FULL MARKDOWN + KATEX PIPELINE (PROTECT -> MARKED -> PURIFY -> KATEX)
  //    Protects code blocks & math from marked underscore/asterisk/backslash mangling!
  // ============================================================
  function renderMarkdownWithMath(container, md) {
    if (!container) return;
    const raw = String(md ?? "");
    if (!raw.trim()) {
      container.innerHTML = "";
      return;
    }

    const codeTokens = [];
    const mathTokens = [];

    // Step 1: Protect fenced code blocks (```...```) and inline code (`...`)
    let protectedMd = raw.replace(/```[\s\S]*?```/g, (match) => {
      const id = codeTokens.length;
      codeTokens.push(match);
      return `HSGCODEBLOCKTOKEN${id}END`;
    });

    protectedMd = protectedMd.replace(/`[^`\n]+`/g, (match) => {
      const id = codeTokens.length;
      codeTokens.push(match);
      return `HSGCODEBLOCKTOKEN${id}END`;
    });

    // Step 2: Protect all math regions ($$...$$, \[...\], \(...\), $...$)
    protectedMd = extractMathTokens(protectedMd, (tex, display) => {
      const id = mathTokens.length;
      mathTokens.push({ tex, display });
      const tag = display ? `\n\nHSGMATHBLOCKTOKEN${id}END\n\n` : `HSGMATHINLINETOKEN${id}END`;
      return tag;
    });

    // Step 3: Restore code blocks so marked renders proper <pre><code> and `code`
    protectedMd = protectedMd.replace(/HSGCODEBLOCKTOKEN(\d+)END/g, (_, idx) => {
      return codeTokens[Number(idx)] ?? "";
    });

    // Step 4: Parse Markdown
    let html = "";
    if (global.marked && typeof global.marked.parse === "function") {
      try {
        html = global.marked.parse(protectedMd, { breaks: true, gfm: true });
      } catch (_) {
        html = `<pre>${escapeHtml(raw)}</pre>`;
      }
    } else {
      html = `<pre style="white-space:pre-wrap">${escapeHtml(protectedMd)}</pre>`;
    }

    // Step 5: Sanitize HTML with DOMPurify (before inserting trusted KaTeX output)
    if (global.DOMPurify && typeof global.DOMPurify.sanitize === "function") {
      html = global.DOMPurify.sanitize(html, {
        ADD_TAGS: ["details", "summary"],
        ADD_ATTR: ["open", "target"],
      });
    }

    // Step 6: Replace math tokens with KaTeX rendered HTML
    html = html.replace(/<p>\s*HSGMATHBLOCKTOKEN(\d+)END\s*<\/p>/g, (_, idx) => {
      const t = mathTokens[Number(idx)];
      return t ? renderLatexToHtml(t.tex, true) : "";
    });
    html = html.replace(/HSGMATHBLOCKTOKEN(\d+)END/g, (_, idx) => {
      const t = mathTokens[Number(idx)];
      return t ? renderLatexToHtml(t.tex, true) : "";
    });
    html = html.replace(/HSGMATHINLINETOKEN(\d+)END/g, (_, idx) => {
      const t = mathTokens[Number(idx)];
      return t ? renderLatexToHtml(t.tex, false) : "";
    });

    container.innerHTML = html;

    // Step 7: Syntax highlight C++ code blocks
    if (global.hljs) {
      container.querySelectorAll("pre code").forEach((el) => {
        try {
          global.hljs.highlightElement(el);
        } catch (_) {}
      });
    }
  }

  // ============================================================
  // 6. INCREMENTAL DOM TYPESETTER (ONLY SCANS TARGET CONTAINER)
  //    Safe against double-rendering, skips code/pre/.katex/inputs
  // ============================================================
  function typesetElement(container) {
    if (!container || !global.katex) return;

    const SKIP_SELECTOR = "pre, code, .katex, .hsg-math-inline, .hsg-math-block, script, style, textarea, input";

    // Prefer our delimiter-aware walker so multi-line $$...$$, \[...\], \(...\), $...$ all work uniformly
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const val = n.nodeValue;
      if (!val || (!val.includes("$") && !val.includes("\\(") && !val.includes("\\["))) continue;
      const p = n.parentElement;
      if (p && p.closest(SKIP_SELECTOR)) continue;
      nodes.push(n);
    }

    for (const node of nodes) {
      const text = node.nodeValue;
      const parts = [];
      let changed = false;

      const replaced = extractMathTokens(text, (tex, display) => {
        changed = true;
        const id = parts.length;
        parts.push({ tex, display });
        return `\u0000M${id}\u0000`;
      });

      if (!changed) continue;

      const frag = document.createDocumentFragment();
      const chunks = replaced.split(/(\u0000M\d+\u0000)/);
      for (const ch of chunks) {
        if (!ch) continue;
        const m = /^\u0000M(\d+)\u0000$/.exec(ch);
        if (m) {
          const item = parts[Number(m[1])];
          const wrapper = document.createElement(item.display ? "div" : "span");
          wrapper.className = item.display ? "hsg-math-block" : "hsg-math-inline";
          wrapper.setAttribute("data-math-rendered", "1");
          try {
            global.katex.render(item.tex.trim(), wrapper, {
              displayMode: Boolean(item.display),
              throwOnError: false,
              strict: false,
              trust: false,
              output: "html",
            });
            if (wrapper.querySelector(".katex-error")) {
              wrapper.setAttribute("data-math-error", "1");
              wrapper.title = "Công thức LaTeX không hợp lệ";
            }
          } catch (err) {
            wrapper.classList.add("hsg-math-error");
            wrapper.title = err && err.message ? err.message : "Lỗi LaTeX";
            wrapper.textContent = item.tex;
          }
          frag.appendChild(wrapper);
        } else {
          frag.appendChild(document.createTextNode(ch));
        }
      }

      if (node.parentNode) {
        node.parentNode.replaceChild(frag, node);
      }
    }
  }

  HSG.math = {
    renderLatexToHtml,
    extractMathTokens,
    hasMathDelimiters,
    normalizeComplexityToLatex,
    renderMathTextHtml,
    renderMarkdownWithMath,
    typesetElement,
  };
})(window);
