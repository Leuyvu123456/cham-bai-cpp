(function (global) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});
  const MAX_LCS_CELLS = 220000; // ~460 x 460 để không bao giờ gây lag UI

  /**
   * Tính LCS Line Diff giữa oldCode và newCode.
   * Trả về mảng { type: 'same' | 'add' | 'del', oldLine, newLine, text }.
   */
  function computeLineDiff(oldCode, newCode) {
    const a = String(oldCode || "").split(/\r?\n/);
    const b = String(newCode || "").split(/\r?\n/);
    const n = a.length;
    const m = b.length;

    // Fallback tuyến tính nếu file quá lớn để tránh tràn bộ nhớ/CPU
    if (n * m > MAX_LCS_CELLS) {
      const out = [];
      const maxLen = Math.max(n, m);
      for (let i = 0; i < maxLen; i++) {
        if (a[i] === b[i]) {
          out.push({ type: "same", oldLine: i + 1, newLine: i + 1, text: a[i] ?? "" });
        } else {
          if (i < n) out.push({ type: "del", oldLine: i + 1, newLine: null, text: a[i] });
          if (i < m) out.push({ type: "add", oldLine: null, newLine: i + 1, text: b[i] });
        }
      }
      return { ops: out, fallback: true, added: out.filter((x) => x.type === "add").length, removed: out.filter((x) => x.type === "del").length };
    }

    // DP LCS (Uint32Array tiết kiệm RAM)
    const cols = m + 1;
    const dp = new Uint32Array((n + 1) * cols);
    for (let i = n - 1; i >= 0; i--) {
      const row = i * cols;
      const nextRow = (i + 1) * cols;
      for (let j = m - 1; j >= 0; j--) {
        if (a[i] === b[j]) {
          dp[row + j] = dp[nextRow + j + 1] + 1;
        } else {
          const down = dp[nextRow + j];
          const right = dp[row + j + 1];
          dp[row + j] = down >= right ? down : right;
        }
      }
    }

    const ops = [];
    let i = 0, j = 0, added = 0, removed = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        ops.push({ type: "same", oldLine: i + 1, newLine: j + 1, text: a[i] });
        i++; j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        ops.push({ type: "del", oldLine: i + 1, newLine: null, text: a[i] });
        removed++; i++;
      } else {
        ops.push({ type: "add", oldLine: null, newLine: j + 1, text: b[j] });
        added++; j++;
      }
    }
    while (i < n) {
      ops.push({ type: "del", oldLine: i + 1, newLine: null, text: a[i] });
      removed++; i++;
    }
    while (j < m) {
      ops.push({ type: "add", oldLine: null, newLine: j + 1, text: b[j] });
      added++; j++;
    }

    return { ops, fallback: false, added, removed };
  }

  /**
   * Render diff an toàn (escape HTML 100%) kèm cột số dòng cũ/mới và thống kê +/-.
   */
  function renderDiffHtml(oldCode, newCode) {
    const esc = HSG.utils.escapeHtml;
    const { ops, fallback, added, removed } = computeLineDiff(oldCode, newCode);

    const header = `<div class="diff-stats-bar">
      <span class="badge pill-ac">+${added} dòng</span>
      <span class="badge pill-err">-${removed} dòng</span>
      ${fallback ? `<span class="badge badge-mono">So sánh nhanh (file lớn)</span>` : `<span class="badge badge-cyan">LCS chính xác</span>`}
    </div>`;

    const body = ops.map((op) => {
      const cls = op.type === "add" ? "diff-line-add" : op.type === "del" ? "diff-line-del" : "diff-line-same";
      const sym = op.type === "add" ? "+" : op.type === "del" ? "-" : " ";
      const oL = op.oldLine != null ? String(op.oldLine).padStart(3, " ") : "   ";
      const nL = op.newLine != null ? String(op.newLine).padStart(3, " ") : "   ";
      return `<div class="diff-line ${cls}"><span class="diff-ln">${oL}</span><span class="diff-ln">${nL}</span><span class="diff-sym">${sym}</span>${esc(op.text)}</div>`;
    }).join("");

    return header + body;
  }

  HSG.diff = { computeLineDiff, renderDiffHtml };
})(window);
