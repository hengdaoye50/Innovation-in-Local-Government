/** MPA 作业：我的作业列表 + 作业详情（含教师评分与评语） */
import { esc, toast, confirmDialog, mountReveal } from "../lib/dom.js";
import { homework as homeworkApi } from "../lib/api.js";
import { renderMarkdown } from "../lib/markdown.js";
import { getState } from "../lib/store.js";
import { SITE } from "../components/chrome.js";

const STATUS = {
  submitted: { text: "待批阅", cls: "tag--warn" },
  graded: { text: "已批阅", cls: "tag--ok" },
};

const isStaff = () => ["teacher", "admin"].includes(getState().user?.role);

export function scoreBadge(score, { large = false } = {}) {
  if (score === null || score === undefined) return "";
  return `<span class="hw-score-badge${large ? " hw-score-badge--lg" : ""}">${Number(
    score
  )}<small>/10</small></span>`;
}

const problemTitle = (text) => {
  const firstLine = String(text || "").trim().split("\n")[0] || "没有题干的作业";
  return firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine;
};

/* ————————— 列表 ————————— */

export async function mountHomework(root) {
  root.innerHTML = `<main class="detail-page"><div class="shell hw"><div class="skeleton" style="height:220px"></div></div></main>`;
  const shell = root.querySelector(".hw");

  let items = [];
  try {
    const res = await homeworkApi.mine();
    items = Array.isArray(res?.items) ? res.items : [];
  } catch (err) {
    shell.innerHTML = `<div class="empty" data-tone="err">
      <div>作业列表没读出来：${esc(err.message || "请稍后再试")}</div>
      <button class="btn btn--quiet btn--sm empty__retry" type="button">重试</button>
    </div>`;
    shell.querySelector(".empty__retry")?.addEventListener("click", () => mountHomework(root));
    return;
  }

  const pending = items.filter((w) => w.status === "submitted").length;
  const graded = items.filter((w) => w.status === "graded");
  const average = graded.length
    ? (graded.reduce((sum, w) => sum + (Number(w.score) || 0), 0) / graded.length).toFixed(1)
    : "";

  shell.innerHTML = `
    <header class="hw__head">
      <div>
        <div class="screen-ordinal">MPA 作业</div>
        <h1 class="hw__title">我的作业</h1>
        <p class="hw__lede">
          在编辑器里手写答案，交上来等教师批阅。作业只有本人与教师可见，
          批阅前还可以回来改。
        </p>
      </div>
      <div class="hw__head-actions">
        <a class="btn btn--primary" href="#/homework/new">写作业</a>
      </div>
    </header>

    <div class="hw__stats">
      <span class="hw__stat"><b>${items.length}</b> 份已交</span>
      <span class="hw__stat"><b>${pending}</b> 份待批阅</span>
      ${
        average
          ? `<span class="hw__stat"><b>${esc(average)}</b> 平均分（${graded.length} 份）</span>`
          : ""
      }
      ${isStaff() ? `<a class="hw__stat-link" href="#/admin">去批阅队列 →</a>` : ""}
    </div>

    ${
      items.length
        ? `<div class="hw-list">${items.map(rowHtml).join("")}</div>`
        : `<div class="hw__empty">
            <div class="eyebrow">还没有交过作业</div>
            <p>姓名、学号、日期与题干填在页首，答案写在 Markdown 编辑器里；手机上也有工具栏。</p>
            <a class="btn btn--primary btn--sm" href="#/homework/new">写第一份</a>
          </div>`
    }
  `;

  mountReveal(shell);
  document.title = `MPA 作业 · ${SITE.short}`;
}

function rowHtml(item) {
  const status = STATUS[item.status] || STATUS.submitted;
  const words = Number(item.bodyLength) || 0;
  return `
    <article class="hw-row reveal">
      <div class="hw-row__main">
        <div class="hw-row__meta">
          <span class="tag ${status.cls}">${status.text}</span>
          <span class="meta mono">${esc(item.date)}</span>
          <span class="meta">${esc(item.studentName)} · 学号 <span class="mono">${esc(
            item.studentNo
          )}</span></span>
        </div>
        <a class="hw-row__title" href="#/homework/${esc(item.id)}">${esc(
          problemTitle(item.problemExcerpt)
        )}</a>
        <div class="hw-row__note">答案 ${words} 字符${item.updatedAt ? " · 交后改过" : ""}</div>
      </div>
      <div class="hw-row__side">
        ${scoreBadge(item.score)}
        <span class="meta mono">${esc((item.createdAt || "").slice(0, 10))} 交</span>
        ${
          item.canEdit
            ? `<a class="btn btn--quiet btn--sm" href="#/homework/${esc(item.id)}/edit">改一改</a>`
            : ""
        }
      </div>
    </article>
  `;
}

/* ————————— 详情 ————————— */

export async function mountHomeworkDetail(root, id) {
  root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow detail__loading">
    <div class="skeleton" style="height:40px;width:55%"></div>
    <div class="skeleton" style="height:240px;margin-top:20px"></div>
  </div></main>`;

  let item = null;
  try {
    item = await homeworkApi.detail(id);
  } catch {
    item = null;
  }
  if (!item) {
    root.innerHTML = `<main class="detail-page"><div class="shell shell-narrow empty">
      <div class="screen-ordinal">打不开</div>
      <h1 class="h2" style="margin:12px 0 16px">这份作业不在了</h1>
      <p class="lede">可能已经被撤回，或者不属于当前账号。</p>
      <a class="btn btn--ghost btn--sm" href="#/homework">回到我的作业</a>
    </div></main>`;
    return;
  }

  const status = STATUS[item.status] || STATUS.submitted;
  const graded = item.status === "graded";

  root.innerHTML = `
    <main class="detail-page">
      <article class="detail hw-detail">
        <div class="shell shell-narrow">
          <a class="detail__back" href="${isStaff() ? "#/admin" : "#/homework"}">${
            isStaff() ? "回到批阅队列" : "回到我的作业"
          }</a>

          <header class="detail__head">
            <div class="detail__place">
              <span class="detail__place-dot"></span>
              MPA 作业 · ${esc(item.date)}
            </div>
            <h1 class="detail__title">${esc(problemTitle(item.problem))}</h1>
            <div class="detail__meta">
              <span class="tag ${status.cls}">${status.text}</span>
              <span class="meta">${esc(item.studentName)}</span>
              <span class="meta mono">学号 ${esc(item.studentNo)}</span>
              <span class="meta mono">${esc((item.createdAt || "").slice(0, 10))} 交</span>
              ${item.updatedAt ? `<span class="meta mono">${esc(item.updatedAt.slice(0, 10))} 改</span>` : ""}
            </div>
            ${
              item.canEdit
                ? `<div class="hw-detail__actions">
                    <a class="btn btn--ghost btn--sm" href="#/homework/${esc(item.id)}/edit">改一改</a>
                    <button class="btn btn--quiet btn--sm" type="button" data-withdraw>撤回</button>
                  </div>`
                : ""
            }
          </header>

          <dl class="hw-facts">
            <div><dt>姓名</dt><dd>${esc(item.studentName)}</dd></div>
            <div><dt>学号</dt><dd class="mono">${esc(item.studentNo)}</dd></div>
            <div><dt>作业日期</dt><dd class="mono">${esc(item.date)}</dd></div>
            <div><dt>提交时间</dt><dd class="mono">${esc(
              (item.createdAt || "").replace("T", " ").slice(0, 16)
            )}</dd></div>
          </dl>

          <section class="hw-prompt">
            <div class="eyebrow">题干</div>
            <p class="hw-prompt__text">${esc(item.problem)}</p>
          </section>

          <div class="detail__body md hw-detail__body">${renderMarkdown(item.body)}</div>

          ${
            graded
              ? `<section class="hw-review">
                  <div class="hw-review__head">
                    <span class="eyebrow">教师批阅</span>
                    ${scoreBadge(item.score, { large: true })}
                  </div>
                  ${
                    item.comment
                      ? `<div class="hw-review__comment md">${renderMarkdown(item.comment)}</div>`
                      : `<p class="hw-review__silent">这次没有留下评语，只有分数。</p>`
                  }
                  <div class="meta">
                    ${item.reviewer ? `${esc(item.reviewer)} · ` : ""}${esc(
                      (item.reviewedAt || "").slice(0, 10)
                    )} 批阅
                  </div>
                </section>`
              : `<section class="hw-pending">
                  <div class="eyebrow">等待批阅</div>
                  <p>教师还没看这份作业。批阅之前可以随时回来修改。</p>
                </section>`
          }
        </div>
      </article>
    </main>
  `;

  root.querySelector("[data-withdraw]")?.addEventListener("click", async () => {
    const yes = await confirmDialog({
      title: "撤回这份作业",
      html: `<p>撤回后这份作业会被删除，教师那边也不再看到。想重交要重新写一份。</p>`,
      confirmText: "撤回",
      danger: true,
    });
    if (!yes) return;
    try {
      await homeworkApi.remove(item.id);
      toast("已撤回");
      window.location.hash = "/homework";
    } catch (err) {
      toast(err.message || "撤回失败", { type: "error" });
    }
  });

  document.title = `${problemTitle(item.problem)} · MPA 作业`;
  mountReveal(root);
}
