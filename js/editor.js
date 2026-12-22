/**
 * editor.js — Pure Vanilla JS C++17 Syntax Highlighting & IDE Enhancements (Phase 05.1).
 * Không dùng CDN nặng để hoạt động ổn định cả offline và trên GitHub Pages.
 * Hỗ trợ: Syntax highlighting overlay, 4 theme (Midnight Blue, Dracula, GitHub Dark, Monokai),
 * active line highlight, auto-indent, auto-close brackets/quotes, font size, word wrap,
 * Format Code (cơ bản theo cặp ngoặc), Find & Replace.
 */

const CPP_KEYWORDS = new Set([
  "alignas", "alignof", "and", "auto", "break", "case", "catch", "class", "const",
  "constexpr", "continue", "default", "delete", "do", "else", "enum", "explicit",
  "extern", "false", "for", "friend", "goto", "if", "inline", "mutable", "namespace",
  "new", "noexcept", "not", "nullptr", "operator", "or", "override", "private",
  "protected", "public", "return", "sizeof", "static", "static_assert", "struct",
  "switch", "template", "this", "throw", "true", "try", "typedef", "typename",
  "union", "using", "virtual", "while"
]);

const CPP_TYPES = new Set([
  "bool", "char", "double", "float", "int", "long", "short", "signed", "unsigned",
  "void", "size_t", "int8_t", "int16_t", "int32_t", "int64_t", "uint32_t", "uint64_t",
  "string", "vector", "map", "unordered_map", "set", "unordered_set", "multiset",
  "pair", "tuple", "queue", "priority_queue", "stack", "deque", "array", "bitset",
  "ll", "ull", "ld", "pii", "pll", "vi", "vll"
]);

const CPP_BUILTINS = new Set([
  "std", "cin", "cout", "cerr", "clog", "endl", "stdin", "stdout", "stderr",
  "ios", "ios_base", "pair", "make_pair", "tuple", "push_back", "emplace_back",
  "pop_back", "begin", "end", "rbegin", "rend", "size", "empty", "clear",
  "sort", "reverse", "min", "max", "swap", "abs", "gcd", "lcm", "sqrt", "pow",
  "lower_bound", "upper_bound", "binary_search", "iota", "accumulate", "fill",
  "memset", "memcpy", "freopen", "fopen", "scanf", "printf", "getline",
  "sync_with_stdio", "tie", "first", "second", "top", "push", "pop", "front", "back"
]);

function escapeEditorHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Tokenizer C++17 một lượt để tránh lỗi highlight chồng lấn (an toàn với XSS).
 */
function highlightPreprocLine(line) {
  // #include <bits/stdc++.h> or #include "header.h"
  const inc = line.match(/^([ \t]*#\s*include\b)([ \t]*)(<[^>]+>|"[^"]*")(.*)$/);
  if (inc) {
    return `<span class="tok-preproc">${escapeEditorHtml(inc[1])}</span>${escapeEditorHtml(inc[2])}<span class="tok-string">${escapeEditorHtml(inc[3])}</span>${highlightCppCodeInner(inc[4])}`;
  }
  // #define NAME body -> color #define, NAME macro, and full recursive highlight on body!
  const def = line.match(/^([ \t]*#\s*define\b)([ \t]+)([A-Za-z_][A-Za-z0-9_]*)(.*)$/);
  if (def) {
    return `<span class="tok-preproc">${escapeEditorHtml(def[1])}</span>${escapeEditorHtml(def[2])}<span class="tok-macro">${escapeEditorHtml(def[3])}</span>${highlightCppCodeInner(def[4])}`;
  }
  // Other preprocessor directives (#pragma, #ifdef, #endif, etc.)
  const oth = line.match(/^([ \t]*#\s*[A-Za-z_]+)(.*)$/);
  if (oth) {
    return `<span class="tok-preproc">${escapeEditorHtml(oth[1])}</span>${highlightCppCodeInner(oth[2])}`;
  }
  return `<span class="tok-preproc">${escapeEditorHtml(line)}</span>`;
}

function highlightCppCodeInner(code) {
  const src = String(code || "");
  if (!src) return "";
  const tokenRegex = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?(?:[uUlLfF]+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[(){}\[\]]|[+\-*/%=<>!&|^~?:;,.]+)/gm;

  let out = "";
  let lastIdx = 0;
  let match;
  while ((match = tokenRegex.exec(src)) !== null) {
    if (match.index > lastIdx) {
      out += escapeEditorHtml(src.slice(lastIdx, match.index));
    }
    const tok = match[0];
    const escaped = escapeEditorHtml(tok);

    if (tok.startsWith("//") || tok.startsWith("/*")) {
      out += `<span class="tok-comment">${escaped}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out += `<span class="tok-string">${escaped}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="tok-number">${escaped}</span>`;
    } else if (/^[A-Za-z_]/.test(tok)) {
      if (CPP_KEYWORDS.has(tok)) {
        out += `<span class="tok-keyword">${escaped}</span>`;
      } else if (CPP_TYPES.has(tok)) {
        out += `<span class="tok-type">${escaped}</span>`;
      } else if (src[tokenRegex.lastIndex] === "(") {
        out += `<span class="tok-func">${escaped}</span>`;
      } else if (CPP_BUILTINS.has(tok)) {
        out += `<span class="tok-builtin">${escaped}</span>`;
      } else if (/^[A-Z][A-Z0-9_]{1,}$/.test(tok)) {
        out += `<span class="tok-macro">${escaped}</span>`;
      } else {
        out += `<span class="tok-ident">${escaped}</span>`;
      }
    } else if (/^[(){}\[\]]$/.test(tok)) {
      out += `<span class="tok-bracket">${escaped}</span>`;
    } else {
      out += `<span class="tok-op">${escaped}</span>`;
    }
    lastIdx = tokenRegex.lastIndex;
  }
  if (lastIdx < src.length) {
    out += escapeEditorHtml(src.slice(lastIdx));
  }
  return out;
}

function highlightCppCode(code) {
  const src = String(code || "");
  if (!src) return "";
  const lines = src.split("\n");
  const out = lines.map((line) => (/^[ \t]*#/.test(line) ? highlightPreprocLine(line) : highlightCppCodeInner(line))).join("\n");
  return src.endsWith("\n") ? out + " " : out;
}

/**
 * Định dạng thụt lề C++17 cơ bản dựa trên độ sâu ngoặc nhọn { }.
 */
function formatCppCodeBasic(code) {
  const lines = String(code || "").replace(/\r\n/g, "\n").split("\n");
  let indent = 0;
  const formatted = [];
  for (let raw of lines) {
    const line = raw.trim();
    if (!line) {
      formatted.push("");
      continue;
    }
    if (line.startsWith("}") || line.startsWith("public:") || line.startsWith("private:") || line.startsWith("protected:")) {
      indent = Math.max(0, indent - (line.startsWith("}") ? 1 : 0));
    }
    const effectiveIndent = (line.startsWith("public:") || line.startsWith("private:") || line.startsWith("protected:"))
      ? Math.max(0, indent - 1)
      : indent;
    formatted.push("  ".repeat(effectiveIndent) + line);

    // Đếm ngoặc ngoài string/comment đơn giản
    const stripped = line.replace(/\/\/.*$/, "").replace(/"(?:\\.|[^"\\])*"/g, "").replace(/'(?:\\.|[^'\\])*'/g, "");
    const opens = (stripped.match(/\{/g) || []).length;
    const closes = (stripped.match(/\}/g) || []).length;
    if (line.startsWith("}")) {
      indent = Math.max(0, indent + opens - (closes - 1));
    } else {
      indent = Math.max(0, indent + opens - closes);
    }
  }
  return formatted.join("\n");
}

let _lastHighlightedSource = null;

function updateCodeHighlight() {
  const textarea = document.getElementById("code-editor");
  const layer = document.getElementById("code-highlight-layer");
  const activeLine = document.getElementById("editor-active-line");
  if (!textarea || !layer) return;
  if (_lastHighlightedSource !== textarea.value) {
    layer.innerHTML = highlightCppCode(textarea.value);
    _lastHighlightedSource = textarea.value;
  }
  layer.scrollTop = textarea.scrollTop;
  layer.scrollLeft = textarea.scrollLeft;

  if (activeLine) {
    const pos = textarea.selectionStart || 0;
    const lineIdx = textarea.value.slice(0, pos).split("\n").length - 1;
    const style = window.getComputedStyle(textarea);
    const lh = parseFloat(style.lineHeight) || 21;
    const pt = parseFloat(style.paddingTop) || 12;
    activeLine.style.top = `${pt + lineIdx * lh - textarea.scrollTop}px`;
    activeLine.style.height = `${lh}px`;
  }
}

function applyEditorAppearance(prefs) {
  const frame = document.getElementById("editor-frame");
  const textarea = document.getElementById("code-editor");
  const layer = document.getElementById("code-highlight-layer");
  const gutter = document.querySelector(".editor-gutter");
  if (!frame || !textarea || !layer) return;

  const theme = (prefs && prefs.theme) || "midnight-blue";
  const fontSize = Math.max(11, Math.min(22, Number((prefs && prefs.fontSize) || 13)));
  const wordWrap = Boolean(prefs && prefs.wordWrap);

  frame.dataset.editorTheme = theme;
  frame.classList.toggle("editor-frame--wrap", wordWrap);

  const lh = Math.round(fontSize * 1.62);
  textarea.style.fontSize = `${fontSize}px`;
  textarea.style.lineHeight = `${lh}px`;
  layer.style.fontSize = `${fontSize}px`;
  layer.style.lineHeight = `${lh}px`;
  if (gutter) {
    gutter.style.fontSize = `${fontSize}px`;
    gutter.style.lineHeight = `${lh}px`;
  }
  updateCodeHighlight();
}

function handleEditorKeydownEnhancements(e, onChange) {
  const ta = e.target;
  const pairs = { "(": ")", "{": "}", "[": "]", '"': '"', "'": "'" };

  if (e.key === "Tab" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    ta.value = `${ta.value.slice(0, start)}  ${ta.value.slice(end)}`;
    ta.selectionStart = ta.selectionEnd = start + 2;
    if (typeof onChange === "function") onChange();
    return true;
  }

  if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.isComposing) {
    const start = ta.selectionStart;
    const lineStart = ta.value.lastIndexOf("\n", start - 1) + 1;
    const currentLine = ta.value.slice(lineStart, start);
    const baseIndent = (currentLine.match(/^\s*/) || [""])[0];
    const prevChar = ta.value[start - 1] || "";
    const nextChar = ta.value[start] || "";
    e.preventDefault();
    if (prevChar === "{" && nextChar === "}") {
      const insert = `\n${baseIndent}  \n${baseIndent}`;
      ta.value = `${ta.value.slice(0, start)}${insert}${ta.value.slice(ta.selectionEnd)}`;
      ta.selectionStart = ta.selectionEnd = start + baseIndent.length + 3;
    } else {
      const extra = prevChar === "{" ? "  " : "";
      const insert = `\n${baseIndent}${extra}`;
      ta.value = `${ta.value.slice(0, start)}${insert}${ta.value.slice(ta.selectionEnd)}`;
      ta.selectionStart = ta.selectionEnd = start + insert.length;
    }
    if (typeof onChange === "function") onChange();
    return true;
  }

  if (pairs[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const close = pairs[e.key];
    // Chỉ auto-close khi không bôi đen hoặc bọc selection
    if (start !== end) {
      e.preventDefault();
      const sel = ta.value.slice(start, end);
      ta.value = `${ta.value.slice(0, start)}${e.key}${sel}${close}${ta.value.slice(end)}`;
      ta.selectionStart = start + 1;
      ta.selectionEnd = end + 1;
      if (typeof onChange === "function") onChange();
      return true;
    }
    e.preventDefault();
    ta.value = `${ta.value.slice(0, start)}${e.key}${close}${ta.value.slice(end)}`;
    ta.selectionStart = ta.selectionEnd = start + 1;
    if (typeof onChange === "function") onChange();
    return true;
  }

  return false;
}
