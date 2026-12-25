# 跨案例组合与新稿制作

## 先定判断，再找局部

- 先独立读原文、原图与口径，写大纲。每页讲清听众要回答的问题、主证据、需紧邻的解释和不能暗示的事。页数和顺序由材料与用户决定。用缩图想象全稿节奏，分清需要停留查数的页和可以快速扫读的页。
- 查看[模块目录](modules.json)。按需要读取局部实例和对应整页 PNG，学习相对关系、取景与留白。可只借一个局部，也可将来自不同案例的关系重组，先决定数据和原图的最小可读面积，再定其余内容。禁止将旧人像、图形主题、金额、活动身份、旧判断或原坐标当作新内容。
- 能直接回答同类问题时可复用关系。题目相异时换主次和布局。例如同一批分区数据，询问规模先排量，询问缺口先查目标再按差额排。若图片只作实物证据，可让明细先读。图中细节决定判断时，优先保全照片和标记。
- **无匹配立即离开案例库**。缺少本机文件或搜不到，不要连续改关键词、寻找最像的整页或削减材料。用当前数据、图片和可编辑图形原创，必要时让标注对齐表列、实物或流程。样张没有出现过的设计也可以胜出。业务信息缺失另按事实规则处理。
- 记录资料来源和主要取舍，写清为什么在这张稿里合适。精修时对存在实质选择的关键页实际试排，改变主证据、比较维度或阅读方向。无需为凑差异重排每一页。

从技能根目录运行下面的命令。第一个列目录。第二个接类别、类型、案例 ID 或实例 key。带 key 的查询只输出局部样式和相对外框，用 element id 回查 local 下单页 JSON。旧稿 legacy-static 只说明曾用文字排版，新数据需按当前材料重新建立绑定。

```sh
node references/fusion/blue-gold/tools/modules.mjs
node references/fusion/blue-gold/tools/modules.mjs 图片
```

## 把决定变成对象

已有工程和锁稿继续走原流程。新作蓝金稿需要在同一页自由混排图文与可编辑表格、指标、柱图或趋势时，优先用下方工具，保留制作脚本和 JSON 供复建。它调用已有引擎，作者指定阅读顺序、每个模块的坐标、文本、图片及原始数据。工具不替你选版、不调用网络、不运行大纲核对。无结构化数据时，也可直接用[制作入口](../production.md)。需要自动换版时走语义大纲。

先对语义大纲运行 outline:lint。设计文件单独写，使用真实值。每次提供未创建的新输出目录。

```sh
node references/fusion/blue-gold/tools/compose.mjs /工作目录/design.json /工作目录/first
```

文件形式为 `{title, audience, sources:["简短来源名"], foot, pages:[{id, tag, sources:[1], question, decision, blocks:[]}]}`。id 全稿唯一，sources 用从 1 起的序号，question 写听众问题，decision 写构图理由。tag、foot 可省略，页级 foot 覆盖全稿值，folio 省略自动编号，传空串可不显示。每页包含 heading 或一条 id 为 title 的真实主张文本。不得套用历史页内容。

块的 box 为 1920×1080 画布上的 [左,上,宽,高]，相对图片路径从 design.json 所在处解析。下表为各块的额外字段。

| type | 字段 |
|---|---|
| heading | text、可选 tail 和 size。仅在需要常规通栏标题时使用。自定标题位置用 text 代替它 |
| text | box, text, size, color, weight, align, font，可选 id、runs。多行给足高度 |
| image | box, src, alt, fit 取 contain 或 cover，focal 如 45% 30%，radius 可选。先看带标记的原图。使用已转正、去除隐私的本地显示副本 |
| rect、ellipse | box, fill, radius。细线可用窄矩形 |
| vector | box, viewBox 四个数, path, style。按本次主题画，保持可编辑图形 |
| metrics | 每页一组 items。每项 [名称,数值,单位,x,y,宽,数字字号,名称字号,颜色,对齐,名称位置]。最后六项可省，位置 top 或 bottom，单位没有用空串，数值只填普通数字。各项可以分布在不同位置 |
| table | 每页一张，box, columns, rows 二维数组, widths 各列相对权重。options 可设 size 字号、hs 表头字号、hh 表头高度、pad 左右内边距、focus 重点列、hot 与 warm 行号数组、band 是否深表头、sign 正负列，均从 0 计。表头唯一，列数一致，空值须说明。原生行内占比条只给确实表示份额的百分数字段。列名须指明占比，至少 3 行用百分号，整列写明百分数并留出条宽。合计和 100% 行只列数字。改成或撤销合计行需重建。完成率、同比和收益率不要标成占比 |
| bar | box, title, categories, series 为 [[系列名,[数值…]],…]，unit, variant 取 grouped、horizontal 或 stacked。图框至少 680×440，至多 10 类和 3 组，非负数。堆叠限可加总项 |
| line | 同上，2 至 12 个类别，两组实绩和固定目标。variant 取 line、area、bars 或 combo，emphasis 可取 off、max、min、shortfall。无固定目标不造线，改用柱图或表 |

输出为 editor.html、grid.png、authored.json、bindings.json、ws/deck-project.json。tables.html 用于建立原生表格，勿交付。检查 build.log、绑定清单和实际放映。表格固定行列，组件之间、正文、计算结果、外部标注不自动联动。不可用静态文字冒充数据组件。用导出的副本双击数据对象改值再重开，检查值和相关图元；长内容、零值或格式冲突先复查，不覆盖原稿。组合稿每页一种作者布局，不承诺语义换版。
