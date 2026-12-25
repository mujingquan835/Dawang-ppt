# Dawang-PPT 详细使用说明

适用版本：**`v1.0.0-rc.1`（智能设计版预发布）**。终端命令用于一次性安装、校验与排错，日常制作直接把材料和要求交给 AI 即可。

## 先看成稿与版本说明

- [版本发布说明（`v1.0.0-rc.1`）](RELEASE-v1.0.0-rc.1.md)：完整新增能力、测试边界与已知限制。
- [可编辑合成示例与拆解](SHOWCASE.md)：查看四类信息关系成稿与网页工作台实际操作图解。
- [设计制作思路](APPROACH.md)：了解受众导向策划、文案提炼与三层复核原则。

![当前引擎实际成稿概览](images/showcase-overview.png)

## 1. 你需要安装吗？

| 使用方式 | 需要准备 |
|---|---|
| 查看、演示、离线改字/改数/导出别人交付的 HTML | Chrome / Edge 与该 HTML 文件 |
| 让 AI 新建、复核或局部返工演示稿 | 支持本地 skill、终端与浏览器操作的 AI 客户端，以及下面的运行环境 |

Dawang-PPT 不是独立 AI 模型或在线生成服务，不附带模型账号与额度。实际模型、权限与费用由你使用的 AI 客户端决定，不需要额外配置专用生成 API。

## 2. 环境要求

| 项目 | 要求 |
|---|---|
| Node.js | 22 或以上；终端运行 `node --version` 和 `npm --version` 检查 |
| 浏览器 | Chrome / Chromium / Edge；源文件覆盖保存推荐 Chrome / Edge |
| AI 客户端 | 能读取本地 `SKILL.md`、执行终端命令并查看预览图 |
| 网络 | 首次安装 npm 依赖需要网络；成稿 HTML 可完全离线使用 |
| 制作规则 | 已内置（`references/rules/`），开箱即用，无需另备外部规则资料 |
| Python（可选） | 若使用便携 HTML 动态字体子集与图片优化脚本，需本机 Python 3 + Pillow / fontTools |
| 平台 | macOS（Apple Silicon）为主要验证环境；Windows / Linux 完整制作链路尚未全量验收 |

## 3. 下载并安装

### 方式一：独立分享包（推荐日常使用）

1. 打开 [Release 下载页（`v1.0.0-rc.1`）](https://github.com/mujingquan835/Dawang-ppt/releases/tag/v1.0.0-rc.1)。
2. 下载 `dawang-ppt-v1.0.0-rc.1.zip` 与可选校验文件 `SHA256SUMS.txt`（不含内部私有案例库）。
3. 解压得到 `dawang-ppt`，移至长期保留位置（如 `~/AI-Skills/dawang-ppt`），安装后请勿移动或删除。
4. 终端进入该目录运行：

```sh
cd "$HOME/AI-Skills/dawang-ppt"
npm ci --prefix project
node scripts/install.mjs
node scripts/dawang.mjs doctor
```

`install.mjs` 默认创建 `~/.codex/skills/dawang-ppt` 软链接，不复制文件。

### 注册到其他 AI 客户端

仍在解压后的 `dawang-ppt` 根目录，按实际使用的客户端执行：

```sh
# WorkBuddy
node scripts/install.mjs --target "$HOME/.workbuddy/skills/dawang-ppt"
# 通用 .agents/skills 入口
node scripts/install.mjs --target "$HOME/.agents/skills/dawang-ppt"
# Claude Code 用户 skill 目录
node scripts/install.mjs --target "$HOME/.claude/skills/dawang-ppt"
# Antigravity / Gemini 配置目录
node scripts/install.mjs --target "$HOME/.gemini/config/skills/dawang-ppt"
```

注册完成后请新开会话，确认 AI 实际读取了新版 `SKILL.md`。`doctor` 默认列出 Codex、WorkBuddy、Agents 三个入口，未列出其他入口不代表注册失败。

### 方式二：维护者从源码仓库安装

仓库路径比独立 ZIP 多一层 `skills/dawang-ppt`：

```sh
git clone --branch v1.0.0-rc.1 --single-branch https://github.com/mujingquan835/Dawang-ppt.git
cd Dawang-ppt
npm ci --prefix skills/dawang-ppt/project
node skills/dawang-ppt/scripts/install.mjs
node skills/dawang-ppt/scripts/dawang.mjs doctor
```

## 4. 制作规则与环境自检

### 内置规则默认就绪

制作规则已随 skill 内置在 `references/rules/general.md`（通用规则）与 `references/rules/work-report.md`（工作汇报、述职与复盘规则），安装依赖后即直接就绪，不需要设置任何环境变量。

如果旧版使用者希望继续读取自己本机的外部原规则目录，可按需设置 `DAWANG_PPT_RULES_PROVIDER=original` 并通过 `DAWANG_PPT_RULES_DIR` 指定路径；默认不设置时统一使用内置规则。

### 自检确认

执行 `node scripts/dawang.mjs doctor`，确认关键字段为：

```json
{
  "defaultAuthoringCommand": "make",
  "defaultDeliverable": "html",
  "runtime": true,
  "ready": true,
  "rules": {"provider": "dawang-ppt", "source": "bundled", "status": "pinned"}
}
```

> 请以各客户端真实入口下的 `scripts/dawang.mjs doctor` 输出为准，不要仅看退出码；`runtime: false` 表示尚未运行 `npm ci --prefix project`。

## 5. 日常制稿与常用提示词

安装后新开会话，明确指定 `dawang-ppt`，附上材料，说明：**受众、用途、页数、必讲项、可否改文案、风格偏好与交付格式**。

- **季度/年度工作复盘（标准深度）**：
  > 使用 dawang-ppt，把附件整理成 6 页季度复盘（蓝金色），面向经营负责人。先整理材料并输出大纲评审表（标清必讲与备查去向、保留单位与口径），确认后按标准深度生成离线可编辑 HTML。
- **精细汇报（精修深度 + 关键页对照）**：
  > 使用 dawang-ppt，按精修深度制作 5 页项目决策汇报。关键决策页给出对照排法并说明取舍理由，确保表格、指标与图表均可在离线 HTML 中双击修改数值。
- **仅改排版 / 原稿锁定**：
  > 使用 dawang-ppt，仅优化附件的版式与信息层级，原文、数字与指定照片锁定，不增删结论，先核对差异再出稿。
- **基于已保存 HTML 局部返工**：
  > 使用 dawang-ppt，基于这份保存后的 HTML 仅修改第 2 页数据与标题，其余页、配色和手工位置全部保留，另存为新副本。

## 6. 核心命令行入口（开发者 / 进阶用法）

以下命令均在 skill 根目录（源码仓中为 `skills/dawang-ppt`）下运行：

```sh
# 1. 多源角色摄取（去重、Excel 完整解析、隐私脱敏、证据归类索引与缩略拼图）
node scripts/dawang.mjs ingest "<本期材料>" --draft "<粗版.pptx>" --history "<参考.pptx>" --note "<口述要求>" --out "<工作目录>/material"

# 2. 语义大纲预检（支持 --base 校验原稿数值留存与锁稿边界）
node scripts/dawang.mjs outline:lint "<工作目录>/outline.json" --pack "<工作目录>/material/material-pack.json" --base "<原大纲.json>" --md "<工作目录>/outline-plan.md"

# 3. 语义组版构建（--depth 可选 fast | standard | fine；需要同步导出 PPTX 追加 --pptx）
node scripts/dawang.mjs fast:build "<工作目录>/outline.json" "<工作目录>/deck.html" --depth standard --workspace "<工作目录>/ws" --preview "<工作目录>/preview.png"

# 4. 局部替换或新增指定页（保留原 HTML 其余页面的手工精修与配色）
node scripts/dawang.mjs fast:build "<工作目录>/patch.json" "<工作目录>/revised.html" --merge-from "<原副本.html>" --only p3 --workspace "<工作目录>/rev-ws" --preview "<工作目录>/rev.png"

# 5. 蓝金自由对象 + 原生可编辑数据组件混排
node references/fusion/blue-gold/tools/modules.mjs
node references/fusion/blue-gold/tools/compose.mjs "<工作目录>/design.json" "<工作目录>/new-out"
```

> 说明：公开仓库与独立分享包不含私有业务案例目录 `references/fusion/blue-gold/local/`。运行 `modules.mjs <查询词>` 在未挂载本机私有案例时会返回 `mode: "original"`，直接按材料自主构图即可。

## 7. 离线工作台编辑、数据改数与保存

![真实编辑器中的改字示例](images/editor-text.png)

1. 用 Chrome / Edge 直接打开交付的单个 `.html` 文件（支持 `file://`，无需启动服务器）。
2. **自由对象编辑**：单击选中拖动或缩放；双击文本框直接改字；右侧属性栏可调字号、颜色、对齐、裁切、换版式与一键切换 3 套亮底配色。
3. **4 类原生数据组件编辑**：
   - **折线图**：默认整体选中，双击或通过侧栏打开数据/设置面板修改数值、目标线、切换折线/面积/柱状/柱折、切换缺口/极值焦点，或在复核面板逐项锁定文案；也可进入内部精修单个图元。
   - **普通表格**：双击单元格改数、排序或复核，含行内占比条时同步重绘条长。
   - **柱状图**：双击修改分组/堆叠/横向条形图的类目与数值，实时联动重绘。
   - **指标卡组**：双击修改数值、同比/环比与目标，跨候选版式保持同步。
4. **保存与导出副本**：首次点击“保存”或 `⌘S / Ctrl+S` 时选择**当前已存在的原 HTML**并授权写入；也可点击“下载 HTML 副本”另存，重开后即可验证全部改字与改数保留。

> 注意：文本框处于输入焦点时 `⌘Z` 由浏览器管理；失焦后修改请配合副本保存。表格固定行列，表内合计、跨组件重复数字与正文引述数值不会自动跨组件重算，修改后请结合复核面板人工确认。

## 8. 导出 PPTX、PDF 和图片

![当前HTML的实际导出菜单](images/editor-export.png)

在网页顶栏导出菜单一键触发，或在 CLI 构建时加 `--pptx`：

| 格式 | 适用场景 | 说明与边界 |
|---|---|---|
| **HTML** | 离线展示、继续改字改数与交接 | 默认单产物交付，自包含工程快照与去重资源 |
| **PPTX** | PowerPoint / WPS 深度编辑 | 映射原生文字、形状、矢量路径与图片，保留字重与富文本覆盖；字体不嵌入，目标客户端建议目检 |
| **PDF** | 固定版面发送或打印 | 截图型静态导出，不可按普通文本选中 |
| **PNG** | 群聊预览、嵌入文档 | 单页静态图 |

## 9. 常见问题与排错

| 现象 | 处理方法 |
|---|---|
| `node` / `npm` 找不到 | 安装 Node.js 22+，重开终端与 AI 客户端 |
| `doctor` 显示 `runtime: false` | 独立包运行 `npm ci --prefix project`；源码仓运行 `npm ci --prefix skills/dawang-ppt/project` |
| `Chrome executable not found` | 安装 Chrome，或在客户端启动环境配置 `CHROME_PATH` 指向真实可执行文件 |
| `already exists / replace-link required` | 已存在旧安装链接，按第 10 节使用 `--replace-link` 显式升级 |
| 字体子集脚本找不到本机源字体 | 安装对应字体到 `~/Library/Fonts/`，或设置环境变量 `DAWANG_SOURCE_HAN_TTC` / `DAWANG_YOUSHE_TTF` |
| 软链接调用 `modules.mjs` 无输出 | 请升级至 `v1.0.0-rc.1`（已修复真实路径入口判断） |
| 换电脑后 PPTX 字体或换行微调 | 安装对应字体，或在目标电脑的 PowerPoint / WPS 中复核调整 |

## 10. 升级、回退与卸载

升级时保留旧目录，将新版放在新目录并装完依赖、通过 `doctor` 后，先用 `readlink` 查看旧链接指向，再在新版根目录显式切换：

```sh
node scripts/install.mjs --replace-link "/旧版实际skill绝对路径"
```

其他客户端追加 `--target "/该客户端的skill入口"`。安装器会在目标目录匹配时才切换并生成回退回执，实体目录会拒绝覆盖。

- **回退**：在旧版根目录运行旧安装器，并将 `--replace-link` 指向新版实际路径。
- **卸载**：在当前根目录运行 `node scripts/install.mjs --uninstall`（仅移除指向自身的软链接，不删除文件与历史稿件）。

## 11. 下载校验与问题反馈

Release 页面附带 `SHA256SUMS.txt`：
- macOS：`shasum -a 256 dawang-ppt-v1.0.0-rc.1.zip`
- Linux：`sha256sum dawang-ppt-v1.0.0-rc.1.zip`
- Windows PowerShell：`Get-FileHash dawang-ppt-v1.0.0-rc.1.zip`

压缩包内另附 `PACKAGE-MANIFEST.json` 记录每个公开源码文件的 SHA-256。反馈问题时请附版本号、系统、Node.js/浏览器版本、`doctor` 输出及脱敏合成复现材料，**切勿上传真实业务原稿、隐私信息或本机凭据**。
