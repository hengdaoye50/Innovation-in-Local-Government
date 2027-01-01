# 地方政府创新案例库（Innovation in Local Government）

## 项目定位

面向 MPA 与行政管理专业学生的课程协作平台，服务于《公共政策分析》与《地方政府创新》两门课。
学生从公开新闻中发现地方政府创新实践，与大模型协同检索、撰写 1000–1500 字案例梗概，
提交后按发生地标注在中国地图上；同时提供课堂 PPT 展示板（含 AI 评语与讨论）与拓展材料展板。

- 线上域名：`https://innovation.jinhuazhang.top`（独立 Cloudflare Pages 项目 `innovation-localgov`，
  默认域 `https://innovation-localgov.pages.dev` 同时可用）
- 代码仓库：`hengdaoye50/Innovation-in-Local-Government`
- 默认工作语言：中文；代码、命令、变量名用英文

## 技术栈

- 前端：Vite + 原生 ES 模块（不引入 React/Vue），d3-geo 投影 + 手写 SVG 浮雕中国地图
- 后端：Cloudflare Pages Functions（`functions/api/**`）
- 数据：Cloudflare D1（结构化数据）+ KV（会话）
- 模型：DeepSeek 官方 API（`deepseek-chat`），密钥 `DEEPSEEK_API_KEY`；
  兼容 Fireworks，用 `LLM_PROVIDER` 切换，`LLM_BASE` / `LLM_MODEL` 可覆盖默认值
- 部署：GitHub Actions → `wrangler pages deploy`

### 为什么地图不用 echarts-gl

`echarts-gl` 在 ESM 打包下会引入第二份 echarts 实例，`registerMap` 落到另一个实例上直接报错，
且官方已长期停更。改用 d3-geo 的 Albers 投影自行绘制 SVG：无 WebGL 依赖、体积从 1.6MB 降到
百 KB 级，浮雕厚度由多层 path 偏移实现，交互完全可控。

### 南海诸岛与附图

九段线与南海岛礁不能从地图上删掉——缺了属「问题地图」，违反《地图管理条例》。
`src/components/map.js` 的做法是把它们整体装进右下角附图：九段线是独立的
`100000_JD` feature，而岛礁本身**并进了海南省的 MultiPolygon**，东沙群岛**并进了广东省**，
所以不能按纬度切，也不能只处理海南。

判据是「孤立」：位于南海海域、且与本省主体相距超过 1.5°（约 165 km）的碎块移入附图。
珠江口、雷州、涠洲这些沿海岛屿紧贴主体，会正确留在主图。换 GeoJSON 数据源后必须
重新确认这条判据仍然成立，否则主图的南海海面会重新出现散点。

## 维护原则

1. 修改前先读本文件、`DESIGN.md`、`HANDOFF.md`（当前状态、运行手册、踩过的坑）、`git status` 和相关文件引用关系。
2. 不提交 `node_modules/`、`dist/`、`.wrangler/`、`.dev.vars`、编辑器配置。
3. 不把密钥、token、密码写入代码、提交或日志。`DEEPSEEK_API_KEY`、`SEARCH_API_KEY`、
   `AUTH_SECRET`、`CLOUDFLARE_API_TOKEN` 只存在于部署平台 Secrets。
4. 删除文件、修改 CI/CD、安装全局依赖、部署生产、`git push` 前必须取得用户明确确认。
5. 改完至少跑 `npm run build`；涉及 UI 时在本地起服务做页面检查；涉及 API 时验证方法、
   错误响应和鉴权边界。
6. 前端不直接暴露模型密钥；所有模型与检索调用必须经 Functions 代理。

## 目录约定

```text
MPA课程AI辅学项目开发/
├── CLAUDE.md                 # 项目规范（本文件）
├── DESIGN.md                 # 视觉与交互设计规范
├── PLAN.md                   # 架构方案与实施阶段
├── HANDOFF.md                # 交接文件：当前状态、运行手册、验证范围、踩过的坑、下一步
├── HANDOFF-DEEPSEEK.md       # 给接管的 harness 看的一页式快照：进度、本地与远端结构、文档出入
├── CHANGELOG.md              # 版本迭代记录：阶段脉络、迁移对照、清理与恢复方式
├── README.md                 # 仓库说明与部署步骤
├── package.json
├── vite.config.js
├── wrangler.toml             # Pages 项目与 D1/KV 绑定
├── index.html                # 单页入口
├── src/
│   ├── main.js               # 路由与页面挂载
│   ├── styles/               # tokens / base / map / studio / boards / detail / auth / connect / touch
│   ├── pages/                # atlas / studio / slides / blog / field / survey（阅读）/
│   │                         # survey-editor（编写与编辑）/ works / work-editor（材料提交）/
│   │                         # homework（我的作业与详情）/ homework-editor（MPA 作业编写）/
│   │                         # connect（师生互联：提问与 office hour 预约）/
│   │                         # case / detail / reading / me / login / password（强制改密）/ admin
│   ├── components/           # map（SVG 浮雕地图）、chrome（顶栏页脚）、comments、
│   │                         # doc-preview（附件预览：PDF 内嵌 / Word 转网页排版）、
│   │                         # calendar（月历与时段选择：师生互联的学生页与后台批复共用）
│   └── lib/                  # api / router / store / dom / markdown / image（压图）/ docx（Word 转换）/
│                             # md-toolbar（Markdown 工具栏）/ zip（浏览器端打包）/
│                             # work-export（材料留档导出）/ demo
├── public/
│   ├── data/china.json       # 中国省级 GeoJSON（已修正环绕向，见 scripts/fix-geojson.mjs）
│   ├── data/cities.json      # 省 / 地级市 / 区县 三级坐标索引（定位精度到区县）
│   ├── fonts/                # 自托管字体：拉丁标题字体 + 站名词标子集（马善政楷书，OFL）
│   ├── watergovernance/      # 收录的《洪峰之前》交互展陈静态副本（入口 /watergovernance/）；
│   │                         # platform.css 是视觉适配层，NOTICE.md 记来源、许可与修改
│   └── publicpolicy/         # 收录的《公共政策分析》新形态教材静态站（入口 /publicpolicy/）；
│                             # 首页课程名已改，教材正文不动；来源、接口与升级方式见 NOTICE.md
├── scripts/
│   ├── build-cities.mjs      # 一次性工具：从 DataV 生成 cities.json
│   ├── fix-geojson.mjs       # 一次性工具：修正 GeoJSON 环绕向（必须执行过）
│   ├── seed-admin.mjs        # 生成首个教师账号的 SQL（哈希本地计算）
│   └── shot.mjs              # 开发期视觉检查：CDP 截图
├── examples/                 # 示例稿件，仅用于测试导入与演示，不参与构建
│   ├── sample-case.md        # Markdown 版
│   └── sample-case.docx      # Word 版（同内容的转换产物）
├── functions/
│   ├── _middleware.js        # 全局闸口：强制改密未完成时只放行认证三件套
│   ├── api/                  # Pages Functions（auth / cases / chat / slides / posts / surveys /
│   │                         # survey-images / works / homework / readings / comments / views / admin /
│   │                         # questions / office-hours / connect）
│   ├── publicpolicy/api/     # 收录教材站的问答与共创接口（ask / contribute）
│   └── lib/                  # 服务端共享模块（http / auth / db / works / homework / blobstore / llm /
│                             # search / review / connect（师生互联的字段校验与时段防撞））
├── migrations/               # D1 schema 与种子数据
└── .github/workflows/deploy.yml
```

`scripts/` 只放一次性构建与数据生成工具，产物写入 `public/data/` 或 `dist/`，脚本本身不参与运行时。
`public/data/` 存放前端直接 fetch 的地理数据，更新时整体替换并记录数据源。

`public/data/china.json` 来自阿里 DataV `areas_v3`，但其多边形绕向与 GeoJSON 右手法则相反，
直接给 d3-geo 用会被理解成「整个球面减去该省」，投影范围覆盖全球。**替换该文件后必须重跑
`node scripts/fix-geojson.mjs`。**

`public/watergovernance/` 是上游仓库 [`hengdaoye50/watergovernance`](https://github.com/hengdaoye50/watergovernance)
的成品构建副本，不是本仓库的构建产物；顶栏「水治理展陈」整页跳到 `/watergovernance/`。
只改外观时在 `platform.css` 里加规则，不要直接改原展陈样式；升级上游后要按该目录 `NOTICE.md`
重新套用 `index.html` 与场景背景色的修改。原项目 MIT，第三方地理数据与模型许可不随平台许可改变。

`public/publicpolicy/` 是 [`hengdaoye50/jinhuazhang.top`](https://github.com/hengdaoye50/jinhuazhang.top)
里 `static/publicpolicy/` 的静态副本，入口 `/publicpolicy/`；教材正文来自
[`hengdaoye50/public-policy-textbook`](https://github.com/hengdaoye50/public-policy-textbook)。
首页课程名按平台口径显示为《公共政策分析》，教材正文与数据仍保留《公共政策学》，升级时别做全局替换。
问答走 `functions/publicpolicy/api/ask.js`（平台 DeepSeek），共创走 `contribute.js`（需要 Pages 配置
`GITHUB_TOKEN`，未配置时返回 503）。

新增目录必须先在「目录约定」里说明用途和命名规则，再创建使用。

## 功能模块

| 模块 | 路径 | 说明 |
| --- | --- | --- |
| 地图首页 | `/` | 3D 中国地图 + 案例节点，点击进入案例详情 |
| 水治理展陈 | `/watergovernance/` | 顶栏独立入口：收录的《洪峰之前》天津水治理交互展陈（静态副本，独立页面） |
| 公共政策分析 | `/publicpolicy/` | 顶栏独立入口：收录的《公共政策分析》新形态教材（静态站，含知识图谱、全书阅读、问答与共创） |
| 案例详情 | `/#/case/:id` | 梗概正文、来源链接、留言 |
| 协作工作台 | `/#/studio` | AI 对话检索 + 梗概撰写 + 提交 |
| 拓展材料 | `/#/blog` | 课程推荐的文章、论文与方法笔记 |
| 调研足迹 | `/#/field` | 首页第五屏：师生实地调研的见闻列表，有图就显示缩略图 |
| 足迹详情 | `/#/field/:id` | 图文阅读：衬线正文、图版与图注、点图放大、页边目录 |
| 足迹编写 | `/#/field/new`、`/#/field/:id/edit` | Markdown 分栏编辑、实时预览、照片上传、本机草稿 |
| 课堂展示 | `/#/slides` | 展示板：教师放上来的材料 + 历史展位，含投影模式 |
| 材料提交 | `/#/works` | 学生交案例分析报告、课件、读书报告、文献评析、《政治学原理》期中作业、《地方政府创新》期末作业；站点不预处理 |
| 材料详情 | `/#/works/:id` | 附件下载、PDF 内嵌预览与 Word 转网页排版预览、教师批阅结论与评语 |
| 提交与改稿 | `/#/works/new`、`/#/works/:id/edit` | 类型、课程学期、组别、说明、附件、外链 |
| MPA 作业 | `/#/homework` | 首页地图下方的作业气泡入口；我的作业列表、分数与评语 |
| 作业编写 | `/#/homework/new`、`/#/homework/:id/edit` | 姓名 / 学号 / 日期 / 题干 + Markdown 正文，带工具栏、预览、暂存、本机草稿 |
| MPA 作业批阅（教师端） | `/#/admin` 的「MPA 作业批阅」页签 | 看学生姓名与学号，0–10 分，评语可选，点「完成批阅」即结束 |
| 师生互联 | `/#/connect` | 一对一提问（私信往返）+ office hour 预约申请；顶栏右上角入口 |
| 师生互联（教师端） | `/#/admin` 的「师生互联」页签 | 回复提问、批复预约并给具体时间与地点 |
| 教师后台 | `/#/admin` | 邀请码、案例审核、材料批阅（含按类型留档导出）、政治学原理、地方政府创新、MPA 作业批阅、展位管理、拓展材料、师生互联 |

## 内容规则

### 案例梗概

- 正文 1000–1500 字，中文，第三人称叙述。
- 「字」的口径与 Word 一致：汉字按字计、连续的拉丁字母与数字按一个词计，标点与空白不计。
  前端 `zhWords`（`src/lib/dom.js`）与服务端 `review.js` 里的同名函数必须保持同一实现，
  否则学生看到的数字和质检判据会对不上。
- 必填字段：标题、发生地（省 + 市/县）、创新领域标签、正文、来源链接。
- 来源链接上限 15 条，提交时校验。
- 提交后进入 `pending`；AI 质检通过自动转 `published`，不通过退回 `rejected` 并给出理由。
- 教师可随时将 `published` 改为 `hidden`（下架），案例保留但不出现在地图。

### 调研足迹

- 与案例分开一套规则：**不跑模型质检**。游记没有「创新点」可判，硬判只会把人逼成汇报腔。
- 必填：标题、发生地（省 + 市/县，区县可选）、正文（≥ 80 字符）。调研月份可选。
- 正文用 Markdown，正文里独占一段的照片自动立成图版，`![图注](…)` 的图注会显示在图下。
- 一篇最多 9 张照片；图片的存储与清理规则见下文「调研足迹的配图」。
- 作者本人与教师 / 管理员可以**改**已发布的记录，改完状态不变——不该因为改稿而退回未发布，
  也不该让被下架的记录借编辑复活。`updated_at` 只在真正编辑过之后才有值。
- 编辑入口：阅读页的「编辑这条」、个人页「我的调研」每行的「编辑」。
- 编写页有本机草稿（`localStorage`，键 `field:draft:<id|new>`），换设备不带走，成功发布即清空。

### 提交与署名

- 提交需登录；作品与作者账号绑定。
- 支持直接粘贴 Markdown 或上传 `.md` / `.docx`，上传文件在前端解析为文本后提交，
  原始文件不入库。
- **Word 里的图片不进正文**：mammoth 默认把图片转成 base64 data URI，带两张截图的文档就能把正文
  撑到几百 KB，而案例提交接口只收 120KB JSON，学生最后看到的是「请求体过大」。导入时一律丢弃图片，
  并把丢弃数量与 mammoth 的格式告警一起显示给学生（`src/pages/studio.js` 的 `readFileAsText`）。
- **Word 里的表格要还原成 Markdown 表**：mammoth 自带的 markdown 输出不认表格，会把单元格拍平成
  竖排段落，所以改走它的 HTML 输出，再用 `src/lib/docx.js` 里的小转换器落到 Markdown
  （只处理 mammoth 真会吐的那套标签，不追求通用 HTML→Markdown）。单元格内的 `|` 会转义成 `\|`。

### 材料类型

- 类型由 `src/lib/courses.js` 的 `WORK_KINDS` 与服务端 `functions/lib/works.js` 的 `KINDS` / `KIND_LABEL`
  共同定义，两边必须同步；类型值写进 D1 的 `works.kind`，改标签不需要迁移。
- 现有类型：案例分析报告、课堂展示课件、读书报告、文献评析、《政治学原理》期中作业、
  《地方政府创新》期末作业、其他材料。
- **两个特殊类型**：`politics-midterm`（《政治学原理》期中作业）与 `localgov-final`
  （《地方政府创新》期末作业）在后台各有独立页签「政治学原理」「地方政府创新」，队列固定按类型过滤并
  收起类型筛选；提交、附件、批阅三档结论与展出逻辑与其它材料完全一致。两边的特殊类型清单：
  前端 `src/lib/courses.js` 的 `SPECIAL_WORK_KINDS` 与服务端 `functions/lib/deadlines.js` 的
  `KIND_DEADLINE_KINDS`，必须同步；新增特殊类型时两边、`WORK_KINDS`/`KINDS`、`KIND_LABEL`、
  后台 tab/loader 与截止设置 target 一起加。
- **课程选项**：`COURSES`（`src/lib/courses.js`）与服务端 `functions/lib/deadlines.js` 的
  `COURSE_NAMES` 保持一致：地方政府创新、公共政策分析、政治学原理。普通材料的截止时间按所选课程
  对应（`course:<课程名>`）。
- **提交截止时间**：后台按课程设置（`COURSES` 各一条），两个特殊类型各按材料类型单独一条
  （`kind:politics-midterm` / `kind:localgov-final`，因为它们不按 `COURSES` 里那门课算）。
  `datetime-local` 精确到分钟，存 `work_deadlines`（UTC ISO）；**到所选分钟结束前仍可提交**，
  下一分钟起 `POST /api/works` 与 `PUT /api/works/:id` 一律 403 `detail.code=deadline_passed`。
  上传附件不按时间拦，最终提交才判。特殊类型以外的材料提交 / 改稿**必须选课程**（前后端一致），
  否则无法对应课程截止时间；两个特殊类型可不选课程、按自己的 kind 截止时间执行。
  缺表（0016 未跑）时读接口 `ready:false`、提交不拦，后台提示先跑迁移。

### MPA 作业

- 入口是首页地图下方的作业气泡，点开直接进编辑器；手机上主导航也留了一条入口。
- 学生手动填 **姓名、学号、作业日期、问题题干**，答案用 Markdown 写，工具栏与实时预览在手机
  和电脑上都可用。姓名与学号与账号昵称分开存：昵称随时可改，批阅时老师看的是交这份作业时
  写的那个名字与学号。
- 一份作业可以交多次（按次计），**批阅前都能改、能撤回**；一旦教师批阅即锁定，要重交另写一份。
  撤回是硬删除，只允许在未批阅时发生。
- **暂存**（`status = draft`）只有本人看得到：不进教师队列、不计入「已交」，姓名学号题干都可以只填一半。
  点「提交作业」时才做完整校验并转成 `submitted`；从暂存转提交会把 `created_at` 换成提交时间，
  `updated_at` 清空（这不是「交后改过」）。
- 作业**不公开**：只有学生本人与教师 / 管理员可见，没有「所有人可见」分支，也不进任何公开列表。
- 后台「MPA 作业批阅」按 **0–10 分**评分（11 档，取整数）；评语**可选**，不写评语也能直接点
  「完成批阅」。批阅写 `reviewed_at`，`updated_at` 只记学生改稿，两者不要混用。
- 限流按**账号**计（提交 12 次 / 10 分钟、改稿 30 次 / 10 分钟），不按 IP。
- 服务端上限：题干 4,000 字、正文 40,000 字符、评语 2,000 字；学号只收字母、数字与短横线。
- 学生端有本机草稿（`localStorage`，键 `homework:draft:<id|new>`）与姓名 / 学号记忆
  （`homework:identity`），换设备不带走，提交成功即清空草稿。

### 留言与评语

- 案例、展示板、博客文章共用一套评论表，用 `target_type` + `target_id` 区分。
- `author_role = 'ai'` 的记录是模型评语，不出现在普通留言流里，单独置顶展示。
- 教师/助教留言带 `role` 标记，视觉上区分。

**展位评语（`functions/lib/review.js` 的 `SLIDE_SYSTEM`）是公开反馈，口径固定为正向：**
开口说这份汇报最值得看的地方且必须具体；顺着选题递一个「可以接着……」的延展方向；
不写负面评价、不用「但是/然而/不足/欠缺」；**不打分**——分数会在班里排出高低，
与这段评语的目的相冲（`ai_score` 对展位恒为 NULL，案例质检仍保留分数）。

### 师生互联

- **一对一私信**：提问只有提问的学生本人与教师 / 管理员可见，不进任何公开流，也不出现在案例留言里。
- **提问是往返的**：一条提问是一串消息，学生与老师都能在同一串里继续。
  `qa_threads.awaiting` 记「现在轮到谁」——`staff` 表示等老师回，`student` 表示已回复、等学生。
- **预约不由学生定时间**：学生只交「想聊什么 + 期望日期 + 期望时段」，
  具体时间由老师在后台批复时给出（可以改成他更方便的那一档）。
- **期望日期只收周三、周四**：平台约定 office hour 排在周三与周四。前后端用同一套判据
  （按 UTC 取星期，3 = 周三、4 = 周四），过去的日子与 8 周以外的日子一并拒掉。
- **时段是固定档位**（`09:00`、`10:00`、`11:00`、`14:00`、`15:00`、`16:00`、`17:00`，每档一小时），
  学生选期望档、老师批复时选同一套档位，两边才对得上。
- **选日期用月历**（`src/components/calendar.js`）：只把可约的周三 / 周四画成可点格子，
  其它日子在位但不可点；学生页与后台批复共用同一个组件，可选范围与选中态不会走样。
- **同一时段防撞**：`office_hours.slot_key` 只在 `confirmed` 时写入（`YYYY-MM-DD HH:MM`），
  库上以 partial unique index 兜底；老师确认前再查一次，撞了返回 409 并说明该时段已被谁占用。
  `declined` / `cancelled` 必须把 `slot_key` 清空，否则作废的预约会永久占住一个时段。
- 状态机：`pending` →（老师）`confirmed` / `declined`；`confirmed` →（老师）`done`；
  学生只能把自己的 `pending` / `confirmed` 改成 `cancelled`。`declined` 与 `cancelled` 是终态。
- **同一个人最多两条待批复申请**，同一日期 + 同一时段不许重复提交；想换时间先撤回旧的。
- 提问、回复、预约的限流都**按账号**计，不按 IP——教室与校园网同出口，按 IP 卡会把整班挡在门外。
- 观察员（`observer`）只读：可以看自己的列表（通常为空），不能提问、不能预约。

## 数据模型（D1）

```text
users      id, username, password_hash, role, status, created_at
invites    code, created_by, used_by, used_at, created_at
sessions   已在 KV，键 auth:session:*
cases      id, title, province, city, district, lng, lat, domain_tags, summary, body,
           sources_json, author_id, status, ai_review, created_at, updated_at
slides     id, title, course, term, author_id, cover_url, file_url, description,
           status, created_at
comments   id, target_type, target_id, author_id, author_role, body, created_at
posts      id, title, author, source_url, tags, body, cover_url, published_at
surveys    id, title, province, city, district, lng, lat, body, author_id, author_name,
           visited_at, status, created_at, updated_at
survey_images  id, survey_id, owner_id, mime, width, height, bytes(BLOB), created_at
works      id, kind, title, course, term, group_name, members, summary, links_json,
           author_id, author_name, status, verdict, comment, comment_public,
           reviewer_id, reviewer_name, reviewed_at, featured, featured_at,
           created_at, updated_at
work_files id, work_id, owner_id, file_name, mime, size, storage(r2|kv), created_at
work_deadlines target(course:课程名|kind:<特殊类型>), deadline(UTC ISO), updated_at,
           updated_by, updated_name
homework   id, author_id, author_name, student_name, student_no, assigned_date,
           problem, body, status(draft|submitted|graded), score(0–10), comment,
           reviewer_id, reviewer_name, reviewed_at, created_at, updated_at
qa_threads id, student_id, student_name, subject, status(open|replied), awaiting(staff|student),
           message_count, last_body, created_at, updated_at
qa_messages id, thread_id, author_id, author_name, author_role, body, created_at
office_hours id, student_id, student_name, topic, note, prefer_date, prefer_slot,
           status(pending|confirmed|declined|cancelled|done), slot_key, scheduled_date,
           scheduled_slot, location, reply, decided_by, decided_by_name, decided_at,
           created_at, updated_at
```

### 调研足迹的配图

图片直接存 D1，不另接 R2：课程量级（几百张）、无需额外绑定与费用。代价与约定：

- 上传前在浏览器里压缩到长边 1600 的 WebP（`src/lib/image.js`），服务端再卡 1.5MB 硬上限。
  D1 单行上限 2MB，原图不压缩会直接写不进去。
- 只收 JPG / PNG / WebP，按文件头判类型，**不收 SVG**（能带脚本）。取图走
  `/api/survey-images/:id`，内容不可变，长缓存。
- 正文里用 `![图注](/api/survey-images/<id>)` 引用；保存时 `syncSurveyImages`
  把被引用的图挂到这条记录，已从正文删掉的图连带删除；传了却没保存的图，
  一天后由 `pruneOrphanImages` 清掉。

### 材料提交的附件

附件走 R2（绑定名 `FILES`，bucket `innovation-works`），元信息在 D1 的 `work_files`。

- **只收 Word（.docx / .doc）与 PDF（.pdf）**，单个 ≤20MB，一份材料最多 3 个附件。
  不收 PPT / ZIP / 图片：站点不做格式转换，课件要自己另存为 PDF，PDF 也是唯一能内嵌翻页的格式。
- **在线预览由前端做，服务端仍是纯通道**（`src/components/doc-preview.js`）：PDF 交给浏览器 iframe；
  `.docx` 取回字节后用 mammoth 转成网页排版（标题、段落、列表、表格、图片都在，分栏/页码/
  页眉页脚不保留），转出来的 HTML 过一遍 DOMPurify，图片按 30 张 / 8MB 设预算，超了丢图并提示。
  旧版 `.doc` 是 OLE 二进制，浏览器端解不开，只给「下载后用 Word 打开」的说明。
  **上传的体积上限、类型双检与这个预览无关**，改任何一边都别指望另一边兜住。
- 附件的**归属要校验**：`work_files` / `survey_images` 回填 `work_id` / `survey_id` 时只允许
  作者本人与正在操作的教师上传的那批，否则「知道附件 id 就能挂到自己材料上」成立——
  而这批 id 会随公开列表下发。不匹配一律 409，让人重新上传。
- 状态机里 `archived` 是终态：作者改稿不能把它拉回待批阅，只能新建一份。
- 类型判定是扩展名 **AND** 文件头双检（`functions/lib/blobstore.js` 的 `verifyFileBytes`）：
  PDF 认 `%PDF-`，docx 认 zip 魔数，doc 认 OLE 魔数。改个后缀就想把别的格式混进来会直接被拒。
- `FILES` 绑定缺失时 `blobstore.js` 自动退回 KV（总量 1GB，只够过渡），
  `work_files.storage` 记着每个附件当初落在哪，换存储后老附件照旧能取。
- **后台留档导出**（材料批阅页的「留档导出」）：按类型把已提交材料打成一个 ZIP。
  通用「材料批阅」页签只列其余五类，**不再列两个特殊类型**；它们只在各自的「政治学原理」
  「地方政府创新」页签保留导出入口（后端 `?export=1&kind=…` 与 `?summary=1` 不变）。
  清单与附件分两步取——`GET /api/works?export=1&kind=…` 分页给材料清单（每页 100，
  服务端只回元信息），附件仍走 `/api/works/files/:id`，ZIP 在浏览器里拼（`src/lib/zip.js`，
  store 不压缩）。**不要在 Functions 里打 ZIP**：CPU 限额撑不住几百 MB 的压缩，
  而且附件通道本来就是原样存取。默认不含已归档（撤回的材料），页面上可勾选。
  包内固定有 `清单.csv`（提交人、状态、批阅结论、附件名、材料编号）与 `说明.txt`，
  每份材料一个「序号_标题_提交人_日期」文件夹；个别附件取不回时继续打包，
  另附 `未打包文件.txt`。清单里的「提交人」是提交时的账号显示名，只随导出下发给教师，
  公开列表仍用脱敏的 `author`；接口对非教师一律 403。
- 附件默认 PDF 内嵌预览、Word 直接下载；后台批阅页的「下载」按钮走 `?download=1`，
  服务端把 `Content-Disposition` 从 `inline` 改成 `attachment`，不依赖浏览器的「另存为」。

## 认证

- 复用 `polihot` 的邀请码体系：`PH-XXXX-XXXX` 风格改为本站前缀，全局唯一、一次性。
- 密码 PBKDF2 校验；会话存 KV，Cookie `HttpOnly` + `SameSite=Lax`。
- 登录限流按**账号**计（10 次 / 10 分钟），不按 IP：教室与校园网同出口 IP，按 IP 卡会把整班挡在门外。
  IP 只留一条宽额度（80 次 / 10 分钟）兜脚本刷量，注册同理按邀请码计。
- 账号：学生统一用**学号**注册（6–24 位字母、数字或短横线，注册后不能改）；教师 / 管理员 / 观察员用对应邀请码开通。登录页按「账号」写，早期自定用户名的老账号仍能登录。
- 学号注册后 `display_name` 默认就是学号，公开页署名因此是学号；学生可在「我的」改成姓名。改昵称会同步 `cases` / `comments` / `slides` / `surveys` / `works` 里的 `author_name`，不让旧学号留在公开页。
- 密码：8–18 位，含大写、小写、数字。
- 角色：`admin` / `teacher` / `student`。
- **忘记密码只能由管理员在后台重置**（本站不提供自助找回）。重置于「用户管理」每行的
  「重置密码」，密码改回默认口令 `Aa123456`（常量 `DEFAULT_RESET_PASSWORD`，在
  `functions/lib/auth.js`，随账号列表下发，界面不另写一份），并立刻作废该账号的全部会话——
  否则重置只是换了下一次登录的密码，已经登录着的人照样在里面。管理员不能重置自己的密码
  （会把自己踢下线），要走「我的」页面的改密码。
- **重置之后强制改密**：重置时置 `users.must_change_password = 1`，该账号登录进来先落在
  `src/pages/password.js` 那一页，改成自己的密码才放行。闸口在服务端
  `functions/_middleware.js`：标记为真时 `/api/**` 只放行 `me` / `password` / `logout`，
  其余 403 带 `detail: "password_change_required"`。**别把这道闸口挪到前端**——站点是静态壳 +
  接口取数，前端守卫只是皮，地址栏直接敲 `#/works` 就绕过去了。新密码不许取 `Aa123456`，
  否则「必须改」自己就架空了。

### 邀请码与账号清理

- 邀请码只有活着的：未使用的可以删除（**硬删除**，库里不留行），已使用的保留作账号来历，
  删不了。早期版本的 `revoked_at` 软删除已经被废弃，`GET /api/admin/invites` 会顺手清掉残行。
- 批量生成前必须过一道确认窗（角色、数量、备注、是否导出），导出的是**这一批**的码表，
  不是整张列表——导出逻辑在 `src/pages/admin.js` 的 `exportInviteCsv`，只吃生成接口的返回值。
- 停用的账号在打开「用户管理」时自动清理，条件是**名下零内容**（没有案例、展位、留言、调研、
  批注、材料，也没签发过邀请码）。有内容的停用账号永不自动删除，只在界面报数，
  清理规则集中在 `functions/lib/purge.js`。停用这个动作本身会连带出「可能被自动清理」的后果，
  所以停用按钮带确认窗，别把确认去掉。**新增任何「挂在用户名下的表」都要同步加进 purge 的判据**，
  否则停用即删人，那些记录会变成对不上人的孤儿。

## 部署

- GitHub Actions 在 `main` push 时触发：`npm ci` → `npm run build` → `wrangler pages deploy dist`。
- Pages 项目名 `innovation-localgov`，Functions 目录为仓库根 `functions/`。
- D1 绑定名 `DB`；KV 绑定名 `SESSIONS`。
- 必需 Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`DEEPSEEK_API_KEY`、
  `AUTH_SECRET`、`SEARCH_API_KEY`（接入检索后）。
- 收录教材站的共创表单另需 Pages Secret `GITHUB_TOKEN`（写 `public-policy-textbook` 的 Issue/PR）；
  未配置时 `/publicpolicy/api/contribute` 返回 503，教材问答仍用 `DEEPSEEK_API_KEY` 正常工作。

### 数据库迁移

跑 `wrangler d1 migrations apply --remote` 前先确认 `d1_migrations` 表和库里实际结构一致：

```bash
npx wrangler d1 execute innovation-localgov --remote --command "SELECT name FROM d1_migrations"
npx wrangler d1 execute innovation-localgov --remote --command "PRAGMA table_info(<表名>)"
```

**踩过的坑**：线上表结构是早先手工建的，`d1_migrations` 却是空的，于是 `migrations apply` 认为七条全没跑过，
从 `0001` 重头开始——前两条无害（`IF NOT EXISTS`、`ON CONFLICT`），到 `0003` 加 `district` 列时撞
`duplicate column name` 中断。更隐蔽的后果是 `0002_seed_admin.sql` 里有
`ON CONFLICT DO UPDATE SET password_hash = excluded.password_hash`，会把人已有账号的密码重置掉。

排查和补齐见 `scripts/repair-migrations-0003-0007.sql`：用 `CREATE TABLE IF NOT EXISTS` 补表、
手动 `ALTER TABLE` 补列，再把遗漏的版本号 `INSERT OR IGNORE` 进 `d1_migrations`。
新增迁移时，凡是 `ALTER TABLE ADD COLUMN`（SQLite 没有 IF NOT EXISTS），代码里都要留缺列降级，
并且**绝不能把「仅自己可见」这类隐私选项静默降级成公开**。
- 所有部署与 CI/CD 修改都需要用户先确认。

## 视觉

南开紫金纸本体系，与 `jinhuazhang.top` 保持一致：紫 `#7E0C6E` + 金 `#C4A265` + 纸 `#FDF8F0`。
完整规范见 `DESIGN.md`。
