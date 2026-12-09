/**
 * 材料留档导出：把某一类材料打成一个 ZIP。
 *
 * 数据分两步取：清单走 /api/works?export=1（服务端分页，每页 100 份），
 * 附件走 /api/works/files/:id（与预览、下载同一个通道），ZIP 在浏览器里拼。
 * 这样服务端不碰压缩，几百 MB 的包也不会把 Functions 的 CPU 打满；
 * 代价是导出期间页面要持有这些字节，课程量级（几十到一两百份材料）足够。
 *
 * 包内结构：
 *   清单.csv                              一份材料一行，含批阅结论与附件名
 *   说明.txt                              这次导出的口径与份数
 *   01_标题_提交人_日期/附件.docx          每份材料一个文件夹
 */
import { works as worksApi, workFiles } from "./api.js";
import { createZip, encodeText } from "./zip.js";

const PAGE_SIZE = 100;
const MAX_NAME = 48;

const STATUS_TEXT = {
  submitted: "待批阅",
  returned: "已退回",
  reviewed: "已批阅",
  archived: "已归档",
};

const VERDICT_TEXT = { excellent: "优秀", pass: "通过", return: "退回" };

/** 去掉文件名 / 文件夹名里的非法字符；开头的点会让文件变成隐藏文件，一并清掉 */
export function safeName(value, fallback = "未命名") {
  const text = String(value ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .trim();
  if (!text) return fallback;
  const chars = [...text];
  return chars.length > MAX_NAME ? chars.slice(0, MAX_NAME).join("") : chars.join("");
}

function stampNow() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function dateTimeText(value) {
  return String(value || "").replace("T", " ").slice(0, 16);
}

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function buildManifest(items) {
  const head = [
    "序号",
    "类型",
    "标题",
    "课程",
    "学期",
    "组别",
    "成员",
    "提交人",
    "提交时间",
    "状态",
    "批阅结论",
    "批阅人",
    "批阅时间",
    "附件数",
    "附件",
    "在线链接",
    "材料编号",
  ];
  const rows = items.map((item, index) => {
    const files = item.files || [];
    return [
      index + 1,
      item.kindLabel || "材料",
      item.title || "",
      item.course || "",
      item.term || "",
      item.groupName || "",
      item.members || "",
      item.submitter || item.author || "",
      dateTimeText(item.createdAt),
      STATUS_TEXT[item.status] || item.status || "",
      VERDICT_TEXT[item.verdict] || "",
      item.reviewer || "",
      dateTimeText(item.reviewedAt),
      files.length,
      files.map((f) => f.name).join("；"),
      (item.links || []).map((l) => `${l.title || l.url}：${l.url}`).join("；"),
      item.id || "",
    ];
  });
  const csv = [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  // BOM：Excel 双击打开中文不乱码
  return `\ufeff${csv}`;
}

function buildReadme({ kindLabel, includeArchived, items, fileCount, failures }) {
  const lines = [
    "材料留档导出",
    "",
    `类型：${kindLabel || "全部材料"}`,
    `范围：${includeArchived ? "全部已提交材料（含已归档）" : "已提交材料（不含已归档）"}`,
    `导出时间：${dateTimeText(new Date().toISOString())}`,
    `材料：${items.length} 份`,
    `附件：${fileCount} 个`,
    "",
    "清单.csv 一份材料一行，含提交人、状态、批阅结论与附件名；",
    "包内每个文件夹对应一份材料，文件夹名前的编号与清单的序号一致。",
  ];
  if (failures.length) {
    lines.push("", `有 ${failures.length} 个附件没能取回，见「未打包文件.txt」。`);
  }
  return lines.join("\r\n");
}

function buildFailureNote(failures) {
  return [
    "以下附件在导出时没能取回，清单里仍保留这份材料，但包里缺对应文件：",
    "",
    ...failures.map((line) => `- ${line}`),
    "",
    "可以稍后重试；如果一直失败，请到材料详情里单独下载。",
  ].join("\r\n");
}

/** 触发一次浏览器下载；对象 URL 留几秒再回收，Safari 立刻回收会让下载变空 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * @param {string} kind 类型值；空字符串表示全部类型
 * @param {{kindLabel?: string, includeArchived?: boolean, onProgress?: (p: object) => void}} options
 * @returns {Promise<{blob: Blob, fileName: string, count: number, fileCount: number, failures: string[]}>}
 */
export async function exportWorkKind(
  kind,
  { kindLabel = "", includeArchived = false, onProgress } = {}
) {
  const items = [];
  let total = 0;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await worksApi.exportPage({
      kind,
      archived: includeArchived ? "1" : "",
      limit: PAGE_SIZE,
      offset,
    });
    const batch = Array.isArray(page?.items) ? page.items : [];
    total = Number(page?.total) || total;
    items.push(...batch);
    onProgress?.({ phase: "list", loaded: items.length, total });
    if (batch.length < PAGE_SIZE || items.length >= total) break;
  }

  if (!items.length) {
    throw new Error(
      includeArchived ? "这一类没有已提交的材料。" : "这一类没有已提交的材料（已归档的不计入）。"
    );
  }

  const now = new Date();
  const zip = createZip();
  const failures = [];
  const usedNames = new Set();
  const fileTotal = items.reduce((sum, item) => sum + (item.files || []).length, 0);
  const totalBytes = items.reduce(
    (sum, item) => sum + (item.files || []).reduce((n, f) => n + (Number(f.size) || 0), 0),
    0
  );
  onProgress?.({ phase: "plan", files: fileTotal, bytes: totalBytes, items: items.length });

  // 清单放最前面，解压一眼能看到这次导出的是什么
  zip.add("清单.csv", encodeText(buildManifest(items)), { date: now });

  let packed = 0;
  for (const [index, item] of items.entries()) {
    const folder = [
      String(index + 1).padStart(2, "0"),
      safeName(item.title, "未命名材料"),
      safeName(item.submitter || item.author || "佚名", "佚名"),
      String(item.createdAt || "").slice(0, 10) || "日期不明",
    ].join("_");

    for (const file of item.files || []) {
      let bytes;
      try {
        const res = await fetch(workFiles.url(file.id), { credentials: "same-origin" });
        if (!res.ok) throw new Error(String(res.status));
        bytes = await res.arrayBuffer();
      } catch {
        failures.push(`${folder} / ${file.name}`);
        onProgress?.({ phase: "files", done: packed, total: fileTotal, name: file.name });
        continue;
      }

      // 同一份材料里重名的附件加序号，别让后一个覆盖前一个
      let name = safeName(file.name, "附件");
      let seq = 1;
      while (usedNames.has(`${folder}/${name}`)) {
        seq += 1;
        name = `${seq}_${safeName(file.name, "附件")}`;
      }
      usedNames.add(`${folder}/${name}`);

      const date = file.createdAt ? new Date(file.createdAt) : now;
      zip.add(`${folder}/${name}`, bytes, { date });
      packed += 1;
      onProgress?.({ phase: "files", done: packed, total: fileTotal, name: file.name });
    }
  }

  zip.add(
    "说明.txt",
    encodeText(buildReadme({ kindLabel, includeArchived, items, fileCount: packed, failures })),
    { date: now }
  );
  if (failures.length) {
    zip.add("未打包文件.txt", encodeText(buildFailureNote(failures)), { date: now });
  }

  return {
    blob: zip.blob(),
    fileName: `${safeName(kindLabel || "材料", "材料")}_${stampNow()}${
      includeArchived ? "_含归档" : ""
    }.zip`,
    count: items.length,
    fileCount: packed,
    failures,
  };
}
