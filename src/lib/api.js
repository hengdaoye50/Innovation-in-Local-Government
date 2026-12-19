/** API 客户端 —— 所有请求都走 Pages Functions */

const BASE = "";

class ApiError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, { method = "GET", body, signal, headers = {} } = {}) {
  const init = {
    method,
    credentials: "same-origin",
    signal,
    headers: { Accept: "application/json", ...headers },
  };

  if (body !== undefined) {
    if (body instanceof FormData || body instanceof Blob) {
      init.body = body;
    } else {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
  }

  let res;
  try {
    res = await fetch(BASE + path, init);
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiError("网络连接失败，请检查网络后重试", 0);
  }

  const text = await res.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { ok: false, error: text.slice(0, 240) };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      payload?.error || `请求失败（${res.status}）`,
      res.status,
      payload?.detail
    );
  }

  return payload?.data !== undefined ? payload.data : payload;
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: "GET" }),
  post: (path, body, opts) => request(path, { ...opts, method: "POST", body }),
  patch: (path, body, opts) => request(path, { ...opts, method: "PATCH", body }),
  put: (path, body, opts) => request(path, { ...opts, method: "PUT", body }),
  del: (path, opts) => request(path, { ...opts, method: "DELETE" }),
};

export { ApiError };

/* —— 各业务域 —— */

export const auth = {
  me: () => api.get("/api/auth/me"),
  login: (username, password) => api.post("/api/auth/login", { username, password }),
  register: (username, password, invite) =>
    api.post("/api/auth/register", { username, password, invite }),
  logout: () => api.post("/api/auth/logout", {}),
  // 改昵称与头像
  updateProfile: (displayName, avatar) =>
    api.patch("/api/auth/me", { displayName, avatar }),
  // 改密码：成功后其它设备会被踢下线，当前设备换一张新会话
  changePassword: (currentPassword, newPassword) =>
    api.post("/api/auth/password", { currentPassword, newPassword }),
};

export const cases = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
    ).toString();
    return api.get(`/api/cases${q ? `?${q}` : ""}`);
  },
  detail: (id) => api.get(`/api/cases/${encodeURIComponent(id)}`),
  // 自己的作品：含审核中与已退回，学生要知道被退回的理由
  mine: (limit = 50) => api.get(`/api/cases?mine=1&limit=${limit}`),
  create: (payload) => api.post("/api/cases", payload),
  // 作者修改自己被退回/审核中的作品
  update: (id, payload) => api.put(`/api/cases/${encodeURIComponent(id)}`, payload),
  setStatus: (id, status) => api.patch(`/api/cases/${encodeURIComponent(id)}`, { status }),
};

export const slides = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
    ).toString();
    return api.get(`/api/slides${q ? `?${q}` : ""}`);
  },
  detail: (id) => api.get(`/api/slides/${encodeURIComponent(id)}`),
  // 自己上传的展位，含「仅自己可见」
  mine: (limit = 30) => api.get(`/api/slides?mine=1&limit=${limit}`),
};

export const surveys = {
  list: (limit = 60) => api.get(`/api/surveys?limit=${limit}`),
  // 自己在个人页里回看：含被下架的，不分状态
  mine: (limit = 30) => api.get(`/api/surveys?mine=1&limit=${limit}`),
  detail: (id) => api.get(`/api/surveys/${encodeURIComponent(id)}`),
  create: (payload) => api.post("/api/surveys", payload),
  update: (id, payload) => api.put(`/api/surveys/${encodeURIComponent(id)}`, payload),
  remove: (id) => api.del(`/api/surveys/${encodeURIComponent(id)}`),
};

export const surveyImages = {
  // 直接发二进制，省掉 base64 的三成膨胀
  upload: (blob, { width, height } = {}) =>
    request(`/api/survey-images?w=${Math.round(width || 0)}&h=${Math.round(height || 0)}`, {
      method: "POST",
      body: blob,
      headers: { "Content-Type": blob.type || "image/jpeg" },
    }),
  remove: (id) => api.del(`/api/survey-images/${encodeURIComponent(id)}`),
};

/* —— 材料提交 —— */

const workQuery = (params = {}) =>
  new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
  ).toString();

export const works = {
  // 自己的全部（含被退回的）
  mine: (limit = 50) => api.get(`/api/works?mine=1&limit=${limit}`),
  // 教师批阅队列
  queue: (params = {}) => api.get(`/api/works?queue=1&${workQuery(params)}`),
  // 后台「留档导出」：各类份数
  summary: () => api.get("/api/works?summary=1"),
  // 留档导出的一页清单（服务端按分页给，附件再逐个取）
  exportPage: (params = {}) => api.get(`/api/works?export=1&${workQuery(params)}`),
  // 各课程 / 期中作业的提交截止时间（学生与教师读同一份）
  deadlines: () => api.get("/api/works/deadlines"),
  // 已放上展示板的：所有人可见
  featured: (limit = 24) => api.get(`/api/works?featured=1&limit=${limit}`),
  detail: (id) => api.get(`/api/works/${encodeURIComponent(id)}`),
  create: (payload) => api.post("/api/works", payload),
  update: (id, payload) => api.put(`/api/works/${encodeURIComponent(id)}`, payload),
  review: (id, payload) => api.patch(`/api/works/${encodeURIComponent(id)}`, payload),
  remove: (id) => api.del(`/api/works/${encodeURIComponent(id)}`),
};

export const workFiles = {
  // 文件名走查询串，正文就是文件本身，不做 base64
  upload: (file) =>
    request(`/api/works/files?name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      body: file,
      headers: { "Content-Type": file.type || "application/octet-stream" },
    }),
  // 下载/预览地址：直接给浏览器用，不走 fetch
  url: (id) => `/api/works/files/${encodeURIComponent(id)}`,
  // 强制存成文件：PDF 默认内嵌预览，后台的「下载」按钮不能靠它
  downloadUrl: (id) => `/api/works/files/${encodeURIComponent(id)}?download=1`,
};

/* —— MPA 作业 —— */

export const homework = {
  // 自己交过的全部（待批阅 + 已批阅）
  mine: (limit = 50) => api.get(`/api/homework?mine=1&limit=${limit}`),
  // 教师批阅队列：status 为空表示全部
  queue: (params = {}) => api.get(`/api/homework?queue=1&${workQuery(params)}`),
  // 后台页签角标：只回计数
  summary: () => api.get("/api/homework?summary=1"),
  detail: (id) => api.get(`/api/homework/${encodeURIComponent(id)}`),
  create: (payload) => api.post("/api/homework", payload),
  update: (id, payload) => api.put(`/api/homework/${encodeURIComponent(id)}`, payload),
  // 暂存：不校验完整字段，也不进教师队列
  createDraft: (payload) => api.post("/api/homework", { ...payload, draft: true }),
  saveDraft: (id, payload) =>
    api.put(`/api/homework/${encodeURIComponent(id)}`, { ...payload, draft: true }),
  review: (id, payload) => api.patch(`/api/homework/${encodeURIComponent(id)}`, payload),
  remove: (id) => api.del(`/api/homework/${encodeURIComponent(id)}`),
};

export const posts = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
    ).toString();
    return api.get(`/api/posts${q ? `?${q}` : ""}`);
  },
  detail: (id) => api.get(`/api/posts/${encodeURIComponent(id)}`),
};

export const comments = {
  list: (targetType, targetId) =>
    api.get(`/api/comments?target_type=${targetType}&target_id=${encodeURIComponent(targetId)}`),
  create: (targetType, targetId, body) =>
    api.post("/api/comments", { target_type: targetType, target_id: targetId, body }),
};

/* —— 师生互联 —— */

export const questions = {
  // 学生：自己提过的全部（含老师已回复的）
  mine: (limit = 50) => api.get(`/api/questions?mine=1&limit=${limit}`),
  // 教师：全部提问，可按「等谁回」筛
  queue: (awaiting = "", limit = 100) =>
    api.get(`/api/questions?queue=1&limit=${limit}${awaiting ? `&awaiting=${awaiting}` : ""}`),
  detail: (id) => api.get(`/api/questions/${encodeURIComponent(id)}`),
  create: (subject, body) => api.post("/api/questions", { subject, body }),
  reply: (id, body) => api.post(`/api/questions/${encodeURIComponent(id)}/messages`, { body }),
};

export const officeHours = {
  mine: (limit = 50) => api.get(`/api/office-hours?mine=1&limit=${limit}`),
  // 教师队列：额外带回已占用的时段（booked）与可约档位（days / slots）
  queue: (status = "", limit = 200) =>
    api.get(`/api/office-hours?queue=1&limit=${limit}${status ? `&status=${status}` : ""}`),
  detail: (id) => api.get(`/api/office-hours/${encodeURIComponent(id)}`),
  create: (payload) => api.post("/api/office-hours", payload),
  decide: (id, payload) => api.patch(`/api/office-hours/${encodeURIComponent(id)}`, payload),
  cancel: (id) =>
    api.patch(`/api/office-hours/${encodeURIComponent(id)}`, { status: "cancelled" }),
  // 后台页签角标
  summary: () => api.get("/api/connect/summary"),
};

export const admin = {
  invites: () => api.get("/api/admin/invites"),
  createInvite: (role = "student", note = "", count = 1) =>
    api.post("/api/admin/invites", { role, note, count }),
  setInviteNote: (code, note) => api.patch(`/api/admin/invites/${code}`, { note }),
  deleteInvite: (code) => api.del(`/api/admin/invites/${code}`),
  purge: () => api.post("/api/admin/purge", {}),
  pending: () => api.get("/api/admin/cases?status=pending"),
  users: () => api.get("/api/admin/users"),
  setUserRole: (id, role) => api.patch(`/api/admin/users/${id}`, { role }),
  setUserStatus: (id, status) => api.patch(`/api/admin/users/${id}`, { status }),
  // 材料提交截止时间：deadline 传 null 清除
  setWorkDeadline: (target, deadline) =>
    api.put("/api/admin/work-deadlines", { target, deadline }),
};

/**
 * 流式对话：逐段回调，返回完整文本。
 * 后端约定 line-delimited JSON：{"delta":"..."} / {"done":true} / {"error":"..."}
 */
export async function streamChat({ messages, signal, onDelta, onMeta }) {
  const res = await fetch("/api/chat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal,
  });

  if (!res.ok || !res.body) {
    let detail = "";
    try {
      detail = (await res.json())?.error || "";
    } catch {
      /* ignore */
    }
    throw new ApiError(detail || `对话服务不可用（${res.status}）`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let event;
      try {
        event = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (event.error) throw new ApiError(event.error, 502);
      if (event.meta && onMeta) onMeta(event.meta);
      if (event.delta) {
        full += event.delta;
        onDelta?.(event.delta, full);
      }
      if (event.done) return full;
    }
  }

  return full;
}
