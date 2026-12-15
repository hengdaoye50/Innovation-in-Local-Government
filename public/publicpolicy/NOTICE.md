# 《公共政策分析》新形态教材收录说明

本目录是《公共政策学》新形态教材（公共政策分析课程使用）的静态站点副本，作为图治平台「公共政策分析」入口的交互教材，由平台顶栏的「公共政策分析」进入。

- 原站线上地址：<https://jinhuazhang.top/publicpolicy/>
- 网站源仓库：`hengdaoye50/jinhuazhang.top` 的 `static/publicpolicy/`，收录提交 `22118dd03b89f64962d21e66c513d8791f32d164`（2026-12-15）
- 教材正文与数据源仓库：<https://github.com/hengdaoye50/public-policy-textbook>
- 上游仓库未附带独立许可证文件；原站页面、正文与素材的版权归原作者与课程团队所有。

## 本平台对副本做的修改

1. **首页课程名**
   - `index.html` 的页面标题、meta 描述、顶栏站名、首屏标题与页脚，均把《公共政策学》/「公共政策学」课程表述改为《公共政策分析》/「公共政策分析」。
   - 按用户要求，**教材正文与数据不动**：`data/book.json`、`data/chapters/*.json`、`about.html` 正文及 `book.html` / `chapter.html` 等非首页内容里的「公共政策学」保持原样。
2. **平台入口**
   - `index.html`、`book.html`、`chapter.html`、`about.html` 均载入 `platform.css`，并在顶栏加入「← 返回图治」链接。
3. **视觉适配（`platform.css`）**
   - 浅色模式换用平台纸 `#FDF8F0` / 卡片 `#FFFDF8` / 墨 `#2C2C2C` / 紫 `#7E0C6E` / 金 `#C4A265` 与纸纹；深色模式保留原站配色。
   - 标题与正文使用平台衬线/无衬线栈；按钮圆角收到 8px、浮层 16px；顶栏与页脚改金色细线。
   - 窄屏下把品牌与返回入口排一行、导航收成一条可横向滑动的菜单，修复原站 390px 下导航逐字换行的问题。
4. **接口**
   - `functions/publicpolicy/api/ask.js`：原站走 Fireworks，本副本改为平台统一的 `functions/lib/llm.js`（DeepSeek，`DEEPSEEK_API_KEY`），并加每 IP 提问限流。
   - `functions/publicpolicy/api/contribute.js`：保留原站的 GitHub Issue / PR 写入逻辑，增加每 IP 提交限流，并把平台域名加入 CORS 白名单。该接口需要平台 Pages 配置 `GITHUB_TOKEN` secret（可选 `GITHUB_REPO`，默认 `hengdaoye50/public-policy-textbook`）。
   - 前端 `js/config.js` 未改：仍用相对路径 `api/ask`、`api/contribute`；访问页面时请求落在本平台同源接口，不需要跨域。
5. **已知上游行为**：原站「共创」表单的附件输入在服务端只接收文本字段，附件不会随 Issue/PR 上传；本副本按原样保留。

## 更新方式

1. 在 `hengdaoye50/jinhuazhang.top` 更新 `static/publicpolicy/` 后，把整个目录覆盖到本目录。
2. 重新套用上面的第 1–3 项修改，并保留 `platform.css`、`NOTICE.md`。
3. 若上游接口有变化，同步更新 `functions/publicpolicy/api/` 下的两个文件，尤其不要把模型或 GitHub 密钥写进前端。

管理后台的 `GITHUB_TOKEN` 不要提交到仓库；新增在 Cloudflare Pages 项目的 Secrets 中。问答使用平台已有的 `DEEPSEEK_API_KEY`，不需要新密钥。
