/**
 * /api/homework           GET 列表（?mine=1 / ?queue=1 / ?summary=1）  POST 提交
 * /api/homework/:id       GET 详情（本人或教师）  PUT 学生改稿  PATCH 教师批阅  DELETE 学生撤回
 *
 * MPA 作业只有本人与教师看得到，这一块没有任何公开列表。
 * 提交的是当场写的 Markdown 文本，不涉及文件与对象存储。
 */
import { ok, fail, methodNotAllowed, readJson, handleError, randomId, rateLimit } from "../../lib/http.js";
import { getSession, isStaff, isReadOnly, checkBindings } from "../../lib/auth.js";
import {
  hasHomework,
  listHomework,
  getHomework,
  insertHomework,
  updateHomework,
  publishHomework,
  gradeHomework,
  deleteHomework,
  countHomework,
  readHomeworkPayload,
  validateHomeworkPayload,
  validateDraftPayload,
  normalizeScore,
  MAX_COMMENT,
} from "../../lib/homework.js";

const QUEUE_STATUS = new Set(["submitted", "graded"]);

function canView(item, session) {
  if (!item || !session) return false;
  // 暂存只有本人能看到：教师也不该在批阅路上遇见半成品
  if (item.status === "draft") return item.authorId === session.id;
  return isStaff(session) || item.authorId === session.id;
}

function shapeForViewer(item, session) {
  const own = Boolean(session && item.authorId === session.id);
  return {
    ...item,
    canEdit: Boolean(own && (item.status === "submitted" || item.status === "draft")),
    canGrade: Boolean(session && isStaff(session) && item.status !== "draft"),
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const segments = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const first = segments[0] || "";
  const second = segments[1] || "";

  try {
    const missing = checkBindings(env);
    if (missing) return fail(missing, 503);

    if (!(await hasHomework(env))) {
      return fail("MPA 作业暂不可用：数据库迁移未完成，请先执行 0015 迁移", 503);
    }

    /* —— 列表 / 角标 —— */
    if (!first && request.method === "GET") {
      const url = new URL(request.url);
      const session = await getSession(env, request);

      if (url.searchParams.get("summary")) {
        if (!isStaff(session)) return fail("只有教师可以看批阅队列", 403);
        return ok({ counts: await countHomework(env) });
      }

      if (url.searchParams.get("mine")) {
        if (!session) return fail("请先登录", 401);
        const items = await listHomework(env, {
          authorId: session.id,
          limit: url.searchParams.get("limit") || 50,
        });
        return ok({ items: items.map((item) => shapeForViewer(item, session)) });
      }

      if (url.searchParams.get("queue")) {
        if (!isStaff(session)) return fail("只有教师可以看批阅队列", 403);
        const status = String(url.searchParams.get("status") || "");
        const items = await listHomework(env, {
          status: QUEUE_STATUS.has(status) ? status : "",
          q: url.searchParams.get("q") || "",
          limit: url.searchParams.get("limit") || 100,
          includeDrafts: false,
        });
        return ok({
          items: items.map((item) => shapeForViewer(item, session)),
          counts: await countHomework(env),
        });
      }

      return fail("缺少查询参数：mine / queue / summary");
    }

    /* —— 提交 —— */
    if (!first && request.method === "POST") {
      const session = await getSession(env, request);
      if (!session) return fail("请先登录", 401);
      if (isReadOnly(session)) return fail("观察员账号只能浏览", 403);

      // 限流按账号，不按 IP：教室与校园网同出口，按 IP 卡会把整班挡在门外
      const limit = rateLimit(`homework:${session.id}`, { limit: 12, windowMs: 10 * 60_000 });
      if (!limit.allowed) return fail("交得太频繁了，过一会儿再试", 429);

      const body = await readJson(request, 300_000);
      const data = readHomeworkPayload(body);
      const asDraft = Boolean(body.draft);
      const verdict = asDraft ? validateDraftPayload(data) : validateHomeworkPayload(data);
      if (!verdict.ok) return fail(verdict.message);

      const id = randomId("hw");
      const now = new Date().toISOString();
      await insertHomework(env, {
        id,
        ...data,
        date: verdict.date,
        status: asDraft ? "draft" : "submitted",
        authorId: session.id,
        authorName: session.displayName || session.username,
        now,
      });
      return ok({ id, status: asDraft ? "draft" : "submitted" });
    }

    /* —— 详情 —— */
    if (first && !second && request.method === "GET") {
      const item = await getHomework(env, first);
      if (!item) return fail("这份作业不存在", 404);
      const session = await getSession(env, request);
      if (!canView(item, session)) return fail("这份作业不存在", 404);
      return ok(shapeForViewer(item, session));
    }

    /* —— 学生改稿 / 暂存 / 从暂存提交 —— */
    if (first && !second && request.method === "PUT") {
      const session = await getSession(env, request);
      if (!session) return fail("请先登录", 401);
      if (isReadOnly(session)) return fail("观察员账号只能浏览", 403);

      const item = await getHomework(env, first);
      if (!item) return fail("这份作业不存在", 404);
      if (item.authorId !== session.id) return fail("只能改自己交的作业", 403);
      if (item.status !== "submitted" && item.status !== "draft") {
        return fail("教师已经批阅过了，这份作业不能再改", 409);
      }

      const limit = rateLimit(`homework-edit:${session.id}`, {
        limit: 30,
        windowMs: 10 * 60_000,
      });
      if (!limit.allowed) return fail("改得太频繁了，过一会儿再试", 429);

      const body = await readJson(request, 300_000);
      const data = readHomeworkPayload(body);
      // 已经是暂存的，再存一次仍是暂存；点提交则改为正式提交
      const stayingDraft = item.status === "draft" && Boolean(body.draft);
      const verdict = stayingDraft ? validateDraftPayload(data) : validateHomeworkPayload(data);
      if (!verdict.ok) return fail(verdict.message);

      const payload = { ...data, date: verdict.date, now: new Date().toISOString() };
      if (item.status === "draft" && !stayingDraft) {
        await publishHomework(env, first, payload);
      } else {
        await updateHomework(env, first, payload, { status: stayingDraft ? "draft" : "" });
      }
      return ok({ id: first, status: stayingDraft ? "draft" : "submitted" });
    }

    /* —— 教师批阅 —— */
    if (first && !second && request.method === "PATCH") {
      const session = await getSession(env, request);
      if (!session) return fail("请先登录", 401);
      if (!isStaff(session)) return fail("只有教师可以批阅", 403);

      const item = await getHomework(env, first);
      if (!item) return fail("这份作业不存在", 404);
      if (item.status === "draft") return fail("这份作业还没有提交，不能批阅", 409);

      const body = await readJson(request, 12_000);
      const score = normalizeScore(body.score);
      if (score === null) return fail("先给一个 0–10 的分数");
      const comment = String(body.comment || "").trim();
      if ([...comment].length > MAX_COMMENT) {
        return fail(`评语最多 ${MAX_COMMENT} 个字`);
      }

      await gradeHomework(env, first, {
        score,
        comment,
        reviewerId: session.id,
        reviewerName: session.displayName || session.username,
        now: new Date().toISOString(),
      });
      return ok({ id: first, score });
    }

    /* —— 学生撤回（批阅前） —— */
    if (first && !second && request.method === "DELETE") {
      const session = await getSession(env, request);
      if (!session) return fail("请先登录", 401);

      const item = await getHomework(env, first);
      if (!item) return fail("这份作业不存在", 404);
      if (item.authorId !== session.id) return fail("只能撤回自己交的作业", 403);
      if (item.status !== "submitted" && item.status !== "draft") {
        return fail("教师已经批阅过了，这份作业不能撤回", 409);
      }

      await deleteHomework(env, first);
      return ok({ deleted: true });
    }

    return methodNotAllowed(["GET", "POST", "PUT", "PATCH", "DELETE"]);
  } catch (err) {
    return handleError(err);
  }
}
