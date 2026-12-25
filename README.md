# Dawang-PPT

**智能汇报策划与组版引擎 · 四类原生数据组件离线精修工作台 · 三档深度自动复核 · 蓝金自由对象混排 · 原生可编辑 PPTX 按需导出**

> 当前预发布版本：**`v1.0.0-rc.1`（智能设计版）** · [版本发布说明](docs/RELEASE-v1.0.0-rc.1.md) · [安装与详细手册](docs/USAGE.md) · [完整案例拆解](docs/SHOWCASE.md) · [制作思路](docs/APPROACH.md) · [English README](README.en.md)

把多源文档、Excel 明细、现场照片与汇报要求交给 AI，通过确定性纯 Node 引擎默认直出**单文件离线可编辑 HTML 工作台**——内置汇报规则开箱即用，无需云端服务。交付后同事可在 Chrome / Edge 中离线双击修改文字、表格、指标卡、柱状图与折线图、一键切换 4 套零丢内容版式与 3 套清爽亮底企业配色，并按需导出原生可编辑 PPTX。

![Dawang-PPT 引擎实际生成的 7 页全组件汇报示例：封面、自适应指标卡、Sparkline 趋势与分段占比、转化漏斗、中心汇聚架构、前后对比与里程碑时间轴](docs/images/showcase-overview.png)

> 上图为引擎实际生成的 7 页合成汇报总览图（内容与数字为 100% 公开虚构演示材料）。每一页的文字、卡片、图表与矢量图形均为原生可编辑对象；HTML 离线可继续改字改数，按需导出的 PPTX 可在 PowerPoint / WPS 中继续编辑（跨客户端仍建议最终目检）。

---

## `v1.0.0-rc.1` 核心能力一览

### 1. 听众导向全稿策划与原稿锁稿护栏（`ingest` → `outline:lint`）
- **多源角色感知摄取（`dawang ingest`）**：支持混合传入散装目录、`--draft` 粗版 PPT、`--history` 历史参考 PPT 与 `--note` 口述要求：
  - 按内容哈希自动去重文档与图片，过滤 PPTX 母版重复 Logo；
  - 中文企业 Excel 健壮解析（裁剪前导空列、跳过大标题与填表说明行、识别非首列合计行防双倍汇总、30 行内全量展示、超长表保留末尾合计行）；
  - 自动脱敏姓名/电话/签字等隐私列，提取照片 EXIF 拍摄时间、标记隐私风险图，并在简报顶部生成按阶段归类的「证据归类索引」。
- **全稿证据账本与原稿比对（`reportPlan` & `--base`）**：
  - 顶层支持 `audience`（决策受众）、`goal`（汇报用途）、`throughLine`（口头主线）、`reportPlan`（`required` 必讲项、材料去向 `必讲 / 略讲 / 备查 / 舍弃` 与时长预算 `budgetSeconds`），逐页记录 `readerTask`、`evidenceReason` 与 `talk` 衔接口播；
  - 自动生成含「纯标题顺读检查」的 `outline-plan.md`，确定性拦截占比之和 ≠ 100%、漏斗单位混用/非递减、必讲证据缺失与隐私图引用；
  - 支持 **`--base <原大纲.json>`** 与 **`--restore-base`**：按页 ID 和原序核对原稿指标标签、数值、单位、表格、事项与折线图，在 `copyMode: "layout-only"` / `"locked-copy"` 模式下严格拦截正文改动。
- **内置汇报规则，开箱即用**：规则随 skill 内置在 `skills/dawang-ppt/references/rules/`，无需额外下载外部规则目录即可直接制稿。

### 2. 三档制作深度、视觉重点声明与蓝金自由对象混排
- **三档制作深度（`--depth fast | standard | fine`）**：
  - `fast`（极速）：保底事实、核对必讲项与溢出，直出最短可讲路径；
  - `standard`（标准）：补充关键页原尺寸截图复查（`preview.details`）、分母与占比核验及限制条件上屏；
  - `fine`（精修）：在存在表达取舍的关键页自动生成真实对照页面，基于必讲证据、溢出与焦点指标择优并记录依据。
- **视觉重点声明与受控构图比较（`visualIntent`）**：显式声明主证据区、指标分量（`context` / `compare` / `decisive`）与邻接对照关系，支持单图活动页等场景由引擎实测并择优布局；新草稿可选 `--repair-draft` 做受控安全自修。
- **蓝金设计体系与自由对象/数据混排（`references/fusion/blue-gold/`）**：
  - 沉淀 **8 类 25 种模块关系**（`modules.json` / `mixing.md` / `index.md`）与 1920×1080 视觉尺度规范；
  - 提供 **`compose.mjs` / `objects.mjs` / `modules.mjs`**：当蓝金新稿需要在同一页自由混排现场图、主题矢量线稿与真正可编辑的表格/指标/柱图/折线图时，直接用 `design.json` 构建并自动接入原生数据绑定；
  - **公开安全边界**：公开仓库与独立分享包不含任何内部业务案例库（`blue-gold/local/` 已排除）；无本地扩展案例时自动进入自主原创设计模式，不影响全部制稿与编辑能力。

### 3. 35 套现代网页 UI 组件与四档双字体层级
- 汲取现代 Web UI 与数据产品设计语言，全部由原生几何图形、SVG 矢量路径与多字重文本构建，全稿亮底零黑底内页：
  - **数据图表**：自适应 Sparkline 指标卡、分段占比卡（`breakdown`）、多周期达标追踪条（`tracker`）、平滑圆环仪表盘（`gauges`）、分组/堆叠/横向柱状图（`barChart`）、多序列折线/面积/柱折图（`lineChart`）、TOP 排行进度卡（`rankList`）。
  - **战略与分析**：2×2 四象限（`matrix`）、三联诊断卡（`diagnosis`）、能力勾选矩阵（`featureMatrix`）、转化漏斗（`funnel`）、中心汇聚架构（`hub`）、金字塔战略栈（`pyramid`）、环形飞轮（`orbit`）、冰山归因（`iceberg`）、多维雷达（`radar`）。
  - **高管与排期**：高管一页纸（`execBrief`）、立项档案卡（`specCard`）、OKR 目标树（`okr`）、风险分级预案（`risks`）、多泳道甘特/看板（`gantt`）、双轨路线图（`dualTrack`）、角色证言卡（`quotes`）、自动章节导航条、三态/全完成态时间轴（`periods`）及 `cover` / `section` / `closing` 页型。
- **双字体四字重与完整装框**：支持 **思源黑体（300 / 400 / 700 / 900）+ 优设标题黑** 动态子集内嵌；桌面截图与竖版海报默认 `contain` 居中装框零裁切，实景照片 `cover` 铺满并带竖图防切头保护。

### 4. Dawang-PPT Studio 离线精修工作台（4 类数据组件全可编辑）
交付的单个 `.html` 文件即是一个轻量级离线演示编辑器（支持 `file://` 直接打开，无需安装与联网）：

![Dawang-PPT Studio 网页工作台：极简顶栏、左侧缩略图目录、中间自由画布、右侧版式切换与配色面板](docs/images/editor-overview.png)

| 工作台与返工能力 | 说明 |
|---|---|
| **4 类数据组件离线双击改数** | 直接双击修改**折线图、普通表格（含占比条）、柱状图、指标卡**的真实数值、系列、排序或对比项，实时重绘且导出副本离线重开后完整保留 |
| **折线图精修与文案复核面板** | 默认整体选中并支持进入内部精修；支持 4 种图表形态切换、缺口/极值焦点高亮，以及图内文案逐项复核与锁定 |
| **每页 4 套「零丢内容」一键换版** | 语义大纲页自动生成 4 套零内容丢失切换版式，改数与改字跨版式语义同步，支持 `⌘Z` 撤销 |
| **3 套清爽亮底企业配色一键切换** | 内置 `blue-gold`（蓝金色）、`carbon-blue`（碳素商务蓝）、`minimal-white`（极简素白），一键联动重绘全稿 |
| **安全局部返工（`--merge-from`）** | 基于已保存的 HTML 仅更新指定页（`--only`），完整保留其余页面的人工精修、排序与配色，底稿无效时拒绝覆盖 |

| 导出格式 | 适用场景 | 说明与边界 |
|---|---|---|
| **HTML（默认单产物交付）** | 离线演示、二次精修、团队交接 | 单文件自包含（动态子集字体 + 去重资源池），零外网依赖 |
| **PPTX（网页端一键按需导出）** | PowerPoint / WPS 深度编辑 | 文字、形状、SVG 路径、连接线与图片映射为原生对象，支持字重与富文本覆盖；字体不嵌入，跨客户端建议人工目检 |
| **PDF / PNG** | 固定版面发送、打印或群聊预览 | 静态高清输出与单页预览图 |

---

## 快速安装与使用

环境要求：Node.js 22+（主要验证环境为 macOS + Chrome；接收者离线查看和手动编辑交付的 HTML 无需任何安装）。

### 方式一：下载独立源码分享包（推荐日常使用）

从 [Releases (`v1.0.0-rc.1`)](https://github.com/mujingquan835/Dawang-ppt/releases/tag/v1.0.0-rc.1) 下载 `dawang-ppt-v1.0.0-rc.1.zip`，解压到长期目录后执行：

```sh
cd dawang-ppt
npm ci --prefix project
node scripts/install.mjs
node scripts/dawang.mjs doctor
```

### 方式二：从 GitHub 源码仓库安装（开发者 / 维护者）

```sh
git clone https://github.com/mujingquan835/Dawang-ppt.git
cd Dawang-ppt/skills/dawang-ppt
npm ci --prefix project
node scripts/install.mjs
node scripts/dawang.mjs doctor
```

确认输出 `"ready": true` 后，在 AI 客户端（Codex / Claude Code / WorkBuddy / Antigravity / Cursor 等）中直接附上素材并说明需求即可，例如：

> 使用 dawang-ppt，把附件材料整理成一份 6 页季度复盘（蓝金色），面向经营负责人。按标准深度核对必讲项与口径，先出大纲评审表确认，再生成离线可编辑 HTML。

### 命令行工作流（开发者 / 自动化流水线）

```sh
# 1. 多源角色感知摄取（去重、Excel 健壮解析、隐私脱敏与证据归类索引）
node skills/dawang-ppt/scripts/dawang.mjs ingest "<素材目录>" --draft "<粗版.pptx>" --history "<历史参考.pptx>" --note "<口述要求>" --out "<工作目录>/material"

# 2. 语义大纲预检（支持 --base 核对原稿核心数值零丢失与锁稿边界）
node skills/dawang-ppt/scripts/dawang.mjs outline:lint "<outline.json>" --pack "<工作目录>/material/material-pack.json" --base "<原大纲.json>" --md "<工作目录>/outline-plan.md"

# 3. 语义组版直出离线 HTML（--depth 可选 fast / standard / fine，按需追加 --pptx 或 --merge-from）
node skills/dawang-ppt/scripts/dawang.mjs fast:build "<outline.json>" "<输出.html>" --depth standard --workspace "<工作目录>/ws" --preview "<工作目录>/preview.png"

# 4. 蓝金自由构图 + 原生可编辑数据混排（按需）
node skills/dawang-ppt/references/fusion/blue-gold/tools/modules.mjs
node skills/dawang-ppt/references/fusion/blue-gold/tools/compose.mjs "<design.json>" "<新输出目录>"
```

---

## 已知边界与诚实说明

- **运行环境与跨端验收**：主要在 macOS + Node.js 22/24 + Chrome 下完成自动化与交互验证；Windows / Linux 完整制作链路以及 PowerPoint / WPS 实机逐页排版尚未全量验收，导出 PPTX 后建议做最终目检。
- **数据联动范围**：离线数据组件支持直接改数与跨版式同步，但表格保持固定行列，表内合计、跨组件重复数值与正文引述数字不会自动重算，改数后请按复核提示核对。
- **私有案例库隔离**：公开版仅提供通用设计尺度、25 种模块目录与混排工具，不含任何内部业务原图或客户案例；无本地私有案例时直接自主设计。

---

## 继续了解

[版本发布说明 (`v1.0.0-rc.1`)](docs/RELEASE-v1.0.0-rc.1.md) · [详细安装与排错](docs/USAGE.md) · [四页示例与源材料](docs/SHOWCASE.md) · [制作思路](docs/APPROACH.md) · [规则完整性对照](docs/RULES-PARITY.md) · [English](README.en.md)

源码维护者可运行 `npm ci`、`npm ci --prefix skills/dawang-ppt/project` 与 `npm test`。

[许可证](LICENSE) · [版权与来源](NOTICE.md)
