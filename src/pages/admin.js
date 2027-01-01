/** 教师后台 —— 案例审核、展位管理、文章发布、邀请码 */
import { esc, qs, qsa, toast, timeAgo, formatDate, zhWords, mountReveal, confirmDialog, debounce } from "../lib/dom.js";
import { admin as adminApi, cases as casesApi, api, works as worksApi, workFiles, homework as homeworkApi, questions as qaApi, officeHours as ohApi } from "../lib/api.js";
import { getState, ROLE_LABEL } from "../lib/store.js";
import { COURSES, TERMS, WORK_KINDS, SPECIAL_WORK_KINDS } from "../lib/courses.js";
import { mountDocPreview } from "../components/doc-preview.js";
import { createCalendar, createSlotPicker } from "../components/calendar.js";
import { renderMarkdown } from "../lib/markdown.js";
import { exportWorkKind, downloadBlob } from "../lib/work-export.js";
import {
  deadlinePassed,
  formatDeadline,
  isoToLocalInput,
  localInputToIso,
  remainingText,
} from "../lib/deadlines.js";

const STATUS_LABEL = {
  pending: { text: "待质检", cls: "tag--warn" },
  published: { text: "已发布", cls: "tag--ok" },
  rejected: { text: "已退回", cls: "tag--quiet" },
  hidden: { text: "已下架", cls: "tag--quiet" },
};

export function mountAdmin(root) {
  const { user, authChecked } = getState();

  if (!authChecked) {
    root.innerHTML = `<div class="shell detail__loading"><div class="skeleton" style="height:40px;width:40%"></div></div>`;
    setTimeout(() => mountAdmin(root), 280);
    return;
  }

  if (!user || (user.role !== "admin" && user.role !== "teacher")) {
    root.innerHTML = `
      <div class="shell shell-narrow admin-gate">
        <div class="screen-ordinal">受限</div>
        <h1 class="h2" style="margin:12px 0 16px">这里只对任课教师开放</h1>
        <p class="lede">请用教师账号登录后再进入。</p>
        <a class="btn btn--primary" href="#/login">去登录</a>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div class="shell admin">
      <header class="admin__head">
        <div>
          <div class="screen-ordinal">05 / 管理</div>
          <h1 class="h2">教师后台</h1>
          <p class="lede">审核同学提交的案例，批阅材料与 MPA 作业，上传课堂展位与拓展材料，管理邀请码。</p>
        </div>
      </header>

      <div class="admin__tabs" role="tablist">
        <button class="admin__tab is-on" data-tab="stats" role="tab">数据</button>
        <button class="admin__tab" data-tab="cases" role="tab">案例审核</button>
        <button class="admin__tab" data-tab="works" role="tab">材料批阅</button>
        <button class="admin__tab" data-tab="midterm" role="tab">政治学原理</button>
        <button class="admin__tab" data-tab="final" role="tab">地方政府创新</button>
        <button class="admin__tab" data-tab="homework" role="tab">
          MPA 作业批阅<b class="admin__tab-badge" data-homework-badge hidden></b>
        </button>
        <button class="admin__tab" data-tab="slides" role="tab">展位管理</button>
        <button class="admin__tab" data-tab="posts" role="tab">拓展材料</button>
        <button class="admin__tab" data-tab="connect" role="tab">
          师生互联<b class="admin__tab-badge" data-connect-badge hidden></b>
        </button>
        <button class="admin__tab" data-tab="invites" role="tab">邀请码</button>
        ${user.role === "admin" ? `<button class="admin__tab" data-tab="users" role="tab">用户管理</button>` : ""}
      </div>

      <section class="admin__panel" data-panel="stats"></section>
      <section class="admin__panel" data-panel="cases" hidden></section>
      <section class="admin__panel" data-panel="works" hidden></section>
      <section class="admin__panel" data-panel="midterm" hidden></section>
      <section class="admin__panel" data-panel="final" hidden></section>
      <section class="admin__panel" data-panel="homework" hidden></section>
      <section class="admin__panel" data-panel="slides" hidden></section>
      <section class="admin__panel" data-panel="posts" hidden></section>
      <section class="admin__panel" data-panel="connect" hidden></section>
      <section class="admin__panel" data-panel="invites" hidden></section>
      ${user.role === "admin" ? `<section class="admin__panel" data-panel="users" hidden></section>` : ""}
    </div>
  `;

  const panels = {
    stats: qs('[data-panel="stats"]', root),
    cases: qs('[data-panel="cases"]', root),
    works: qs('[data-panel="works"]', root),
    midterm: qs('[data-panel="midterm"]', root),
    final: qs('[data-panel="final"]', root),
    homework: qs('[data-panel="homework"]', root),
    slides: qs('[data-panel="slides"]', root),
    posts: qs('[data-panel="posts"]', root),
    connect: qs('[data-panel="connect"]', root),
    invites: qs('[data-panel="invites"]', root),
  };
  if (user.role === "admin") panels.users = qs('[data-panel="users"]', root);

  const loaders = {
    stats: () => renderStats(panels.stats),
    cases: () => renderCases(panels.cases),
    works: () => renderWorksQueue(panels.works),
    midterm: () =>
      renderWorksQueue(panels.midterm, {
        kind: "politics-midterm",
        title: "《政治学原理》期中作业",
        hint: "只列《政治学原理》期中作业；批阅方式与其它材料一致：三档结论 + 一句评语，可放上展示板。",
      }),
    final: () =>
      renderWorksQueue(panels.final, {
        kind: "localgov-final",
        title: "《地方政府创新》期末作业",
        hint: "只列《地方政府创新》期末作业；批阅方式与其它材料一致：三档结论 + 一句评语，可放上展示板。",
      }),
    homework: () => renderHomeworkQueue(panels.homework),
    slides: () => renderSlides(panels.slides),
    posts: () => renderPosts(panels.posts),
    connect: () => renderConnectPanel(panels.connect),
    invites: () => renderInvites(panels.invites, user),
  };
  if (panels.users) loaders.users = () => renderUsers(panels.users);

  qsa("[data-tab]", root).forEach((tab) => {
    tab.addEventListener("click", () => {
      const key = tab.dataset.tab;
      qsa("[data-tab]", root).forEach((t) => t.classList.toggle("is-on", t === tab));
      Object.entries(panels).forEach(([k, el]) => {
        el.hidden = k !== key;
      });
      loaders[key]?.();
    });
  });

  // 默认停在「数据」这一栏，先把它加载出来
  loaders.stats();
  mountReveal(root);
  refreshConnectBadge(root);
  refreshHomeworkBadge();
}

/** 师生互联的待办角标：一进后台就要看见，不必先点开页签 */
function refreshConnectBadge(root) {
  ohApi
    .summary()
    .then((res) => {
      const badge = qs("[data-connect-badge]", root);
      if (!badge) return;
      const total = (Number(res?.questionsAwaiting) || 0) + (Number(res?.requestsPending) || 0);
      badge.textContent = String(total);
      badge.hidden = total <= 0;
    })
    .catch(() => {
      /* 角标失败不该影响后台其它部分 */
    });
}

/** MPA 作业的待批阅数：和师生互联同一套做法，进后台即见 */
function setHomeworkBadge(count) {
  const badge = document.querySelector("[data-homework-badge]");
  if (!badge) return;
  const total = Number(count) || 0;
  badge.textContent = String(total);
  badge.hidden = total <= 0;
}

function refreshHomeworkBadge() {
  homeworkApi
    .summary()
    .then((res) => setHomeworkBadge(res?.counts?.submitted))
    .catch(() => {
      /* 迁移没跑时接口是 503，角标留空即可 */
    });
}

/** 列表读取失败：给错误色标 + 一个重试入口，别让人只能刷新整页 */
function errorBlock(container, err, retry) {
  container.innerHTML = `<div class="empty" data-tone="err">
    <div>${esc(err?.message || "读取失败，请稍后重试")}</div>
  </div>`;
  if (typeof retry !== "function") return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn--quiet btn--sm empty__retry";
  btn.textContent = "重试";
  btn.addEventListener("click", retry);
  container.querySelector(".empty")?.append(btn);
}

/* ————————— 案例审核 ————————— */

/* ————————— 数据面板 ————————— */

// 文献标题在本地 JSON 里，接口只回 id，这里补一下用于显示
const READING_TITLES = { "flyvbjerg-case-study": "案例研究的五个误解" };

async function renderStats(panel) {
  panel.innerHTML = `<div class="card"><div class="skeleton" style="height:120px"></div></div>`;

  let data = null;
  try {
    data = await api.get("/api/admin/stats");
  } catch (err) {
    panel.innerHTML = `<div class="card"><div class="empty">${esc(
      err.message || "读取失败"
    )}</div></div>`;
    return;
  }

  const { active, totals, trend, ranking, hasData } = data || {};
  // 趋势只补有访问的日子会只剩一两根柱，看着像图没画完。
  // 这里按最后一笔数据的日期往前铺满 14 天，没有访问的那天留空柱位。
  const trendMap = new Map((trend || []).map((d) => [d.day, d]));
  const anchor = (trend || []).length
    ? new Date(`${trend[trend.length - 1].day}T00:00:00`)
    : new Date();
  const trendDays = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(anchor);
    day.setDate(anchor.getDate() - (13 - i));
    const key = formatDate(day);
    const hit = trendMap.get(key);
    return { day: key, views: hit?.views || 0, users: hit?.users || 0 };
  });
  const maxViews = Math.max(1, ...trendDays.map((d) => d.views));

  const rankBlock = (title, rows, type) => `
    <section class="card stats__rank">
      <header class="admin__panel-head">
        <h2 class="h3">${title}</h2>
        <span class="meta">按读过人数</span>
      </header>
      ${
        rows && rows.length
          ? `<ol class="stats__list">
              ${rows
                .map(
                  (r, i) => `
                <li>
                  <span class="stats__no mono">${String(i + 1).padStart(2, "0")}</span>
                  <span class="stats__name">${esc(
                    r.title ||
                      (type === "reading" ? READING_TITLES[r.id] || r.id : r.id)
                  )}</span>
                  <span class="stats__nums mono"><b>${r.views}</b> 人 · ${r.comments} 评</span>
                </li>`
                )
                .join("")}
            </ol>`
          : `<p class="empty">还没有浏览记录。</p>`
      }
    </section>`;

  panel.innerHTML = `
    ${
      hasData
        ? ""
        : `<div class="card stats__notice">
             <p class="field__hint" style="margin:0;line-height:1.8">
               访问记录从这次上线开始统计，所以现在还没有数据。等同学用起来，
               这里的活跃度和排行会自动出现。
             </p>
           </div>`
    }

    <div class="stats__grid">
      <section class="card stats__metrics">
        <div class="stats__metric">
          <span class="stats__value">${active?.today ?? 0}</span>
          <span class="stats__label">今日活跃</span>
        </div>
        <div class="stats__metric">
          <span class="stats__value">${active?.week ?? 0}</span>
          <span class="stats__label">近 7 天活跃</span>
        </div>
        <div class="stats__metric">
          <span class="stats__value">${active?.month ?? 0}</span>
          <span class="stats__label">近 30 天活跃</span>
        </div>
      </section>

      <section class="card stats__metrics">
        <div class="stats__metric">
          <span class="stats__value">${totals?.views ?? 0}</span>
          <span class="stats__label">累计浏览</span>
        </div>
        <div class="stats__metric">
          <span class="stats__value">${totals?.users ?? 0}</span>
          <span class="stats__label">账号</span>
        </div>
        <div class="stats__metric">
          <span class="stats__value">${totals?.cases ?? 0}</span>
          <span class="stats__label">已发布案例</span>
        </div>
        <div class="stats__metric">
          <span class="stats__value">${totals?.comments ?? 0}</span>
          <span class="stats__label">留言</span>
        </div>
      </section>
    </div>

    <section class="card stats__trend">
      <header class="admin__panel-head">
        <h2 class="h3">近两周</h2>
        <span class="meta">柱高为当日浏览，数字为当日活跃人数</span>
      </header>
      ${
        trendDays.length
          ? `<div class="stats__bars">
              ${trendDays
                .map(
                  (d, i) => `
                <div class="stats__bar-item" style="--i:${i}" title="${d.day}">
                  <span class="stats__bar-users mono">${d.users || ""}</span>
                  <div class="stats__bar" style="height:${
                    d.views ? Math.max(4, Math.round((d.views / maxViews) * 96)) : 0
                  }px"></div>
                  <span class="stats__bar-day mono">${d.day.slice(5)}</span>
                </div>`
                )
                .join("")}
            </div>`
          : `<p class="empty">近两周还没有访问。</p>`
      }
    </section>

    <div class="stats__ranks">
      ${rankBlock("案例", ranking?.case, "case")}
      ${rankBlock("课堂展位", ranking?.slide, "slide")}
      ${rankBlock("文献共读", ranking?.reading, "reading")}
    </div>
  `;
}

async function renderCases(panel) {
  panel.innerHTML = `
    <div class="admin__split">
      <div class="card admin__list-card">
        <header class="admin__panel-head">
          <h2 class="h3">案例队列</h2>
          <div class="admin__filters">
            ${["pending", "published", "rejected"]
              .map(
                (s) =>
                  `<button class="chip${s === "pending" ? " is-on" : ""}" data-filter="${s}">${
                    STATUS_LABEL[s].text
                  }</button>`
              )
              .join("")}
          </div>
        </header>
        <div class="admin__list" data-case-list>
          <div class="skeleton" style="height:80px"></div>
        </div>
      </div>

      <aside class="admin__side">
        <section class="card">
          <h2 class="h3" style="margin-bottom:12px">平台概况</h2>
          <dl class="admin__stats">
            <div><dt>已发布案例</dt><dd class="mono" data-stat="published">—</dd></div>
            <div><dt>待审核</dt><dd class="mono" data-stat="pending">—</dd></div>
            <div><dt>覆盖省份</dt><dd class="mono" data-stat="provinces">—</dd></div>
          </dl>
        </section>
      </aside>
    </div>
  `;

  let currentFilter = "pending";

  async function loadCases(filter = currentFilter) {
    const listEl = qs("[data-case-list]", panel);
    listEl.innerHTML = `<div class="skeleton" style="height:80px"></div>`;
    let items = [];
    try {
      const res = await casesApi.list({ status: filter, limit: 100 });
      items = Array.isArray(res?.items) ? res.items : [];
    } catch {
      items = [];
    }

    if (!items.length) {
      listEl.innerHTML = `<div class="empty">这个队列是空的。</div>`;
      return;
    }

    listEl.innerHTML = items
      .map((c, i) => {
        const st = STATUS_LABEL[c.status] || STATUS_LABEL.pending;
        return `
        <article class="admin__row">
          <span class="admin__row-no mono" aria-hidden="true">${String(i + 1).padStart(
            2,
            "0"
          )}</span>
          <div class="admin__row-main">
            <div class="admin__row-meta">
              <span class="tag ${st.cls}">${st.text}</span>
              <span class="meta">${[c.province, c.city, c.district]
                .filter((p, i, arr) => p && arr.indexOf(p) === i)
                .map(esc)
                .join(" · ")}</span>
              <span class="meta mono">${zhWords(c.body || c.summary || "")} 字</span>
              <span class="meta">${esc(timeAgo(c.createdAt))}</span>
            </div>
            <a class="admin__row-title" href="#/case/${esc(c.id)}">${esc(c.title)}</a>
            ${c.aiReview ? `<p class="admin__row-review">${esc(c.aiReview)}</p>` : ""}
          </div>
          <div class="admin__row-actions">
            ${
              c.status !== "published"
                ? `<button class="btn btn--ghost btn--sm" data-act="published" data-id="${esc(
                    c.id
                  )}">通过</button>`
                : ""
            }
            ${
              c.status !== "hidden"
                ? `<button class="btn btn--quiet btn--sm" data-act="hidden" data-id="${esc(
                    c.id
                  )}">下架</button>`
                : ""
            }
          </div>
        </article>`;
      })
      .join("");

    qsa("[data-act]", listEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await casesApi.setStatus(btn.dataset.id, btn.dataset.act);
          toast(btn.dataset.act === "published" ? "已通过" : "已下架");
          loadCases();
        } catch (err) {
          toast(err.message || "操作失败", { type: "error" });
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  qsa("[data-filter]", panel).forEach((btn) => {
    btn.addEventListener("click", () => {
      qsa("[data-filter]", panel).forEach((b) => b.classList.toggle("is-on", b === btn));
      currentFilter = btn.dataset.filter;
      loadCases();
    });
  });

  loadCases();

  Promise.allSettled([
    casesApi.list({ status: "published", limit: 500 }),
    casesApi.list({ status: "pending", limit: 500 }),
  ]).then(([pub, pen]) => {
    const pubList = Array.isArray(pub.value?.items) ? pub.value.items : [];
    const penList = Array.isArray(pen.value?.items) ? pen.value.items : [];
    const set = (key, value) => {
      const node = qs(`[data-stat="${key}"]`, panel);
      if (node) node.textContent = String(value);
    };
    set("published", pubList.length);
    set("pending", penList.length);
    set("provinces", new Set(pubList.map((c) => c.province)).size);
  });
}

/* ————————— 展位管理 ————————— */

async function renderSlides(panel) {
  panel.innerHTML = `
    <div class="admin__split">
      <div class="card admin__form-card">
        <header class="admin__panel-head">
          <h2 class="h3">新增展位</h2>
        </header>
        <form class="admin__form" data-slide-form>
          <label class="field">
            <span class="field__label">展位标题</span>
            <input class="input" name="title" maxlength="80" placeholder="例如：『接诉即办』中的注意力分配" />
          </label>
          <div class="admin__form-row">
            <label class="field">
              <span class="field__label">课程</span>
              <select class="select" name="course">
                ${COURSES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
              </select>
            </label>
            <label class="field">
              <span class="field__label">学期</span>
              <select class="select" name="term">
                ${TERMS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}
              </select>
            </label>
          </div>
          <div class="admin__form-row">
            <label class="field">
              <span class="field__label">汇报小组 / 作者</span>
              <input class="input" name="author" maxlength="40" placeholder="第 3 组" />
            </label>
            <label class="field">
              <span class="field__label">页数</span>
              <input class="input" name="slides" type="number" min="0" max="200" placeholder="18" />
            </label>
          </div>
          <label class="field">
            <span class="field__label">演示文件（可选）</span>
            <input class="input admin__file" name="file" type="file" accept="application/pdf,.pdf" />
            <span class="field__hint">
            只收 <b>PDF</b>。PPT 需先在 PowerPoint 里另存为 PDF 再上传：浏览器无法内嵌预览 pptx，
            转为 PDF 才能翻页。单份不超过 20MB。
            </span>
          </label>
          <label class="field">
            <span class="field__label">外部链接（可选）</span>
            <input class="input" name="fileUrl" placeholder="已经有在线文档链接时填这里，比如腾讯文档、飞书文档" />
          </label>
          <label class="field">
            <span class="field__label">描述</span>
            <textarea class="textarea" name="description" rows="4" placeholder="这次汇报想回答什么问题、用了什么材料、结论是什么。"></textarea>
          </label>
          <div class="field">
            <span class="field__label">可见范围</span>
            <div class="admin__choice">
              <label class="admin__choice-item">
                <input type="radio" name="visibility" value="public" checked />
                <span>
                  <b>所有人可见</b>
                  <i>展板、幻灯片、模型评语与教师纪要都对选课同学开放</i>
                </span>
              </label>
              <label class="admin__choice-item">
                <input type="radio" name="visibility" value="private" />
                <span>
                  <b>仅自己与管理员可见</b>
                  <i>不出现在展板上，只有上传者账号和管理员能打开</i>
                </span>
              </label>
            </div>
          </div>
          <div class="admin__form-actions">
            <span class="field__hint" data-slide-status></span>
            <button class="btn btn--primary" type="submit">发布展位</button>
          </div>
        </form>
      </div>

      <aside class="admin__side">
        <section class="card admin__list-card">
          <header class="admin__panel-head">
            <h2 class="h3">已有展位</h2>
          </header>
          <div class="admin__list" data-slide-list>
            <div class="skeleton" style="height:60px"></div>
          </div>
        </section>
      </aside>
    </div>
  `;

  const form = qs("[data-slide-form]", panel);
  const status = qs("[data-slide-status]", panel);

  async function loadList() {
    const listEl = qs("[data-slide-list]", panel);
    let items = [];
    try {
      const res = await api.get("/api/slides?limit=50");
      items = Array.isArray(res?.items) ? res.items : [];
    } catch {
      items = [];
    }
    if (!items.length) {
      listEl.innerHTML = `<div class="empty">还没有展位。</div>`;
      return;
    }
    listEl.innerHTML = items
      .map(
        (s) => `
      <article class="admin__row admin__row--tight">
        <div class="admin__row-main">
          <div class="admin__row-meta">
            <span class="tag tag--quiet">${esc(s.course || "课程汇报")}</span>
            <span class="meta">${esc(s.term || "")}</span>
            <span class="meta">${esc(s.author || "")}</span>
            ${
              s.visibility === "private"
                ? `<span class="tag tag--warn">仅自己可见</span>`
                : ""
            }
          </div>
          <a class="admin__row-title" href="#/slide/${esc(s.id)}">${esc(s.title)}</a>
        </div>
        <div class="admin__row-actions">
          <button class="btn btn--quiet btn--sm" type="button" data-review="${esc(s.id)}">
            ${s.aiReview ? "重新评语" : "生成评语"}
          </button>
        </div>
      </article>`
      )
      .join("");

    // 评语是异步生成的，直接写库建出来的展位会一直「待评」，这里给个手动补的入口
    listEl.querySelectorAll("[data-review]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "生成中…";
        try {
          await api.post(`/api/slides/${encodeURIComponent(btn.dataset.review)}/review`, {});
          toast("评语已生成");
          loadList();
        } catch (err) {
          toast(err.message || "生成失败", { type: "error" });
          btn.disabled = false;
          btn.textContent = "生成评语";
        }
      });
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const payload = {
      title: String(fd.get("title") || "").trim(),
      course: String(fd.get("course") || ""),
      term: String(fd.get("term") || ""),
      author: String(fd.get("author") || "").trim(),
      slides: Number(fd.get("slides")) || 0,
      fileUrl: String(fd.get("fileUrl") || "").trim(),
      description: String(fd.get("description") || "").trim(),
      visibility: fd.get("visibility") === "private" ? "private" : "public",
    };
    if (!payload.title) {
      status.textContent = "请填写展位标题";
      status.dataset.state = "err";
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    status.textContent = "发布中…";
    status.dataset.state = "";
    try {
      const created = await api.post("/api/slides", payload);

      // 有文件就先建记录拿 id，再把 PDF 传上去；上传失败不影响展位本身
      const file = fd.get("file");
      if (file && file.size) {
        if (file.type && !file.type.includes("pdf")) {
          throw new Error("只收 PDF，请把 PPT 另存为 PDF 再上传");
        }
        status.textContent = "上传演示文件…";
        const res = await fetch(`/api/slides/${encodeURIComponent(created.id)}/file`, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          credentials: "same-origin",
          body: file,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            `展位已发布，但文件没传上去：${data?.error?.message || data?.message || res.status}`
          );
        }
      }

      status.textContent = "已发布";
      status.dataset.state = "ok";
      form.reset();
      toast("展位已发布");
      loadList();
    } catch (err) {
      status.textContent = err.message || "发布失败";
      status.dataset.state = "err";
    } finally {
      btn.disabled = false;
    }
  });

  loadList();
}

/* ————————— 文章管理 ————————— */

async function renderPosts(panel) {
  panel.innerHTML = `
    <div class="admin__split">
      <div class="card admin__form-card">
        <header class="admin__panel-head">
          <h2 class="h3">发布拓展材料</h2>
        </header>
        <form class="admin__form" data-post-form>
          <label class="field">
            <span class="field__label">标题</span>
            <input class="input" name="title" maxlength="120" placeholder="文章或论文标题" />
          </label>
          <div class="admin__form-row">
            <label class="field">
              <span class="field__label">作者 / 来源</span>
              <input class="input" name="author" maxlength="40" placeholder="课程组" />
            </label>
            <label class="field">
              <span class="field__label">标签（逗号分隔，最多 5 个）</span>
              <input class="input" name="tags" placeholder="理论, 政策扩散" />
            </label>
          </div>
          <label class="field">
            <span class="field__label">原文链接（可选）</span>
            <input class="input" name="sourceUrl" placeholder="https://" />
          </label>
          <label class="field">
            <span class="field__label">摘要</span>
            <textarea class="textarea" name="excerpt" rows="2" placeholder="一两句话说明这篇材料解决什么问题，不填则自动截取正文。"></textarea>
          </label>
          <label class="field">
            <span class="field__label">正文（支持 Markdown）</span>
            <textarea class="textarea admin__md" name="body" rows="14" placeholder="## 小标题&#10;&#10;正文内容…"></textarea>
          </label>
          <div class="admin__form-actions">
            <span class="field__hint" data-post-status></span>
            <button class="btn btn--primary" type="submit">发布</button>
          </div>
        </form>
      </div>

      <aside class="admin__side">
        <section class="card admin__list-card">
          <header class="admin__panel-head">
            <h2 class="h3">已发布</h2>
          </header>
          <div class="admin__list" data-post-list>
            <div class="skeleton" style="height:60px"></div>
          </div>
        </section>
      </aside>
    </div>
  `;

  const form = qs("[data-post-form]", panel);
  const status = qs("[data-post-status]", panel);

  async function loadList() {
    const listEl = qs("[data-post-list]", panel);
    let items = [];
    try {
      const res = await api.get("/api/posts?limit=50");
      items = Array.isArray(res?.items) ? res.items : [];
    } catch {
      items = [];
    }
    if (!items.length) {
      listEl.innerHTML = `<div class="empty">还没有发布任何材料。</div>`;
      return;
    }
    listEl.innerHTML = items
      .map(
        (p) => `
      <article class="admin__row admin__row--tight">
        <div class="admin__row-main">
          <div class="admin__row-meta">
            ${(p.tags || []).map((t) => `<span class="tag tag--quiet">${esc(t)}</span>`).join("")}
            <span class="meta">${esc(timeAgo(p.publishedAt))}</span>
          </div>
          <a class="admin__row-title" href="#/post/${esc(p.id)}">${esc(p.title)}</a>
        </div>
      </article>`
      )
      .join("");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    const body = String(fd.get("body") || "").trim();
    if (!title) {
      status.textContent = "请填写标题";
      status.dataset.state = "err";
      return;
    }
    if (!body) {
      status.textContent = "正文不能为空";
      status.dataset.state = "err";
      return;
    }
    const tags = String(fd.get("tags") || "")
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 5);

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    status.textContent = "发布中…";
    status.dataset.state = "";
    try {
      await api.post("/api/posts", {
        title,
        author: String(fd.get("author") || "").trim(),
        tags,
        sourceUrl: String(fd.get("sourceUrl") || "").trim(),
        excerpt: String(fd.get("excerpt") || "").trim(),
        body,
      });
      status.textContent = "已发布";
      status.dataset.state = "ok";
      form.reset();
      toast("已发布到拓展材料");
      loadList();
    } catch (err) {
      status.textContent = err.message || "发布失败";
      status.dataset.state = "err";
    } finally {
      btn.disabled = false;
    }
  });

  loadList();
}

/* ————————— 邀请码 ————————— */

async function renderInvites(panel, me) {
  const isAdmin = me?.role === "admin";

  panel.innerHTML = `
    <div class="admin__split">
      <div class="card">
        <header class="admin__panel-head">
          <h2 class="h3">邀请码</h2>
          ${
            isAdmin
              ? `<button class="btn btn--quiet btn--sm" data-purge type="button">清理停用账号</button>`
              : ""
          }
        </header>

        <div class="invite-maker">
          <input
            class="input"
            data-invite-note
            maxlength="60"
            placeholder="备注（可选），比如「第 3 组」「行管 2201 班」"
          />
          <div class="invite-maker__row">
            <label class="invite-maker__count">
              <span class="field__label">数量</span>
              <input
                class="input"
                type="number"
                min="1"
                max="200"
                step="1"
                value="1"
                inputmode="numeric"
                data-invite-count
              />
            </label>
            <label class="invite-export">
              <input type="checkbox" data-invite-export checked />
              <span>生成后导出这一批表格</span>
            </label>
            <div class="invite-maker__actions">
              <button class="btn btn--primary btn--sm" data-new-invite="student">
                生成学生邀请码
              </button>
              <button class="btn btn--quiet btn--sm" data-new-invite="observer">
                生成观察员邀请码
              </button>
              ${
                isAdmin
                  ? `<button class="btn btn--gold btn--sm" data-new-invite="teacher">生成教师邀请码</button>
                     <button class="btn btn--gold btn--sm" data-new-invite="admin">生成管理员邀请码</button>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="admin__invites" data-invite-list>
          <div class="skeleton" style="height:60px"></div>
        </div>
      </div>

      <aside class="admin__side">
        <section class="card">
          <h2 class="h3" style="margin-bottom:12px">说明</h2>
          <p class="field__hint" style="line-height:1.8">
            邀请码 6 位、一次性。角色由邀请码决定——教师邀请码注册出来的账号
            直接拥有后台权限；<b>管理员</b>邀请码开出的账号权限最高，可以管理账号、签发教师码；
            <b>观察员</b>邀请码注册出来的账号只能浏览案例、展位与材料，
            不能提交作品、参与讨论，也不能用工作台。<br /><br />
            备注只给你自己看，用来记这个码给了谁。生成前会弹一次确认，
            里面写清角色、数量与备注，点错了可以取消。<b>删除</b>会让未使用的码立刻消失，
            已使用的码保留作账号来历，不能删。<br /><br />
            给一个班发码时把<b>数量</b>改成人头数（一次最多 200），
            勾上<b>生成后导出这一批表格</b>，生成完直接下载这一次的码表，CSV 用 Excel 直接打开。<br /><br />
            列表里只留还能用的码和已用的码；<b>停用的空账号</b>（名下没有案例、展位、留言）
            会在打开这一页或「用户管理」时自动清掉，有作品的停用账号会保留。
            ${isAdmin ? "" : "<br /><br />你是教师角色，可以签发学生与观察员邀请码。"}
          </p>
        </section>
      </aside>
    </div>
  `;

  const listEl = qs("[data-invite-list]", panel);
  const noteInput = qs("[data-invite-note]", panel);
  const countInput = qs("[data-invite-count]", panel);
  const exportInput = qs("[data-invite-export]", panel);

  function statusOf(i) {
    if (i.used) return { text: `已使用${i.usedBy ? " · " + i.usedBy : ""}`, cls: "tag--ok" };
    return { text: "未使用", cls: "" };
  }

  async function load() {
    let items = [];
    try {
      const res = await adminApi.invites();
      items = Array.isArray(res?.items) ? res.items : [];
      if (res?.purged?.invites) {
        toast(`已清理 ${res.purged.invites} 个历史作废邀请码`);
      }
    } catch (err) {
      errorBlock(listEl, err, load);
      return;
    }

    if (!items.length) {
      listEl.innerHTML = `<div class="empty">还没有生成邀请码。学生需要凭邀请码才能注册。</div>`;
      return;
    }

    listEl.innerHTML = items
      .map((i) => {
        const st = statusOf(i);
        const locked = i.used;
        return `
      <div class="invite-row${locked ? " is-locked" : ""}" data-code="${esc(i.code)}">
        <div class="invite-row__main">
          <code class="mono invite-row__code">${esc(i.code)}</code>
          <span class="tag tag--quiet">${ROLE_LABEL[i.role] || "学生"}</span>
          ${
            locked
              ? `<span class="meta">${esc(i.note || "无备注")}</span>`
              : `<input class="invite-note-input" data-note value="${esc(i.note || "")}"
                   maxlength="60" placeholder="加备注" />`
          }
        </div>
        <div class="invite-row__side">
          <span class="tag ${st.cls}">${st.text}</span>
          ${
            locked
              ? ""
              : `<button class="btn btn--quiet btn--sm" data-revoke>删除</button>`
          }
        </div>
      </div>`;
      })
      .join("");

    // 备注：失焦或回车时保存
    qsa("[data-note]", listEl).forEach((input) => {
      const save = async () => {
        const row = input.closest("[data-code]");
        const code = row.dataset.code;
        const note = input.value.trim();
        if (note === (input.dataset.saved || "")) return;
        try {
          await adminApi.setInviteNote(code, note);
          input.dataset.saved = note;
          toast("备注已保存");
        } catch (err) {
          toast(err.message || "保存失败", { type: "error" });
        }
      };
      input.dataset.saved = input.value;
      input.addEventListener("blur", save);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          input.blur();
        }
      });
    });

    // 删除：直接把这个码从库里去掉，列表里不留「已作废」的残行
    qsa("[data-revoke]", listEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("[data-code]");
        const code = row.dataset.code;
        const confirmed = await confirmDialog({
          title: `删除邀请码 ${code}？`,
          html: `<p>删除后学生无法再用它注册，这个码也不会再出现在这张列表里。
                 已经用掉的码不会出现在这里——它已经是某个账号的来历，不能删。</p>`,
          confirmText: "删除",
          danger: true,
        });
        if (!confirmed) return;
        btn.disabled = true;
        try {
          await adminApi.deleteInvite(code);
          toast(`邀请码 ${code} 已删除`);
          load();
        } catch (err) {
          toast(err.message || "删除失败", { type: "error" });
          btn.disabled = false;
        }
      });
    });
  }

  // 生成：先弹确认窗，把角色 / 数量 / 备注 / 是否导出摆清楚，避免手滑点成另一种码
  qsa("[data-new-invite]", panel).forEach((btn) => {
    btn.addEventListener("click", async () => {
      const role = btn.dataset.newInvite;
      const label = ROLE_LABEL[role] || "学生";
      const note = noteInput.value.trim();
      const count = Math.min(200, Math.max(1, Number(countInput?.value) || 1));
      const withExport = Boolean(exportInput?.checked);

      const confirmed = await confirmDialog({
        title: `生成 ${count} 个${label}邀请码？`,
        html: `
          <dl class="dialog__facts">
            <div><dt>角色</dt><dd>${esc(label)}${
              role === "teacher"
                ? " · 注册即拥有后台权限"
                : role === "admin"
                  ? " · 注册即拥有全部后台权限"
                  : ""
            }</dd></div>
            <div><dt>数量</dt><dd>${count} 个</dd></div>
            <div><dt>备注</dt><dd>${note ? esc(note) : "（未填）"}</dd></div>
            <div><dt>导出</dt><dd>${
              withExport ? `生成后导出这 ${count} 个码的表格` : "不导出表格"
            }</dd></div>
          </dl>
          ${role === "teacher" ? `<p style="margin-top:12px">教师邀请码会直接开出后台账号，请确认要发给谁。</p>` : ""}
          ${role === "admin" ? `<p style="margin-top:12px">管理员邀请码开出的账号能改别人的角色、签发教师码，权限最高。只发给你完全信任的人。</p>` : ""}
        `,
        confirmText: `确认生成 ${count} 个`,
        cancelText: "取消",
      });
      if (!confirmed) return;

      btn.disabled = true;
      try {
        const res = await adminApi.createInvite(role, note, count);
        const items = Array.isArray(res?.items) && res.items.length
          ? res.items
          : res?.code
            ? [{ code: res.code, role, note, createdAt: res.createdAt }]
            : [];

        if (withExport && items.length) {
          exportInviteCsv(items);
          toast(`已生成 ${items.length} 个${label}邀请码，表格已下载`);
        } else {
          toast(
            count > 1
              ? `已生成 ${res?.count || count} 个${label}邀请码`
              : `${label}邀请码 ${res?.code || ""} 已生成`
          );
        }
        noteInput.value = "";
        load();
      } catch (err) {
        toast(err.message || "生成失败", { type: "error" });
      } finally {
        btn.disabled = false;
      }
    });
  });

  // 清理：作废码早已即删，这里主要收拾停用的空账号 + 早期软删除留下的残行
  qs("[data-purge]", panel)?.addEventListener("click", async () => {
    const confirmed = await confirmDialog({
      title: "清理停用账号？",
      html: `<p>会删除<b>已停用、且名下没有任何内容</b>的账号（没有案例、展位、留言、调研、批注），
             顺手清掉历史作废的邀请码。</p>
             <p style="margin-top:10px">名下有作品的停用账号会保留。删掉的账号无法恢复，
             想留着以后启用的账号请先别停用。</p>`,
      confirmText: "清理",
      danger: true,
    });
    if (!confirmed) return;
    try {
      const res = await adminApi.purge();
      const parts = [];
      if (res?.users) parts.push(`${res.users} 个停用账号`);
      if (res?.invites) parts.push(`${res.invites} 个作废邀请码`);
      toast(parts.length ? `已清理 ${parts.join("、")}` : "没有需要清理的记录");
      if (res?.skipped) {
        toast(`另有 ${res.skipped} 个停用账号名下有作品，已保留`);
      }
      load();
    } catch (err) {
      toast(err.message || "清理失败", { type: "error" });
    }
  });

  load();
}

/** 这一批邀请码的表格：CSV 带 BOM，Excel 双击打开不乱码；字段全部加引号，备注里有逗号也不会串列 */
function exportInviteCsv(items) {
  const rows = [["序号", "邀请码", "角色", "备注", "生成时间"]];
  items.forEach((item, index) => {
    rows.push([
      index + 1,
      item.code,
      ROLE_LABEL[item.role] || "学生",
      item.note || "",
      String(item.createdAt || "").replace("T", " ").slice(0, 16),
    ]);
  });
  const csv =
    "\uFEFF" +
    rows
      .map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  const role = ROLE_LABEL[items[0]?.role] || "邀请码";
  link.href = url;
  link.download = `邀请码-${stamp}-${role}${items.length}个.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ————————— 用户管理（仅 admin） ————————— */

const ROLE_TEXT = ROLE_LABEL;

async function renderUsers(panel) {
  panel.innerHTML = `
    <div class="card">
      <header class="admin__panel-head">
        <h2 class="h3">账号</h2>
        <span class="meta" data-user-counts></span>
      </header>
      <p class="field__hint" data-user-hint hidden style="padding:0 22px"></p>
      <div class="admin__list" data-user-list>
        <div class="skeleton" style="height:80px"></div>
      </div>
    </div>
  `;

  async function load() {
    const listEl = qs("[data-user-list]", panel);
    const countEl = qs("[data-user-counts]", panel);
    const hintEl = qs("[data-user-hint]", panel);
    let data;
    try {
      data = await api.get("/api/admin/users");
    } catch (err) {
      errorBlock(listEl, err, load);
      return;
    }

    const items = data?.items || [];
    const counts = data?.counts || {};
    const purged = data?.purged || {};
    // 默认口令由服务端下发，界面不另写一份（见 functions/api/admin/users/index.js）
    const defaultPassword = data?.defaultPassword || "默认密码";
    countEl.textContent = `管理员 ${counts.admins || 0} · 教师 ${counts.teachers || 0} · 学生 ${
      counts.students || 0
    } · 观察员 ${counts.observers || 0}`;

    if (purged.users) toast(`已自动清理 ${purged.users} 个停用的空账号`);

    if (purged.skipped) {
      hintEl.hidden = false;
      hintEl.textContent = `另有 ${purged.skipped} 个停用账号名下有作品（案例、展位或留言），为了不连带删掉内容，它们没有自动清理。`;
    } else {
      hintEl.hidden = true;
    }

    if (!items.length) {
      listEl.innerHTML = `<div class="empty">还没有账号。</div>`;
      return;
    }

    listEl.innerHTML = items
      .map(
        (u) => `
      <article class="admin__row" data-user="${u.id}" data-username="${esc(u.username)}">
        <div class="admin__row-main">
          <div class="admin__row-meta">
            <span class="user-badge" data-role="${esc(u.role)}">${ROLE_TEXT[u.role] || u.role}</span>
            ${u.isSelf ? `<span class="tag tag--quiet">当前账号</span>` : ""}
            ${u.status === "disabled" ? `<span class="tag tag--warn">已停用</span>` : ""}
          </div>
          <div class="admin__row-title" style="cursor:default">${esc(u.displayName)}</div>
          <div class="meta">
            ${esc(u.username)} · 注册于 ${esc(formatDate(u.createdAt))}
            ${u.lastLoginAt ? ` · 最近登录 ${esc(timeAgo(u.lastLoginAt))}` : " · 从未登录"}
          </div>
        </div>
        <div class="admin__row-actions">
          <select class="select admin__role-select" data-role-select ${u.isSelf ? "disabled" : ""}>
            ${["student", "teacher", "admin"]
              .map(
                (r) =>
                  `<option value="${r}"${r === u.role ? " selected" : ""}>${ROLE_TEXT[r]}</option>`
              )
              .join("")}
          </select>
          ${
            u.isSelf
              ? ""
              : `<button class="btn btn--quiet btn--sm" data-reset-password>重置密码</button>
                 <button class="btn ${u.status === "disabled" ? "btn--ghost" : "btn--quiet"} btn--sm" data-toggle-status data-status="${
                   u.status === "disabled" ? "active" : "disabled"
                 }">${u.status === "disabled" ? "启用" : "停用"}</button>`
          }
        </div>
      </article>`
      )
      .join("");

    qsa("[data-role-select]", listEl).forEach((sel) => {
      sel.addEventListener("change", async () => {
        const row = sel.closest("[data-user]");
        const id = row.dataset.user;
        const role = sel.value;
        sel.disabled = true;
        try {
          await api.patch(`/api/admin/users/${id}`, { role });
          toast(`已改为${ROLE_TEXT[role]}`);
          load();
        } catch (err) {
          toast(err.message || "修改失败", { type: "error" });
          load();
        }
      });
    });

    qsa("[data-toggle-status]", listEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("[data-user]");
        const id = row.dataset.user;
        const username = row.dataset.username || "该账号";
        const status = btn.dataset.status;

        if (status === "disabled") {
          // 停用会让账号立刻失效；名下没内容的账号还会在下次打开本页时被自动清掉，
          // 这两个后果都写进确认窗，别让人以为停用只是「临时藏一下」
          const confirmed = await confirmDialog({
            title: `停用账号 ${username}？`,
            html: `<p>停用后该账号立刻无法登录。</p>
                   <p style="margin-top:10px">如果它名下<b>没有任何内容</b>（没有案例、展位、留言、调研、批注），
                   下次打开这一页时会被自动清理，删掉就找不回来了。</p>`,
            confirmText: "停用",
            danger: true,
          });
          if (!confirmed) return;
        }

        btn.disabled = true;
        try {
          await api.patch(`/api/admin/users/${id}`, { status });
          toast(status === "disabled" ? "账号已停用" : "账号已启用");
          load();
        } catch (err) {
          toast(err.message || "操作失败", { type: "error" });
          btn.disabled = false;
        }
      });
    });

    qsa("[data-reset-password]", listEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("[data-user]");
        const id = row.dataset.user;
        const username = row.dataset.username || "该账号";

        // 重置是个不可撤销的动作：旧密码连自己都恢复不了，把它和「会被踢下线」都写清楚
        const confirmed = await confirmDialog({
          title: `重置 ${username} 的密码？`,
          html: `<p>密码会改成默认口令 <b>${esc(defaultPassword)}</b>，请当面或私下告知本人，
                   并提醒尽快到「我的」页面改成自己的密码。</p>
                 <p style="margin-top:10px">该账号当前所有设备的登录会立刻失效，需要用新口令重新登录。</p>`,
          confirmText: "重置密码",
          danger: true,
        });
        if (!confirmed) return;

        btn.disabled = true;
        try {
          const res = await api.patch(`/api/admin/users/${id}`, { resetPassword: true });
          toast(`已重置为 ${res?.defaultPassword || defaultPassword}，请提醒本人尽快改密码`);
          load();
        } catch (err) {
          toast(err.message || "重置失败", { type: "error" });
          btn.disabled = false;
        }
      });
    });
  }

  load();
}

/* ————————— 材料批阅 ————————— */

const WORK_STATUS = {
  submitted: { text: "待批阅", cls: "tag--warn" },
  returned: { text: "已退回", cls: "tag--err" },
  reviewed: { text: "已批阅", cls: "tag--ok" },
  archived: { text: "已归档", cls: "tag--quiet" },
};

const WORK_VERDICT = {
  excellent: { text: "优秀", cls: "tag--ok" },
  pass: { text: "通过", cls: "tag--ok" },
  return: { text: "退回", cls: "tag--err" },
};

function fileSizeText(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/**
 * 留档导出区：一类一个按钮，点下去在浏览器里打 ZIP（服务端只出清单与附件）。
 * 固定类型的页签（政治学原理 / 地方政府创新）只放这一类的按钮。
 * 通用「材料批阅」页签不再列特殊类型——它们只在各自的独立页签里导出。
 */
function worksExportMarkup(lockedKind) {
  const kinds = lockedKind
    ? WORK_KINDS.filter((k) => k.value === lockedKind)
    : WORK_KINDS.filter((k) => !SPECIAL_WORK_KINDS.includes(k.value));
  return `
    <section class="works-export" data-export>
      <div class="works-export__head">
        <div class="works-export__intro">
          <div class="eyebrow">留档导出</div>
          <p class="works-export__hint">
            按类型把整类材料打成一个 ZIP：每份材料一个文件夹，附件原样放进去，另附一份清单 CSV；不受下方筛选影响。
          </p>
        </div>
        <label class="works-export__scope">
          <input type="checkbox" data-export-archived />
          <span>含已归档</span>
        </label>
      </div>

      <div class="works-export__grid${kinds.length === 1 ? " works-export__grid--single" : ""}">
        ${kinds
          .map(
            (k) => `
          <button class="works-export__kind" type="button" data-export-kind="${k.value}" disabled>
            <span class="works-export__kind-label">${esc(k.label)}</span>
            <span class="works-export__kind-count" data-export-count="${k.value}">读取中</span>
            <span class="works-export__kind-action">导出 ZIP</span>
          </button>`
          )
          .join("")}
      </div>

      <p class="works-export__status" data-export-status role="status" aria-live="polite"></p>
    </section>
  `;
}

/* —————— 提交截止时间设置 —————— */

function worksDeadlinesMarkup(lockedKind) {
  const hint = lockedKind
    ? "设置这类材料的提交截止时间，精确到分钟；到所选分钟结束前仍可提交。未设置表示不限制。"
    : "按课程设置材料提交的截止时间，精确到分钟；到所选分钟结束前仍可提交。未设置表示不限制。";
  return `
    <section class="works-deadlines" data-deadlines>
      <div class="works-export__head">
        <div class="works-export__intro">
          <div class="eyebrow">提交截止时间</div>
          <p class="works-deadlines__hint">${hint}</p>
        </div>
      </div>
      <div class="works-deadlines__list" data-deadline-list>
        <div class="skeleton" style="height:64px"></div>
      </div>
      <p class="works-export__status" data-deadline-status role="status" aria-live="polite"></p>
    </section>
  `;
}

function deadlineStateText(item) {
  if (!item?.deadline) return "未设置（不限时间）";
  return deadlinePassed(item.deadline)
    ? `已截止 · ${formatDeadline(item.deadline)}`
    : `当前 ${formatDeadline(item.deadline)}（${remainingText(item.deadline)}）`;
}

/**
 * 通用材料批阅页签只显示各门课程的截止时间；政治学原理 / 地方政府创新页签只显示各自那条。
 * 数据来自 /api/works/deadlines，可设置项由服务端的 DEADLINE_TARGETS 决定。
 */
async function mountWorksDeadlines(host, lockedKind) {
  const list = qs("[data-deadline-list]", host);
  const status = qs("[data-deadline-status]", host);

  let data = null;
  try {
    data = await worksApi.deadlines();
  } catch (err) {
    list.innerHTML = `<div class="empty" data-tone="err">${esc(err.message || "提交截止时间没读出来")}</div>`;
    return;
  }
  if (!data?.ready) {
    list.innerHTML = `<p class="field__hint" style="margin:0">提交截止时间需要先执行 0016 迁移后才能设置。</p>`;
    return;
  }

  const initial = (Array.isArray(data.items) ? data.items : []).filter((item) =>
    lockedKind ? item.type === "kind" && item.kind === lockedKind : item.type === "course"
  );
  if (!initial.length) {
    list.innerHTML = `<p class="field__hint" style="margin:0">这里没有可设置截止时间的对象。</p>`;
    return;
  }

  let states = initial.map((it) => ({ ...it }));

  const paint = () => {
    list.innerHTML = states
      .map((item) => {
        const passed = Boolean(item.deadline) && deadlinePassed(item.deadline);
        return `
        <div class="works-deadline" data-deadline-row="${esc(item.key)}">
          <div class="works-deadline__main">
            <span class="works-deadline__label">${esc(item.label)}</span>
            <span class="works-deadline__state" data-deadline-state data-state="${
              passed ? "passed" : ""
            }">${esc(deadlineStateText(item))}</span>
          </div>
          <input class="input works-deadline__input" type="datetime-local" step="60"
            value="${esc(isoToLocalInput(item.deadline))}" data-deadline-input
            aria-label="${esc(item.label)}提交截止时间" />
          <div class="works-deadline__actions">
            <button class="btn btn--primary btn--sm" type="button" data-deadline-save>保存</button>
            <button class="btn btn--quiet btn--sm" type="button" data-deadline-clear ${
              item.deadline ? "" : "disabled"
            }>清除</button>
          </div>
        </div>`;
      })
      .join("");
    attachHandlers();
  };

  const attachHandlers = () => {
    for (const row of qsa("[data-deadline-row]", list)) {
      const key = row.dataset.deadlineRow;
      const item = states.find((s) => s.key === key);
      const input = qs("[data-deadline-input]", row);
      const saveBtn = qs("[data-deadline-save]", row);
      const clearBtn = qs("[data-deadline-clear]", row);

      const applyResponse = (res, message) => {
        const fresh = Array.isArray(res?.items) ? res.items : [];
        states = states.map((s) => fresh.find((f) => f.key === s.key) || s);
        paint();
        status.textContent = message;
        status.dataset.state = "ok";
      };

      saveBtn.addEventListener("click", async () => {
        if (!input.value) {
          status.textContent = "请先选择截止时间，再保存。";
          status.dataset.state = "err";
          return;
        }
        const iso = localInputToIso(input.value);
        if (!iso) {
          status.textContent = "截止时间格式不对。";
          status.dataset.state = "err";
          return;
        }
        saveBtn.disabled = true;
        try {
          const res = await adminApi.setWorkDeadline(key, iso);
          const label = item?.label || "该课程";
          applyResponse(res, `已保存 ${label} 的提交截止时间：${formatDeadline(iso)}`);
          toast(`已设置${label}提交截止时间：${formatDeadline(iso)}`);
        } catch (err) {
          status.textContent = err.message || "保存失败，请稍后重试";
          status.dataset.state = "err";
          saveBtn.disabled = false;
        }
      });

      clearBtn.addEventListener("click", async () => {
        if (!item?.deadline) return;
        const yes = await confirmDialog({
          title: `清除「${item.label}」的提交截止时间？`,
          html: `<p>清除后，${esc(item.label)}的材料恢复不限时间，学生可以继续提交。</p>`,
          confirmText: "清除截止时间",
          danger: true,
        });
        if (!yes) return;
        clearBtn.disabled = true;
        try {
          const res = await adminApi.setWorkDeadline(key, null);
          applyResponse(res, `已清除 ${item.label} 的提交截止时间`);
          toast(`已清除${item.label}的提交截止时间`);
        } catch (err) {
          status.textContent = err.message || "清除失败，请稍后重试";
          status.dataset.state = "err";
          clearBtn.disabled = false;
        }
      });
    }
  };

  paint();
}

async function renderWorksQueue(panel, options = {}) {
  const lockedKind = options.kind || "";
  const title = options.title || "材料批阅";
  const hint =
    options.hint ||
    "学生交上来的材料在这里审。三档结论（优秀 / 通过 / 退回）+ 一句评语；勾「放上展示板」后作品出现在课堂展示板上；评语是否一同公开由下方开关决定。";
  const filters = { course: "", term: "", kind: lockedKind, status: "submitted" };

  panel.innerHTML = `
    <div class="card works-queue">
      <header class="admin__section-head">
        <h3 class="h3">${esc(title)}</h3>
        <p class="field__hint">${esc(hint)}</p>
      </header>

      ${worksDeadlinesMarkup(lockedKind)}
      ${worksExportMarkup(lockedKind)}

      <div class="works-queue__filters${lockedKind ? " works-queue__filters--3" : ""}">
        <select class="select" data-f-course>
          <option value="">全部课程</option>
          ${COURSES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
        </select>
        <select class="select" data-f-term>
          <option value="">全部学期</option>
          ${TERMS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}
        </select>
        ${
          lockedKind
            ? ""
            : `<select class="select" data-f-kind>
                <option value="">全部类型</option>
                ${WORK_KINDS.map((k) => `<option value="${k.value}">${k.label}</option>`).join("")}
              </select>`
        }
        <select class="select" data-f-status>
          <option value="">全部状态</option>
          <option value="submitted" selected>待批阅</option>
          <option value="returned">已退回</option>
          <option value="reviewed">已批阅</option>
          <option value="archived">已归档</option>
        </select>
      </div>

      <div class="works-queue__list" data-queue-list>
        <div class="skeleton" style="height:120px"></div>
      </div>
    </div>
  `;

  const listHost = qs("[data-queue-list]", panel);
  mountWorksDeadlines(qs("[data-deadlines]", panel), lockedKind);

  /* —— 留档导出 —— */
  const exportStatus = qs("[data-export-status]", panel);
  const exportArchived = qs("[data-export-archived]", panel);
  const exportButtons = qsa("[data-export-kind]", panel);
  let exportSummary = [];
  let exportBusy = false;

  const paintExportCounts = () => {
    for (const btn of exportButtons) {
      const bucket = exportSummary.find((b) => b.kind === btn.dataset.exportKind);
      const count = bucket
        ? Number(exportArchived.checked ? bucket.total : bucket.active) || 0
        : 0;
      const countEl = qs("[data-export-count]", btn);
      if (countEl) countEl.textContent = count ? `${count} 份` : "暂无";
      btn.disabled = exportBusy || count <= 0;
    }
  };

  const loadExportSummary = async () => {
    try {
      const res = await worksApi.summary();
      exportSummary = Array.isArray(res?.kinds) ? res.kinds : [];
      paintExportCounts();
    } catch (err) {
      exportStatus.textContent = `导出统计没读出来：${err.message || "请稍后重试"}`;
      exportStatus.dataset.state = "err";
    }
  };

  const runExport = async (btn) => {
    const kind = btn.dataset.exportKind;
    const meta = WORK_KINDS.find((k) => k.value === kind);
    const includeArchived = exportArchived.checked;
    exportBusy = true;
    paintExportCounts();
    exportStatus.dataset.state = "";
    exportStatus.textContent = "正在读取材料清单…";

    try {
      const result = await exportWorkKind(kind, {
        kindLabel: meta?.label || "",
        includeArchived,
        onProgress: (p) => {
          if (p.phase === "list") {
            exportStatus.textContent = p.total
              ? `正在读取材料清单… ${p.loaded} / ${p.total} 份`
              : `正在读取材料清单… ${p.loaded} 份`;
          } else if (p.phase === "plan") {
            exportStatus.textContent = `共 ${p.items} 份材料、${p.files} 个附件（约 ${fileSizeText(
              p.bytes
            )}），开始打包…`;
          } else if (p.phase === "files") {
            exportStatus.textContent = `正在打包 ${p.done} / ${p.total}${
              p.name ? `：${p.name}` : ""
            }`;
          }
        },
      });

      downloadBlob(result.blob, result.fileName);
      exportStatus.textContent = `已导出 ${result.count} 份材料、${result.fileCount} 个附件（${fileSizeText(
        result.blob.size
      )}）。${
        result.failures.length
          ? `有 ${result.failures.length} 个附件没取回，包内「未打包文件.txt」列了名字。`
          : ""
      }`;
      exportStatus.dataset.state = result.failures.length ? "warn" : "ok";
      toast(`已下载 ${result.fileName}`);
    } catch (err) {
      exportStatus.textContent = err.message || "导出失败，请稍后重试";
      exportStatus.dataset.state = "err";
    } finally {
      exportBusy = false;
      paintExportCounts();
    }
  };

  exportButtons.forEach((btn) => btn.addEventListener("click", () => runExport(btn)));
  exportArchived.addEventListener("change", paintExportCounts);
  loadExportSummary();

  const load = async () => {
    listHost.innerHTML = `<div class="skeleton" style="height:120px"></div>`;
    let items = [];
    try {
      const res = await worksApi.queue({
        course: filters.course,
        term: filters.term,
        kind: filters.kind,
        status: filters.status,
        limit: 100,
      });
      items = Array.isArray(res?.items) ? res.items : [];
      if (res?.storage === "kv") {
        listHost.dataset.storage = "kv";
      }
    } catch (err) {
      errorBlock(listHost, err, load);
      return;
    }

    if (!items.length) {
      listHost.innerHTML = `<div class="empty">这个筛选下没有材料。</div>`;
      return;
    }

    listHost.innerHTML = `
      ${listHost.dataset.storage === "kv" ? `<div class="works-queue__banner">附件目前暂存在 KV（总量约 1GB，还要和登录会话共用）。R2 开通并配上 FILES 绑定后会自动改存 R2，代码不用动。</div>` : ""}
      <div class="works-queue__count meta">${items.length} 份</div>
      ${items
        .map((w) => {
          const status = WORK_STATUS[w.status] || WORK_STATUS.submitted;
          const verdict = WORK_VERDICT[w.verdict];
          return `
          <article class="works-queue__row" data-work-row="${esc(w.id)}">
            <div class="works-queue__row-main">
              <div class="works-queue__row-meta">
                <span class="tag tag--quiet">${esc(w.kindLabel || "材料")}</span>
                ${w.course ? `<span class="meta">${esc(w.course)}</span>` : ""}
                ${w.term ? `<span class="meta mono">${esc(w.term)}</span>` : ""}
                <span class="tag ${status.cls}">${status.text}</span>
                ${verdict ? `<span class="tag ${verdict.cls}">${esc(verdict.text)}</span>` : ""}
                ${w.featured ? `<span class="tag tag--warn">已展出</span>` : ""}
              </div>
              <button class="works-queue__row-title" type="button" data-open="${esc(w.id)}">
                ${esc(w.title)}
              </button>
              <div class="meta">
                ${esc(w.author)}${w.groupName ? ` · ${esc(w.groupName)}` : ""} ·
                ${(w.files || []).length} 个附件 ·
                ${esc((w.createdAt || "").slice(0, 10))}
              </div>
            </div>
            <div class="works-queue__row-side">
              <a class="btn btn--quiet btn--sm" href="#/works/${esc(w.id)}">打开</a>
            </div>
          </article>`;
        })
        .join("")}
    `;

    listHost.querySelectorAll("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => openReview(btn.dataset.open));
    });
  };

  const openReview = async (id) => {
    listHost.innerHTML = `<div class="skeleton" style="height:200px"></div>`;
    let work = null;
    try {
      work = await worksApi.detail(id);
    } catch (err) {
      listHost.innerHTML = `<div class="empty">${esc(err.message || "读不出来")}</div>`;
      return;
    }

    const files = work.files || [];
    const verdict = work.verdict || "pass";

    listHost.innerHTML = `
      <button class="btn btn--quiet btn--sm" type="button" data-back>← 回到队列</button>

      <article class="work-review">
        <header class="work-review__head">
          <div class="meta">
            <span class="tag tag--quiet">${esc(work.kindLabel || "材料")}</span>
            ${work.course ? `<span class="meta">${esc(work.course)}</span>` : ""}
            ${work.term ? `<span class="meta mono">${esc(work.term)}</span>` : ""}
          </div>
          <h4 class="work-review__title">${esc(work.title)}</h4>
          <div class="meta">
            ${esc(work.author)}${work.groupName ? ` · ${esc(work.groupName)}` : ""}
            ${work.members ? ` · ${esc(work.members)}` : ""}
            · ${esc((work.createdAt || "").slice(0, 10))} 交
          </div>
        </header>

        ${work.summary ? `<div class="work-review__summary">${esc(work.summary)}</div>` : ""}

        <section class="work-review__files">
          <div class="work-review__files-head">
            <span class="eyebrow">附件${files.length ? ` · ${files.length}` : ""}</span>
            ${files.length ? `<span class="meta">PDF 可原地预览；下载会存成原文件</span>` : ""}
          </div>

          ${
            files.length
              ? files
                  .map(
                    (f) => `
            <div class="work-review__file">
              <div class="work-review__file-main">
                <a class="work-review__file-name" href="${workFiles.url(f.id)}"
                  target="_blank" rel="noopener noreferrer">${esc(f.name)}</a>
                <span class="work-review__file-size mono">${fileSizeText(f.size)}</span>
              </div>
              <a class="btn btn--quiet btn--sm work-review__download"
                href="${workFiles.downloadUrl(f.id)}" download
                aria-label="下载 ${esc(f.name)}">下载</a>
            </div>`
                  )
                  .join("")
              : `<p class="meta">没有附件</p>`
          }

          ${
            (work.links || []).length
              ? `<div class="work-review__links">
                  <span class="eyebrow">在线文档</span>
                  ${(work.links || [])
                    .map(
                      (l) =>
                        `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(
                          l.title || l.url
                        )}</a>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </section>

        <div data-preview-host></div>

        <form class="work-review__form" data-review-form>
          <div class="work-review__verdicts">
            ${["excellent", "pass", "return"]
              .map(
                (v) => `
              <label class="work-review__verdict">
                <input type="radio" name="verdict" value="${v}" ${v === verdict ? "checked" : ""} />
                <span>${WORK_VERDICT[v].text}</span>
              </label>`
              )
              .join("")}
          </div>

          <label class="field">
            <span class="field__label">评语</span>
            <textarea class="textarea" name="comment" rows="4"
              placeholder="说说好在哪、哪里还可以往前走一步。退回时写清要改什么。">${esc(
                work.comment || ""
              )}</textarea>
          </label>

          <div class="work-review__toggles">
            <label class="admin__choice-item">
              <input type="checkbox" name="featured" ${work.featured ? "checked" : ""} />
              <span>放上课堂展示板</span>
            </label>
            <label class="admin__choice-item">
              <input type="checkbox" name="commentPublic" ${work.commentPublic ? "checked" : ""} />
              <span>评语随作品一起公开</span>
            </label>
          </div>

          <div class="work-review__actions">
            <span class="field__hint" data-review-status></span>
            <button class="btn btn--primary btn--sm" type="submit">保存批阅</button>
          </div>
        </form>
      </article>
    `;

    listHost.querySelector("[data-back]").addEventListener("click", load);
    mountDocPreview(listHost.querySelector("[data-preview-host]"), files, { compact: true });

    const form = qs("[data-review-form]", listHost);
    const statusText = qs("[data-review-status]", listHost);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const payload = {
        verdict: String(fd.get("verdict") || ""),
        comment: String(fd.get("comment") || "").trim(),
        featured: fd.get("featured") === "on",
        commentPublic: fd.get("commentPublic") === "on",
      };
      if (!payload.comment) {
        statusText.textContent = "批阅要留一句评语";
        statusText.dataset.state = "err";
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      statusText.textContent = "保存中…";
      statusText.dataset.state = "";
      try {
        await worksApi.review(id, payload);
        toast(
          payload.verdict === "return"
            ? "已退回，学生那边会看到评语"
            : payload.featured
              ? "已批阅并展出"
              : "已批阅"
        );
        load();
      } catch (err) {
        statusText.textContent = err.message || "保存失败";
        statusText.dataset.state = "err";
        btn.disabled = false;
      }
    });
  };

  panel.querySelectorAll("[data-f-course]").forEach((node) =>
    node.addEventListener("change", () => {
      filters.course = node.value;
      load();
    })
  );
  panel.querySelectorAll("[data-f-term]").forEach((node) =>
    node.addEventListener("change", () => {
      filters.term = node.value;
      load();
    })
  );
  panel.querySelectorAll("[data-f-kind]").forEach((node) =>
    node.addEventListener("change", () => {
      filters.kind = node.value;
      load();
    })
  );
  panel.querySelectorAll("[data-f-status]").forEach((node) =>
    node.addEventListener("change", () => {
      filters.status = node.value;
      load();
    })
  );

  load();
}

/* ————————— MPA 作业批阅 ————————— */

const HW_STATUS = {
  draft: { text: "暂存", cls: "tag--quiet" },
  submitted: { text: "待批阅", cls: "tag--warn" },
  graded: { text: "已批阅", cls: "tag--ok" },
};

function hwScoreBadge(score, { large = false } = {}) {
  if (score === null || score === undefined) return "";
  return `<span class="hw-score-badge${large ? " hw-score-badge--lg" : ""}">${Number(
    score
  )}<small>/10</small></span>`;
}

function hwExcerpt(text, limit = 90) {
  const line = String(text || "").trim().split("\n")[0];
  return line.length > limit ? `${line.slice(0, limit)}…` : line || "（没有题干）";
}

/**
 * MPA 作业批阅：队列 → 单份批阅。
 * 与材料批阅的区别是评分制：0–10 一个数字，评语可选，点「完成批阅」即结束，
 * 不做三档结论、不做展出。
 */
async function renderHomeworkQueue(panel) {
  const filters = { status: "submitted", q: "" };

  panel.innerHTML = `
    <div class="card hw-queue">
      <header class="admin__section-head">
        <h3 class="h3">MPA 作业批阅</h3>
        <p class="field__hint">
          学生从首页地图下方的作业气泡提交，姓名、学号、日期与题干由学生手填。
          按 0–10 分给分，评语可留可不留；点「完成批阅」后学生那边立刻能看到分数。
        </p>
      </header>

      <div class="hw-queue__filters">
        <div class="hw-queue__status" role="group" aria-label="按状态筛选">
          <button class="chip is-on" type="button" data-f-status="submitted">待批阅</button>
          <button class="chip" type="button" data-f-status="graded">已批阅</button>
          <button class="chip" type="button" data-f-status="">全部</button>
        </div>
        <input class="input hw-queue__search" data-f-q maxlength="40"
          placeholder="按姓名或学号找" aria-label="按姓名或学号搜索" />
      </div>

      <div class="hw-queue__list" data-queue-list>
        <div class="skeleton" style="height:120px"></div>
      </div>
    </div>
  `;

  const listHost = qs("[data-queue-list]", panel);

  const load = async () => {
    listHost.innerHTML = `<div class="skeleton" style="height:120px"></div>`;
    let res = null;
    try {
      res = await homeworkApi.queue({ status: filters.status, q: filters.q, limit: 100 });
    } catch (err) {
      errorBlock(listHost, err, load);
      return;
    }

    const items = Array.isArray(res?.items) ? res.items : [];
    const counts = res?.counts || {};
    setHomeworkBadge(counts.submitted);

    if (!items.length) {
      listHost.innerHTML = `<div class="empty">${
        filters.q ? "没有匹配的姓名或学号。" : "这个筛选下没有作业。"
      }</div>`;
      return;
    }

    listHost.innerHTML = `
      <div class="hw-queue__count meta">
        ${items.length} 份 · 待批阅 ${Number(counts.submitted) || 0} 份 · 已批阅 ${
          Number(counts.graded) || 0
        } 份
      </div>
      ${items
        .map((item) => {
          const status = HW_STATUS[item.status] || HW_STATUS.submitted;
          return `
          <article class="hw-queue__row">
            <div class="hw-queue__row-main">
              <div class="hw-queue__row-meta">
                <span class="hw-queue__who">
                  <b>${esc(item.studentName)}</b>
                  <span class="mono">学号 ${esc(item.studentNo)}</span>
                </span>
                <span class="tag ${status.cls}">${status.text}</span>
                <span class="meta mono">${esc(item.date)}</span>
                <span class="meta">答案 ${Number(item.bodyLength) || 0} 字符</span>
              </div>
              <button class="hw-queue__row-title" type="button" data-open="${esc(item.id)}">
                ${esc(hwExcerpt(item.problemExcerpt))}
              </button>
              <div class="meta">
                账号 ${esc(item.authorName)} · ${esc(timeAgo(item.createdAt))}交${
                  item.updatedAt ? " · 交后改过" : ""
                }
              </div>
            </div>
            <div class="hw-queue__row-side">
              ${hwScoreBadge(item.score)}
              <button class="btn btn--quiet btn--sm" type="button" data-open="${esc(item.id)}">
                ${item.status === "graded" ? "改分" : "批阅"}
              </button>
            </div>
          </article>`;
        })
        .join("")}
    `;

    listHost.querySelectorAll("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => openReview(btn.dataset.open));
    });
  };

  const openReview = async (id) => {
    listHost.innerHTML = `<div class="skeleton" style="height:220px"></div>`;
    let item = null;
    try {
      item = await homeworkApi.detail(id);
    } catch (err) {
      listHost.innerHTML = `<div class="empty">${esc(err.message || "读不出来")}</div>`;
      return;
    }

    const status = HW_STATUS[item.status] || HW_STATUS.submitted;
    const initialScore =
      item.score === null || item.score === undefined ? null : Number(item.score);

    listHost.innerHTML = `
      <button class="btn btn--quiet btn--sm" type="button" data-back>← 回到队列</button>

      <article class="hw-grading">
        <header class="hw-grading__head">
          <div class="hw-grading__who">
            <b>${esc(item.studentName)}</b>
            <span class="mono">学号 ${esc(item.studentNo)}</span>
          </div>
          <div class="hw-grading__meta">
            <span class="tag ${status.cls}">${status.text}</span>
            <span class="meta mono">${esc(item.date)} 的作业</span>
            <span class="meta">账号 ${esc(item.authorName)}</span>
            <span class="meta">${esc(
              String(item.createdAt || "").replace("T", " ").slice(0, 16)
            )} 交</span>
            ${
              item.updatedAt
                ? `<span class="meta">${esc(
                    String(item.updatedAt || "").replace("T", " ").slice(0, 16)
                  )} 改过</span>`
                : ""
            }
          </div>
        </header>

        <section class="hw-prompt">
          <div class="eyebrow">题干</div>
          <p class="hw-prompt__text">${esc(item.problem)}</p>
        </section>

        <div class="hw-grading__body md">${renderMarkdown(item.body)}</div>

        <form class="hw-grade" data-grade-form>
          <div class="hw-score">
            <div class="hw-score__head">
              <span class="field__label">评分</span>
              <span class="hw-score__readout">
                <b data-score-value>${initialScore === null ? "—" : initialScore}</b><span>/ 10</span>
              </span>
            </div>
            <div class="hw-score__chips" role="group" aria-label="0 到 10 分">
              ${Array.from({ length: 11 }, (_, n) => {
                const on = initialScore === n;
                return `<button class="hw-score__chip${on ? " is-on" : ""}" type="button"
                  data-score="${n}" aria-pressed="${on}">${n}</button>`;
              }).join("")}
            </div>
            <p class="field__hint">点一个数字给分，0–10 共 11 档。评语可留可不留。</p>
          </div>

          <label class="field">
            <span class="field__label">评语（可选）</span>
            <textarea class="textarea" name="comment" rows="4" maxlength="2000"
              placeholder="写清好在哪、哪里还可以往前走一步。不写也能直接点完成。">${esc(
                item.comment || ""
              )}</textarea>
          </label>

          <div class="hw-grade__actions">
            <span class="field__hint" data-grade-status>${
              item.status === "graded" ? "已批阅，可以改分或补评语。" : "给完分点完成。"
            }</span>
            <button class="btn btn--primary" type="submit">
              ${item.status === "graded" ? "更新批阅" : "完成批阅"}
            </button>
          </div>
        </form>
      </article>
    `;

    listHost.querySelector("[data-back]").addEventListener("click", load);

    let score = initialScore;
    const valueEl = qs("[data-score-value]", listHost);
    const chips = qsa("[data-score]", listHost);
    chips.forEach((btn) => {
      btn.addEventListener("click", () => {
        score = Number(btn.dataset.score);
        valueEl.textContent = String(score);
        chips.forEach((node) => {
          const on = node === btn;
          node.classList.toggle("is-on", on);
          node.setAttribute("aria-pressed", String(on));
        });
      });
    });

    const form = qs("[data-grade-form]", listHost);
    const statusText = qs("[data-grade-status]", listHost);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (score === null) {
        statusText.textContent = "先给一个 0–10 的分数";
        statusText.dataset.state = "err";
        return;
      }
      const comment = String(new FormData(form).get("comment") || "").trim();
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      statusText.textContent = "保存中…";
      statusText.dataset.state = "";
      try {
        await homeworkApi.review(item.id, { score, comment });
        toast(`已批阅：${score} / 10`);
        await load();
      } catch (err) {
        statusText.textContent = err.message || "保存失败";
        statusText.dataset.state = "err";
        btn.disabled = false;
      }
    });
  };

  qsa("[data-f-status]", panel).forEach((btn) => {
    btn.addEventListener("click", () => {
      qsa("[data-f-status]", panel).forEach((node) => node.classList.toggle("is-on", node === btn));
      filters.status = btn.dataset.fStatus;
      load();
    });
  });

  const search = qs("[data-f-q]", panel);
  search.addEventListener(
    "input",
    debounce(() => {
      filters.q = search.value.trim();
      load();
    }, 320)
  );

  load();
}

/* ————————— 师生互联 ————————— */

const QA_TAG = {
  open: { text: "待回复", cls: "tag--warn" },
  replied: { text: "已回复", cls: "tag--ok" },
};

const OH_TAG = {
  pending: { text: "待批复", cls: "tag--warn" },
  confirmed: { text: "已确认", cls: "tag--ok" },
  declined: { text: "已婉拒", cls: "tag--quiet" },
  cancelled: { text: "已撤回", cls: "tag--quiet" },
  done: { text: "已完成", cls: "tag--quiet" },
};

function slotText(slot) {
  const hour = Number(String(slot || "").slice(0, 2));
  if (!Number.isFinite(hour)) return String(slot || "");
  return `${String(hour).padStart(2, "0")}:00–${String(hour + 1).padStart(2, "0")}:00`;
}

function dayText(days, value) {
  const hit = (days || []).find((d) => d.value === value);
  return hit ? hit.label : value;
}

let connectDays = [];
let connectSlots = [];
let connectBooked = [];

async function renderConnectPanel(panel) {
  panel.innerHTML = `
    <div class="card connect-admin" data-qa-block>
      <div class="connect-admin__head">
        <div>
          <h3 class="h3">提问</h3>
          <p class="field__hint">一对一私信：只有提问的同学与老师看得到，不进公开留言。</p>
        </div>
        <div class="connect-admin__filters">
          <select class="select" data-qa-filter>
            <option value="staff" selected>待我回复</option>
            <option value="student">已回复</option>
            <option value="">全部</option>
          </select>
        </div>
      </div>
      <div class="connect-admin__list" data-qa-list>
        <div class="skeleton" style="height:100px"></div>
      </div>
    </div>

    <div class="card connect-admin" data-oh-block>
      <div class="connect-admin__head">
        <div>
          <h3 class="h3">office hour 预约</h3>
          <p class="field__hint">
            同学只提交期望日期与时段，具体时间由这里批复。同一时段只能确认一条，已占用会标出来。
          </p>
        </div>
        <div class="connect-admin__filters">
          <select class="select" data-oh-filter>
            <option value="pending" selected>待批复</option>
            <option value="confirmed">已确认</option>
            <option value="declined">已婉拒</option>
            <option value="">全部</option>
          </select>
        </div>
      </div>
      <div class="connect-admin__list" data-oh-list>
        <div class="skeleton" style="height:100px"></div>
      </div>
      <div class="connect-booking">
        <h4 class="connect-booking__title">已经排上的时段</h4>
        <div class="connect-booking__list" data-booked-list></div>
      </div>
    </div>
  `;

  const qaList = qs("[data-qa-list]", panel);
  const ohList = qs("[data-oh-list]", panel);
  const bookedList = qs("[data-booked-list]", panel);
  const qaFilter = qs("[data-qa-filter]", panel);
  const ohFilter = qs("[data-oh-filter]", panel);
  let openQa = "";

  /* —— 提问 —— */

  async function loadQa() {
    qaList.innerHTML = `<div class="skeleton" style="height:96px"></div>`;
    let items = [];
    try {
      const res = await qaApi.queue(qaFilter.value);
      items = Array.isArray(res?.items) ? res.items : [];
    } catch (err) {
      errorBlock(qaList, err, loadQa);
      return;
    }
    if (!items.length) {
      qaList.innerHTML = `<div class="empty">这个筛选下没有提问。</div>`;
      return;
    }
    qaList.innerHTML = items.map(qaRow).join("");
    if (openQa) await openQaThread(openQa);
  }

  function qaRow(thread) {
    const tag = QA_TAG[thread.status] || QA_TAG.open;
    return `
      <article class="connect-admin__row" data-qa="${esc(thread.id)}">
        <div class="connect-admin__meta">
          <span class="tag ${tag.cls}">${tag.text}</span>
          <span class="meta">${esc(thread.studentName)}</span>
          <span class="meta mono">${esc(timeAgo(thread.updatedAt))}</span>
          <span class="meta mono">${thread.messageCount} 条</span>
        </div>
        <p class="connect-admin__subject">${esc(thread.subject)}</p>
        <p class="connect-admin__last">${esc(thread.lastBody)}</p>
        <div class="connect-admin__aside">
          <button class="btn btn--quiet btn--sm" type="button" data-open-qa="${esc(thread.id)}">
            展开并回复
          </button>
        </div>
        <div class="connect-admin__body" data-qa-body hidden></div>
      </article>
    `;
  }

  async function openQaThread(id) {
    const row = qs(`[data-qa="${id}"]`, qaList);
    if (!row) return;
    const body = qs("[data-qa-body]", row);
    const btn = qs("[data-open-qa]", row);
    const isOpen = !body.hidden;
    if (isOpen && openQa === id) {
      body.hidden = true;
      row.classList.remove("is-open");
      btn.textContent = "展开并回复";
      openQa = "";
      return;
    }
    body.hidden = false;
    row.classList.add("is-open");
    btn.textContent = "收起";
    openQa = id;
    body.innerHTML = `<div class="skeleton" style="height:72px"></div>`;

    try {
      const data = await qaApi.detail(id);
      const messages = Array.isArray(data?.messages) ? data.messages : [];
      body.innerHTML = `
        <div class="connect-msgs">
          ${messages.map(qaMessage).join("")}
        </div>
        <form class="connect-reply" data-qa-reply="${esc(id)}">
          <textarea class="textarea" name="body" rows="3" maxlength="2000"
            placeholder="回复同学；发送后这一条会转成「已回复」" required></textarea>
          <button class="btn btn--primary btn--sm" type="submit">发送回复</button>
        </form>
      `;
      const form = qs("[data-qa-reply]", body);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const text = String(new FormData(form).get("body") || "").trim();
        if (!text) return;
        const submit = qs("button[type=submit]", form);
        submit.disabled = true;
        try {
          await qaApi.reply(id, text);
          toast("已回复");
          await loadQa();
          refreshConnectBadge(document);
        } catch (err) {
          toast(err?.message || "回复失败", { type: "warn" });
        } finally {
          submit.disabled = false;
        }
      });
    } catch (err) {
      body.innerHTML = `<div class="empty" data-tone="err">${esc(err?.message || "读取失败")}</div>`;
    }
  }

  function qaMessage(message) {
    const staff = message.authorRole === "teacher" || message.authorRole === "admin";
    return `
      <div class="connect-msg${staff ? " connect-msg--staff" : ""}">
        <div class="connect-msg__meta">
          <span class="connect-msg__who">${esc(message.authorName)}</span>
          ${staff ? `<span class="tag tag--quiet">老师</span>` : ""}
          <span class="meta mono">${esc(timeAgo(message.createdAt))}</span>
        </div>
        <p class="connect-msg__body">${esc(message.body)}</p>
      </div>
    `;
  }

  qaList.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-open-qa]");
    if (!btn) return;
    openQaThread(btn.dataset.openQa);
  });

  qaFilter.addEventListener("change", () => {
    openQa = "";
    loadQa();
  });

  /* —— 预约 —— */

  async function loadOh() {
    ohList.innerHTML = `<div class="skeleton" style="height:96px"></div>`;
    let items = [];
    try {
      const res = await ohApi.queue(ohFilter.value);
      items = Array.isArray(res?.items) ? res.items : [];
      connectDays = Array.isArray(res?.days) ? res.days : [];
      connectSlots = Array.isArray(res?.slots) ? res.slots : [];
      connectBooked = Array.isArray(res?.booked) ? res.booked : [];
    } catch (err) {
      errorBlock(ohList, err, loadOh);
      return;
    }
    renderBooked();
    if (!items.length) {
      ohList.innerHTML = `<div class="empty">这个筛选下没有预约。</div>`;
      return;
    }
    ohList.innerHTML = items.map(ohRow).join("");
    qsa("[data-decide-form]", ohList).forEach(mountDecideForm);
  }

  function renderBooked() {
    if (!bookedList) return;
    if (!connectBooked.length) {
      bookedList.innerHTML = `<span class="meta">还没有已确认的时段。</span>`;
      return;
    }
    bookedList.innerHTML = connectBooked
      .map(
        (item) =>
          `<span class="connect-booking__item">${esc(dayText(connectDays, item.date))} · ${esc(
            slotText(item.slot)
          )} · ${esc(item.studentName)}</span>`
      )
      .join("");
  }

  function ohRow(item) {
    const tag = OH_TAG[item.status] || OH_TAG.pending;
    const decided = item.status === "confirmed" || item.status === "done";
    return `
      <article class="connect-admin__row" data-oh="${esc(item.id)}">
        <div class="connect-admin__meta">
          <span class="tag ${tag.cls}">${tag.text}</span>
          <span class="meta">${esc(item.studentName)}</span>
          <span class="meta">期望 ${esc(dayText(connectDays, item.preferDate))} · ${esc(
            slotText(item.preferSlot)
          )}</span>
          <span class="meta mono">${esc(timeAgo(item.createdAt))}</span>
        </div>
        <p class="connect-admin__subject">${esc(item.topic)}</p>
        ${item.note ? `<p class="connect-admin__last">${esc(item.note)}</p>` : ""}
        ${
          decided && item.scheduledDate
            ? `<p class="connect-req__decided"><b>已定</b>${esc(
                dayText(connectDays, item.scheduledDate)
              )} · ${esc(slotText(item.scheduledSlot))}${
                item.location ? ` · ${esc(item.location)}` : ""
              }</p>`
            : ""
        }
        ${item.reply ? `<p class="connect-req__reply"><b>给学生的话</b>${esc(item.reply)}</p>` : ""}
        <div class="connect-admin__aside">
          ${
            item.status === "pending"
              ? `<button class="btn btn--quiet btn--sm" type="button" data-open-oh="${esc(
                  item.id
                )}">批复时间</button>`
              : ""
          }
          ${
            item.status === "confirmed"
              ? `<button class="btn btn--quiet btn--sm" type="button" data-done-oh="${esc(
                  item.id
                )}">标记完成</button>`
              : ""
          }
        </div>
        <div data-oh-body hidden>${item.status === "pending" ? decideForm(item) : ""}</div>
      </article>
    `;
  }

  function decideForm(item) {
    return `
      <form class="connect-decide" data-decide-form="${esc(item.id)}" data-id="${esc(item.id)}"
        data-prefer-date="${esc(item.preferDate)}" data-prefer-slot="${esc(item.preferSlot)}">
        <div class="field">
          <span class="field__label">确认日期</span>
          <div data-decide-date></div>
        </div>
        <div class="field">
          <span class="field__label">确认时段</span>
          <div data-decide-slot></div>
        </div>
        <label class="field">
          <span class="field__label">地点</span>
          <input class="input" name="location" maxlength="60"
            placeholder="例如：学院楼 312" value="${esc(item.location || "")}" />
        </label>
        <label class="field">
          <span class="field__label">给学生的话（可选）</span>
          <textarea class="textarea" name="reply" rows="2" maxlength="600"
            placeholder="例如：把选题说明带来，我们当面过一遍">${esc(item.reply || "")}</textarea>
        </label>
        <div class="connect-decide__foot">
          <button class="btn btn--primary btn--sm" type="submit" data-confirm>确认时间</button>
          <button class="btn btn--quiet btn--sm" type="button" data-decline>婉拒</button>
          <span class="connect-decide__hint" data-hint></span>
        </div>
      </form>
    `;
  }

  /** 每张批复表单各自的月历与时段按钮（WeakMap 存，重渲染时自然丢弃） */
  const decidePickers = new WeakMap();

  function mountDecideForm(form) {
    if (decidePickers.has(form)) return;
    const id = form.dataset.id;
    const dateHost = qs("[data-decide-date]", form);
    const slotHost = qs("[data-decide-slot]", form);
    if (!dateHost || !slotHost) return;

    const hint = qs("[data-hint]", form);
    const confirm = qs("[data-confirm]", form);

    function refreshHint() {
      const date = cal.getValue();
      const value = slot.getValue();
      const conflict = connectBooked.find(
        (item) => item.date === date && item.slot === value && item.id !== id
      );
      if (!date || !value) {
        hint.classList.remove("is-warn");
        hint.textContent = !date ? "先在月历里选日期" : "再选一个时段";
        confirm.disabled = true;
        return;
      }
      if (conflict) {
        hint.classList.add("is-warn");
        hint.textContent = `这个时段已经约给 ${conflict.studentName}，换一个`;
        confirm.disabled = true;
        return;
      }
      hint.classList.remove("is-warn");
      hint.textContent = "";
      confirm.disabled = false;
    }

    /** 日期一变就重算可用档位：已占用的直接禁用并标出是谁 */
    function applySlots(wanted) {
      const date = cal.getValue();
      const booked = connectBooked.filter((item) => item.date === date && item.id !== id);
      const options = connectSlots.map((value) => {
        const taken = booked.find((item) => item.slot === value);
        return {
          value,
          label: slotText(value),
          disabled: Boolean(taken),
          note: taken ? `已约给 ${taken.studentName}` : "",
        };
      });
      slot.setOptions(options);
      const preferred = wanted || form.dataset.preferSlot || "";
      const usable = options.some((option) => option.value === preferred && !option.disabled);
      slot.setValue(usable ? preferred : "");
      refreshHint();
    }

    const cal = createCalendar({
      days: connectDays,
      value: form.dataset.preferDate || "",
      onChange: () => applySlots(""),
    });
    const slot = createSlotPicker({ options: [], onChange: () => refreshHint() });
    dateHost.append(cal.el);
    slotHost.append(slot.el);
    decidePickers.set(form, { cal, slot });

    applySlots(form.dataset.preferSlot || "");
  }

  function readDecideForm(form) {
    const data = new FormData(form);
    const picked = decidePickers.get(form);
    return {
      date: picked?.cal.getValue() || "",
      slot: picked?.slot.getValue() || "",
      location: String(data.get("location") || "").trim(),
      reply: String(data.get("reply") || "").trim(),
    };
  }

  ohList.addEventListener("click", async (event) => {
    const openBtn = event.target.closest("[data-open-oh]");
    if (openBtn) {
      const row = openBtn.closest("[data-oh]");
      const body = qs("[data-oh-body]", row);
      body.hidden = !body.hidden;
      openBtn.textContent = body.hidden ? "批复时间" : "收起";
      if (!body.hidden) {
        const form = qs("[data-decide-form]", body);
        if (form) mountDecideForm(form);
      }
      return;
    }

    const doneBtn = event.target.closest("[data-done-oh]");
    if (doneBtn) {
      const okToDone = await confirmDialog({
        title: "标记为已完成？",
        html: "<p>标记后这条预约进入「已完成」，时段会继续保留在排期里。</p>",
        confirmText: "标记完成",
      });
      if (!okToDone) return;
      try {
        await ohApi.decide(doneBtn.dataset.doneOh, { status: "done" });
        toast("已标记完成");
        await loadOh();
        refreshConnectBadge(document);
      } catch (err) {
        toast(err?.message || "操作失败", { type: "warn" });
      }
      return;
    }

    const declineBtn = event.target.closest("[data-decline]");
    if (declineBtn) {
      const form = declineBtn.closest("[data-decide-form]");
      const payload = readDecideForm(form);
      try {
        await ohApi.decide(form.dataset.id, { status: "declined", reply: payload.reply });
        toast("已婉拒");
        await loadOh();
        refreshConnectBadge(document);
      } catch (err) {
        toast(err?.message || "操作失败", { type: "warn" });
      }
    }
  });

  ohList.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-decide-form]");
    if (!form) return;
    event.preventDefault();
    const payload = readDecideForm(form);
    if (!payload.date || !payload.slot) return;
    const confirm = qs("[data-confirm]", form);
    confirm.disabled = true;
    try {
      await ohApi.decide(form.dataset.id, { status: "confirmed", ...payload });
      toast("已确认，学生那边会看到时间与地点");
      await loadOh();
      refreshConnectBadge(document);
    } catch (err) {
      toast(err?.message || "确认失败", { type: "warn" });
      confirm.disabled = false;
      // 撞上别人刚确认的时段：重新拉一次，把占用标出来
      if (err?.status === 409) loadOh();
    }
  });

  ohFilter.addEventListener("change", loadOh);

  loadQa();
  loadOh();
}
