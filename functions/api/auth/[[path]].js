/**
 * /api/auth/*
 *   POST  register  { username, password, invite }
 *   POST  login     { username, password }
 *   POST  logout
 *   POST  password  { currentPassword, newPassword }
 *   GET   me
 *   PATCH me        { displayName, avatar }
 */
import {
  ok,
  fail,
  methodNotAllowed,
  readJson,
  handleError,
  clientIp,
  rateLimit,
  withCookie,
} from "../../lib/http.js";
import {
  validateUsername,
  validatePassword,
  validateDisplayName,
  validateAvatar,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  destroyUserSessions,
  sessionCookie,
  clearSessionCookie,
  tokenFromRequest,
  getSession,
  publicUser,
  checkBindings,
  hasMustChangeColumn,
  DEFAULT_RESET_PASSWORD,
} from "../../lib/auth.js";

export async function onRequest(context) {
  const { request, env, params } = context;
  const segments = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const action = segments[0] || "";

  try {
    const missing = checkBindings(env);
    if (missing) return fail(missing, 503);

    if (action === "me") {
      if (request.method === "PATCH") return await updateProfile({ request, env });
      if (request.method !== "GET") return methodNotAllowed(["GET", "PATCH"]);
      const session = await getSession(env, request);
      return ok({ user: publicUser(session) });
    }

    if (request.method !== "POST") return methodNotAllowed(["POST"]);

    if (action === "register") return await register(context);
    if (action === "login") return await login(context);
    if (action === "logout") return await logout(context);
    if (action === "password") return await changePassword(context);

    return fail("未知的认证操作", 404);
  } catch (err) {
    return handleError(err);
  }
}

async function register({ request, env }) {
  // 注册同样别按 IP 卡死：一个班可能共用出口 IP，谁先在名单上谁就注册不了。
  // 宽额度兜刷量，真正的闸口在邀请码本身（一次性 + 角色由码决定）。
  const ipLimit = rateLimit(`reg-ip:${clientIp(request)}`, { limit: 60, windowMs: 10 * 60_000 });
  if (!ipLimit.allowed) return fail("尝试过于频繁，请稍后再试", 429);

  const body = await readJson(request, 8_000);
  const invite = String(body.invite || "").trim().toUpperCase();
  if (!invite) return fail("请填写邀请码");

  const codeLimit = rateLimit(`reg:${invite}`, { limit: 8, windowMs: 10 * 60_000 });
  if (!codeLimit.allowed) return fail("这个邀请码尝试次数过多，请稍后再试", 429);

  const name = validateUsername(body.username);
  if (!name.ok) return fail(name.message);
  const pwd = validatePassword(body.password);
  if (!pwd.ok) return fail(pwd.message);

  // revoked_at 是后加的列（0005 迁移）：缺列时按「未作废」处理，别让注册整块 500
  let inviteRow = null;
  try {
    inviteRow = await env.DB.prepare(
      "SELECT code, used_by, role, revoked_at FROM invites WHERE code = ?"
    )
      .bind(invite)
      .first();
  } catch {
    inviteRow = await env.DB.prepare(
      "SELECT code, used_by, role FROM invites WHERE code = ?"
    )
      .bind(invite)
      .first();
  }
  if (!inviteRow) return fail("邀请码无效");
  if (inviteRow.revoked_at) return fail("该邀请码已作废，请联系任课教师重新领取");
  if (inviteRow.used_by) return fail("该邀请码已被使用");

  const exists = await env.DB.prepare("SELECT id FROM users WHERE username = ?")
    .bind(name.value)
    .first();
  if (exists) return fail("这个学号已经注册过，请直接登录");

  const passwordHash = await hashPassword(pwd.value);
  const now = new Date().toISOString();
  // 角色由邀请码决定：教师邀请码注册出来就是 teacher，观察员邀请码只读
  const ALLOWED_INVITE_ROLES = ["teacher", "admin", "observer"];
  const role = ALLOWED_INVITE_ROLES.includes(inviteRow.role) ? inviteRow.role : "student";

  const result = await env.DB.prepare(
    "INSERT INTO users (username, password_hash, display_name, role, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)"
  )
    .bind(name.value, passwordHash, name.value, role, now)
    .run();

  const userId = result.meta?.last_row_id;
  if (!userId) return fail("注册失败，请重试", 500);

  // 邀请码一次性使用
  const consumed = await env.DB.prepare(
    "UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL"
  )
    .bind(userId, now, invite)
    .run();
  if (!consumed.meta?.changes) {
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
    return fail("该邀请码已被使用");
  }

  const token = await createSession(env, { userId, username: name.value, role });
  return withCookie(
    ok({
      user: { id: userId, username: name.value, displayName: name.value, role },
    }),
    sessionCookie(token)
  );
}

async function login({ request, env }) {
  // 只是兜住脚本刷量，额度要给得宽：教室与校园网是同一个出口 IP，
  // 按 IP 卡 10 次/10 分钟的话，第一节课上到第 11 个同学就整班被挡。
  const ipLimit = rateLimit(`login-ip:${clientIp(request)}`, { limit: 80, windowMs: 10 * 60_000 });
  if (!ipLimit.allowed) return fail("尝试过于频繁，请稍后再试", 429);

  const body = await readJson(request, 4_000);
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) return fail("请填写账号与密码");

  // 真正防爆破的额度按账号算：一个人输错十次，只锁他自己
  const accountLimit = rateLimit(`login:${username.toLowerCase()}`, {
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (!accountLimit.allowed) {
    return fail("这个账号密码错误次数过多，请十分钟后再试，或联系助教重置", 429);
  }

  const user = await env.DB.prepare(
    "SELECT id, username, password_hash, display_name, role, status FROM users WHERE username = ?"
  )
    .bind(username)
    .first();

  // 用户不存在也执行一次哈希比较，避免通过响应时间探测账号是否存在
  const stored = user?.password_hash || "pbkdf2$100000$00$00";
  const valid = await verifyPassword(password, stored);
  if (!user || !valid) return fail("账号或密码不正确", 401);
  if (user.status !== "active") return fail("该账号已被停用，请联系任课教师", 403);

  const now = new Date().toISOString();
  await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
    .bind(now, user.id)
    .run();

  const token = await createSession(env, {
    userId: user.id,
    username: user.username,
    role: user.role,
  });

  const res = ok({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name || user.username,
      role: user.role,
      avatar: await readAvatar(env, user.id),
      mustChangePassword: await readMustChange(env, user.id),
    },
  });
  return withCookie(res, sessionCookie(token));
}

/** 头像列是后加的：单独取，缺列时返回空串，不影响登录本身 */
async function readAvatar(env, userId) {
  try {
    const row = await env.DB.prepare("SELECT avatar FROM users WHERE id = ?").bind(userId).first();
    return row?.avatar || "";
  } catch {
    return "";
  }
}

/** 强制改密标记同理：缺列（0013 没跑）时当 false，别让登录 500 */
async function readMustChange(env, userId) {
  try {
    const row = await env.DB.prepare("SELECT must_change_password FROM users WHERE id = ?")
      .bind(userId)
      .first();
    return Boolean(row?.must_change_password);
  } catch {
    return false;
  }
}

async function logout({ request, env }) {
  const token = tokenFromRequest(request);
  await destroySession(env, token);
  return withCookie(ok({ loggedOut: true }), clearSessionCookie());
}

/** 改昵称与头像：只动这两列，其余字段一律不接 */
async function updateProfile({ request, env }) {
  const session = await getSession(env, request);
  if (!session) return fail("请先登录", 401);

  const limit = rateLimit(`profile:${session.id}`, { limit: 20, windowMs: 10 * 60_000 });
  if (!limit.allowed) return fail("操作过于频繁，请稍后再试", 429);

  const body = await readJson(request, 4_000);
  const name = validateDisplayName(body.displayName);
  if (!name.ok) return fail(name.message);
  const avatar = validateAvatar(body.avatar);
  if (!avatar.ok) return fail(avatar.message);

  await env.DB.prepare("UPDATE users SET display_name = ?, avatar = ? WHERE id = ?")
    .bind(name.value, avatar.value, session.id)
    .run();

  // 署名是提交时抄进各内容表的，改名之后要跟着改，
  // 否则「我的作品」换了名字，地图上还挂着旧名；用学号注册的账号改了姓名，
  // 公开页也不该继续露着学号。
  if (name.value !== session.displayName) {
    await env.DB.batch([
      env.DB.prepare("UPDATE cases SET author_name = ? WHERE author_id = ?").bind(
        name.value,
        session.id
      ),
      env.DB.prepare("UPDATE comments SET author_name = ? WHERE author_id = ?").bind(
        name.value,
        session.id
      ),
      env.DB.prepare("UPDATE slides SET author_name = ? WHERE author_id = ?").bind(
        name.value,
        session.id
      ),
      env.DB.prepare("UPDATE surveys SET author_name = ? WHERE author_id = ?").bind(
        name.value,
        session.id
      ),
      env.DB.prepare("UPDATE works SET author_name = ? WHERE author_id = ?").bind(
        name.value,
        session.id
      ),
    ]);
  }

  return ok({
    user: {
      ...publicUser(session),
      displayName: name.value,
      avatar: avatar.value,
    },
  });
}

/**
 * 改密码：先验当前密码，再按同一套强度规则校验新密码。
 * 改完把该账号的所有会话作废，再给当前这台设备发一张新会话——
 * 别的设备被踢下线，这里不至于被自己的操作踢掉。
 *
 * 被管理员重置过的账号靠这一条解开强制改密：清掉标记，其余接口才放行。
 * 新密码不许沿用默认口令，否则「必须改」这件事自己就架空了。
 */
async function changePassword({ request, env }) {
  const session = await getSession(env, request);
  if (!session) return fail("请先登录", 401);

  const limit = rateLimit(`pwd:${session.id}`, { limit: 6, windowMs: 10 * 60_000 });
  if (!limit.allowed) return fail("尝试过于频繁，请稍后再试", 429);

  const body = await readJson(request, 4_000);
  const current = String(body.currentPassword || "");
  const next = validatePassword(body.newPassword);
  if (!next.ok) return fail(next.message);
  if (next.value === DEFAULT_RESET_PASSWORD) {
    return fail("新密码不能是默认口令，请另设一个");
  }

  const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?")
    .bind(session.id)
    .first();
  if (!row) return fail("账号不存在", 404);
  if (!(await verifyPassword(current, row.password_hash))) {
    return fail("当前密码不正确", 401);
  }

  const hash = await hashPassword(next.value);
  await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .bind(hash, session.id)
    .run();

  if (await hasMustChangeColumn(env)) {
    await env.DB.prepare("UPDATE users SET must_change_password = 0 WHERE id = ?")
      .bind(session.id)
      .run();
  }

  await destroyUserSessions(env, session.id);
  const token = await createSession(env, {
    userId: session.id,
    username: session.username,
    role: session.role,
  });
  return withCookie(ok({ changed: true }), sessionCookie(token));
}
