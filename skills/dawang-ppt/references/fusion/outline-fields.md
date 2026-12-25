# 语义大纲字段索引

仅在编写 `pages` 时按所需字段查阅。先判断读者需要的证据，后选可表达这种关系的字段。程序建议的升级、密度与高亮是复看线索，不决定内容取舍。锁稿及用户明确指示优先。

## 大纲和素材

- 对新稿用 `audience`、`goal`、`throughLine` 或 `openingLine` 记录听众与主线。完整汇报另见[全稿取舍](report-plan.md)中的 `reportPlan` 和 `talk`。正文页用 `readerTask` 和 `evidenceReason` 记录问题和证据用途。备查和取舍写 `selectionNote`，经允许的增补写 `enrichmentNote`。这些内部说明不要直接上屏。
- 仅排版用 `copyMode: "layout-only"`，锁定原文用 `"locked-copy"`。预检和构建见[制作入口](production.md)。检查正文、图注和自动产生的可见文字，尤其是时间状态、勾叉、焦点和限定。
- `cover` 和 `section` 不承载 `data`，需要呈现数据时改用合适的正文角色。可按需使用 `closing`。事项和流程由程序生成序号时避免再手填。章节导航、换版数量与换版后的内容需要实看。
- 材料包中图片和表格可用 `IMG-01`、`TBL-01` 引用。核对 `kind`、`fit`、`crop` 和 `focal`。截图与海报需要完整呈现时用 `contain` 并检查显式裁切。普通照片可用 `cover`。如果窄图被装进过宽底板，先改排法，在授权和编辑要求允许时改走自由构图。
- 尊重已确定的视觉规范。内置可选 `blue-gold`、`carbon-blue`、`minimal-white`。已有工程沿用原配色，除非要求调整。配色选择不能覆盖用户指定的设计。

## 重点与组合

`visualIntent` 记录准备让人先看什么。由材料推得时 source 为 ai，用户指定时为 user。metric 指向唯一的 data.label，折线图可改用 point 指向第一系列的类别名。support 引用正文中可定位的证据，limit 引用限制原句。缺依据就留空，不从默认高亮反推意图。

需要时在 visualIntent 下写 composition。primary 引用现有区域，如 table、metrics 或带 id 的说明。metrics 取 context、compare 或 decisive，分别表示背景、比较或决定结论的数字。related 写需要就近对照的区域 ID 对，reason 写清依据。整页主区域与组内指标重点可以不同。

普通指标、表格、说明及至多一张照片的适配组合，可用完整大纲加 `--depth standard --preview` 试自动选择。此时不预设 order、layouts、figureStyle 或 evidenceLayout。用户指定布局时保留指定，不宣称由程序选出。单图活动页需要显式安排时，evidenceLayout.lead 可用 column 或 band，context 要引用真实说明 ID。核对 compose.compositions 的 trials、winner 和实际截图。无记录或 winner 为 -1 时不认定自动选择成功。review.visualIntent 中 conflict 阻断，manual 或 unchecked 需人工复看，matched 仅表示已支持项匹配。

## 信息关系索引

| 材料信息关系 | 对应 `outline.json` 字段 | 可参考的呈现方式，具体以实际渲染为准 |
| :--- | :--- | :--- |
| 实际 vs 目标 / 周期趋势 | `data[].target` / `delta` / `trend` | 自适应 KPI 卡 / Bento 网格 / 迷你折线 |
| 多项百分比达成率 | `gauges` | 丝滑圆环仪表 / 刻度表盘 / 左环右数 |
| 同比 / 环比双柱对比 | `barChart` | 分组柱状图 / 堆叠柱图 / 横向条形 |
| 多周期平滑趋势曲线 | `lineChart` | 多序列折线 / 柔光面积图 / 柱折结合 |
| 大区 / 渠道 TOP 排行 | `rankList` | 排行进度条 / TOP3 领奖台 / 双栏排行卡 |
| 高管一页纸核心摘要 | `execBrief` | 左主右四格 Bento / 通栏主视觉 / 极简白底 |
| 构成 / 占比 / 预算拆解 | `breakdown` | 分段占比条 / 横条排行 / 主次网格 |
| 多级递减转化路径 | `funnel` | 居中漏斗 / 横向步骤卡 / 阶梯进度 |
| 连续多周期达标与预警 | `tracker` | Tremor 色块追踪 / 柱状追踪 / 网格矩阵 |
| 优先级 / 战略定位四象限 | `matrix` | 坐标系四象限 / 四格 Bento / 焦点放大 |
| 问题 → 归因 → 解法复盘 | `diagnosis` | 三联箭头诊断 / 解法聚光灯 / 条带递进 |
| 多方案 / 竞品能力对比 | `featureMatrix` | SaaS 勾选对比表 / 方案分栏卡 / 紧凑表 |
| 前后 / 新旧对比 | `compare` | SaaS 虚实对比 / 双顶栏对比 / 数值跃迁 |
| 多源输入→中枢→多端输出 | `hub` | 左右中心汇聚 / 上下分层流水 |
| 愿景→能力→底座战略分层 | `pyramid` | 居中金字塔 / 等宽分层栈 / 阶梯卡片 |
| 增长飞轮 / 生态正循环 | `orbit` | 环形增长飞轮 / 闭环卡片流 / 中枢 Bento |
| 水面表象 vs 深层根因 | `iceberg` | 冰山双层归因 / 深海强对比 / 左右显隐对照 |
| 多维能力 / 成熟度评估 | `radar` | SVG 多边形雷达 / 能力评测条 / 多维得分卡 |
| 跨团队并行排期 / 任务状态 | `gantt` | 多泳道甘特图 / 阶段看板列 Kanban / 紧凑表 |
| 阶段里程碑推进 | `periods` | 三态水平步进 / 纵向时间轴 / 实色色带 |
| 步骤链路 / 闭环回流 | `flows`（`returnTo: 1`） | 水印序号步骤卡 + 虚线回流飞轮 |
| 一线证言 / 金句 / 负责人 | `quotes` | 证言头像卡 / 金句聚光灯 / 人物条带 |
| 立项档案 / 属性键值 | `specCard` | 3×2 键值卡 / 焦点档案卡 / 双列属性表 |
| OKR 目标与关键结果 | `okr` | 左目标右 KR 树 / 顶栏目标树 / 紧凑 OKR |
| 风险分级与应对预案 | `risks` | 风险分级横条 / 风险卡片组 / 紧凑预案表 |
| 业务×技术双轨路线图 | `dualTrack` | 上下双轨推进 / 阶段咬合列 / 紧凑双轨 |
| 多维明细表 | `table`（或 `"TBL-01"`） | 斑马清淡表 + 原位占比条 |

## 字段片段

以下是独立的语法片段，按字段名查找。本次的数值、配色、顺序与状态由真实材料决定。把对应的正文片段写到实际页对象上，不把全部字段放进同一页。

### 大纲结构

```json
{
  "title": "项目名称（用于页脚与封面名）",
  "period": "2026年Q3",
  "palette": "blue-gold",
  "audience": "汇报对象（如 经营负责人）",
  "goal": "本次汇报用途",
  "throughLine": "可选：一段能当面说出口的口头主线（用于大纲评审，不直接上屏）",
  "pages": [{"id": "p3", "role": "summary", "eyebrow": "01 核心结果", "keyLine": "完整结论型标题，主句写明结论或关键数值", "focus": "关键数值"}]
}
```

### 封面

```json
{
  "id": "p1",
  "role": "cover",
  "eyebrow": "可选眉标（如 2026 产品战略汇报）",
  "name": "项目或汇报大标题（默认取 title）",
  "keyLine": "一句话定调产品核心定位或汇报主旨（严禁堆砌零散业务数字）",
  "focus": "核心定位词",
  "subtitle": "可选副标题说明背景或适用范围",
  "note": "左下角小字（如 汇报人 · 日期）",
  "photos": [{"src": "/abs/path/hero.jpg", "crop": [0, 0, 1, 1], "caption": "可选图注"}]
}
```

### 章节

```json
{
  "id": "p2",
  "role": "section",
  "part": "PART 01",
  "name": "章节大标题（严禁放数据）",
  "keyLine": "一句话说明本章节要探讨的核心命题与内容脉络",
  "items": [{"title": "议题一名称", "detail": "本小节要讲的核心内容导览（不放具体指标数字）"}, {"title": "议题二名称", "detail": "本小节要讲的方法论或模块导览"}]
}
```

### 收尾

```json
{
  "id": "p_end",
  "role": "closing",
  "eyebrow": "2027 展望 · 致谢",
  "name": "持续深耕 · 感谢各位领导审阅",
  "keyLine": "2027 聚焦三条增长曲线与标准化工具复制，冲刺全年新目标",
  "data": [{"label": "目标增长", "value": "+30", "unit": "%"}],
  "items": [{"title": "抓手一", "detail": "下一阶段核心承诺与节点计划"}],
  "note": "汇报人 · 2026 年终汇报 · Q&A"
}
```

### 可选的排版参数

```json
{
  "figureStyle": "strip",
  "itemStyle": "cards",
  "order": ["intro", "metrics", "items", "photos"]
}
```

### statements

```json
{
  "statements": [{"id": "intro", "label": "导语", "text": "一句承上启下的背景或总述"}, {"id": "verdict", "label": "核心判断", "text": "有材料支撑且确实需要说明的判断", "tone": "judgment"}]
}
```

### data

```json
{
  "data": [{"label": "年度营收", "value": "482", "unit": "万", "delta": "+24.5%", "trend": [280, 340, 410, 482], "highlight": true}, {"label": "完成率", "value": "118", "unit": "%", "target": "100%"}]
}
```

### breakdown

```json
{
  "breakdown": {"title": "结构构成", "total": "2,640 万", "badge": "同比 +24.8%", "items": [{"label": "核心业务", "value": "1,280 万", "pct": 48}, {"label": "增长业务", "value": "790 万", "pct": 30}, {"label": "创新业务", "value": "570 万", "pct": 22}]}
}
```

### funnel

```json
{
  "funnel": {"title": "转化漏斗", "steps": [{"label": "阶段一", "detail": "简要说明", "value": "12.4", "unit": "万", "rate": "100%"}, {"label": "阶段二", "detail": "简要说明", "value": "3.1", "unit": "万", "rate": "25.0%", "drop": "转化 25.0%"}]}
}
```

### hub

```json
{
  "hub": {"title": "中心汇聚架构", "center": {"badge": "CORE", "title": "核心中台", "sub": "统一编排 · 实时同步"}, "inputs": [{"title": "输入源一", "detail": "简短说明"}], "outputs": [{"title": "输出端一", "detail": "简短说明"}]}
}
```

### matrix

```json
{
  "matrix": {"title": "2×2 四象限矩阵", "xLabel": "实施难度（低 → 高）", "yLabel": "业务价值", "quadrants": [{"title": "优先速赢区", "tag": "P0 立即做", "highlight": true, "items": ["要点一", "要点二"]}, {"title": "战略攻坚区", "tag": "P1 重点投", "tone": "pop", "items": ["要点一"]}, {"title": "稳步优化区", "tag": "P2 常规做", "tone": "ok", "items": ["要点一"]}, {"title": "低优观察区", "tag": "P3 暂缓", "tone": "muted", "items": ["要点一"]}]}
}
```

### diagnosis

```json
{
  "diagnosis": {"title": "问题→归因→解法三联诊断卡", "items": [{"tag": "01 现状问题", "title": "痛点标题", "detail": "客观问题描述", "metric": "影响范围", "tone": "err"}, {"tag": "02 根因定位", "title": "归因标题", "detail": "核心症结分析", "tone": "warn"}, {"tag": "03 优化解法", "title": "解法标题", "detail": "落地动作与预期", "metric": "目标收益", "tone": "primary"}]}
}
```

### tracker

```json
{
  "tracker": {"title": "多周期达标追踪条", "summary": "全年 12 个月达成追踪（10 个月达标）", "badge": "达标 10/12", "items": [{"label": "1月", "status": "ok", "value": "106%"}, {"label": "2月", "status": "warn", "value": "94%", "note": "春节淡季小幅波动"}, {"label": "3月", "status": "miss", "value": "82%", "note": "渠道切换承压"}]}
}
```

### featureMatrix

```json
{
  "featureMatrix": {"title": "SaaS 方案能力勾选矩阵", "columns": [{"name": "传统方案"}, {"name": "升级方案", "badge": "推荐", "highlight": true}, {"name": "外部采购"}], "rows": [{"feature": "离线可编辑", "values": [false, true, "partial"]}, {"feature": "交付周期", "values": ["3 天", "10 分钟", "2 周"]}]}
}
```

### gauges

```json
{
  "gauges": {"title": "环形达成率仪表盘", "items": [{"label": "年度营收达成", "pct": 118, "value": "4,820 万", "target": "目标 4,080 万", "highlight": true}, {"label": "按期交付率", "pct": 94, "value": "47 / 50 项", "target": "目标 90%"}]}
}
```

### pyramid

```json
{
  "pyramid": {"title": "金字塔 / 多层战略栈", "layers": [{"level": "L1 愿景层", "title": "统一智能决策门户", "detail": "面向业务与高管的一站式洞察中心", "badge": "核心目标"}, {"level": "L2 能力层", "title": "确定性组件中台", "detail": "沉淀现代 UI 组件与无损导出引擎"}, {"level": "L3 底座层", "title": "多源资产与知识库", "detail": "打通文档、表格、图片与历史沉淀"}]}
}
```

### gantt

```json
{
  "gantt": {"title": "多泳道现代甘特排期", "columns": ["1月", "2月", "3月", "4月", "5月", "6月"], "lanes": [{"name": "引擎组", "task": "多版式内核升级", "start": 1, "end": 3, "status": "done", "owner": "核心架构"}, {"name": "设计组", "task": "现代 UI 组件体系", "start": 2, "end": 5, "status": "active", "owner": "体验团队"}]}
}
```

### quotes

```json
{
  "quotes": {"title": "金句证言与负责人角色卡", "items": [{"quote": "一句真实的客户反馈或高管定调金句", "author": "张明", "role": "区域负责人", "tag": "效率提升 8×", "highlight": true}]}
}
```

### itemsHeading

```json
{
  "itemsHeading": "关键动作"
}
```

### items

```json
{
  "items": [{"title": "2-6字短标签", "detail": "一句完整事实或动作说明，不编造数据"}]
}
```

### compare

```json
{
  "compare": {"leftLabel": "现状/问题", "rightLabel": "改进/目标", "current": "right", "left": [{"title": "项名", "detail": "数值或问题说明"}], "right": [{"title": "项名", "detail": "数值或改进说明"}]}
}
```

### periodsHeading

```json
{
  "periodsHeading": "阶段推进"
}
```

### periods

```json
{
  "periods": [{"label": "7月", "title": "筹备期", "status": "done", "points": ["要点一", "要点二"]}]
}
```

### table

```json
{
  "table": {"title": "分项明细", "columns": ["维度", "数量", "占比"], "rows": [["区域一", "120", "45%"]], "highlight": [0]}
}
```

### flows

```json
{
  "flows": [{"title": "闭环链路", "returnTo": 1, "steps": [{"title": "步骤一", "detail": "简短说明"}]}]
}
```

### photos

```json
{
  "photos": [{"id": "IMG-01", "focal": "50% 30%", "caption": "图注说明（或直接写短ID字符串 \"IMG-01\"）"}]
}
```
