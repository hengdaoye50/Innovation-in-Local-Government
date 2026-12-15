/**
 * POST /publicpolicy/api/contribute
 * Cloudflare Pages Function — create GitHub Issue (optional PR with md/txt body)
 * Secrets: GITHUB_TOKEN, GITHUB_REPO (default hengdaoye50/public-policy-textbook)
 */
import { clientIp, rateLimit } from "../../lib/http.js";

const ALLOWED = new Set([
  "https://jinhuazhang.top",
  "https://www.jinhuazhang.top",
  "https://innovation.jinhuazhang.top",
  "https://innovation-localgov.pages.dev",
]);

const TYPE_LABELS = {
  issue: ["勘误", "triage"],
  pr: ["共创", "triage"],
  case: ["案例", "triage"],
  other: ["triage"],
};

function corsHeaders(origin) {
  const allow = origin && ALLOWED.has(origin) ? origin : "https://jinhuazhang.top";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function json(status, obj, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" },
  });
}

async function gh(path, token, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "jinhuazhang-publicpolicy",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 400) };
  }
  if (!res.ok) {
    const err = new Error(`GitHub ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export async function onRequest(context) {
  const { request, env } = context;
  const origin = request.headers.get("Origin") || "";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") {
    return json(405, { error: "method not allowed" }, origin);
  }

  const ipLimit = rateLimit(`pp-contribute:${clientIp(request)}`, {
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return json(429, { error: "提交过于频繁，请稍后再试" }, origin);
  }

  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPO || "hengdaoye50/public-policy-textbook";
  if (!token) {
    return json(503, { error: "服务端未配置 GitHub Token" }, origin);
  }

  let fields = {};
  const ctype = request.headers.get("Content-Type") || "";
  try {
    if (ctype.includes("application/json")) {
      fields = await request.json();
    } else if (ctype.includes("multipart/form-data")) {
      const form = await request.formData();
      for (const [k, v] of form.entries()) {
        if (typeof v === "string") fields[k] = v;
      }
    } else {
      fields = await request.json();
    }
  } catch {
    return json(400, { error: "无法解析提交内容" }, origin);
  }

  const type = String(fields.type || "issue").slice(0, 20);
  const title = String(fields.title || "").trim().slice(0, 120);
  const body = String(fields.body || "").trim();
  const contact = String(fields.contact || "").trim().slice(0, 80);
  if (!title || !body) {
    return json(400, { error: "标题与说明不能为空" }, origin);
  }

  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";

  const issueBody = [
    "## 用户提交",
    "",
    body.slice(0, 12000),
    "",
    "## 元信息",
    `- 类型：${type}`,
    "- 来源：网站共创表单",
    `- 时间：${new Date().toISOString()}`,
    `- IP：${ip}`,
    contact ? `- 联系方式：${contact}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const labels = TYPE_LABELS[type] || TYPE_LABELS.other;

  try {
    // PR path: treat body as a markdown contribution file
    if (type === "pr" && body.length > 80) {
      const branch = `contrib/${Date.now().toString(36)}`;
      const main = await gh(`/repos/${repo}/branches/main`, token);
      const sha = main.commit?.sha;
      if (sha) {
        await gh(`/repos/${repo}/git/refs`, token, {
          method: "POST",
          body: JSON.stringify({ ref: `refs/heads/${branch}`, sha }),
        });
        const content = btoa(unescape(encodeURIComponent(body)));
        const safeName = title.replace(/[^\w一-鿿-]+/g, "_").slice(0, 40) || "contribution";
        await gh(`/repos/${repo}/contents/contrib/${safeName}.md`, token, {
          method: "PUT",
          body: JSON.stringify({
            message: `docs: ${title.slice(0, 80)}`,
            content,
            branch,
          }),
        });
        const pr = await gh(`/repos/${repo}/pulls`, token, {
          method: "POST",
          body: JSON.stringify({
            title: title.slice(0, 256),
            head: branch,
            base: "main",
            body: issueBody,
          }),
        });
        return json(
          200,
          {
            ok: true,
            id: String(pr.number || ""),
            html_url: pr.html_url || "",
            message: `已创建 Pull Request #${pr.number}`,
          },
          origin
        );
      }
    }

    const issue = await gh(`/repos/${repo}/issues`, token, {
      method: "POST",
      body: JSON.stringify({
        title: title.slice(0, 256),
        body: issueBody,
        labels,
      }),
    });
    return json(
      200,
      {
        ok: true,
        id: String(issue.number || ""),
        html_url: issue.html_url || "",
        message: `已创建 Issue #${issue.number}`,
      },
      origin
    );
  } catch (e) {
    return json(502, { error: `GitHub 写入失败: ${e.message || e}` }, origin);
  }
}
