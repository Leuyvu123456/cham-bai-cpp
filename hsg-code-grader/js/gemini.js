(function (global) {
  "use strict";

  const HSG = global.HSG;
  const K = HSG.STORAGE_KEYS;

  // ============================================================
  // 1. MODEL PICKER
  // ============================================================
  function populateModelSelect() {
    const dom = HSG.getDom();
    const sel = dom.geminiModelSelect;
    if (!sel) return;

    const groups = {};
    HSG.GEMINI_MODELS.forEach((m) => {
      if (!groups[m.group]) groups[m.group] = [];
      groups[m.group].push(m);
    });

    const labels = {
      gemini: "Gemini (Chất lượng code & suy luận cao)",
      gemma: "Gemma 4 (Open-weight, quota cao)",
    };

    sel.innerHTML = "";
    Object.entries(groups).forEach(([g, list]) => {
      const og = document.createElement("optgroup");
      og.label = labels[g] || g;
      list.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = m.label;
        opt.title = m.note || "";
        og.appendChild(opt);
      });
      sel.appendChild(og);
    });

    const saved = HSG.storage.readPref(K.model, HSG.CONSTANTS.DEFAULT_MODEL_ID);
    const exists = Array.from(sel.options).some((o) => o.value === saved);
    sel.value = exists ? saved : HSG.CONSTANTS.DEFAULT_MODEL_ID;
    updateModelNote();
  }

  function updateModelNote() {
    const dom = HSG.getDom();
    if (!dom.modelNote) return;
    const id = dom.geminiModelSelect?.value || HSG.CONSTANTS.DEFAULT_MODEL_ID;
    const m = HSG.GEMINI_MODELS.find((x) => x.id === id);
    if (m) {
      dom.modelNote.textContent = m.label;
      dom.modelNote.title = m.note || "";
      dom.modelNote.classList.remove("hidden");
    } else {
      dom.modelNote.classList.add("hidden");
    }
  }

  function updateThinkingModeDescription() {
    const dom = HSG.getDom();
    if (!dom.thinkingModeDesc) return;
    const modelId = dom.geminiModelSelect?.value || HSG.CONSTANTS.DEFAULT_MODEL_ID;
    const modelInfo = HSG.GEMINI_MODELS.find((m) => m.id === modelId);

    if (dom.deepThinkCheckbox?.checked) {
      dom.thinkingModeDesc.textContent = modelInfo?.supportsThinkingLevel
        ? "Chấm kỹ: thinking_level = HIGH (phân tích sâu, JSON chuẩn 8 phần)."
        : "Chấm kỹ: thinkingBudget = 2048 (phân tích sâu, JSON chuẩn 8 phần).";
    } else {
      dom.thinkingModeDesc.textContent = modelInfo?.supportsThinkingLevel
        ? "Mặc định: thinking_level = MEDIUM (cân bằng tốc độ và độ chi tiết)."
        : "Mặc định: thinkingBudget = 512.";
    }
  }

  // ============================================================
  // 2. API ACCORDION
  // ============================================================
  function setApiAccordionOpen(open) {
    const dom = HSG.getDom();
    if (!dom.apiAccordion) return;
    dom.apiAccordion.classList.toggle("open", !!open);
    dom.apiAccordion.setAttribute("aria-hidden", String(!open));
    dom.toggleApiPanelBtn?.setAttribute("aria-expanded", String(!!open));
  }

  function isApiAccordionOpen() {
    return !!HSG.getDom().apiAccordion?.classList.contains("open");
  }

  // ============================================================
  // 3. REFRESH MODELS
  // ============================================================
  const scheduleModelRefresh = HSG.utils.debounce(() => {
    const key = HSG.getDom().geminiApiKeyInput?.value.trim();
    if (key) refreshModelList(true);
  }, 900);

  async function refreshModelList(silent) {
    const dom = HSG.getDom();
    const key = dom.geminiApiKeyInput?.value.trim();
    if (!key) {
      if (!silent) HSG.utils.showToast("Chưa có API Key.");
      return;
    }
    dom.refreshModelsBtn?.classList.add("is-loading");
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=100`
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const list = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""))
        .filter(Boolean);

      const known = new Set(HSG.GEMINI_MODELS.map((m) => m.id));
      const extra = list.filter((id) => !known.has(id) && /^(gemini|gemma)/i.test(id));
      if (extra.length) {
        extra.forEach((id) => {
          HSG.GEMINI_MODELS.push({
            id,
            group: /^gemma/i.test(id) ? "gemma" : "gemini",
            label: id,
            note: "Tự phát hiện từ API",
            supportsThinkingLevel: /^gemini-(3\.[5-9]|4\.)/.test(id) || /^gemma-4/.test(id),
          });
        });
        populateModelSelect();
      }
      if (!silent) HSG.utils.showToast(`Đã làm mới: ${list.length} model khả dụng.`);
    } catch (err) {
      if (!silent) HSG.utils.showToast("Không làm mới được: " + (err.message || "lỗi mạng"));
    } finally {
      dom.refreshModelsBtn?.classList.remove("is-loading");
    }
  }

  // ============================================================
  // 4. BUILD SYSTEM + USER PROMPT (JSON SCHEMA 8 PHẦN CHUẨN HSG)
  // ============================================================
  function buildExecutionEvidenceBlock(currentCode) {
    const run = HSG.state.lastRunResult;
    if (!run || run.codeSnapshot !== currentCode) {
      return [
        "=== BẰNG CHỨNG BIÊN DỊCH & CHẠY THỬ ===",
        "Chưa có kết quả chạy compiler cho phiên bản code hiện tại.",
        "BẮT BUỘC đặt summary.evaluation_type = \"STATIC_ANALYSIS\".",
        "KHÔNG ĐƯỢC bịa ra kết quả chạy thử hoặc khẳng định code chắc chắn AC.",
      ].join("\n");
    }
    const trim = (s, n) => {
      const t = String(s || "");
      return t.length > n ? t.slice(0, n) + "...(đã cắt)" : t;
    };
    return [
      "=== BẰNG CHỨNG BIÊN DỊCH & CHẠY THỬ THỰC TẾ ===",
      `Trình biên dịch: ${run.engine}`,
      `Trạng thái: ${run.status} | Verdict: ${run.verdict} | Thời gian: ${run.timeMs} ms`,
      `STDIN:\n${trim(run.stdin || "(trống)", 800)}`,
      `EXPECTED:\n${trim(run.expectedOut || "(không cung cấp)", 800)}`,
      `STDOUT thực tế:\n${trim(run.stdout || "(trống)", 800)}`,
      `STDERR / Lỗi biên dịch:\n${trim(run.stderr || "(không có)", 1000)}`,
      "Đặt summary.evaluation_type = \"ACTUAL_TEST\" và kết hợp cả kết quả chạy thực tế lẫn phân tích tĩnh.",
    ].join("\n");
  }

  function buildPrompt(problemText, code, opts) {
    const genTest = !!opts.genTest;
    const hints = !!opts.progressiveHints;
    const cppStd = HSG.getDom().cppStandardSelect?.value || "C++17";
    const evidenceBlock = buildExecutionEvidenceBlock(code);

    const schemaExample = {
      summary: {
        score: 7.5,
        total: 10,
        verdict: "NEEDS_OPTIMIZATION",
        algorithm: "Duyệt hai vòng lặp lồng nhau kiểm tra cặp phần tử",
        topic: "Two Pointers / Sắp xếp",
        confidence: "MEDIUM",
        evaluation_type: "STATIC_ANALYSIS",
        score_basis: "Điểm ước lượng dựa trên phân tích tĩnh: logic đúng với N nhỏ nhưng dễ TLE ở subtask lớn.",
        tle_risk: "HIGH",
        mle_risk: "LOW",
        estimated_speed: "~10^10 phép tính khi N=10^5 (> 1s)",
      },
      correctness: {
        status: "PARTIALLY_CORRECT",
        idea: "Mô tả ngắn gọn ý tưởng thuật toán học sinh đang dùng.",
        how_it_works: "Các bước xử lý chính trong code.",
        explanation: "Đánh giá và lập luận tính đúng đắn, chỉ rõ khi nào đúng và khi nào sai.",
        strengths: ["Điểm mạnh 1", "Điểm mạnh 2"],
        weaknesses: ["Điểm yếu 1"],
        failure_cases: ["Trường hợp dễ sai 1"],
      },
      complexity: {
        time_current: "$O(N^2)$",
        time_expected: "$O(N \\log N)$",
        space: "$O(N)$",
        variables_meaning: "$N$ là số phần tử mảng đầu vào, $A_i$ là giá trị phần tử thứ $i$.",
        best_case: "$O(N^2)$",
        worst_case: "$O(N^2)$",
        constraint_check: "Với $N = 10^5$, $N^2 = 10^{10}$ vượt xa ngưỡng $\\approx 10^8$ phép tính/giây.",
        analysis: "Giải thích chi tiết nguồn gốc từng hạng tử trong độ phức tạp.",
      },
      issues: [
        {
          type: "TLE",
          severity: "HIGH",
          line: null,
          title: "Vòng lặp lồng nhau gây quá thời gian",
          description: "Hai vòng for duyệt từ 1 đến N làm độ phức tạp đạt O(N^2).",
          example_case: "N = 10^5, mảng tăng dần",
          suggestion: "Sắp xếp mảng hoặc dùng Hash/Map để giảm còn O(N log N).",
          fix_snippet: "sort(a.begin(), a.end());",
        },
      ],
      wrong_tests: [
        {
          name: "Test biên hoặc tràn số",
          input: "2\n1000000000 1000000000",
          student_output: "Cần giải thích nếu chỉ phân tích tĩnh",
          expected: "2000000000",
          explanation: "Lý do cụ thể khiến code sai hoặc TLE ở test này.",
        },
      ],
      subtasks: [
        {
          name: "Subtask 1",
          limit: "N <= 10^3",
          status: "LIKELY_PASS",
          reason: "Với N=10^3 thì N^2 = 10^6 chạy tốt dưới 1s, chưa xác minh toàn bộ corner case.",
        },
      ],
      optimization: [
        {
          title: "Sắp xếp + Two Pointers",
          idea: "Ý tưởng tối ưu dễ hiểu phù hợp HSG THCS/THPT.",
          algorithm: "Sort + Hai con trỏ",
          complexity: "O(N log N)",
          pros: ["Dễ cài đặt", "Không tốn nhiều bộ nhớ"],
          cons: ["Làm thay đổi thứ tự ban đầu nếu cần giữ index"],
          when_to_use: "Khi bài toán chỉ quan tâm giá trị cặp phần tử.",
        },
      ],
      improved_code: "#include <bits/stdc++.h>\nusing namespace std;\n// Code C++ hoàn chỉnh 10/10...",
      changes_summary: [
        "Thay vòng lặp lồng nhau bằng sắp xếp + hai con trỏ.",
        "Chuyển kiểu sum từ int sang long long để tránh tràn số.",
      ],
      gen_test: genTest
        ? {
            gen_cpp: "// Code C++ sinh test ngẫu nhiên và biên bằng mt19937_64",
            trau_cpp: "// Code C++ thuật toán trâu đúng 100% với N nhỏ",
            sample_tests: [
              { name: "Test 1 - cơ bản", in: "5\n1 2 3 4 5", out: "15" },
            ],
          }
        : {
            gen_cpp: "",
            trau_cpp: "",
            sample_tests: [
              { name: "Test 1 - cơ bản", in: "5\n1 2 3 4 5", out: "15" },
            ],
          },
      problem_ambiguity: "",
      learning_roadmap: {
        mastered: ["Kiến thức học sinh đã vận dụng tốt"],
        missing_concepts: ["Kiến thức còn thiếu"],
        topics_to_review: ["Chủ đề nên ôn tập"],
        next_problems: ["Gợi ý 1-2 dạng bài tiếp theo nên luyện"],
        goal: "Mục tiêu cụ thể cho lần nộp tiếp theo.",
      },
      progressive_hints: hints
        ? ["Gợi ý 1 (nhẹ)...", "Gợi ý 2 (trung bình)...", "Gợi ý 3 (rõ hướng)..."]
        : [],
    };

    return [
      "Bạn là GIÁM KHẢO CHẤM THI HỌC SINH GIỎI TIN HỌC (VOI / HSG THCS & THPT).",
      "Nhiệm vụ: Chấm bài C++ một cách CHI TIẾT, TRUNG THỰC, CÓ CĂN CỨ KỸ THUẬT. KHÔNG nhận xét chung chung.",
      "",
      "=== NGUYÊN TẮC BẮT BUỘC ===",
      "1. CHỈ trả về DUY NHẤT một JSON object hợp lệ (UTF-8, không thêm lời dẫn bên ngoài JSON).",
      "2. Toàn bộ nội dung văn bản bằng tiếng Việt chuẩn Unicode, giọng khách quan, không dùng 'tôi'.",
      "3. KHÔNG bịa ra kết quả chạy thử. Nếu chưa có bằng chứng compiler, đặt evaluation_type = \"STATIC_ANALYSIS\" và ghi rõ trong score_basis.",
      "4. KHÔNG bịa số dòng (line). Nếu không chắc chắn dòng chính xác, đặt line: null.",
      "5. Trong issues[].type chỉ dùng: COMPILE_ERROR, RUNTIME_ERROR, WRONG_ANSWER, TLE, MLE, OVERFLOW, OUT_OF_BOUNDS, LOGIC_ERROR, EDGE_CASE.",
      "6. Trong issues[].severity chỉ dùng: CRITICAL, HIGH, MEDIUM, LOW.",
      "7. Trong summary.verdict chỉ dùng: AC, WA, TLE, MLE, RE, CE, PARTIAL, NEEDS_OPTIMIZATION, UNKNOWN.",
      "8. Trong subtasks[].status chỉ dùng: PASS_VERIFIED, LIKELY_PASS, FAIL, UNKNOWN.",
      "9. Code improved_code phải hoàn chỉnh, biên dịch được theo chuẩn " + cppStd + ", giữ đúng định dạng Input/Output đề bài.",
      "10. Ưu tiên giải pháp phù hợp trình độ HSG THCS/THPT, không lạm dụng thuật toán quá nâng cao nếu cách đơn giản vẫn AC.",
      genTest
        ? "11. BẮT BUỘC viết đầy đủ gen_test.gen_cpp (dùng mt19937_64), gen_test.trau_cpp và 2-3 sample_tests."
        : "11. Người dùng đang tắt Sinh Test: để trống gen_test.gen_cpp và gen_test.trau_cpp, chỉ xuất 2-3 gen_test.sample_tests.",
      hints
        ? "12. BẮT BUỘC cung cấp 3-5 progressive_hints tăng dần độ chi tiết."
        : "12. Để progressive_hints là mảng rỗng [].",
      "13. Nếu đề bài thiếu ràng buộc hoặc có chỗ mơ hồ, ghi rõ vào problem_ambiguity thay vì tự suy diễn.",
      "14. ĐỊNH DẠNG TOÁN HỌC (BẮT BUỘC): Mọi biểu thức toán học, độ phức tạp Big-O/Theta/Omega, bất đẳng thức, căn thức, phân số, tổng/tích, công thức truy hồi PHẢI viết bằng LaTeX chuẩn (trong chuỗi JSON phải escape dấu \\ thành \\\\). Dùng $...$ cho công thức ngắn nằm trong câu (ví dụ: $O(N^2 \\sqrt{\\max(A_i)})$, $O(N \\log N + K\\sqrt{N})$, $\\sum_{i=1}^{N} A_i$), dùng $$...$$ cho công thức dài đứng riêng một dòng. KHÔNG viết công thức phức tạp bằng văn bản thô như O(N^2 * sqrt(max(A_i))), KHÔNG đặt công thức toán học trong code block ```.",
      "",
      "=== ĐỀ BÀI ===",
      problemText || "(Không có đề bài đính kèm — chỉ phân tích dựa trên mã nguồn C++.)",
      "",
      `=== CODE THÍ SINH (${cppStd}) ===`,
      code || "(Code trống)",
      "",
      evidenceBlock,
      "",
      "=== JSON SCHEMA MẪU (hãy tuân thủ đúng cấu trúc key) ===",
      JSON.stringify(schemaExample, null, 2),
    ].join("\n");
  }

  // ============================================================
  // 5. RATE LIMIT COUNTDOWN
  // ============================================================
  function startRateLimitCountdown() {
    const dom = HSG.getDom();
    if (!dom.rateLimitBanner) return;
    dom.rateLimitBanner.classList.remove("hidden");
    clearInterval(HSG.state.rateLimitTimerId);

    const tick = () => {
      const left = Math.max(0, Math.ceil((HSG.state.rateLimitUntil - Date.now()) / 1000));
      if (dom.rateLimitCountdownText) {
        dom.rateLimitCountdownText.textContent =
          left > 0 ? `Bị giới hạn tốc độ. Thử lại sau ${left}s...` : "Bạn có thể thử lại ngay.";
      }
      if (left <= 0) {
        clearInterval(HSG.state.rateLimitTimerId);
        HSG.state.rateLimitTimerId = null;
      }
    };
    tick();
    HSG.state.rateLimitTimerId = setInterval(tick, 1000);
  }

  // ============================================================
  // 6. SSE STREAM (không log API key ra console)
  // ============================================================
  async function callGeminiStream(modelId, key, bodyObj, onChunk, signal) {
    const url = `${HSG.CONSTANTS.GEMINI_API_BASE}/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;

    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyObj),
      signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      let errJson = null;
      try { errJson = JSON.parse(errText); } catch (_) {}
      const err = new Error(errJson?.error?.message || `HTTP ${resp.status} ${resp.statusText || ""}`);
      err.status = resp.status;
      err.code = errJson?.error?.status || "";
      throw err;
    }

    const reader = resp.body.getReader();
    const dec = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += dec.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || "";
      for (const part of parts) {
        const lines = part.split(/\r?\n/);
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          let obj;
          try { obj = JSON.parse(payload); } catch (_) { continue; }
          const cand = obj.candidates?.[0];
          const partsArr = cand?.content?.parts || [];
          let piece = "";
          for (const p of partsArr) if (typeof p.text === "string") piece += p.text;
          if (piece) {
            fullText += piece;
            onChunk?.(piece, fullText);
          }
        }
      }
    }
    return fullText;
  }

  // ============================================================
  // 7. HANDLE GRADE SUBMIT
  // ============================================================
  async function handleGradeSubmit() {
    if (HSG.state.isGrading) return HSG.utils.showToast("Đang chấm bài, vui lòng đợi...");

    const dom = HSG.getDom();
    const key = dom.geminiApiKeyInput?.value.trim();
    if (!key) {
      HSG.renderer.showError(
        "Chưa có Gemini API Key",
        "Vui lòng nhập và lưu Gemini API Key trong thanh Cài đặt API.",
        "Lấy key miễn phí tại https://aistudio.google.com/apikey"
      );
      setApiAccordionOpen(true);
      setTimeout(() => dom.geminiApiKeyInput?.focus(), 100);
      return;
    }

    const code = HSG.editor.getCppCode();
    if (!code.trim()) return HSG.utils.showToast("Mã nguồn C++ đang trống.");

    const problemText = dom.problemTextarea?.value || "";
    const opts = {
      progressiveHints: !!dom.progressiveHintsCheckbox?.checked,
      genTest: !!dom.genTestCheckbox?.checked,
      deepThink: !!dom.deepThinkCheckbox?.checked,
    };

    const modelId = dom.geminiModelSelect?.value || HSG.CONSTANTS.DEFAULT_MODEL_ID;
    const modelInfo = HSG.GEMINI_MODELS.find((m) => m.id === modelId);

    const promptText = buildPrompt(problemText, code, opts);
    const parts = [{ text: promptText }];
    if (HSG.state.attachedFile && HSG.state.attachedFile.base64) {
      parts.unshift({
        inline_data: {
          mime_type: HSG.state.attachedFile.mimeType,
          data: HSG.state.attachedFile.base64,
        },
      });
    }

    const bodyObj = {
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        topP: 0.9,
        maxOutputTokens: opts.deepThink ? 24576 : 16384,
        responseMimeType: "application/json",
      },
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
      ],
    };

    if (modelInfo?.supportsThinkingLevel) {
      bodyObj.generationConfig.thinkingConfig = {
        thinkingLevel: opts.deepThink ? "HIGH" : "MEDIUM",
      };
    } else {
      bodyObj.generationConfig.thinkingConfig = {
        thinkingBudget: opts.deepThink ? 2048 : 512,
      };
    }

    HSG.state.isGrading = true;
    HSG.state.abortController = new AbortController();
    const timeoutId = setTimeout(() => {
      try { HSG.state.abortController?.abort(); } catch (_) {}
    }, HSG.CONSTANTS.REQUEST_TIMEOUT_MS);

    if (dom.gradeBtn) dom.gradeBtn.disabled = true;
    if (dom.gradeBtnText) dom.gradeBtnText.textContent = "ĐANG PHÂN TÍCH...";
    dom.cancelBtn?.classList.remove("hidden");

    HSG.renderer.clearError();
    HSG.renderer.hideEmptyState();
    dom.markdownOutput?.classList.add("hidden");
    HSG.renderer.showLoading(true, "Đang gửi bài đến giám khảo AI...");
    HSG.renderer.showStreamBox(true);
    HSG.renderer.setStreamText("");

    const t0 = performance.now();
    const elapsedId = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      if (dom.loadingElapsedText) dom.loadingElapsedText.textContent = `Đang phân tích bài làm... (${sec}s)`;
    }, 250);

    let fullText = "";
    let usedModelId = modelId;
    try {
      const chain = [modelId].concat(
        (HSG.CONSTANTS.FALLBACK_CHAIN || []).filter((id) => id !== modelId)
      ).slice(0, 3);
      let lastErr = null;
      for (let i = 0; i < chain.length; i++) {
        const candidateId = chain[i];
        try {
          if (i > 0) {
            HSG.utils.showToast(`Model ${chain[i - 1]} quá tải/lỗi, tự chuyển dự phòng sang ${candidateId}...`);
            HSG.renderer.showLoading(true, `Đang thử model dự phòng: ${candidateId}...`);
          }
          const candInfo = HSG.GEMINI_MODELS.find((m) => m.id === candidateId);
          if (candInfo?.supportsThinkingLevel) {
            bodyObj.generationConfig.thinkingConfig = { thinkingLevel: opts.deepThink ? "HIGH" : "MEDIUM" };
          } else {
            bodyObj.generationConfig.thinkingConfig = { thinkingBudget: opts.deepThink ? 2048 : 512 };
          }
          fullText = await callGeminiStream(
            candidateId,
            key,
            bodyObj,
            (_piece, full) => {
              HSG.renderer.showLoading(false);
              HSG.renderer.setStreamText(full);
            },
            HSG.state.abortController.signal
          );
          usedModelId = candidateId;
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          const retryable = e.status === 429 || e.status === 404 || e.code === "RESOURCE_EXHAUSTED";
          if (!retryable || e.name === "AbortError" || i === chain.length - 1) throw e;
        }
      }
      if (lastErr) throw lastErr;

      if (!fullText.trim()) throw new Error("Model không trả về nội dung nào.");

      HSG.renderer.showStreamBox(false);
      const parsed = HSG.renderer.renderEvaluationResult(fullText) || {};
      HSG.sessions?.setActiveAiResult?.(fullText);

      saveToHistory({
        rawText: fullText,
        code,
        problemText,
        meta: parsed.meta || {},
        modelId: usedModelId,
      });

      HSG.utils.showToast(`Chấm xong (${((performance.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (err) {
      HSG.renderer.showStreamBox(false);
      HSG.renderer.showLoading(false);
      if (err.name === "AbortError") {
        HSG.utils.showToast("Đã dừng hoặc quá thời gian chờ phản hồi AI.");
        if (fullText.trim()) {
          try { HSG.renderer.renderEvaluationResult(fullText); } catch (_) {}
        }
      } else if (err.status === 429 || err.code === "RESOURCE_EXHAUSTED") {
        HSG.state.rateLimitUntil = Date.now() + HSG.CONSTANTS.RATE_LIMIT_COOLDOWN_SEC * 1000;
        HSG.renderer.showError(
          "Bị giới hạn tốc độ (429)",
          err.message || "Quota API đã hết hoặc gọi quá nhanh.",
          "Chờ vài chục giây rồi thử lại, hoặc chuyển sang model Gemma 4 (quota cao hơn)."
        );
        startRateLimitCountdown();
      } else if (err.status === 401 || err.status === 403) {
        HSG.renderer.showError(
          "API Key không hợp lệ",
          err.message || "Key sai hoặc đã bị thu hồi.",
          "Kiểm tra lại key tại https://aistudio.google.com/apikey"
        );
      } else if (err.status === 404) {
        HSG.renderer.showError(
          "Model không khả dụng (404)",
          `Model "${modelId}" không tồn tại hoặc không hỗ trợ API Key này.`,
          "Thử chọn model khác trong dropdown hoặc nhấn Làm mới model."
        );
      } else {
        HSG.renderer.showError(
          "Lỗi khi gọi Gemini API",
          err.message || "Không rõ nguyên nhân.",
          "Kiểm tra kết nối mạng và cấu hình model, sau đó thử lại."
        );
      }
    } finally {
      clearTimeout(timeoutId);
      clearInterval(elapsedId);
      HSG.state.isGrading = false;
      HSG.state.abortController = null;
      if (dom.gradeBtn) dom.gradeBtn.disabled = false;
      if (dom.gradeBtnText) dom.gradeBtnText.textContent = "CHẤM BÀI";
      dom.cancelBtn?.classList.add("hidden");
    }
  }

  // ============================================================
  // 8. SAVE HISTORY (tương thích ngược schema cũ)
  // ============================================================
  function saveToHistory({ rawText, code, problemText, meta, modelId }) {
    const items = HSG.state.historyItems || [];
    const firstLine = (problemText || "").trim().split(/\r?\n/)[0] || "(không có tiêu đề)";
    const item = {
      id: "h_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      createdAt: new Date().toISOString(),
      modelId,
      score: typeof meta.score === "number" ? meta.score : null,
      total: meta.total || 10,
      verdict: meta.verdict || "—",
      bigO: meta.bigO || "",
      algorithm: meta.algorithm || "",
      evaluationType: meta.evaluationType || "STATIC_ANALYSIS",
      issueTypes: Array.isArray(meta.issueTypes) ? meta.issueTypes : [],
      topic: meta.topic || "Khác",
      problemTitle: firstLine.slice(0, 96),
      problemPreview: (problemText || "").slice(0, 240),
      problemText: problemText || "",
      cppCode: code || "",
      markdownText: rawText,
    };
    items.unshift(item);
    HSG.state.historyItems = items.slice(0, HSG.CONSTANTS.MAX_HISTORY_ITEMS);
    HSG.storage.saveHistoryToStorage();
  }

  HSG.gemini = {
    populateModelSelect,
    updateModelNote,
    updateThinkingModeDescription,
    setApiAccordionOpen,
    isApiAccordionOpen,
    scheduleModelRefresh,
    refreshModelList,
    buildPrompt,
    handleGradeSubmit,
    saveToHistory,
  };
})(window);
