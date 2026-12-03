/** MPA 作业编辑器：页首填姓名 / 学号 / 日期 / 题干，正文用带工具栏的 Markdown 写 */
import { esc, toast, zhWords, debounce, confirmDialog, formatDate } from "../lib/dom.js";
import { homework as homeworkApi } from "../lib/api.js";
import { renderMarkdown } from "../lib/markdown.js";
import { mountMarkdownToolbar } from "../lib/md-toolbar.js";
import { getState } from "../lib/store.js";

const MAX_PROBLEM = 4000;
const MAX_BODY = 40000;
const draftKey = (id) => `homework:draft:${id || "new"}`;
const IDENTITY_KEY = "homework:identity";

export async function mountHomeworkEditor(root, id = "") {
  // 观察员只能浏览：不进表单，免得填完才在提交处撞 403
  if (getState().user?.role === "observer") {
    root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow empty">
      <div class="screen-ordinal">只读</div>
      <h1 class="h2" style="margin:12px 0 16px">观察员账号不能提交作业</h1>
      <p class="lede">这个账号只用于浏览。要交作业请用学生账号登录。</p>
      <a class="btn btn--ghost btn--sm" href="#/homework">回到我的作业</a>
    </div></main>`;
    return;
  }

  let item = null;
  if (id) {
    root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow detail__loading">
      <div class="skeleton" style="height:44px;width:50%"></div>
      <div class="skeleton" style="height:320px;margin-top:20px"></div>
    </div></main>`;
    try {
      item = await homeworkApi.detail(id);
    } catch {
      item = null;
    }
    if (!item) {
      root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow empty">
        <div class="screen-ordinal">打不开</div>
        <h1 class="h2" style="margin:12px 0 16px">这份作业不在了</h1>
        <a class="btn btn--ghost btn--sm" href="#/homework">回到我的作业</a>
      </div></main>`;
      return;
    }
    if (!item.canEdit) {
      root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow empty">
        <div class="screen-ordinal">不能改</div>
        <h1 class="h2" style="margin:12px 0 16px">教师已经批阅过了</h1>
        <p class="lede">批阅后的作业不能再改。如果需要重交，请另写一份。</p>
        <a class="btn btn--ghost btn--sm" href="#/homework/${esc(item.id)}">回到这份作业</a>
      </div></main>`;
      return;
    }
  }

  root.innerHTML = editorHtml(item);

  const page = root.querySelector("[data-editor]");
  const nameInput = page.querySelector("[data-name]");
  const noInput = page.querySelector("[data-no]");
  const dateInput = page.querySelector("[data-date]");
  const problemInput = page.querySelector("[data-problem]");
  const bodyInput = page.querySelector("[data-body]");
  const preview = page.querySelector("[data-preview]");
  const counters = page.querySelector("[data-counters]");
  const problemCount = page.querySelector("[data-problem-count]");
  const saveState = page.querySelector("[data-save-state]");
  const draftBar = page.querySelector("[data-draft-bar]");
  const statusEl = page.querySelector("[data-status]");
  const submitBtn = page.querySelector("[data-submit]");
  const stashBtn = page.querySelector("[data-stash]");
  const today = formatDate(new Date());

  // 新写的作业第一次暂存后才有 id：后续的暂存与提交都认这个 id
  let savedId = item?.id || "";

  const identity = readIdentity();
  const user = getState().user;
  const initial = {
    name: item?.studentName || identity.name || user?.displayName || "",
    no: item?.studentNo || identity.no || "",
    date: item?.date || today,
    problem: item?.problem || "",
    body: item?.body || "",
  };
  // 日期只拦未来：补交昨天的作业是允许的
  dateInput.max = today;

  const applyFields = (fields) => {
    nameInput.value = fields.name || "";
    noInput.value = fields.no || "";
    dateInput.value = fields.date || today;
    problemInput.value = fields.problem || "";
    bodyInput.value = fields.body || "";
  };
  applyFields(initial);

  let dirty = Boolean(item);
  const markDirty = () => {
    dirty = true;
  };

  const readFields = () => ({
    name: nameInput.value.trim(),
    // 手机上系统键盘会在学号里带空格，提交前先归一，和服务端一致
    no: noInput.value.replace(/\s+/g, "").trim(),
    date: dateInput.value,
    problem: problemInput.value,
    body: bodyInput.value,
  });

  const sameAsInitial = () => {
    const now = readFields();
    return (
      now.name === initial.name &&
      now.no === initial.no &&
      now.date === initial.date &&
      now.problem === initial.problem &&
      now.body === initial.body
    );
  };

  /* —— 预览、字数、草稿 —— */

  const refreshPreview = () => {
    preview.innerHTML = renderMarkdown(bodyInput.value);
  };

  const refreshCounters = () => {
    const body = bodyInput.value;
    const chars = [...body].length;
    const words = zhWords(body);
    counters.innerHTML = `
      <span class="${chars > MAX_BODY - 2000 ? "is-short" : ""}">正文 ${words} 字 · ${chars} / ${MAX_BODY} 字符</span>
    `;
    if (problemCount) problemCount.textContent = `${[...problemInput.value].length} / ${MAX_PROBLEM}`;
  };

  const persistDraft = debounce(() => {
    if (!dirty) return;
    try {
      localStorage.setItem(
        draftKey(savedId),
        JSON.stringify({ ...readFields(), savedAt: Date.now() })
      );
      const at = new Date();
      saveState.textContent = `草稿已存在这台设备 · ${String(at.getHours()).padStart(2, "0")}:${String(
        at.getMinutes()
      ).padStart(2, "0")}`;
    } catch {
      /* 隐私模式写不进去，不影响提交 */
    }
  }, 900);

  const onInput = () => {
    markDirty();
    refreshCounters();
    refreshPreview();
    persistDraft();
  };

  [nameInput, noInput, dateInput, problemInput, bodyInput].forEach((node) => {
    node.addEventListener("input", onInput);
    node.addEventListener("change", onInput);
  });

  /* —— 工具栏与写作 / 预览切换 —— */

  mountMarkdownToolbar(page.querySelector("[data-toolbar]"), bodyInput, { onChange: onInput });

  page.querySelectorAll("[data-view-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      page.dataset.view = btn.dataset.viewBtn;
      page.querySelectorAll("[data-view-btn]").forEach((node) => {
        node.classList.toggle("is-on", node === btn);
      });
    });
  });

  /* —— 草稿恢复 —— */

  const saved = readDraft(savedId);
  const draftDiffers =
    saved &&
    hasContent(saved) &&
    ((saved.name || "") !== initial.name ||
      (saved.no || "") !== initial.no ||
      (saved.date || "") !== initial.date ||
      (saved.problem || "") !== initial.problem ||
      (saved.body || "") !== initial.body);
  if (draftDiffers) {
    const when = new Date(saved.savedAt || Date.now());
    draftBar.hidden = false;
    draftBar.innerHTML = `
      <span>这台设备上存着 ${when.getMonth() + 1} 月 ${when.getDate()} 日的一份草稿，还没提交。</span>
      <span class="field-editor__draft-actions">
        <button class="btn btn--quiet btn--sm" type="button" data-draft-restore>接着写这份</button>
        <button class="btn btn--quiet btn--sm" type="button" data-draft-drop>丢掉</button>
      </span>
    `;
    draftBar.querySelector("[data-draft-restore]").addEventListener("click", () => {
      applyFields(saved);
      draftBar.hidden = true;
      dirty = true;
      refreshCounters();
      refreshPreview();
      toast("已接着上次的草稿");
    });
    draftBar.querySelector("[data-draft-drop]").addEventListener("click", () => {
      clearDraft(savedId);
      draftBar.hidden = true;
    });
  }

  /* —— 离开提醒 —— */

  const beforeUnload = (event) => {
    if (!dirty || sameAsInitial() || !document.body.contains(page)) return;
    event.preventDefault();
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", beforeUnload);

  /* —— 暂存：不校验完整性，也不进教师队列 —— */

  const saveDraft = async () => {
    const fields = readFields();
    if (!fields.name && !fields.no && !fields.problem.trim() && !fields.body.trim()) {
      toast("先写一点再暂存", { type: "error" });
      return;
    }

    if (stashBtn) stashBtn.disabled = true;
    statusEl.textContent = "暂存中…";
    statusEl.dataset.state = "";
    try {
      const payload = {
        studentName: fields.name,
        studentNo: fields.no,
        date: fields.date,
        problem: fields.problem,
        body: fields.body,
      };
      const res = savedId
        ? await homeworkApi.saveDraft(savedId, payload)
        : await homeworkApi.createDraft(payload);

      if (!savedId && res?.id) {
        savedId = res.id;
        item = item || { id: res.id, status: "draft" };
        // 内容已经在服务器上了，清掉「新建」那条本机草稿，免得下次开新作业又被弹出来
        clearDraft("");
        // 换成这份暂存的编辑地址：刷新、返回列表再点进来，都能接着写
        window.history.replaceState(null, "", `#/homework/${res.id}/edit`);
      }

      const at = new Date();
      saveState.textContent = `已暂存 · ${String(at.getHours()).padStart(2, "0")}:${String(
        at.getMinutes()
      ).padStart(2, "0")}`;
      statusEl.textContent = "已暂存";
      dirty = false;
      toast("已暂存，下次回来接着写");
    } catch (err) {
      statusEl.textContent = err.message || "没能暂存";
      statusEl.dataset.state = "err";
    } finally {
      if (stashBtn) stashBtn.disabled = false;
    }
  };

  stashBtn?.addEventListener("click", saveDraft);

  /* —— 提交 —— */

  const submit = async () => {
    const fields = readFields();
    if (!fields.name) {
      toast("填一下姓名", { type: "error" });
      nameInput.focus();
      return;
    }
    if (!/^[A-Za-z0-9-]{2,30}$/.test(fields.no)) {
      toast("学号只收字母、数字与短横线，2–30 位", { type: "error" });
      noInput.focus();
      return;
    }
    if (!fields.date) {
      toast("选一下作业日期", { type: "error" });
      dateInput.focus();
      return;
    }
    if (fields.date > today) {
      toast("作业日期不能填未来的日子", { type: "error" });
      dateInput.focus();
      return;
    }
    if (!fields.problem.trim()) {
      toast("把问题题干抄一下", { type: "error" });
      problemInput.focus();
      return;
    }
    if (!fields.body.trim()) {
      toast("答案正文还是空的", { type: "error" });
      bodyInput.focus();
      return;
    }
    if ([...fields.body].length > MAX_BODY) {
      toast(`正文最多 ${MAX_BODY} 个字符`, { type: "error" });
      bodyInput.focus();
      return;
    }

    submitBtn.disabled = true;
    statusEl.textContent = "提交中…";
    statusEl.dataset.state = "";
    try {
      const payload = {
        studentName: fields.name,
        studentNo: fields.no,
        date: fields.date,
        problem: fields.problem.trim(),
        body: fields.body,
      };
      const res = savedId
        ? await homeworkApi.update(savedId, payload)
        : await homeworkApi.create(payload);
      const wasDraft = !savedId || item?.status === "draft";
      writeIdentity({ name: fields.name, no: fields.no });
      clearDraft(savedId);
      dirty = false;
      toast(wasDraft ? "已提交，等教师批阅" : "改好了，教师那边会看到新稿");
      window.location.hash = `/homework/${res.id || savedId}`;
    } catch (err) {
      statusEl.textContent = err.message || "没能提交";
      statusEl.dataset.state = "err";
    } finally {
      submitBtn.disabled = false;
    }
  };

  submitBtn.addEventListener("click", submit);
  page.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });

  page.querySelector("[data-cancel]").addEventListener("click", async () => {
    if (dirty && !sameAsInitial()) {
      const yes = await confirmDialog({
        title: "放弃这次的改动",
        html: `<p>还没提交的内容会留在本机草稿里，下次打开可以接着写。</p>`,
        confirmText: "离开",
      });
      if (!yes) return;
    }
    window.location.hash = savedId ? `/homework/${savedId}` : "/homework";
  });

  refreshCounters();
  refreshPreview();

  document.title = "作业编辑 · MPA 作业";
}

/* ————————— 模板 ————————— */

function editorHtml(item) {
  const editing = Boolean(item);
  const draft = item?.status === "draft";
  const canStash = !editing || draft;
  const needSubmit = !editing || draft;
  return `
    <main class="detail-page">
      <form class="shell field-editor hw-editor" data-editor data-view="write" novalidate data-form>
        <div class="field-editor__top">
          <a class="detail__back" href="${editing ? `#/homework/${esc(item.id)}` : "#/homework"}">
            ${editing ? "回到这份作业" : "回到我的作业"}
          </a>
          <span class="field-editor__state mono" data-save-state>${
            editing
              ? draft
                ? item?.updatedAt
                  ? `上次暂存于 ${esc(item.updatedAt.slice(0, 10))}`
                  : "暂存中"
                : item?.updatedAt
                  ? `上次修改于 ${esc(item.updatedAt.slice(0, 10))}`
                  : "已提交"
              : "还没提交"
          }</span>
        </div>

        <div class="field-editor__draft" data-draft-bar hidden></div>

        <header class="hw-editor__head">
          <div class="screen-ordinal">MPA 作业</div>
          <h1 class="hw-editor__title">作业编辑</h1>

          <div class="hw-editor__meta">
            <label class="field field--tight">
              <span class="field__label">姓名</span>
              <input class="input" data-name maxlength="30" autocomplete="name"
                value="${esc(item?.studentName || "")}" />
            </label>
            <label class="field field--tight">
              <span class="field__label">学号</span>
              <input class="input" data-no maxlength="30" inputmode="text" autocomplete="off"
                spellcheck="false" value="${esc(item?.studentNo || "")}" />
            </label>
            <label class="field field--tight hw-editor__date">
              <span class="field__label">日期</span>
              <input class="input" data-date type="date" value="${esc(item?.date || "")}" />
            </label>
          </div>

          <label class="field field--tight hw-editor__problem">
            <span class="field__label">问题题干 <span class="meta mono" data-problem-count>0 / ${MAX_PROBLEM}</span></span>
            <textarea class="textarea" data-problem rows="3" maxlength="${MAX_PROBLEM}">${esc(
              item?.problem || ""
            )}</textarea>
          </label>
        </header>

        <div class="field-editor__toolbar hw-editor__toolbar" role="toolbar" aria-label="Markdown 工具栏" data-toolbar>
          <div class="field-editor__toolgroup">
            <button class="tool" type="button" data-md-tool="h2" title="小标题">标题</button>
            <button class="tool" type="button" data-md-tool="bold" title="加粗（Ctrl/⌘ + B）">加粗</button>
            <button class="tool" type="button" data-md-tool="italic" title="斜体（Ctrl/⌘ + I）">斜体</button>
          </div>
          <div class="field-editor__toolgroup">
            <button class="tool" type="button" data-md-tool="quote" title="引用">引用</button>
            <button class="tool" type="button" data-md-tool="ul" title="无序列表">列表</button>
            <button class="tool" type="button" data-md-tool="ol" title="有序列表">编号</button>
          </div>
          <div class="field-editor__toolgroup">
            <button class="tool" type="button" data-md-tool="link" title="链接（Ctrl/⌘ + K）">链接</button>
            <button class="tool" type="button" data-md-tool="code" title="行内代码">代码</button>
            <button class="tool" type="button" data-md-tool="codeblock" title="代码块">代码块</button>
            <button class="tool" type="button" data-md-tool="tidy"
              title="整理分段：把只有单换行的一整片文字按段落拆开">整理</button>
          </div>
        </div>

        <div class="hw-editor__views" role="group" aria-label="写作与预览">
          <button class="hw-view is-on" type="button" data-view-btn="write">写作</button>
          <button class="hw-view" type="button" data-view-btn="preview">预览</button>
        </div>

        <div class="field-editor__panes">
          <div class="field-editor__pane field-editor__pane--write">
            <textarea
              class="field-editor__input"
              data-body
              maxlength="${MAX_BODY}"
              spellcheck="false"
            >${esc(item?.body || "")}</textarea>
          </div>
          <div class="field-editor__pane field-editor__pane--preview">
            <div class="field-editor__preview-label eyebrow">预览</div>
            <div class="md field-editor__preview" data-preview></div>
          </div>
        </div>

        <footer class="field-editor__foot">
          <div class="field-editor__counters" data-counters></div>
          <div class="field-editor__status" data-status></div>
          <div class="field-editor__foot-actions">
            <button class="btn btn--quiet btn--sm" type="button" data-cancel>取消</button>
            ${
              canStash
                ? `<button class="btn btn--quiet btn--sm" type="button" data-stash>暂存</button>`
                : ""
            }
            <button class="btn btn--primary" type="button" data-submit>
              ${needSubmit ? "提交作业" : "保存修改"}
            </button>
          </div>
        </footer>
      </form>
    </main>
  `;
}

/* ————————— 本机草稿与身份记忆 ————————— */

function readDraft(id) {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearDraft(id) {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    /* 忽略 */
  }
}

function hasContent(fields) {
  return Boolean(
    (fields.problem || "").trim() || (fields.body || "").trim() || (fields.name || "").trim()
  );
}

/** 记住上次填的姓名与学号：同一台设备上并不想每题都重打一遍 */
function readIdentity() {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    const data = raw ? JSON.parse(raw) : null;
    return {
      name: String(data?.name || ""),
      no: String(data?.no || ""),
    };
  } catch {
    return { name: "", no: "" };
  }
}

function writeIdentity({ name, no }) {
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify({ name, no }));
  } catch {
    /* 忽略 */
  }
}
