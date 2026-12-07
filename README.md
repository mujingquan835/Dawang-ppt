# Dawang-PPT

**纯 Node 中文汇报组版引擎 · 受众导向内容取舍与增量修饰边界 · 离线零卡顿精修工作台 · 原生可编辑 PPTX 按需导出**

把多源文档、Excel 明细、现场照片与汇报要求交给 AI，通过确定性纯 Node 组版引擎默认直出**单文件离线可编辑 HTML 工作台**——无需云端服务，交付后同事可直接在 Chrome / Edge 中离线改字、拖图、跨组件变形、一键切换 4 套零丢内容版式与 3 套清爽企业配色，并按需一键导出原生可编辑 PPTX。

[安装与快速上手](docs/USAGE.md) · [完整案例拆解](docs/SHOWCASE.md) · [设计制作思路](docs/APPROACH.md) · [English README](README.en.md)

![Dawang-PPT 引擎实际生成的 7 页全组件汇报示例：封面、自适应指标卡、Sparkline 趋势与分段占比、转化漏斗、中心汇聚架构、前后对比与里程碑时间轴](docs/images/showcase-overview.png)

> 上图为引擎实际生成的 7 页合成汇报总览图（内容与数字为 100% 公开虚构演示材料，用于展示排版质感与组件能力）。每一页的文字、卡片、Sparkline 折线、分段占比条、转化漏斗、中心架构连线、虚线边框与进度条均为原生矢量对象，HTML 离线可精修，导出 PPTX 后可在 PowerPoint / WPS 中继续编辑（跨客户端仍建议做最终目检）。

---

## 核心特性一览

### 1. 受众导向内容整理与“原稿保底 + 只做增量”边界
- **多源角色摄取与自动核查（`dawang ingest`）**：支持混合传入散装目录、`--draft` 粗版 PPT、`--history` 历史参考 PPT 与 `--note` 口述要求/禁令，1 秒内完成：
  - **文档与图片按内容哈希自动去重**，并自动过滤 PPTX 母版重复 Logo；
  - **中文企业 Excel 健壮解析**：自动裁剪前导空列、跳过大标题与填表说明行、识别非首列合计行（防双倍汇总），30 行内常规表全量展示、超长表保留末尾合计行；
  - **个人隐私自动脱敏与时间线归类**：自动脱敏表格中的姓名/电话/签字等隐私列并拦截手机号与超长流水号求和，提取照片 EXIF 拍摄时间、标记签收单/订单截图等隐私风险图，并在简报顶部生成按阶段归类的「📂 证据归类索引」。
- **版式解耦大纲评审与确定性护栏（`dawang outline:lint`）**：
  - 顶层支持 `audience`（听众）、`goal`（用途）与 `throughLine`（一段能当面说出口的口头主线），逐页记录 `readerTask`（听众此刻的问题）、`evidenceReason`（保留证据的理由）、`selectionNote`（争议材料与后台备查去向）与 `enrichmentNote`（增量修饰说明）；
  - 生成的 `outline-plan.md` 内置「📖 纯标题顺读检查」小节，并自动执行占比之和≠100%、漏斗单位混用/非递减、隐私图引用等确定性校验；
  - 支持可选 **`--base <原大纲.json>`** 护栏：自动核对核心数值留存率、原标题与要点主干保留情况，并在 `copyMode: "layout-only"` / `"locked-copy"` 模式下严格拦截正文改动。
- **「基础内容不变、只做增量」文案规范**：保留原稿事实主干、口径与克制职场语感，不把汇报稿改写成 AI 套话或内部审计挑刺腔；页面偏空或矩形框偏单薄时，仅按需额外补充页底收束条（`statements[].tone = "judgment"`）或框内半句衔接修饰，覆盖活动案例、数据复盘、章节转场三类高频年终页型。

### 2. 现代网页 UI 级组件体系（35 套模块 · 零黑底清爽亮底 · 原生可编辑）
汲取 **Tremor / shadcn/ui / Magic UI / Aceternity UI / Kibo UI / ReUI / Origin UI / Tailark / Linear / Stripe / AntV Infographic** 现代设计语言，全部由原生几何图形、SVG 矢量路径与多字重文本构建：
- **宽高比自适应 KPI 卡片 & 防空框密度引擎**：按内容密度与宽高比自动适配布局，纯文字卡片自动收紧高度避免“大框装小字”。
- **全套高阶数据可视化与战略信息图组件（每页自带 4 套零丢内容切换版式）**：
  - **数据图表类**：分段占比卡（`breakdown`）、多周期达标追踪条（`tracker`）、平滑圆弧环形仪表盘（`gauges`）、分组/堆叠柱状图（`barChart`）、多序列平滑折线/面积/柱折图（`lineChart`）、TOP 排行榜进度卡（`rankList`）。
  - **战略与分析类**：2×2 四象限矩阵（`matrix`）、问题→归因→解法三联诊断卡（`diagnosis`）、SaaS 方案能力勾选矩阵（`featureMatrix`）、现代转化漏斗（`funnel`）、中心汇聚架构图（`hub`）、金字塔/多层战略栈（`pyramid`）、环形增长飞轮（`orbit`）、冰山双层归因模型（`iceberg`）、多维能力雷达卡（`radar`）。
  - **高管总览与协作排期类**：高管一页纸总览（`execBrief`）、项目档案键值卡（`specCard`）、OKR 目标树（`okr`）、风险分级预案条（`risks`）、多泳道甘特/阶段看板（`gantt`）、业务×技术双轨路线图（`dualTrack`）、一线证言与负责人角色卡（`quotes`）。
- **全场景节奏与细节打磨**：多章节自动联动顶部 Segmented 导航条、单行内联结论横幅、双形态前后对比、三形态时间轴（支持可选 `status: "done" | "active" | "pending"` 适配已结案复盘全完成态），以及清爽门面封面、章节过渡页（`role: "section"`）与收尾页（`role: "closing"`）。
- **四档字重双字体层级与完整装框**：内置 **思源黑体（300 / 400 / 700 / 900 四档字重）+ 优设标题黑**，离线字体子集覆盖 ≥4,000 常用字；桌面截图自动装入窗口框、竖版海报自动 `contain` 居中完整装框（边缘文字零裁切），实景照片自动 `cover` 铺满及竖图防切头（`50% 25%`）。

### 3. Dawang-PPT Studio 离线精修工作台与局部返工
交付的单个 `.html` 文件即是一个轻量级离线演示编辑器（支持 `file://` 直接打开，无需安装与联网）：

![Dawang-PPT Studio 网页工作台：极简顶栏、左侧缩略图目录、中间自由画布、右侧版式切换与配色面板](docs/images/editor-overview.png)

| 工作台与返工能力 | 说明 |
|---|---|
| **每页 4 套「零丢内容」一键换版式** | 引擎基于每页真实数据自动生成 4 套零内容丢失、零溢出切换版式，0 毫秒切换且支持 `⌘Z` 撤销 |
| **跨组件变形 & 语义同步编辑** | 支持画布双击改字、结构化增删项自动重排与跨组件变形；修改同值指标或正文后，**自动同步所有候选版式与 PPTX 导出数据** |
| **3 套清爽克制企业配色一键切换** | 内置 `blue-gold`（蓝金色）、`carbon-blue`（碳素商务蓝）、`minimal-white`（极简素白）三套亮底浅色体系（兼容历史别名，全稿零黑底内页），一键联动重绘全稿与所有变体 |
| **局部增量返工（`--merge-from`）** | 基于已保存的 HTML 局部修改或新增指定页（支持 `--only`），**100% 保留其余页面的人工精修、排序与配色**，底稿无效时拒绝覆盖原文件 |

| 导出格式 | 适用场景 | 说明 |
|---|---|---|
| **HTML（默认单产物交付）** | 离线演示、二次精修、团队交接 | 单文件自包含，WOFF2 动态子集字体（≥4,000 字）+ 去重资源池，零外网依赖 |
| **PPTX（网页端一键按需导出）** | PowerPoint / WPS 深度编辑与汇报 | 文字、形状、SVG 矢量路径、虚线边框、连线、图片均映射为原生可编辑对象（内置 ZIP 完整性校验） |
| **PDF / PNG** | 固定版面发送、打印或群聊预览 | 高清静态输出与单页预览图 |

---

## 快速安装与使用

环境要求：Node.js 22+（主要实测环境为 macOS + Chrome；接收者离线打开交付的 HTML 无需 Node.js 或任何安装）。

```sh
git clone https://github.com/mujingquan835/Dawang-ppt.git
cd Dawang-ppt/skills/dawang-ppt
npm ci --prefix project
node scripts/install.mjs
node scripts/dawang.mjs doctor
```

确认输出 `ready: true` 后，在 AI 客户端（Claude Code / Codex / Cursor / Antigravity 等）中直接附上素材并说明需求即可，例如：

> 使用 dawang-ppt，把附件材料整理成一份 6 页年终工作复盘（蓝金色），面向市场负责人。保留原稿事实与数字，先出大纲评审表确认，再生成离线可编辑 HTML。

### 命令行一键构建（开发者 / 自动化流水线）

```sh
# 1. 多源角色感知摄取（文档/图片去重、Excel 完整解析与隐私脱敏、证据归类索引与总览拼图）
node skills/dawang-ppt/scripts/dawang.mjs ingest "<素材目录>" --draft "<粗版.pptx>" --history "<历史参考.pptx>" --note "<口述要求>" --out "<临时目录>"

# 2. 可选：生成版式解耦大纲评审表（支持 --base 校验基础内容与核心数值零丢失）
node skills/dawang-ppt/scripts/dawang.mjs outline:lint "<outline.json>" --base "<原大纲.json>" --md "<临时目录>/outline-plan.md"

# 3. 纯 Node 极速直出离线 HTML + 全稿总览图（需同步产出 PPTX 时追加 --pptx；局部返工追加 --merge-from）
node skills/dawang-ppt/scripts/dawang.mjs fast:build "<outline.json>" "<输出.html>" --preview "<preview.png>"
```

---

## 适用场景

| 场景 | 可提供的原始材料 | 引擎与流程重点支持 |
|---|---|---|
| **季度 / 年度工作汇报** | 原始数据、Excel 明细表、活动现场图 | 业务口径核对、核心 KPI 与构成占比、数据波动解读与复盘结论 |
| **市场活动复盘与小结** | 申请单、预算/物料表、审批邮件、发票与实物照 | 自动去重与隐私脱敏、计划 vs 实支口径分离、全完成态复盘时间轴 |
| **项目复盘与效能对比** | 优化前后记录、问题清单、改进措施 | 虚线旧态 vs 高亮新态对比、问题→归因→解法闭环 |
| **阶段排期与机制方案** | 季度计划、里程碑节点、业务流程与回流闭环 | 三态/全完成态时间轴、步骤回流飞轮、占比进度条数据表 |

---

## 继续了解

[详细安装与排错](docs/USAGE.md) · [四页示例与源材料](docs/SHOWCASE.md) · [制作思路](docs/APPROACH.md) · [规则完整性对照](docs/RULES-PARITY.md) · [English](README.en.md)

源码维护者可运行 `npm ci`、`npm ci --prefix skills/dawang-ppt/project` 与 `npm test`。

[许可证](LICENSE) · [版权与来源](NOTICE.md)
