/**
 * /api/admin/work-deadlines
 *   GET  读取全部截止时间设置（教师后台）
 *   PUT  { target, deadline } 设置或清除某一条（deadline 传 null / 空串 = 清除）
 *
 * 学生端读同一份数据走 GET /api/works/deadlines；写入口只对教师 / 管理员开放。
 */
import { ok, fail, methodNotAllowed, readJson, handleError } from "../../lib/http.js";
import { getSession, isStaff, checkBindings } from "../../lib/auth.js";
import { listDeadlines, setDeadline } from "../../lib/deadlines.js";

export async function onRequest(context) {
  const { request, env } = context;

  try {
    const missing = checkBindings(env);
    if (missing) return fail(missing, 503);

    const session = await getSession(env, request);
    if (!isStaff(session)) return fail("只有教师可以设置提交截止时间", 403);

    if (request.method === "GET") return ok(await listDeadlines(env));
    if (request.method !== "PUT") return methodNotAllowed(["GET", "PUT"]);

    const body = await readJson(request, 4_000);
    const result = await setDeadline(env, {
      target: String(body.target || ""),
      deadline: body.deadline ?? null,
      updatedBy: session.id,
      updatedName: session.displayName || session.username,
    });

    if (!result.ok) {
      if (result.reason === "target") return fail("截止时间设置项不对");
      if (result.reason === "deadline") return fail("截止时间格式不对");
      if (result.reason === "missing_table") {
        return fail("提交截止时间暂不可用：请先执行 0016 迁移", 503);
      }
      return fail("设置失败");
    }

    const data = await listDeadlines(env);
    return ok({
      ...data,
      saved: result.cleared ? null : result.deadline,
      target: String(body.target || ""),
    });
  } catch (err) {
    return handleError(err);
  }
}
