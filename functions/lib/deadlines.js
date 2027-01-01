/** 材料提交截止时间：按课程 / 特殊材料类型（期中、期末作业）设置，精确到分钟 */

import { KIND_LABEL } from "./works.js";

/** 与 src/lib/courses.js 的 COURSES 保持一致，改动时两边一起改 */
export const COURSE_NAMES = ["地方政府创新", "公共政策分析", "政治学原理"];

/**
 * 有独立后台页签、按材料类型单独设截止时间的特殊类型。
 * 与 src/lib/courses.js 的 SPECIAL_WORK_KINDS 保持一致，改动时两边一起改。
 */
export const KIND_DEADLINE_KINDS = ["politics-midterm", "localgov-final"];

/**
 * 可设置截止时间的对象。
 *   course:* —— 材料提交时选了该课程（特殊类型以外的材料必须选课程）
 *   kind:*   —— 期中 / 期末等特殊作业类型：它们不按 COURSES 里那门课算，按材料类型锁定
 */
export const DEADLINE_TARGETS = [
  ...COURSE_NAMES.map((course) => ({
    key: `course:${course}`,
    type: "course",
    label: course,
    course,
    kind: "",
  })),
  ...KIND_DEADLINE_KINDS.map((kind) => ({
    key: `kind:${kind}`,
    type: "kind",
    label: KIND_LABEL[kind] || kind,
    course: "",
    kind,
  })),
];

const TARGET_KEYS = new Set(DEADLINE_TARGETS.map((t) => t.key));
export const MINUTE_MS = 60_000;

export function isDeadlineTarget(key) {
  return TARGET_KEYS.has(String(key || ""));
}

/** 一份材料该看哪一条截止时间；返回空串表示没有对应设置 */
export function deadlineTargetFor(kind, course) {
  if (KIND_DEADLINE_KINDS.includes(kind)) return `kind:${kind}`;
  const name = String(course || "").trim();
  if (COURSE_NAMES.includes(name)) return `course:${name}`;
  return "";
}

/** 时间戳取整到分钟（秒和毫秒归零），并转成 UTC ISO 字符串 */
export function normalizeDeadline(value) {
  const ms = typeof value === "number" ? value : Date.parse(String(value || ""));
  if (!Number.isFinite(ms)) return "";
  return new Date(Math.floor(ms / MINUTE_MS) * MINUTE_MS).toISOString();
}

/**
 * 是否已过截止时间。
 * 页面选的是「23:59」，语义是到 23:59 这一分钟结束前都还能交，
 * 所以比较时以 deadline + 60 秒为界，而不是 23:59:00 整。
 */
export function deadlinePassed(deadline, nowMs = Date.now()) {
  const ms = Date.parse(String(deadline || ""));
  if (!Number.isFinite(ms)) return false;
  return nowMs >= ms + MINUTE_MS;
}

/** 后台提示用的北京时间，例如 2026-12-20 23:59 */
export function formatDeadlineBeijing(iso) {
  const ms = Date.parse(String(iso || ""));
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 8 * 3600_000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}`;
}

async function hasDeadlineTable(env) {
  try {
    const row = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'work_deadlines'"
    ).first();
    return Boolean(row);
  } catch {
    return false;
  }
}

/** 全部可设置项（未设置的 deadline 为 null），后台设置区与学生端展示共用 */
export async function listDeadlines(env) {
  const rows = new Map();
  let ready = false;
  if (await hasDeadlineTable(env)) {
    ready = true;
    const { results } = await env.DB.prepare(
      "SELECT target, deadline, updated_at FROM work_deadlines"
    ).all();
    for (const row of results || []) rows.set(row.target, row);
  }
  const now = Date.now();
  return {
    ready,
    now: new Date(now).toISOString(),
    items: DEADLINE_TARGETS.map((t) => {
      const row = rows.get(t.key);
      const deadline = row?.deadline || null;
      return {
        ...t,
        deadline,
        passed: Boolean(deadline) && deadlinePassed(deadline, now),
        updatedAt: row?.updated_at || "",
      };
    }),
  };
}

/** 取某一条设置；没设置或表还没建时返回 null */
export async function getDeadline(env, target) {
  if (!target || !(await hasDeadlineTable(env))) return null;
  const row = await env.DB.prepare(
    "SELECT target, deadline, updated_at FROM work_deadlines WHERE target = ?"
  )
    .bind(target)
    .first();
  if (!row || !row.deadline) return null;
  const meta = DEADLINE_TARGETS.find((t) => t.key === target);
  return { ...meta, deadline: row.deadline, updatedAt: row.updated_at || "" };
}

/**
 * 提交/改稿前检查：到了截止时间就返回那一条设置，没到或没设置返回 null。
 * 缺表（迁移没跑）时返回 null——不能因为一张新表没建就把所有人的提交都拦下。
 */
export async function closedDeadlineFor(env, { kind, course }, nowMs = Date.now()) {
  const target = deadlineTargetFor(kind, course);
  if (!target) return null;
  const item = await getDeadline(env, target);
  if (!item || !deadlinePassed(item.deadline, nowMs)) return null;
  return item;
}

/** deadline 传 null / 空串表示清除（恢复不限时间） */
export async function setDeadline(env, { target, deadline, updatedBy, updatedName }) {
  if (!isDeadlineTarget(target)) return { ok: false, reason: "target" };
  if (!(await hasDeadlineTable(env))) return { ok: false, reason: "missing_table" };
  if (deadline === null || deadline === undefined || String(deadline).trim() === "") {
    await env.DB.prepare("DELETE FROM work_deadlines WHERE target = ?").bind(target).run();
    return { ok: true, cleared: true };
  }
  const iso = normalizeDeadline(deadline);
  if (!iso) return { ok: false, reason: "deadline" };
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO work_deadlines (target, deadline, updated_at, updated_by, updated_name)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(target) DO UPDATE SET
       deadline = excluded.deadline,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by,
       updated_name = excluded.updated_name`
  )
    .bind(target, iso, now, updatedBy ?? null, updatedName ?? null)
    .run();
  return { ok: true, cleared: false, deadline: iso };
}
