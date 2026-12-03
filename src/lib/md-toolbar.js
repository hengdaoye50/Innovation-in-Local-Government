/**
 * Markdown 工具栏：把「改 textarea 里的文字」这件事从页面里抽出来。
 *
 * 只依赖一个 textarea 的 selectionStart / selectionEnd，不引入第三方编辑器；
 * 手机上原生 textarea 的撤销、输入法与选择都还在，比套一层编辑器壳子可靠。
 * 页面只需要给按钮写 data-md-tool，并传一个 onChange 去刷新预览与字数。
 */
import { toast } from "./dom.js";

const FENCE = "```";

export function mountMarkdownToolbar(toolbar, textarea, { onChange = () => {} } = {}) {
  if (!toolbar || !textarea) return null;

  const fire = () => {
    // 点完按钮光标要留在正文里，手机上屏幕键盘才不会收起来
    textarea.focus();
    onChange();
  };

  const wrapInline = (before, after, placeholder = "文字") => {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const picked = value.slice(s, e);
    const text = picked || placeholder;
    textarea.value = value.slice(0, s) + before + text + after + value.slice(e);
    textarea.focus();
    textarea.setSelectionRange(s + before.length, s + before.length + text.length);
    fire();
  };

  const prefixLines = (prefix) => {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const start = value.lastIndexOf("\n", Math.max(s - 1, 0)) + 1;
    const endIdx = value.indexOf("\n", e);
    const end = endIdx === -1 ? value.length : endIdx;
    const block = value.slice(start, end);
    const lines = block.split("\n");
    const filled = lines.filter((line) => line.trim());
    // 已经带前缀就取消，省得连点两次变成 "## ##"
    const allPrefixed = filled.length > 0 && filled.every((line) => line.startsWith(prefix));
    const next = lines
      .map((line) => (allPrefixed ? line.slice(prefix.length) : `${prefix}${line}`))
      .join("\n");
    textarea.value = value.slice(0, start) + next + value.slice(end);
    textarea.focus();
    textarea.setSelectionRange(start + next.length, start + next.length);
    fire();
  };

  const insertBlock = (text, caretOffset = null) => {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const before = value.slice(0, s);
    const after = value.slice(e);
    const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
    const tail = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
    const payload = lead + text + tail;
    textarea.value = before + payload + after;
    textarea.focus();
    const caret = caretOffset === null ? before.length + payload.length : before.length + caretOffset;
    textarea.setSelectionRange(caret, caret);
    fire();
  };

  const fenceCode = () => {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const picked = value.slice(s, e) || "代码";
    const before = value.slice(0, s);
    const after = value.slice(e);
    const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
    const tail = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
    const payload = `${lead}${FENCE}\n${picked}\n${FENCE}${tail}`;
    textarea.value = before + payload + after;
    textarea.focus();
    const innerStart = before.length + lead.length + FENCE.length + 1;
    textarea.setSelectionRange(innerStart, innerStart + picked.length);
    fire();
  };

  /**
   * 整理分段：把「只有单换行的一整片文字」拆成按空行分段的段落。
   * 从 Word / 聊天窗口粘进来时最需要这一步。不碰代码块；
   * 连续列表项、连续引用行之间不插空行，否则列表会被拆散。
   */
  const tidyParagraphs = () => {
    const source = textarea.value.replace(/\r\n/g, "\n");
    if (!source.trim()) return;

    const familyOf = (line) => {
      const text = line.trim();
      if (/^[-*+]\s/.test(text)) return "bullet";
      if (/^\d+[.)]\s/.test(text)) return "ordered";
      if (/^>/.test(text)) return "quote";
      if (/^#{1,6}\s/.test(text)) return "heading";
      if (/^\|/.test(text)) return "table";
      return "";
    };

    const lines = source.split("\n");
    const out = [];
    let inFence = false;

    lines.forEach((line, i) => {
      if (/^\s*```/.test(line)) inFence = !inFence;
      const prev = out.length ? out[out.length - 1] : null;
      const family = familyOf(line);
      const sameFamily = family !== "" && prev !== null && family === familyOf(prev);
      const needBlank =
        i > 0 && !inFence && prev !== null && prev.trim() !== "" && line.trim() !== "" && !sameFamily;
      if (needBlank) out.push("");
      out.push(line);
    });

    const next = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (next === textarea.value.trim()) {
      toast("看着已经分好了，不用再整");
      return;
    }
    textarea.value = next;
    textarea.focus();
    fire();
    toast("已按空行分段，列表和引用没动");
  };

  const run = (tool) => {
    switch (tool) {
      case "h2":
        prefixLines("## ");
        break;
      case "h3":
        prefixLines("### ");
        break;
      case "quote":
        prefixLines("> ");
        break;
      case "ul":
        prefixLines("- ");
        break;
      case "ol":
        prefixLines("1. ");
        break;
      case "bold":
        wrapInline("**", "**");
        break;
      case "italic":
        wrapInline("*", "*");
        break;
      case "code":
        wrapInline("`", "`", "代码");
        break;
      case "codeblock":
        fenceCode();
        break;
      case "link":
        wrapInline("[", "](https://)", "链接文字");
        break;
      case "hr":
        insertBlock("---");
        break;
      case "tidy":
        tidyParagraphs();
        break;
      default:
        break;
    }
  };

  toolbar.querySelectorAll("[data-md-tool]").forEach((btn) => {
    btn.addEventListener("click", () => run(btn.dataset.mdTool));
  });

  // 桌面上常用快捷键；输入法组合键与系统快捷键不拦
  textarea.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      event.preventDefault();
      run("bold");
    } else if (key === "i") {
      event.preventDefault();
      run("italic");
    } else if (key === "k") {
      event.preventDefault();
      run("link");
    }
  });

  return { run, wrapInline, prefixLines, insertBlock };
}
