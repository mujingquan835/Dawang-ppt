# 制作入口

以下命令从本技能根目录运行。将所有 `work` 路径替换为技能目录外本次专用的绝对路径。每次重建换输出文件和工作目录，保留首次输入、预览与诊断。先认清用户要改的是原料、大纲、页面还是已保存工程。只做所需步骤。

## 材料整理

```bash
node scripts/dawang.mjs ingest "本期材料" --draft "草稿.pptx" --history "往期参考.pptx" --note "本次口述要求" --out "work/material"
```

只传实际存在的来源。无需导入纯对话。读 `material-brief.md`、`material-pack.json` 和相应的 `contact-sheet*.png`。核实文件是否全部识别，尤其留意原表合计、公式、同图不同用途、长截图与扫描页。疑点直接读原件。历史图只作参考，自动标记不能替代脱敏。对敏感素材先制作可交付的脱敏副本，不能只在画面上盖住原图。

## 大纲与证据

完整新稿先按[全稿取舍](report-plan.md)在 `work/outline.json` 组织证据，先核对必讲和来源再选制作路径。已有定稿、仅调版或锁稿保留锁定范围和 `copyMode`。有独立原始 JSON 大纲时，预检与相应的大纲构建均加 `--base "原大纲.json"`。不能用工作副本充当原件。不兼容的原始材料逐项人工核对，说明覆盖范围。

```bash
node scripts/dawang.mjs outline:lint "work/outline.json" --pack "work/material/material-pack.json" --md "work/outline-plan.md"
```

没有素材包时省略 `--pack`。检查必讲证据、原稿差异、自动修正与未识别项。遇到阻断先修正并复核，即使已生成评审表也不能据此放行。确认预检建议有事实依据才采纳。只审大纲时交付清晰的标题、证据和待确认项，到此为止。

## 自由构图

当读者需要直接对照原图细节、特定图文比例或精确的视觉顺序时，可直接生成 `work/authored.json`。从材料和已核对的大纲取内容，另写对象几何，不必先生成自动排版稿。先从原图宽高比算出可读尺寸，再安排邻近的文字。需要保全整幅的窄图，给图片本身贴合比例的边界，不另画空底板。原图里的字仍是图像像素，只有另排的文字对象可直接编辑。若同时要求原图不动和图内文字可改，先明确是否允许重建对应区域。

- 参考[对象语法示例](../../examples/authored-minimal.mjs)和[元素构造函数](../../project/src/fusion/authoring/elements.mjs)。只取所需语法，替换示例内容、坐标和证据。不要复制示例中的合规声明。
- 顶层填 `requirements`（含 title）、`sources.entries`、`media.entries`、`contentPlan.nodes`、`contentPlan.slides`、`designChoice.styleId`（可用 `authored/custom`）和 `slides`。每个计划页用同一 `slideId` 关联画面，记录读者问题、重点文字的元素 ID 和证据来源。顶层不能同时带 `pages`，空数组也会进入大纲路径。
- 在 1920 × 1080 画布上写 `slides[].elements`。页 ID 全稿唯一，元素 ID 页内唯一，`bounds` 是 [x, y, 宽, 高]，宽高为正。类型支持 text、image、shape、line、vector。文字用 text 或有效的 contentRef，图像用相对输入文件的本地 src 或已登记的 mediaRef。不要传 IMG 短号、objects 或 parentId。
- 将需要一起更新的数字、标签和图形对应起来。用户要求联动时先核实实际能力，静态对象不能冒充数据绑定。若必须保留语义换版或旧工程手工编辑，不要静默改成自由对象。

```bash
node scripts/dawang.mjs fast:build "work/authored.json" "work/free.html" --workspace "work/free-ws" --preview "work/free.png"
```

此命令不会自动运行大纲检查，不带 `--depth`、`--base`、`--merge-from` 或 `--only`。把可见对象和实际画面对照原件、预检大纲、锁定项与证据清单，特别查遗漏和手工转写。不能从构建成功推断已完成原稿核对。无法保留要求就停在原路径核实限制。

## 语义组版

需要结构化换版、图表编辑、原稿比对等能力时，查[大纲字段](outline-fields.md)。明确指定的图文位置和顺序要保留。未指定时可让程序提议，也可主动编排。

```bash
node scripts/dawang.mjs fast:build "work/outline.json" "work/deck.html" --depth standard --workspace "work/deck-ws" --preview "work/deck.png" --pack "work/material/material-pack.json"
```

没有素材包省略 `--pack`。完整大纲才使用 `--depth`，并同时给 `--preview`。核对 `outlineLint`、`review`、`compose` 和实际画面，包括自动修改的数字、文字和状态。需要输出 PPTX 时，两种新稿构建都可另加 `--pptx "work/deck.pptx"`。不依据导出日志许诺跨端一致。

## 局部修改

以最新保存的工程或工作台 HTML 副本为准，核对页 ID、顺序、锁定、人工覆盖和允许修改的对象。只改字、位置或局部样式优先在副本上做对象级修改。已有工程目录使用[旧工程修订](../legacy-workflow.md)的 `patch:project` 等入口。不要以初始大纲覆盖后续编辑。

仅在允许重组目标语义页时，补丁 `pages` 写目标页的完整内容。示例只替换 ID 为 p3 的页。新增页才使用新的 ID 和 `after`，同时更新 `--only`。

```bash
node scripts/dawang.mjs fast:build "work/patch-outline.json" "work/revised.html" --merge-from "work/original-copy.html" --only p3 --workspace "work/revision-ws" --preview "work/revised.png"
```

合并不能替代独立原稿比对。目标页重建只能恢复可匹配的人工覆盖。核对实际变动与允许范围，重开副本检查改动页、前后页、未改页、页码、配色和手工位置。自由对象稿、锁位图表或不明来源的 HTML 不直接套用语义补丁。定位不可靠时保留原稿，说明冲突。

## 原尺寸复查

先读退出状态、`ok`、`preview.overflows` 及适用的 `review.renderIssues`。失败产物仅供诊断。打开总览和已有的 `preview.details`。缺大图时可在工作台放映查看，或从技能根目录按需调用内置预览函数。下面取第 1、3 页，替换成实际文件与页码，仅用于本地可信的工作台文件。

```bash
node --input-type=module <<'JS'
import {renderPreviewGrid} from './project/src/fusion/authoring/preview-grid.mjs'
const result = await renderPreviewGrid({
  htmlFile: 'work/free.html', previewFile: 'work/recheck.png', zoom: [1, 3]
})
console.log(result.details, result.overflows)
JS
```

预览使用独立的无头浏览器，默认查找 macOS Chrome。其他环境按实际传入 `chrome` 可执行文件路径。不要退出日常浏览器。检查离线打开、关键编辑及要求的输出。按[复核办法](finished-review.md)处理问题。需要规则清单或独立评审时才查[深度流程](../legacy-workflow.md)，不得将普通预览写成独立评审。
