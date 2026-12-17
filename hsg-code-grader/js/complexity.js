(function (global, document) {
  "use strict";

  const HSG = (global.HSG = global.HSG || {});
  const OPS_PER_SEC = 1e8; // Quy ước thực tế C++ trên máy chấm HSG (~10^8 phép toán đơn giản / giây)

  let _overlay = null;

  function formatOps(val) {
    if (!isFinite(val)) return "> 10^30";
    if (val < 1000) return String(Math.round(val));
    if (val < 1e6) return (val / 1e3).toFixed(1) + "K";
    if (val < 1e9) return (val / 1e6).toFixed(1) + "M";
    const exp = Math.floor(Math.log10(val));
    const mant = (val / Math.pow(10, exp)).toFixed(1);
    return `${mant} × 10^${exp}`;
  }

  function statusFor(ops, limitSec) {
    const budget = OPS_PER_SEC * Math.max(0.2, limitSec);
    if (ops <= budget * 0.35) return { label: "AN TOÀN (AC)", cls: "verdict-ac" };
    if (ops <= budget * 1.2) return { label: "SÁT BIÊN", cls: "verdict-ce" };
    return { label: "NGUY CƠ TLE", cls: "verdict-wa" };
  }

  function compute() {
    const nInput = document.getElementById("cxInputN");
    const tlInput = document.getElementById("cxInputTL");
    const memInput = document.getElementById("cxInputMem");
    const tbody = document.getElementById("cxTableBody");
    const memBox = document.getElementById("cxMemResult");
    if (!nInput || !tlInput || !tbody) return;

    const rawN = String(nInput.value || "100000").replace(/[_\s,]/g, "").replace(/\^/g, "**");
    let n = 100000;
    // Hỗ trợ nhập 10^5, 1e5, 200000
    const powMatch = rawN.match(/^(\d+(?:\.\d+)?)\*\*(\d+(?:\.\d+)?)$/);
    if (powMatch) {
      n = Math.pow(Number(powMatch[1]), Number(powMatch[2]));
    } else {
      const parsed = Number(rawN);
      if (isFinite(parsed) && parsed > 0) n = parsed;
    }
    const tl = Math.max(0.2, Math.min(10, Number(tlInput.value) || 1));

    const classes = [
      { name: "O(1)", ops: 1, hint: "Công thức toán, truy cập mảng" },
      { name: "O(log N)", ops: Math.max(1, Math.log2(n)), hint: "Tìm kiếm nhị phân, lũy thừa nhanh" },
      { name: "O(√N)", ops: Math.sqrt(n), hint: "Kiểm tra nguyên tố, phân tích ước" },
      { name: "O(N)", ops: n, hint: "Hai con trỏ, mảng cộng dồn, DP 1D" },
      { name: "O(N log N)", ops: n * Math.max(1, Math.log2(n)), hint: "Sort, Segment Tree, BIT, Dijkstra" },
      { name: "O(N √N)", ops: n * Math.sqrt(n), hint: "Chia căn (Sqrt), thuật toán Mo" },
      { name: "O(N²)", ops: n * n, hint: "2 vòng for lồng nhau, DP 2D" },
      { name: "O(N³)", ops: n * n * n, hint: "Floyd-Warshall, 3 vòng lặp" },
      { name: "O(2^N)", ops: n > 60 ? Infinity : Math.pow(2, n), hint: "Quay lui / Bitmask DP" },
    ];

    tbody.innerHTML = classes
      .map((c) => {
        const st = statusFor(c.ops, tl);
        return `<tr>
          <td><code class="kw-complexity">${HSG.utils.escapeHtml(c.name)}</code></td>
          <td class="mono">${HSG.utils.escapeHtml(formatOps(c.ops))}</td>
          <td><span class="verdict-badge ${st.cls}">${st.label}</span></td>
          <td class="muted-sm">${HSG.utils.escapeHtml(c.hint)}</td>
        </tr>`;
      })
      .join("");

    if (memBox) {
      const memLim = Math.max(16, Number(memInput?.value) || 256);
      const intMb = (n * 4) / (1024 * 1024);
      const llMb = (n * 8) / (1024 * 1024);
      const okInt = intMb <= memLim * 0.8;
      const okLl = llMb <= memLim * 0.8;
      memBox.innerHTML = `
        <span><code>int a[${formatOps(n)}]</code> ≈ <strong>${intMb.toFixed(2)} MB</strong> <span class="badge ${okInt ? "pill-ac" : "pill-err"}">${okInt ? "OK" : "MLE?"}</span></span>
        <span><code>long long a[${formatOps(n)}]</code> ≈ <strong>${llMb.toFixed(2)} MB</strong> <span class="badge ${okLl ? "pill-ac" : "pill-err"}">${okLl ? "OK" : "MLE?"}</span></span>`;
    }
  }

  function open() {
    if (!_overlay) return;
    _overlay.classList.remove("hidden");
    _overlay.setAttribute("aria-hidden", "false");
    compute();
    setTimeout(() => document.getElementById("cxInputN")?.focus(), 20);
  }

  function close() {
    if (!_overlay) return;
    _overlay.classList.add("hidden");
    _overlay.setAttribute("aria-hidden", "true");
  }

  function init() {
    _overlay = document.getElementById("complexityModalOverlay");
    if (!_overlay) return;
    document.getElementById("openComplexityBtn")?.addEventListener("click", open);
    document.getElementById("closeComplexityBtn")?.addEventListener("click", close);
    document.getElementById("complexityModalBackdrop")?.addEventListener("click", close);
    ["cxInputN", "cxInputTL", "cxInputMem"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", compute);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !_overlay.classList.contains("hidden")) close();
    });
  }

  HSG.complexity = { init, open, close, compute, formatOps };
})(window, document);
