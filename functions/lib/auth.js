/**
 * 认证：PBKDF2 密码校验 + KV 会话
 * 与 polihot 一致的强度要求，但不保存任何可还原的密码副本。
 */

const SESSION_PREFIX = "auth:session:";
const SESSION_TTL = 60 * 60 * 24 * 7; // 7 天
const COOKIE_NAME = "ilg_session";

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

/**
 * 管理员重置密码时用的默认口令。
 * 只有后台重置这一条路会写它，学生自己改密码仍须过 validatePassword。
 * 口令本身不保密（界面会直接显示给人看），保密的是「谁被重置了」这件事。
 */
export const DEFAULT_RESET_PASSWORD = "Aa123456";

/**
 * 注册账号校验：学生统一用学号注册，教师 / 观察员邀请码同样落在一个账号上。
 * 学号允许字母、数字与短横线（部分院系的学号带字母或分隔），长度按 6–24 位卡。
 * 登录不做格式校验，老账号（当年自定的用户名）仍然能进。
 */
export function validateUsername(value) {
  const u = String(value || "").trim();
  if (!/^[A-Za-z0-9-]+$/.test(u)) {
    return { ok: false, message: "学号只能包含字母、数字与短横线" };
  }
  if (u.length < 6 || u.length > 24) return { ok: false, message: "学号需为 6–24 位" };
  return { ok: true, value: u };
}

export function validatePassword(value) {
  const p = String(value || "");
  if (p.length < 8 || p.length > 18) return { ok: false, message: "密码长度需为 8–18 位" };
  if (!/[A-Z]/.test(p)) return { ok: false, message: "密码需包含大写字母" };
  if (!/[a-z]/.test(p)) return { ok: false, message: "密码需包含小写字母" };
  if (!/[0-9]/.test(p)) return { ok: false, message: "密码需包含数字" };
  return { ok: true, value: p };
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$100000$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [scheme, iterStr, saltHex, hashHex] = String(stored).split("$");
    if (scheme !== "pbkdf2") return false;
    const iterations = parseInt(iterStr, 10);
    if (!Number.isFinite(iterations) || iterations < 10000) return false;
    const salt = fromHex(saltHex);
    const expected = fromHex(hashHex);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
        key,
        expected.length * 8
      )
    );
    if (bits.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i += 1) diff |= bits[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export function randomToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

/**
 * 6 位字母数字邀请码。
 * 字母表剔除了 I/O/0/1 这类易混字符，且强制至少各含一位字母与数字，
 * 避免出现「全是数字」这种容易被顺序猜到的组合。
 */
export function randomInviteCode() {
  const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const DIGITS = "23456789";
  const ALPHABET = LETTERS + DIGITS;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    let code = "";
    for (let i = 0; i < 6; i += 1) code += ALPHABET[bytes[i] % ALPHABET.length];
    if (/[A-Z]/.test(code) && /[0-9]/.test(code)) return code;
  }

  // 极端情况下兜底：直接拼一个确定混合的码
  const pick = (set, n) => {
    const bytes = crypto.getRandomValues(new Uint8Array(n));
    let s = "";
    for (let i = 0; i < n; i += 1) s += set[bytes[i] % set.length];
    return s;
  };
  return pick(DIGITS, 1) + pick(LETTERS, 4) + pick(DIGITS, 1);
}

export async function createSession(env, { userId, username, role }) {
  const token = randomToken();
  await env.SESSIONS.put(
    SESSION_PREFIX + token,
    JSON.stringify({ userId, username, role, createdAt: new Date().toISOString() }),
    { expirationTtl: SESSION_TTL }
  );
  return token;
}

export async function destroySession(env, token) {
  if (token) await env.SESSIONS.delete(SESSION_PREFIX + token);
}

export function sessionCookie(token) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function tokenFromRequest(request) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  return match ? match[1] : null;
}

/**
 * 后加列的探测：迁移没跑齐时，写死 SELECT 会让登录直接 500，
 * 用户看到的是「服务暂时不可用」——密码对也进不来，还查不出原因。
 * 这里先探一次，探不到就退回不带该列的查询，登录照常可用，只是那个字段为空。
 * 结果按 isolate 缓存，不每次都查。
 */
const columnKnown = { avatar: null, mustChange: null };

async function hasColumn(env, key, probeSql) {
  if (columnKnown[key] !== null) return columnKnown[key];
  try {
    await env.DB.prepare(probeSql).first();
    columnKnown[key] = true;
  } catch {
    columnKnown[key] = false;
  }
  return columnKnown[key];
}

/** avatar（0010 迁移）：没有这一列就退回不带头像的查询 */
export function hasAvatarColumn(env) {
  return hasColumn(env, "avatar", "SELECT avatar FROM users LIMIT 1");
}

/** must_change_password（0013 迁移）：后台重置密码后强制改密用的标记 */
export function hasMustChangeColumn(env) {
  return hasColumn(env, "mustChange", "SELECT must_change_password FROM users LIMIT 1");
}

/** 取当前会话；用户被停用时立即失效 */
export async function getSession(env, request) {
  const token = tokenFromRequest(request);
  if (!token) return null;
  const raw = await env.SESSIONS.get(SESSION_PREFIX + token);
  if (!raw) return null;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  const withAvatar = await hasAvatarColumn(env);
  const withMustChange = await hasMustChangeColumn(env);
  const user = await env.DB.prepare(
    `SELECT id, username, display_name, role, status${withAvatar ? ", avatar" : ""}${
      withMustChange ? ", must_change_password" : ""
    }
       FROM users WHERE id = ?`
  )
    .bind(payload.userId)
    .first();
  if (!user || user.status !== "active") return null;
  return {
    token,
    id: user.id,
    username: user.username,
    displayName: user.display_name || user.username,
    role: user.role,
    avatar: user.avatar || "",
    mustChangePassword: Boolean(user.must_change_password),
  };
}

/**
 * 作废某个用户的全部会话。改密码后要这么做：别处的登录都该断掉。
 * KV 只能按前缀列，逐个读值判断归属——这门课的账号数量级下够用。
 */
export async function destroyUserSessions(env, userId) {
  let cursor;
  let removed = 0;
  do {
    const page = await env.SESSIONS.list({ prefix: SESSION_PREFIX, cursor });
    for (const key of page.keys) {
      const raw = await env.SESSIONS.get(key.name);
      if (!raw) continue;
      try {
        if (JSON.parse(raw).userId === userId) {
          await env.SESSIONS.delete(key.name);
          removed += 1;
        }
      } catch {
        /* 值坏了就当它不存在 */
      }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return removed;
}

export function isStaff(session) {
  return session?.role === "teacher" || session?.role === "admin";
}

/**
 * 观察员账号只读：能看案例、展位、材料，但不能提交、评论、用工作台。
 * 所有写接口在拿到 session 后都要过这一关。
 */
export function isReadOnly(session) {
  return session?.role === "observer";
}

export function publicUser(session) {
  if (!session) return null;
  return {
    id: session.id,
    username: session.username,
    displayName: session.displayName,
    role: session.role,
    avatar: session.avatar || "",
    mustChangePassword: Boolean(session.mustChangePassword),
  };
}

/** 显示名：1–20 字，去掉首尾空白，不允许控制字符 */
export function validateDisplayName(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, message: "昵称不能为空" };
  if ([...text].length > 20) return { ok: false, message: "昵称最多 20 个字" };
  if (/[\u0000-\u001f\u007f]/.test(text)) return { ok: false, message: "昵称含有不可见字符" };
  return { ok: true, value: text };
}

/** 预设头像编号：m1–m8，可带 :1–:4 的配色；空值表示回到首字母章 */
export function validateAvatar(value) {
  const text = String(value ?? "").trim();
  if (!text) return { ok: true, value: "" };
  if (!/^m[1-8](:[1-4])?$/.test(text)) return { ok: false, message: "头像编号不合法" };
  return { ok: true, value: text };
}

/** 缺少必要绑定时的统一报错 */
export function checkBindings(env) {
  if (!env.DB) return "服务端缺少 D1 绑定（DB）";
  if (!env.SESSIONS) return "服务端缺少 KV 绑定（SESSIONS）";
  return null;
}
