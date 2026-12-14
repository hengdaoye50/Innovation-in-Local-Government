# 《洪峰之前》收录说明

本目录是交互展陈《洪峰之前｜天津水治理交互展陈》的静态构建副本，作为图治平台「水治理展陈」入口的典型用例，由平台顶栏的「水治理展陈」进入。

- 原项目：<https://github.com/hengdaoye50/watergovernance>
- 原项目在线版本：<https://jinhuazhang.top/watergovernance/>
- 收录快照：v4.3.2，提交 `2ca508f5c8b5215a5863646b957db104f08e7044`（2026-10-18）
- 许可：原创软件部分为 MIT，见 [LICENSE](./LICENSE)；第三方数据、模型与素材的权利说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，Three.js 许可原文见 [licenses/Three.js-LICENSE.txt](./licenses/Three.js-LICENSE.txt)。

## 本平台对副本做的修改

只改外观与入口，不改原展陈的数据、三维场景逻辑与交互：

1. `index.html`
   - 末尾追加 `platform.css`，载入在原展陈样式之后。
   - 顶栏左侧包成 `.wg-brand`，加入「← 返回图治」链接（指向平台首页 `/`）。
   - 标题改为「洪峰之前 · 天津水治理交互展陈 · 图治」，并补充平台说明与明暗两套 `theme-color`。
2. `assets/index-Cjukoi8i.js`
   - 只替换三维场景的四个背景色，让它跟随平台纸本与深紫制图台：
     `#f4f5f3`→`#fdf8f0`、`#e9eeeb`→`#faf3ea`、`#171e20`→`#1e121c`、`#202a2d`→`#2a1020`。
     （原 `src/scenes.js` 中 `Stage` 构造与 `theme()` 的字面色值。）
3. `platform.css`
   - 用平台件 `tokens.css` 的纸 `#FDF8F0`、紫 `#7E0C6E`、金 `#C4A265` 与深紫制图台 `#1E121C → #2A1020` 重设原展陈的 `--bg / --surface / --panel / --ink / --muted / --line / --accent`。
   - 标题与指标数字换成平台衬线栈；浅色主按钮改紫底白字，深色沿用纸白主按钮；卡片圆角收到 12px，标签圆角 4px。
   - 三维标注 `.label3d`、故事插图、协同网络图、完成幕与各类硬编码青绿色块收进紫金体系；页脚金线、滚动条与按钮悬停阴影随之统一。

## 更新方式

1. 在原仓库修改并执行 `npm test`、`npm run build`，用 `npm run preview` 检查。
2. 用新 `dist/` 覆盖本目录的 `index.html`、`assets/`、`data/`、`models/`。
3. 重新套用上面第 1、2 条对 `index.html` 与 `assets/index-*.js` 的修改，并保留 `platform.css`、`NOTICE.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md` 与 `licenses/`。
4. 若上游构建产物的文件名变了，同步更新 `index.html` 中引用与本节提交号。

`dist/` 是成品构建，不要用原仓库根目录的 `index.html` 直接替换；它需要 Vite 转换，浏览器里打不开。
