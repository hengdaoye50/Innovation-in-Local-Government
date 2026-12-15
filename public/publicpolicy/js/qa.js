/* Textbook Q&A — talks to same-origin proxy or local mock. Never holds API keys. */
(function () {
  const { CFG, el } = window.PP;

  function mockAnswer(question) {
    const q = question.trim();
    return [
      `关于「${q.slice(0, 60)}${q.length > 60 ? "…" : ""}」，可先把握这条分析主线：`,
      ``,
      `公共政策是公共权威对社会价值的权威性分配。阅读与分析时，可沿「问题界定 → 议程设置 → 方案规划与合法化 → 工具选择 → 执行 → 评估 → 变迁/终结」展开。`,
      ``,
      `建议结合目录进入相关章节精读，或在知识图谱中点击对应概念与章节节点继续深入。`,
    ].join("\n");
  }

  async function ask(question) {
    if (CFG.mock) {
      await new Promise((r) => setTimeout(r, 450 + Math.random() * 400));
      return mockAnswer(question);
    }
    const headers = { "Content-Type": "application/json" };
    if (CFG.accessToken) headers["X-PP-Token"] = CFG.accessToken;
    const body = { question, max_chars: CFG.qaMaxChars || 800 };
    const turnstile = document.querySelector('[name="cf-turnstile-response"]');
    if (turnstile && turnstile.value) body["cf-turnstile-response"] = turnstile.value;
    const res = await fetch(CFG.qaEndpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
      } catch (_) {
        /* ignore */
      }
      throw new Error(msg);
    }
    const data = await res.json();
    return data.answer || data.output || "";
  }

  function mount(root) {
    if (!root) return;
    const form = el("form", { class: "qa-form" });
    const label = el("label", { class: "field-label", for: "qa-input", text: "向教材提问" });
    const input = el("textarea", {
      id: "qa-input",
      class: "field-textarea",
      maxlength: "500",
      placeholder: "例如：多源流框架如何解释议程设置？中国的政策试点与一般政策扩散有何不同？",
      required: true,
    });
    const samples = el("div", { class: "qa-samples" });
    [
      "公共政策的本质是什么？",
      "市场失灵与政府失灵如何互补解释？",
      "政策执行中的自由裁量从哪里来？",
      "政策评估与事前成本收益分析有何差别？",
    ].forEach((s) => {
      samples.appendChild(
        el("button", {
          type: "button",
          class: "chip",
          text: s,
          onclick: () => {
            input.value = s;
            input.focus();
          },
        })
      );
    });

    const actions = el("div", { class: "qa-actions" });
    const btn = el("button", { class: "btn btn--primary", type: "submit", text: "获取简要回答" });
    actions.append(btn);

    const answer = el("div", { class: "qa-answer" });
    const empty = el("div", {
      class: "qa-answer__empty",
      text: "回答会显示在这里。",
    });
    answer.appendChild(empty);

    form.append(label, input, samples, actions, answer);
    root.appendChild(form);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      btn.disabled = true;
      empty.remove();
      answer.innerHTML = "";
      const body = el("div", { class: "qa-answer__body is-loading", text: "正在检索教材要点并组织回答…" });
      answer.appendChild(body);
      try {
        const text = await ask(q);
        body.classList.remove("is-loading");
        body.textContent = text;
      } catch (err) {
        body.classList.remove("is-loading");
        body.textContent = `暂时无法回答：${err.message || err}`;
      } finally {
        btn.disabled = false;
      }
    });
  }

  window.PPQA = { mount, ask };
})();
