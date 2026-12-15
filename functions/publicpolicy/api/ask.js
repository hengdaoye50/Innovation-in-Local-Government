/**
 * POST /publicpolicy/api/ask
 * 教材问答。模型调用走平台统一的 DeepSeek 通道（functions/lib/llm.js），
 * 前端只提交问题，不接触密钥。
 */
import { readJson, handleError, clientIp, rateLimit, json, methodNotAllowed } from "../../lib/http.js";
import { complete, llmReady } from "../../lib/llm.js";

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") return methodNotAllowed(["POST"]);

  const ipLimit = rateLimit(`pp-ask:${clientIp(request)}`, {
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return json({ error: "提问过于频繁，请稍后再试" }, 429);
  }

  try {
    if (!llmReady(env)) return json({ error: "服务端未配置模型密钥" }, 503);

    const data = await readJson(request, 8_000);
    const question = String(data.question || "").trim().slice(0, 500);
    if (!question) return json({ error: "question required" }, 400);

    const maxChars = Math.max(200, Math.min(Number(data.max_chars) || 800, 1000));
    const system = `你是《公共政策分析》课程所用教材的助教。仅依据该教材的知识体系作答，用中文，简要连贯，不超过${maxChars}字；不确定时说明限度，并提示相关章节。`;

    // 平台模型开启了思考模式，max_tokens 要覆盖「思考 + 正文」
    const answer = await complete(env, {
      system,
      messages: [{ role: "user", content: question }],
      temperature: 0.3,
      maxTokens: Math.min(2400, maxChars * 2 + 600),
    });

    return json({ answer: answer.slice(0, maxChars + 50) });
  } catch (err) {
    return handleError(err);
  }
}
