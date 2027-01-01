/** 提交截止时间的前端口径：与服务端 functions/lib/deadlines.js 对应 */

import { SPECIAL_WORK_KINDS } from "./courses.js";

export const MINUTE_MS = 60_000;

/** 一份材料该看哪一条截止时间；key 与服务端 DEADLINE_TARGETS 一致 */
export function deadlineTargetFor(kind, course) {
  if (SPECIAL_WORK_KINDS.includes(kind)) return `kind:${kind}`;
  const name = String(course || "").trim();
  return name ? `course:${name}` : "";
}

/**
 * 是否已过截止时间。
 * 所选的是「23:59」，到这一分钟结束前都还能交，所以以 +60 秒为界。
 */
export function deadlinePassed(deadline, now = Date.now()) {
  const ms = Date.parse(String(deadline || ""));
  if (!Number.isFinite(ms)) return false;
  return now >= ms + MINUTE_MS;
}

/** 剩余时间：剩余 N 分钟 / 剩余 N 小时 / 剩余 N 天；已截止 */
export function remainingText(deadline, now = Date.now()) {
  if (!deadline) return "";
  const ms = Date.parse(String(deadline || ""));
  if (!Number.isFinite(ms)) return "";
  const left = ms + MINUTE_MS - now;
  if (left <= 0) return "已截止";
  const minutes = Math.ceil(left / 60_000);
  if (minutes < 60) return `剩余 ${minutes} 分钟`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 48) return `剩余 ${hours} 小时`;
  return `剩余 ${Math.ceil(hours / 24)} 天`;
}

/** 按浏览者本地时区显示，例如 2026-12-20 23:59 */
export function formatDeadline(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/** ISO → <input type="datetime-local"> 的本地时间值 */
export function isoToLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> 的本地时间值 → UTC ISO（取整到分钟） */
export function localInputToIso(value) {
  const d = new Date(String(value || ""));
  if (Number.isNaN(d.getTime())) return "";
  return new Date(Math.floor(d.getTime() / MINUTE_MS) * MINUTE_MS).toISOString();
}
