/**
 * MPA 作业：数据访问与字段校验。
 *
 * 这一块没有公开内容——作业只有学生本人与教师 / 管理员看得到，
 * 所以列表接口只有「我的」与「批阅队列」两种视角，不存在 featured / 所有人可见的分支。
 *
 * 姓名与学号由学生手填，与账号昵称分开存：账号昵称可以随时改，
 * 批阅时老师要看到的是交这份作业时写的那个名字和学号。
 */

export const MAX_NAME = 30;
export const MAX_PROBLEM = 4000;
export const MAX_BODY = 40000;
export const MAX_COMMENT = 2000;

/** 列表不带正文：一百条作业的正文加起来能到几 MB，摘要与字数够列表用 */
const LIST_COLUMNS = `id, author_id, author_name, student_name, student_no, assigned_date,
  status, score, reviewer_name, reviewed_at, created_at, updated_at,
  substr(problem, 1, 180) AS problem_excerpt, length(body) AS body_len`;

export function rowToHomework(row) {
  if (!row) return null;
  return {
    id: row.id,
    authorId: row.author_id,
    // 账号名只给教师核对用，学生视角拿到的也是自己的，不必脱敏
    authorName: row.author_name || "",
    studentName: row.student_name || "",
    studentNo: row.student_no || "",
    date: row.assigned_date || "",
    problem: row.problem || "",
    body: row.body || "",
    status: row.status || "submitted",
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    comment: row.comment || "",
    reviewer: row.reviewer_name || "",
    reviewedAt: row.reviewed_at || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at || "",
  };
}

export function rowToHomeworkRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name || "",
    studentName: row.student_name || "",
    studentNo: row.student_no || "",
    date: row.assigned_date || "",
    problemExcerpt: row.problem_excerpt || "",
    bodyLength: Number(row.body_len) || 0,
    status: row.status || "submitted",
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    reviewer: row.reviewer_name || "",
    reviewedAt: row.reviewed_at || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at || "",
  };
}

/** 迁移没跑时列表与提交都要给出可执行的说明，而不是每条路由各撞一个 no such table */
export async function hasHomework(env) {
  try {
    const row = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'homework'"
    ).first();
    return Boolean(row);
  } catch {
    return false;
  }
}

/** LIKE 里的通配符会让「按学号找」变成匹配所有人，先剔掉 */
function safeQuery(value) {
  return String(value || "")
    .trim()
    .slice(0, 40)
    .replace(/[%_\\]/g, "");
}

export async function listHomework(
  env,
  { authorId = 0, status = "", q = "", limit = 100, includeDrafts = true } = {}
) {
  const where = [];
  const args = [];
  if (authorId) {
    where.push("author_id = ?");
    args.push(authorId);
  }
  // 教师队列永远不收暂存：没交的东西不该出现在批阅列表里
  if (!includeDrafts) {
    where.push("status IN ('submitted', 'graded')");
  }
  if (status) {
    where.push("status = ?");
    args.push(status);
  }
  const keyword = safeQuery(q);
  if (keyword) {
    where.push("(student_name LIKE ? OR student_no LIKE ?)");
    args.push(`%${keyword}%`, `%${keyword}%`);
  }
  const sql = `SELECT ${LIST_COLUMNS} FROM homework
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_at DESC LIMIT ?`;
  const { results } = await env.DB.prepare(sql)
    .bind(...args, Math.min(200, Math.max(1, Number(limit) || 100)))
    .all();
  return (results || []).map(rowToHomeworkRow);
}

export async function getHomework(env, id) {
  const row = await env.DB.prepare("SELECT * FROM homework WHERE id = ?").bind(id).first();
  return rowToHomework(row);
}

export async function insertHomework(env, data) {
  await env.DB.prepare(
    `INSERT INTO homework
       (id, author_id, author_name, student_name, student_no, assigned_date,
        problem, body, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      data.id,
      data.authorId,
      data.authorName,
      data.studentName,
      data.studentNo,
      data.date,
      data.problem,
      data.body,
      data.status || "submitted",
      data.now
    )
    .run();
}

/**
 * 学生改稿 / 暂存 / 从暂存提交。
 * status 传 'submitted' 表示这次是从暂存转正式提交；不传则保持原状态。
 */
export async function updateHomework(env, id, data, { status = "" } = {}) {
  await env.DB.prepare(
    `UPDATE homework
        SET student_name = ?, student_no = ?, assigned_date = ?, problem = ?, body = ?,
            status = COALESCE(?, status), updated_at = ?
      WHERE id = ?`
  )
    .bind(
      data.studentName,
      data.studentNo,
      data.date,
      data.problem,
      data.body,
      status || null,
      data.now,
      id
    )
    .run();
}

/**
 * 从暂存转正式提交：created_at 换成提交时间（列表与队列按它排序），
 * updated_at 清空——这不是「交后改过」，是第一次正式交。
 */
export async function publishHomework(env, id, data) {
  await env.DB.prepare(
    `UPDATE homework
        SET student_name = ?, student_no = ?, assigned_date = ?, problem = ?, body = ?,
            status = 'submitted', created_at = ?, updated_at = NULL
      WHERE id = ?`
  )
    .bind(
      data.studentName,
      data.studentNo,
      data.date,
      data.problem,
      data.body,
      data.now,
      id
    )
    .run();
}

/** 教师批阅：给分即完成；评语可留可不留。不动 updated_at——那是「学生改过稿」的标记 */
export async function gradeHomework(env, id, data) {
  await env.DB.prepare(
    `UPDATE homework
        SET status = 'graded', score = ?, comment = ?, reviewer_id = ?, reviewer_name = ?,
            reviewed_at = ?
      WHERE id = ?`
  )
    .bind(
      data.score,
      data.comment || null,
      data.reviewerId,
      data.reviewerName,
      data.now,
      id
    )
    .run();
}

export async function deleteHomework(env, id) {
  await env.DB.prepare("DELETE FROM homework WHERE id = ?").bind(id).run();
}

export async function countHomework(env) {
  const { results } = await env.DB.prepare(
    "SELECT status, COUNT(*) AS n FROM homework GROUP BY status"
  ).all();
  const counts = { submitted: 0, graded: 0, drafts: 0, total: 0 };
  for (const row of results || []) {
    const n = Number(row.n) || 0;
    if (row.status === "submitted" || row.status === "graded") {
      counts[row.status] = n;
      counts.total += n;
    } else if (row.status === "draft") {
      counts.drafts = n;
    }
  }
  return counts;
}

/* —————————————— 字段校验 —————————————— */

/** 东八区的「今天」。Workers 跑在 UTC，直接用 UTC 日期在凌晨 0–8 点会差一天 */
export function todayInShanghai() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function parseDay(value) {
  const hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  const stamp = Date.UTC(y, m - 1, d);
  const date = new Date(stamp);
  // 2026-02-31 这类会自己进位，必须回读校验
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return { stamp, text: `${hit[1]}-${hit[2]}-${hit[3]}` };
}

/** 只做规范化，不截断：超长要在校验里明确报错，而不是悄悄切掉学生的答案 */
export function readHomeworkPayload(body = {}) {
  const clean = (value) => String(value ?? "").replace(/\r\n/g, "\n").replace(/\u0000/g, "");
  return {
    studentName: clean(body.studentName)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    studentNo: clean(body.studentNo).replace(/\s+/g, ""),
    date: String(body.date ?? "").trim(),
    problem: clean(body.problem).trim(),
    body: clean(body.body).replace(/^\n+/, "").replace(/\s+$/, ""),
  };
}

/** @returns {{ ok: boolean, message?: string, date?: string }} */
export function validateHomeworkPayload(data) {
  const bad = (message) => ({ ok: false, message });
  if (!data.studentName) return bad("填一下姓名");
  if ([...data.studentName].length > MAX_NAME) return bad(`姓名最多 ${MAX_NAME} 个字`);
  if (!data.studentNo) return bad("填一下学号");
  if (!/^[A-Za-z0-9-]{2,30}$/.test(data.studentNo)) {
    return bad("学号只收字母、数字与短横线，2–30 位");
  }
  const day = parseDay(data.date);
  if (!day) return bad("日期格式应为 YYYY-MM-DD");
  const today = parseDay(todayInShanghai());
  if (today && day.stamp > today.stamp) return bad("作业日期不能填未来的日子");
  if (!data.problem) return bad("把问题题干抄一下，老师才知道这道题问的是什么");
  if ([...data.problem].length > MAX_PROBLEM) return bad(`题干最多 ${MAX_PROBLEM} 个字`);
  if (!data.body.trim()) return bad("答案正文还是空的");
  if ([...data.body].length > MAX_BODY) return bad(`正文最多 ${MAX_BODY} 个字符`);
  return { ok: true, date: day.text };
}

/**
 * 暂存只挡长度：姓名学号可以空着、题干正文可以只写一半，日期填错就落回今天。
 * 暂存不进入教师队列，等学生点「提交作业」时再走 validateHomeworkPayload。
 */
export function validateDraftPayload(data) {
  const bad = (message) => ({ ok: false, message });
  if ([...data.studentName].length > MAX_NAME) return bad(`姓名最多 ${MAX_NAME} 个字`);
  if ([...data.studentNo].length > 30) return bad("学号最多 30 个字符");
  if ([...data.problem].length > MAX_PROBLEM) return bad(`题干最多 ${MAX_PROBLEM} 个字`);
  if ([...data.body].length > MAX_BODY) return bad(`正文最多 ${MAX_BODY} 个字符`);
  const day = parseDay(data.date) || parseDay(todayInShanghai());
  return { ok: true, date: day.text };
}

/** 评分只收 0–10 的整数；小数先四舍五入到整数档，避免出现 8.5 这种不在档位里的分 */
export function normalizeScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const score = Math.round(n);
  return score >= 0 && score <= 10 ? score : null;
}
