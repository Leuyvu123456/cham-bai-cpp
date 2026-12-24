/* ============================================================================
 * js/gentest.js — HSG TIN C++ & CP TRACKER
 * Unified Modal Controller (openModal / closeModal) + Gen Test VIP Pro
 * 9 Output Schemas (OUTPUT_SCHEMAS) · Seeded PRNG (Mulberry32) · Zero deps
 * ============================================================================ */

(function () {
  "use strict";

  const STORAGE_KEY = "hsg_gentest_config_v2";
  const PREVIEW_CHAR_LIMIT = 20000;
  const PREVIEW_LINE_LIMIT = 500;
  const MANAGED_MODALS = ["modal-gentest", "modal-stress-test"];

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg, type) {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type || "info");
    }
  }

  /* ── C. Unified Modal Controller (1 cặp hàm duy nhất) ──────────────────── */
  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove("active", "open", "show");
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    el.style.display = "none";
    el.style.pointerEvents = "none";

    const anyOpen = MANAGED_MODALS.some((mid) => {
      const m = $(mid);
      return m && !m.hidden && m.style.display !== "none";
    });
    if (!anyOpen) {
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
    }
  }

  function closeAllModals() {
    MANAGED_MODALS.forEach((mid) => closeModal(mid));
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    // Chống chồng lớp backdrop giữa Gen Test và Stress Test
    MANAGED_MODALS.forEach((mid) => {
      if (mid !== id) closeModal(mid);
    });
    el.hidden = false;
    el.setAttribute("aria-hidden", "false");
    el.style.display = "";
    el.style.pointerEvents = "";
    el.classList.add("open");
    document.body.classList.add("modal-open");
    document.body.style.overflow = "hidden";
  }

  window.HsgModal = { open: openModal, close: closeModal, closeAll: closeAllModals };

  /* ── Seeded PRNG (Mulberry32) ──────────────────────────────────────────── */
  function hashSeedString(str) {
    const s = String(str ?? "").trim();
    if (!s) return (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
    if (/^-?\d+$/.test(s)) return (Number(s) >>> 0);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seedInput) {
    const seedNum = hashSeedString(seedInput);
    let state = seedNum >>> 0;
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const randInt = (lo, hi) => {
      let a = Math.trunc(Number(lo));
      let b = Math.trunc(Number(hi));
      if (!Number.isFinite(a)) a = 0;
      if (!Number.isFinite(b)) b = a;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      return a + Math.floor(next() * (b - a + 1));
    };
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    };
    const pick = (arr) => arr[Math.floor(next() * arr.length)];
    return { seedNum, next, randInt, shuffle, pick };
  }

  function getSize(mn, mx, diff, rng) {
    let lo = Math.trunc(Number(mn));
    let hi = Math.trunc(Number(mx));
    if (!Number.isFinite(lo)) lo = 1;
    if (!Number.isFinite(hi)) hi = lo;
    if (lo > hi) { const t = lo; lo = hi; hi = t; }
    if (lo === hi) return lo;
    const step = Math.floor((hi - lo) / 3);
    if (diff === "easy") return rng.randInt(lo, lo + step);
    if (diff === "medium") return rng.randInt(lo + step, lo + step * 2);
    return rng.randInt(hi - step, hi);
  }

  function buildSingleValue(lo, hi, diff, mode, rng) {
    const a = Math.min(lo, hi);
    const b = Math.max(lo, hi);
    if (a === b) return { value: a, label: "Cố định" };

    if (mode === "pow2" || (diff === "hard" && mode === "edge")) {
      const cands = [0, 1, -1, a, b, a + 1, b - 1];
      for (let k = 0; k <= 30; k += 1) {
        const p = 2 ** k;
        cands.push(p, -p);
      }
      const valid = [...new Set(cands.filter((x) => x >= a && x <= b))];
      if (valid.length && (mode === "pow2" || rng.next() < 0.85)) {
        const pool = mode === "pow2" ? valid.filter((x) => Math.abs(x) >= 1 && (Math.abs(x) & (Math.abs(x) - 1)) === 0) : valid;
        const pickFrom = pool.length ? pool : valid;
        return { value: rng.pick(pickFrom), label: mode === "pow2" ? "±2^k" : "Biên cực trị" };
      }
    }

    if (mode === "sign_mix") {
      if (a < 0 && b > 0) {
        const v = rng.next() < 0.5 ? rng.randInt(a, -1) : rng.randInt(1, b);
        return { value: v, label: "Đổi dấu âm/dương" };
      }
      return { value: rng.randInt(a, b), label: "Ngẫu nhiên" };
    }

    if (diff === "hard") {
      const edges = [0, 1, -1, a, b, a + 1, b - 1].filter((x) => x >= a && x <= b);
      for (let k = 1; k <= 30; k += 1) {
        const p = 2 ** k;
        if (p >= a && p <= b) edges.push(p);
        if (-p >= a && -p <= b) edges.push(-p);
      }
      if (edges.length && rng.next() < 0.8) {
        return { value: rng.pick([...new Set(edges)]), label: "Hard · Biên / ±2^k" };
      }
    }

    return { value: getSize(a, b, diff, rng), label: diff === "easy" ? "Easy (1/3 đầu)" : diff === "medium" ? "Medium (1/3 giữa)" : "Hard (1/3 cuối)" };
  }

  function buildArrayCore(n, lo, hi, diff, preset, rng) {
    const a = Math.min(lo, hi);
    const b = Math.max(lo, hi);
    const arr = Array.from({ length: n }, () => rng.randInt(a, b));
    let label = "Ngẫu nhiên";
    if (diff === "hard") {
      const choices = ["sorted", "rev", "equal", "swap_adj", "edge_mix"];
      const kind = preset && preset !== "auto" ? preset : rng.pick(choices);
      if (kind === "sorted") {
        arr.sort((x, y) => x - y);
        label = "Tăng dần (sorted)";
      } else if (kind === "rev") {
        arr.sort((x, y) => y - x);
        label = "Giảm dần (rev)";
      } else if (kind === "equal") {
        const v = rng.randInt(a, b);
        arr.fill(v);
        label = `Toàn phần tử ${v}`;
      } else if (kind === "swap_adj") {
        arr.sort((x, y) => x - y);
        for (let i = 1; i < arr.length; i += 2) {
          const t = arr[i]; arr[i] = arr[i - 1]; arr[i - 1] = t;
        }
        label = "Gần sắp xếp (swap_adj)";
      } else {
        for (let i = 0; i < arr.length; i += 1) arr[i] = rng.next() < 0.5 ? a : b;
        label = "Chạm biên cực trị (edge_mix)";
      }
    }
    return { arr, label };
  }

  function buildStringCore(len, charset, diff, preset, rng) {
    const cs = String(charset || "abcdefghijklmnopqrstuvwxyz") || "a";
    let s = "";
    let label = "Ngẫu nhiên";
    if (diff === "hard") {
      const choices = ["mono", "periodic", "palindrome"];
      const kind = preset && preset !== "auto" ? preset : rng.pick(choices);
      if (kind === "mono") {
        const ch = cs[rng.randInt(0, cs.length - 1)];
        s = ch.repeat(len);
        label = `Toàn '${ch}' (mono)`;
      } else if (kind === "periodic") {
        for (let i = 0; i < len; i += 1) s += cs[i % cs.length];
        label = "Lặp tuần hoàn (periodic)";
      } else {
        const half = Math.ceil(len / 2);
        let left = "";
        for (let i = 0; i < half; i += 1) left += cs[rng.randInt(0, cs.length - 1)];
        s = left + left.slice(0, Math.floor(len / 2)).split("").reverse().join("");
        label = "Palindrome";
      }
    } else {
      for (let i = 0; i < len; i += 1) s += cs[rng.randInt(0, cs.length - 1)];
    }
    return { s, label };
  }

  /* ── D. OUTPUT_SCHEMAS (9 chế độ chuẩn hóa, không nhầm format) ─────────── */
  const OUTPUT_SCHEMAS = {
    single: {
      id: "single",
      label: "Single",
      params: ["singleMin", "singleMax", "singleMode"],
      build(rng, cfg) {
        const res = buildSingleValue(Number(cfg.singleMin), Number(cfg.singleMax), cfg.diff, cfg.singleMode, rng);
        return { text: String(res.value), meta: `Single · ${res.label}` };
      }
    },
    tuple: {
      id: "tuple",
      label: "Pair / Tuple",
      params: ["tupleCount", "tupleMin", "tupleMax", "tupleAllowEqual"],
      build(rng, cfg) {
        const k = Number(cfg.tupleCount) === 3 ? 3 : 2;
        const mins = [Number(cfg.tupleMin0), Number(cfg.tupleMin1), Number(cfg.tupleMin2)];
        const maxs = [Number(cfg.tupleMax0), Number(cfg.tupleMax1), Number(cfg.tupleMax2)];
        let vals = [];
        for (let i = 0; i < k; i += 1) {
          vals.push(rng.randInt(mins[i], maxs[i]));
        }
        let label = `${k}-Tuple ngẫu nhiên`;
        if (cfg.diff === "hard") {
          const kind = rng.pick(cfg.tupleAllowEqual ? ["equal", "desc", "edge"] : ["desc", "edge"]);
          if (kind === "equal") {
            const commonLo = Math.max(...mins.slice(0, k).map((x, idx) => Math.min(x, maxs[idx])));
            const commonHi = Math.min(...maxs.slice(0, k).map((x, idx) => Math.max(x, mins[idx])));
            if (commonLo <= commonHi) {
              const v = rng.randInt(commonLo, commonHi);
              vals = Array(k).fill(v);
              label = "Hard · a == b";
            }
          } else if (kind === "desc" && vals[0] < vals[1]) {
            const tmp = vals[0]; vals[0] = vals[1]; vals[1] = tmp;
            label = "Hard · a >= b";
          } else {
            vals = vals.map((_, i) => rng.next() < 0.5 ? Math.min(mins[i], maxs[i]) : Math.max(mins[i], maxs[i]));
            label = "Hard · Chạm biên";
          }
        } else if (!cfg.tupleAllowEqual && k >= 2 && vals[0] === vals[1]) {
          vals[1] = vals[1] < maxs[1] ? vals[1] + 1 : Math.max(mins[1], vals[1] - 1);
        }
        return { text: vals.join(" "), meta: `Tuple(${k}) · ${label}` };
      }
    },
    array: {
      id: "array",
      label: "Array",
      params: ["arrNMin", "arrNMax", "arrValMin", "arrValMax", "arrHardPreset"],
      build(rng, cfg) {
        const n = Math.max(1, getSize(cfg.arrNMin, cfg.arrNMax, cfg.diff, rng));
        const { arr, label } = buildArrayCore(n, Number(cfg.arrValMin), Number(cfg.arrValMax), cfg.diff, cfg.arrHardPreset, rng);
        return { text: `${n}\n${arr.join(" ")}`, meta: `Array · N=${n} · ${label}` };
      }
    },
    string: {
      id: "string",
      label: "String",
      params: ["strLenMin", "strLenMax", "strCharset", "strHardPreset"],
      build(rng, cfg) {
        const n = Math.max(1, getSize(cfg.strLenMin, cfg.strLenMax, cfg.diff, rng));
        const { s, label } = buildStringCore(n, cfg.strCharset, cfg.diff, cfg.strHardPreset, rng);
        return { text: `${n}\n${s}`, meta: `String · Len=${n} · ${label}` };
      }
    },
    matrix: {
      id: "matrix",
      label: "Matrix",
      params: ["matRMin", "matRMax", "matCMin", "matCMax", "matValMin", "matValMax"],
      build(rng, cfg) {
        const r = Math.max(1, getSize(cfg.matRMin, cfg.matRMax, cfg.diff, rng));
        const c = Math.max(1, getSize(cfg.matCMin, cfg.matCMax, cfg.diff, rng));
        const lo = Math.min(Number(cfg.matValMin), Number(cfg.matValMax));
        const hi = Math.max(Number(cfg.matValMin), Number(cfg.matValMax));
        const lines = [`${r} ${c}`];
        for (let i = 0; i < r; i += 1) {
          const row = [];
          for (let j = 0; j < c; j += 1) row.push(rng.randInt(lo, hi));
          lines.push(row.join(" "));
        }
        return { text: lines.join("\n"), meta: `Matrix · ${r}×${c} · [${lo}..${hi}]` };
      }
    },
    grid: {
      id: "grid",
      label: "Grid (#/.)",
      params: ["gridRMin", "gridRMax", "gridCMin", "gridCMax", "gridWallPercent", "gridHardPreset"],
      build(rng, cfg) {
        const r = Math.max(1, getSize(cfg.gridRMin, cfg.gridRMax, cfg.diff, rng));
        const c = Math.max(1, getSize(cfg.gridCMin, cfg.gridCMax, cfg.diff, rng));
        const wp = Math.max(0, Math.min(100, Number(cfg.gridWallPercent) || 0));
        let kind = "normal";
        if (cfg.diff === "hard") {
          kind = cfg.gridHardPreset && cfg.gridHardPreset !== "auto"
            ? cfg.gridHardPreset
            : rng.pick(["all_wall", "no_wall", "block_ends"]);
        }
        const rows = [];
        for (let i = 0; i < r; i += 1) {
          const row = [];
          for (let j = 0; j < c; j += 1) {
            if (kind === "all_wall") row.push("#");
            else if (kind === "no_wall") row.push(".");
            else row.push(rng.randInt(1, 100) <= wp ? "#" : ".");
          }
          rows.push(row);
        }
        if (kind === "block_ends") {
          rows[0][0] = "#";
          rows[r - 1][c - 1] = "#";
        }
        const label = kind === "normal" ? `Tường ${wp}%` : `Hard · ${kind}`;
        return {
          text: [`${r} ${c}`, ...rows.map((x) => x.join(""))].join("\n"),
          meta: `Grid · ${r}×${c} · ${label}`
        };
      }
    },
    tree: {
      id: "tree",
      label: "Tree",
      params: ["treeNMin", "treeNMax", "treeWeighted", "treeWMin", "treeWMax", "treeTopo"],
      build(rng, cfg) {
        const n = Math.max(1, getSize(cfg.treeNMin, cfg.treeNMax, cfg.diff, rng));
        const weighted = Boolean(cfg.treeWeighted);
        const wLo = Math.min(Number(cfg.treeWMin), Number(cfg.treeWMax));
        const wHi = Math.max(Number(cfg.treeWMin), Number(cfg.treeWMax));
        let topo = cfg.treeTopo || "auto";
        if (topo === "auto") {
          topo = cfg.diff === "hard" ? rng.pick(["line", "star", "random"]) : "random";
        }
        const edges = [];
        if (topo === "line") {
          for (let i = 2; i <= n; i += 1) edges.push([i - 1, i]);
        } else if (topo === "star") {
          for (let i = 2; i <= n; i += 1) edges.push([1, i]);
        } else {
          for (let i = 2; i <= n; i += 1) edges.push([rng.randInt(1, i - 1), i]);
        }
        const perm = Array.from({ length: n }, (_, i) => i + 1);
        rng.shuffle(perm);
        rng.shuffle(edges);
        const lines = [String(n)];
        for (const [u, v] of edges) {
          lines.push(weighted ? `${perm[u - 1]} ${perm[v - 1]} ${rng.randInt(wLo, wHi)}` : `${perm[u - 1]} ${perm[v - 1]}`);
        }
        return { text: lines.join("\n"), meta: `Tree · N=${n} · ${topo}${weighted ? ` · w∈[${wLo}..${wHi}]` : ""}` };
      }
    },
    graph: {
      id: "graph",
      label: "Graph",
      params: ["grpNMin", "grpNMax", "grpMMin", "grpMMax", "grpDirected", "grpDag", "grpWeighted", "grpWMin", "grpWMax", "grpAllowMulti"],
      build(rng, cfg) {
        const n = Math.max(2, getSize(cfg.grpNMin, cfg.grpNMax, cfg.diff, rng));
        const isDag = Boolean(cfg.grpDag);
        const directed = isDag || Boolean(cfg.grpDirected);
        const weighted = Boolean(cfg.grpWeighted);
        const allowMulti = Boolean(cfg.grpAllowMulti);
        const wLo = Math.min(Number(cfg.grpWMin), Number(cfg.grpWMax));
        const wHi = Math.max(Number(cfg.grpWMin), Number(cfg.grpWMax));
        const maxSimple = directed ? n * (n - 1) : (n * (n - 1)) / 2;
        let m = Math.max(0, getSize(cfg.grpMMin, cfg.grpMMax, cfg.diff, rng));
        if (!allowMulti && m > maxSimple) m = maxSimple;

        const seen = new Set();
        const edges = [];
        let guard = 0;
        while (edges.length < m && guard < m * 20 + 200) {
          guard += 1;
          let u = rng.randInt(1, n);
          let v = rng.randInt(1, n);
          if (u === v) continue;
          if (isDag && u > v) { const tmp = u; u = v; v = tmp; }
          const key = directed ? `${u}>${v}` : (u < v ? `${u}-${v}` : `${v}-${u}`);
          if (!allowMulti && seen.has(key)) continue;
          seen.add(key);
          edges.push([u, v]);
        }
        const lines = [`${n} ${edges.length}`];
        for (const [u, v] of edges) {
          lines.push(weighted ? `${u} ${v} ${rng.randInt(wLo, wHi)}` : `${u} ${v}`);
        }
        return {
          text: lines.join("\n"),
          meta: `Graph · N=${n}, M=${edges.length} · ${isDag ? "DAG" : directed ? "Có hướng" : "Vô hướng"}${allowMulti ? " · Đa cạnh" : ""}`
        };
      }
    },
    multi: {
      id: "multi",
      label: "Multi-test",
      params: ["mtTMin", "mtTMax", "mtSumLimit", "mtInnerType", "mtNMin", "mtNMax", "mtValMin", "mtValMax"],
      build(rng, cfg) {
        const t = Math.max(1, getSize(cfg.mtTMin, cfg.mtTMax, cfg.diff, rng));
        const sumLimit = Math.max(1, Math.trunc(Number(cfg.mtSumLimit) || 200000));
        const inner = cfg.mtInnerType || "query";
        const lo = Math.min(Number(cfg.mtValMin), Number(cfg.mtValMax));
        const hi = Math.max(Number(cfg.mtValMin), Number(cfg.mtValMax));
        const lines = [String(t)];
        let remaining = sumLimit;

        for (let tc = 0; tc < t; tc += 1) {
          const leftCases = t - tc;
          const cap = Math.max(1, Math.min(Number(cfg.mtNMax), Math.floor(remaining / leftCases)));
          const nMinEff = Math.max(1, Math.min(Number(cfg.mtNMin), cap));
          const n = getSize(nMinEff, cap, cfg.diff, rng);

          if (inner === "single") {
            const sv = buildSingleValue(lo, hi, cfg.diff, cfg.diff === "hard" ? "edge" : "random", rng);
            lines.push(String(sv.value));
          } else if (inner === "numbers_line") {
            const k = Math.max(2, Math.min(6, n));
            const row = Array.from({ length: k }, () => rng.randInt(lo, hi));
            lines.push(row.join(" "));
            remaining -= k;
          } else if (inner === "array") {
            const { arr } = buildArrayCore(n, lo, hi, cfg.diff, "auto", rng);
            lines.push(String(n));
            lines.push(arr.join(" "));
            remaining -= n;
          } else if (inner === "string") {
            const { s } = buildStringCore(n, cfg.strCharset || "abcdefghijklmnopqrstuvwxyz", cfg.diff, "auto", rng);
            lines.push(String(n));
            lines.push(s);
            remaining -= n;
          } else {
            // query: n q + q dòng l r (1 <= l <= r <= n)
            const q = Math.max(1, Math.min(Math.max(1, cap), getSize(nMinEff, cap, cfg.diff, rng)));
            lines.push(`${n} ${q}`);
            for (let i = 0; i < q; i += 1) {
              let l = rng.randInt(1, n);
              let r = rng.randInt(1, n);
              if (l > r) { const tmp = l; l = r; r = tmp; }
              lines.push(`${l} ${r}`);
            }
            remaining -= q;
          }
        }
        return { text: lines.join("\n"), meta: `Multi-test · T=${t} · inner=${inner} · sumLimit=${sumLimit}` };
      }
    }
  };

  const DEFAULT_CFG = {
    mode: "single",
    diff: "hard",
    seed: "",
    singleMin: -100,
    singleMax: 1000,
    singleMode: "edge",
    tupleCount: 2,
    tupleMin0: 1, tupleMax0: 100,
    tupleMin1: 1, tupleMax1: 100,
    tupleMin2: 1, tupleMax2: 100,
    tupleAllowEqual: true,
    arrNMin: 1, arrNMax: 15, arrValMin: -100, arrValMax: 100, arrHardPreset: "auto",
    strLenMin: 5, strLenMax: 30, strCharset: "abcdefghijklmnopqrstuvwxyz", strHardPreset: "auto",
    matRMin: 2, matRMax: 6, matCMin: 2, matCMax: 6, matValMin: 0, matValMax: 9,
    gridRMin: 4, gridRMax: 10, gridCMin: 4, gridCMax: 10, gridWallPercent: 30, gridHardPreset: "auto",
    treeNMin: 5, treeNMax: 15, treeWeighted: true, treeWMin: 1, treeWMax: 100, treeTopo: "auto",
    grpNMin: 4, grpNMax: 10, grpMMin: 4, grpMMax: 15, grpDirected: false, grpDag: false, grpWeighted: false, grpWMin: 1, grpWMax: 100, grpAllowMulti: false,
    mtTMin: 2, mtTMax: 5, mtSumLimit: 200000, mtInnerType: "query", mtNMin: 3, mtNMax: 8, mtValMin: -100, mtValMax: 100
  };

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_CFG };
      return { ...DEFAULT_CFG, ...JSON.parse(raw) };
    } catch (_) {
      return { ...DEFAULT_CFG };
    }
  }

  function saveConfig(cfg) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function getTaskFilename() {
    const code = $("code-editor")?.value || "";
    const m = code.match(/#define\s+TASK\s+"([A-Za-z0-9_.-]+)"/);
    if (m && m[1]) return `${m[1]}.inp`;
    const nameRaw = ($("ps-problem-name")?.value || "").trim().replace(/[^A-Za-z0-9_.-]+/g, "");
    return nameRaw ? `${nameRaw}.inp` : "input.inp";
  }

  function readForm(cfg) {
    const n = (id, fb) => { const el = $(id); const v = el ? Number(el.value) : NaN; return Number.isFinite(v) ? v : fb; };
    const s = (id, fb) => { const el = $(id); return el ? el.value : fb; };
    const b = (id, fb) => { const el = $(id); return el ? Boolean(el.checked) : fb; };
    return {
      ...cfg,
      seed: s("gt-seed", "").trim(),
      singleMin: n("gt-single-min", -100),
      singleMax: n("gt-single-max", 1000),
      singleMode: s("gt-single-mode", "edge"),
      tupleCount: n("gt-tuple-count", 2),
      tupleMin0: n("gt-tuple-min-0", 1), tupleMax0: n("gt-tuple-max-0", 100),
      tupleMin1: n("gt-tuple-min-1", 1), tupleMax1: n("gt-tuple-max-1", 100),
      tupleMin2: n("gt-tuple-min-2", 1), tupleMax2: n("gt-tuple-max-2", 100),
      tupleAllowEqual: b("gt-tuple-allow-equal", true),
      arrNMin: n("gt-arr-n-min", 1), arrNMax: n("gt-arr-n-max", 15),
      arrValMin: n("gt-arr-val-min", -100), arrValMax: n("gt-arr-val-max", 100),
      arrHardPreset: s("gt-arr-hard-preset", "auto"),
      strLenMin: n("gt-str-len-min", 5), strLenMax: n("gt-str-len-max", 30),
      strCharset: s("gt-str-charset", "abcdefghijklmnopqrstuvwxyz"),
      strHardPreset: s("gt-str-hard-preset", "auto"),
      matRMin: n("gt-mat-r-min", 2), matRMax: n("gt-mat-r-max", 6),
      matCMin: n("gt-mat-c-min", 2), matCMax: n("gt-mat-c-max", 6),
      matValMin: n("gt-mat-val-min", 0), matValMax: n("gt-mat-val-max", 9),
      gridRMin: n("gt-grid-r-min", 4), gridRMax: n("gt-grid-r-max", 10),
      gridCMin: n("gt-grid-c-min", 4), gridCMax: n("gt-grid-c-max", 10),
      gridWallPercent: n("gt-grid-wall", 30), gridHardPreset: s("gt-grid-hard-preset", "auto"),
      treeNMin: n("gt-tree-n-min", 5), treeNMax: n("gt-tree-n-max", 15),
      treeWeighted: b("gt-tree-weighted", true),
      treeWMin: n("gt-tree-w-min", 1), treeWMax: n("gt-tree-w-max", 100),
      treeTopo: s("gt-tree-topo", "auto"),
      grpNMin: n("gt-grp-n-min", 4), grpNMax: n("gt-grp-n-max", 10),
      grpMMin: n("gt-grp-m-min", 4), grpMMax: n("gt-grp-m-max", 15),
      grpDirected: b("gt-grp-directed", false), grpDag: b("gt-grp-dag", false),
      grpWeighted: b("gt-grp-weighted", false),
      grpWMin: n("gt-grp-w-min", 1), grpWMax: n("gt-grp-w-max", 100),
      grpAllowMulti: b("gt-grp-multi", false),
      mtTMin: n("gt-mt-t-min", 2), mtTMax: n("gt-mt-t-max", 5),
      mtSumLimit: n("gt-mt-sum-limit", 200000),
      mtInnerType: s("gt-mt-inner", "query"),
      mtNMin: n("gt-mt-n-min", 3), mtNMax: n("gt-mt-n-max", 8),
      mtValMin: n("gt-mt-val-min", -100), mtValMax: n("gt-mt-val-max", 100)
    };
  }

  function applyForm(cfg) {
    const set = (id, v) => { const el = $(id); if (el) el.value = String(v); };
    const chk = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
    set("gt-seed", cfg.seed || "");
    set("gt-single-min", cfg.singleMin); set("gt-single-max", cfg.singleMax); set("gt-single-mode", cfg.singleMode);
    set("gt-tuple-count", cfg.tupleCount);
    set("gt-tuple-min-0", cfg.tupleMin0); set("gt-tuple-max-0", cfg.tupleMax0);
    set("gt-tuple-min-1", cfg.tupleMin1); set("gt-tuple-max-1", cfg.tupleMax1);
    set("gt-tuple-min-2", cfg.tupleMin2); set("gt-tuple-max-2", cfg.tupleMax2);
    chk("gt-tuple-allow-equal", cfg.tupleAllowEqual);
    const t3 = $("gt-tuple-row-2");
    if (t3) t3.hidden = Number(cfg.tupleCount) !== 3;
    set("gt-arr-n-min", cfg.arrNMin); set("gt-arr-n-max", cfg.arrNMax);
    set("gt-arr-val-min", cfg.arrValMin); set("gt-arr-val-max", cfg.arrValMax);
    set("gt-arr-hard-preset", cfg.arrHardPreset);
    set("gt-str-len-min", cfg.strLenMin); set("gt-str-len-max", cfg.strLenMax);
    set("gt-str-charset", cfg.strCharset); set("gt-str-hard-preset", cfg.strHardPreset);
    set("gt-mat-r-min", cfg.matRMin); set("gt-mat-r-max", cfg.matRMax);
    set("gt-mat-c-min", cfg.matCMin); set("gt-mat-c-max", cfg.matCMax);
    set("gt-mat-val-min", cfg.matValMin); set("gt-mat-val-max", cfg.matValMax);
    set("gt-grid-r-min", cfg.gridRMin); set("gt-grid-r-max", cfg.gridRMax);
    set("gt-grid-c-min", cfg.gridCMin); set("gt-grid-c-max", cfg.gridCMax);
    set("gt-grid-wall", cfg.gridWallPercent); set("gt-grid-hard-preset", cfg.gridHardPreset);
    set("gt-tree-n-min", cfg.treeNMin); set("gt-tree-n-max", cfg.treeNMax);
    chk("gt-tree-weighted", cfg.treeWeighted);
    set("gt-tree-w-min", cfg.treeWMin); set("gt-tree-w-max", cfg.treeWMax);
    set("gt-tree-topo", cfg.treeTopo);
    set("gt-grp-n-min", cfg.grpNMin); set("gt-grp-n-max", cfg.grpNMax);
    set("gt-grp-m-min", cfg.grpMMin); set("gt-grp-m-max", cfg.grpMMax);
    chk("gt-grp-directed", cfg.grpDirected); chk("gt-grp-dag", cfg.grpDag); chk("gt-grp-weighted", cfg.grpWeighted);
    set("gt-grp-w-min", cfg.grpWMin); set("gt-grp-w-max", cfg.grpWMax);
    chk("gt-grp-multi", cfg.grpAllowMulti);
    set("gt-mt-t-min", cfg.mtTMin); set("gt-mt-t-max", cfg.mtTMax);
    set("gt-mt-sum-limit", cfg.mtSumLimit); set("gt-mt-inner", cfg.mtInnerType);
    set("gt-mt-n-min", cfg.mtNMin); set("gt-mt-n-max", cfg.mtNMax);
    set("gt-mt-val-min", cfg.mtValMin); set("gt-mt-val-max", cfg.mtValMax);

    document.querySelectorAll("[data-gt-mode]").forEach((btn) => {
      const active = btn.getAttribute("data-gt-mode") === cfg.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll("[data-gt-pane]").forEach((pane) => {
      pane.hidden = pane.getAttribute("data-gt-pane") !== cfg.mode;
    });
    document.querySelectorAll("[data-gt-diff]").forEach((btn) => {
      const active = btn.getAttribute("data-gt-diff") === cfg.diff;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function initAll() {
    const gtModal = $("modal-gentest");
    const stressModal = $("modal-stress-test");
    if (!gtModal) return;

    let cfg = loadConfig();
    let lastGeneratedText = "";
    let lastSeedUsed = "";
    applyForm(cfg);

    function renderPreview(forceNew) {
      cfg = readForm(cfg);
      saveConfig(cfg);
      const schema = OUTPUT_SCHEMAS[cfg.mode] || OUTPUT_SCHEMAS.single;
      const rng = createRng(forceNew ? "" : cfg.seed);
      const { text, meta } = schema.build(rng, cfg);
      lastGeneratedText = text;
      lastSeedUsed = String(rng.seedNum);

      const lineCount = text.length ? text.split("\n").length : 0;
      const previewEl = $("gt-preview");
      const metaEl = $("gt-meta");
      const warnEl = $("gt-preview-warn");

      const truncated = text.length > PREVIEW_CHAR_LIMIT || lineCount > PREVIEW_LINE_LIMIT;
      if (previewEl) {
        if (truncated) {
          previewEl.textContent = text.split("\n").slice(0, PREVIEW_LINE_LIMIT).join("\n");
        } else {
          previewEl.textContent = text;
        }
      }
      if (warnEl) {
        warnEl.hidden = !truncated;
        if (truncated) {
          warnEl.textContent = `Preview chỉ hiển thị ${PREVIEW_LINE_LIMIT} dòng đầu (${text.length.toLocaleString()} ký tự, ${lineCount} dòng). Copy / Tải .INP / Đưa vào stdin vẫn giữ nguyên 100% dữ liệu.`;
        }
      }
      if (metaEl) {
        metaEl.textContent = `${meta}  ·  ${lineCount} dòng  ·  seed=${lastSeedUsed}`;
      }
    }

    /* ── Gắn listener 1 lần duy nhất lúc khởi tạo ───────────────────────── */
    $("btn-open-gentest")?.addEventListener("click", () => {
      openModal("modal-gentest");
      renderPreview(false);
    });
    $("btn-close-gentest")?.addEventListener("click", () => closeModal("modal-gentest"));
    function bindSafeBackdropClose(modalEl, modalId) {
      if (!modalEl) return;
      let downOnBackdrop = false;
      let downX = 0;
      let downY = 0;
      modalEl.addEventListener("pointerdown", (e) => {
        if (e.target === modalEl) {
          downOnBackdrop = true;
          downX = e.clientX;
          downY = e.clientY;
        } else {
          downOnBackdrop = false;
        }
      });
      modalEl.addEventListener("pointerup", (e) => {
        if (downOnBackdrop && e.target === modalEl) {
          const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
          if (dist < 5) closeModal(modalId);
        }
        downOnBackdrop = false;
      });
    }

    bindSafeBackdropClose(gtModal, "modal-gentest");

    // Stress Test modal close/open (1 lần duy nhất, drag-safe backdrop)
    if (stressModal) {
      $("btn-close-stress-modal")?.addEventListener("click", () => closeModal("modal-stress-test"));
      bindSafeBackdropClose(stressModal, "modal-stress-test");
    }

    // Global Escape closes whichever modal is open
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (gtModal && !gtModal.hidden) closeModal("modal-gentest");
      if (stressModal && !stressModal.hidden) closeModal("modal-stress-test");
    });

    // Open Stress Test cleanly from Gen Test header
    $("gt-btn-open-stress")?.addEventListener("click", () => openModal("modal-stress-test"));

    // Load seed from Stress Test into Gen Test
    $("btn-load-seed-to-gentest")?.addEventListener("click", () => {
      const seedHint = (window.__lastStressFailSeed || $("gt-seed")?.value || "").toString().trim();
      if ($("gt-seed")) $("gt-seed").value = seedHint;
      openModal("modal-gentest");
      renderPreview(false);
      toast(seedHint ? `Đã nạp seed ${seedHint} vào Gen Test.` : "Đã mở Gen Test (chưa có seed lỗi từ Stress Test).", "info");
    });

    // Mode tabs
    gtModal.querySelectorAll("[data-gt-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cfg = readForm(cfg);
        cfg.mode = btn.getAttribute("data-gt-mode") || "single";
        saveConfig(cfg);
        applyForm(cfg);
        renderPreview(false);
      });
    });

    // Difficulty pills
    gtModal.querySelectorAll("[data-gt-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cfg = readForm(cfg);
        cfg.diff = btn.getAttribute("data-gt-diff") || "hard";
        saveConfig(cfg);
        applyForm(cfg);
        renderPreview(false);
      });
    });

    // Charset presets
    gtModal.querySelectorAll("[data-gt-charset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const el = $("gt-str-charset");
        if (el) el.value = btn.getAttribute("data-gt-charset") || "";
        renderPreview(false);
      });
    });

    // Live regenerate on input/change inside modal panes
    gtModal.querySelector(".gentest-panes")?.addEventListener("change", () => {
      cfg = readForm(cfg);
      const t3 = $("gt-tuple-row-2");
      if (t3) t3.hidden = Number(cfg.tupleCount) !== 3;
      renderPreview(false);
    });
    $("gt-seed")?.addEventListener("input", () => renderPreview(false));

    $("gt-btn-random-seed")?.addEventListener("click", () => {
      if ($("gt-seed")) $("gt-seed").value = "";
      renderPreview(true);
    });

    $("gt-btn-use-stdin")?.addEventListener("click", () => {
      if (!lastGeneratedText) renderPreview(false);
      const stdinEl = $("stdin-input");
      if (stdinEl) {
        stdinEl.value = lastGeneratedText;
        stdinEl.dispatchEvent(new Event("input", { bubbles: true }));
        closeModal("modal-gentest");
        stdinEl.focus();
        toast("Đã đổ toàn bộ test vào Input (stdin)!", "success");
      }
    });

    $("gt-btn-copy")?.addEventListener("click", async () => {
      if (!lastGeneratedText) renderPreview(false);
      try {
        await navigator.clipboard.writeText(lastGeneratedText);
        toast("Đã copy toàn bộ test vào clipboard!", "success");
      } catch (_) {
        toast("Không thể copy tự động.", "warning");
      }
    });

    $("gt-btn-download")?.addEventListener("click", () => {
      if (!lastGeneratedText) renderPreview(false);
      const filename = getTaskFilename();
      const blob = new Blob([lastGeneratedText + "\n"], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Đã tải xuống ${filename}`, "success");
    });

    window.HsgGenTest = {
      OUTPUT_SCHEMAS,
      open: () => { openModal("modal-gentest"); renderPreview(false); },
      close: () => closeModal("modal-gentest"),
      getLastText: () => lastGeneratedText,
      getLastSeed: () => lastSeedUsed,
      getConfig: () => readForm(cfg),
      setMode: (mode) => {
        if (!OUTPUT_SCHEMAS[mode]) return;
        cfg = readForm(cfg);
        cfg.mode = mode;
        saveConfig(cfg);
        applyForm(cfg);
        renderPreview(false);
      },
      generateWithSeed: (modeOverride, seedVal) => {
        const cur = readForm(cfg);
        const mode = (modeOverride && OUTPUT_SCHEMAS[modeOverride]) ? modeOverride : (cur.mode || "single");
        const rng = createRng(seedVal);
        const out = OUTPUT_SCHEMAS[mode].build(rng, cur);
        return { text: out.text, meta: out.meta, seedUsed: rng.seedNum, mode };
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();
