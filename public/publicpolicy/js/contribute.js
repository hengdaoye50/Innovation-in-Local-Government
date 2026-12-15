/* Co-creation form — collects feedback/attachments; server converts to GitHub issue/PR. */
(function () {
  const { CFG, el, formatBytes } = window.PP;

  function validFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const okExt = CFG.allowedExt.includes(ext);
    const okSize = file.size <= (CFG.maxUploadMb || 10) * 1024 * 1024;
    return okExt && okSize;
  }

  async function submit(payload) {
    if (CFG.mock) {
      await new Promise((r) => setTimeout(r, 600));
      return {
        ok: true,
        mock: true,
        message: "已收到，感谢参与教材共创。",
        id: "local-" + Date.now().toString(36),
      };
    }
    const fd = new FormData();
    fd.append("type", payload.type);
    fd.append("title", payload.title);
    fd.append("body", payload.body);
    fd.append("contact", payload.contact || "");
    const turnstile = document.querySelector('[name="cf-turnstile-response"]');
    if (turnstile && turnstile.value) fd.append("cf-turnstile-response", turnstile.value);
    (payload.files || []).forEach((f) => fd.append("files", f));
    const headers = {};
    if (CFG.accessToken) headers["X-PP-Token"] = CFG.accessToken;
    const res = await fetch(CFG.contributeEndpoint, { method: "POST", headers, body: fd });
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
    return res.json();
  }

  function mount(root) {
    if (!root) return;

    const form = el("form", { class: "form-grid" });
    const typeField = el("div");
    typeField.append(
      el("label", { class: "field-label", for: "cv-type", text: "贡献类型" }),
      el(
        "select",
        { id: "cv-type", class: "field-select", required: true },
        [
          el("option", { value: "issue", text: "纠错与建议" }),
          el("option", { value: "pr", text: "补充素材或文稿" }),
          el("option", { value: "case", text: "案例线索" }),
          el("option", { value: "other", text: "其他" }),
        ]
      )
    );

    const titleField = el("div");
    titleField.append(
      el("label", { class: "field-label", for: "cv-title", text: "标题" }),
      el("input", {
        id: "cv-title",
        class: "field-input",
        required: true,
        maxlength: "120",
        placeholder: "用一句话概括问题或补充内容",
      })
    );

    const bodyField = el("div");
    bodyField.append(
      el("label", { class: "field-label", for: "cv-body", text: "详细说明" }),
      el("textarea", {
        id: "cv-body",
        class: "field-textarea",
        required: true,
        placeholder: "请写明章节位置、问题描述、建议改法或素材出处。可粘贴文本。",
      })
    );

    const contactField = el("div");
    contactField.append(
      el("label", { class: "field-label", for: "cv-contact", text: "联系方式（可选）" }),
      el("input", {
        id: "cv-contact",
        class: "field-input",
        maxlength: "80",
        placeholder: "邮箱 / GitHub 用户名，便于回复",
      })
    );

    const fileWrap = el("div");
    const fileInput = el("input", {
      type: "file",
      id: "cv-files",
      multiple: true,
      accept: CFG.allowedExt.map((e) => "." + e).join(","),
      hidden: true,
    });
    const drop = el("div", {
      class: "file-drop",
      text: `点击或拖拽上传附件（${CFG.allowedExt.join(" / ")}，单文件 ≤ ${CFG.maxUploadMb}MB）`,
    });
    const fileList = el("ul", { class: "file-list" });
    let files = [];

    function renderFiles() {
      fileList.innerHTML = "";
      files.forEach((f, i) => {
        fileList.appendChild(
          el("li", {}, [
            el("span", { text: `${f.name} · ${formatBytes(f.size)}` }),
            el("button", {
              type: "button",
              class: "chip",
              text: "移除",
              onclick: () => {
                files.splice(i, 1);
                renderFiles();
              },
            }),
          ])
        );
      });
    }

    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("is-drag");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("is-drag"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("is-drag");
      const incoming = [...(e.dataTransfer?.files || [])].filter(validFile);
      files = files.concat(incoming).slice(0, 8);
      renderFiles();
    });
    fileInput.addEventListener("change", () => {
      files = files.concat([...fileInput.files].filter(validFile)).slice(0, 8);
      fileInput.value = "";
      renderFiles();
    });

    fileWrap.append(drop, fileInput, fileList);

    const status = el("div", { class: "form-status", role: "status" });
    const submitBtn = el("button", { class: "btn btn--primary", type: "submit", text: "提交共创内容" });

    form.append(typeField, titleField, bodyField, contactField, fileWrap, submitBtn, status);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      status.className = "form-status";
      status.textContent = "";
      const payload = {
        type: form.querySelector("#cv-type").value,
        title: form.querySelector("#cv-title").value.trim(),
        body: form.querySelector("#cv-body").value.trim(),
        contact: form.querySelector("#cv-contact").value.trim(),
        files,
      };
      submitBtn.disabled = true;
      status.textContent = "正在提交…";
      try {
        const data = await submit(payload);
        status.className = "form-status is-ok";
        status.textContent =
          data.message || `已提交${data.id ? `（# ${data.id}）` : ""}。感谢参与教材共创。`;
        form.reset();
        files = [];
        renderFiles();
      } catch (err) {
        status.className = "form-status is-err";
        status.textContent = `提交失败：${err.message || err}`;
      } finally {
        submitBtn.disabled = false;
      }
    });

    root.appendChild(form);
  }

  window.PPContribute = { mount };
})();
