import { boundBar, barPaletteStyles } from './bar-data.mjs';
import { collectReview, copyLocked } from './chart-review.mjs';
import { effectiveRule, layoutFor, checkFrame } from './chart-view.mjs';
import { createTheme, multiLineChart, textWidth } from '../authoring/layout-kit.mjs';
import { boundLineChart } from './chart-selection.mjs';

export function chartDraft(data) {
  return {
    names: data.series.map(s => s.name), unit: data.unit, decimals: data.decimals ?? '',
    rows: data.categories.map((c, i) => [c, ...data.series.map(s => String(s.values[i]))]),
  };
}

export function pasteCells(draft, row, col, text) {
  const cells = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(r => r.split('\t'));
  if (cells.some(r => r.length !== cells[0].length)) throw Error('粘贴的各行列数不一致');
  if (col + cells[0].length > draft.names.length + 1 || row + cells.length > 12)
    throw Error('粘贴超出表格，最多 12 行，请检查起始位置及系列数');
  const rows = draft.rows.map(r => r.slice());
  cells.forEach((values, i) => {
    const dest = rows[row + i] ??= Array(draft.names.length + 1).fill('');
    values.forEach((v, j) => { dest[col + j] = v; });
  });
  return { ...draft, rows };
}

function parseValue(raw, unit, where) {
  const text = raw.trim().replace(/％$/, '%');
  if (!text) throw Error(where + '为空，请填入数值');
  const match = /^([¥￥]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%|亿元|万元|元)?$/.exec(text);
  if (!match) throw Error(where + '需为非负数字，检查千分位、单位和小数点');
  const [, currency, digits, fraction = '', suffix] = match;
  if ((currency && unit !== '元') || (suffix && unit !== suffix))
    throw Error(where + '单位不一致，请核实金额或百分比后统一单位');
  const number = digits.replaceAll(',', '') + fraction;
  const value = Number(number);
  if (!Number.isSafeInteger(Math.trunc(value)) || number.replace(/^0+/, '').replace('.', '').length > 15)
    throw Error(where + '精度超限，请调整单位或小数位');
  return value;
}

export function parseDraft(old, draft) {
  const { rows, unit, decimals } = draft;
  const names = draft.names.map(n => n.trim());
  if (names.length !== 2) throw Error('此图仅支持两列系列，第一列为实绩，第二列为固定目标');
  if (names.some(n => !n) || names[0] === names[1]) throw Error('请填写两个不同的系列名称');
  if (rows.length < 2 || rows.length > 12) throw Error('请保留 2–12 行数据');
  const categories = rows.map(r => r[0].trim());
  if (categories.some(c => !c) || new Set(categories).size !== rows.length) throw Error('类别不能为空或重复');
  if (rows.some(r => r.length !== 3)) throw Error('每行必须包含类别、实绩和目标');
  if (names.some(n => textWidth(n,14) > 146)) throw Error('系列名过长，请缩短后预览');
  const series = names.map((name, i) => ({
    ...old.series[i], name,
    values: rows.map((r, j) => parseValue(r[i + 1], unit, '第 ' + (j + 1) + ' 行「' + name + '」')),
  }));
  if (new Set(series[1].values).size !== 1) throw Error('目标线必须固定，请统一所有行的目标值');
  const data = { ...old, unit, categories, series };
  if (decimals === '') delete data.decimals;
  else {
    if (![0,1,2,3,4].includes(decimals)) throw Error('小数位应为 0–4');
    data.decimals = decimals;
  }
  return data;
}

export function summarize(data) {
  const target = data.series[1].values[0], values = data.series[0].values;
  const worst = Math.min(...values);
  const count = values.filter(v => v < target).length;
  const names = data.categories.filter((_, i) => values[i] === worst);
  return count ? count + ' 个类别未达标 · 最大缺口 ' + names.join('、') + ' ' +
    Number((target - worst).toPrecision(15)) + (data.unit === '%' ? ' 个百分点' : data.unit) : '全部达标';
}

function drawChart(slide, layout, theme, source, settings, position, [x,y,width,height]) {
  const variant = layout === 'lc-bars' ? 'bars' : ['lc-area','lc-exec'].includes(layout) ? 'area' : slide.semanticPage.lineChartStyle || 'line';
  const style = { ...settings?.style, padding: position.padding };
  if (style.padding != null && (!Number.isFinite(style.padding) || style.padding < 8 || style.padding > 96))
    throw Error('留白范围为 8–96 像素');
  if (style.type && !['line','area','bars','combo'].includes(style.type)) throw Error('暂不支持此图形');
  return multiLineChart({ ...source, theme, id:'lc', variant: style.type || variant, x,y,width,height,
    emphasis: effectiveRule(source,settings), view:style }).elements;
}

// Map only renderer-owned colors. A palette switch must never reset geometry or copy.
export function chartPaletteStyles(project, slide, elements, layout, before, after) {
  const chart = boundLineChart(project, slide, elements);
  const bar = boundBar(project,slide,elements);
  if (!bar && chart?.frame.id !== 'lc-panel') return null;
  const styles = new Map();
  for (const component of [chart,bar].filter(Boolean)) {
    const render = appearance => component===bar ? barPaletteStyles(bar,appearance) : new Map(drawChart(slide, layout, createTheme(appearance), chart.data,
      slide.chartView, layoutFor(slide, slide.chartView, layout), chart.frame.bounds).map(e => [e.id,e.style]));
    const old = render(before), next = render(after);
    for (const e of component.items) {
      const style = { ...e.style };
      for (const key of ['color','fill','stroke','background']) {
        if (Object.hasOwn(e.manualStyle || {},key)) continue;
        if (style[key] != null && style[key] === old.get(e.id)?.[key] && next.get(e.id)?.[key] != null)
          style[key] = next.get(e.id)[key];
      }
      styles.set(e,style);
    }
  }
  return styles;
}

// Render against the original and edited data at the same frame. Never read values from labels.
export function planChart(project, slide, draft, view = slide.chartView || {}) {
  const old = slide.semanticPage.lineChart;
  const data = draft ? parseDraft(old, draft) : old;
  const conflicts = new Set();
  const theme = createTheme(project.designChoice.appearance);
  const changedOrder = JSON.stringify(old.categories) !== JSON.stringify(data.categories);
  function render(elements, layout) {
    const chart = boundLineChart(project, slide, elements);
    if (!chart || chart.frame.id !== 'lc-panel') throw Error(layout + ' 图表绑定不完整，未修改任何版式');
    const previous = layoutFor(slide, slide.chartView, layout);
    const next = layoutFor(slide, view, layout);
    const bounds = next.bounds || previous.auto || chart.frame.bounds;
    if (next.bounds || previous.auto) checkFrame(bounds, elements, chart.ids);
    const draw = (source, settings, position, frame) =>
      drawChart(slide, layout, theme, source, settings, position, frame);
    const base = new Map(draw(old, slide.chartView, previous, chart.frame.bounds).map(e => [e.id,e]));
    const output = draw(data, view, next, bounds);
    if (output.some(e => e.type === 'text' && e.id !== 'lc-title' && textWidth(e.text, e.style.fontSize) > e.bounds[2]))
      throw Error('标签过长，请缩短类别、调整单位或减少显示小数位');
    const byId = new Map(output.map(e => [e.id,e]));
    if (elements.some(e => !chart.ids.has(e.id) && byId.has(e.id))) throw Error('新增图元与现有元素编号冲突');
    for (const current of chart.items) {
      const prev = base.get(current.id), next = byId.get(current.id);
      if (JSON.stringify(current) === JSON.stringify(prev)) continue;
      if (current.id === 'lc-title' && old.unit === data.unit) {
        const adjusted = next.bounds.map((v,i) => v + current.bounds[i] - prev.bounds[i]);
        Object.assign(next, current, {bounds: adjusted});
        continue;
      }
      // Explicit style edits survive a redraw if their target still exists.
      if (next && prev && !changedOrder) {
        if (current.manualStyle) {
          next.manualStyle = current.manualStyle;
          Object.assign(next.style, current.manualStyle);
          Object.assign(prev.style, current.manualStyle);
          prev.manualStyle = current.manualStyle;
        }
        if (JSON.stringify(current) === JSON.stringify(prev)) continue;
      }
      conflicts.add(layout + ' / ' + current.id);
    }
    const start = elements.findIndex(e => e.id === chart.frame.id);
    return [...elements.slice(0,start).filter(e => !chart.ids.has(e.id)), ...output,
      ...elements.slice(start).filter(e => !chart.ids.has(e.id))];
  }
  if (!slide.layoutVariants?.length) throw Error('缺少版式绑定，请保留原稿');
  const elements = render(slide.elements, slide.activeLayoutId);
  const layoutVariants = slide.layoutVariants.map(v => ({ ...v, elements: render(v.elements, v.id) }));
  return { data, elements, layoutVariants, conflicts: [...conflicts] };
}

export function updateChartView(project, slide, command) {
  const view = structuredClone(command.view);
  const { elements, layoutVariants, conflicts } = planChart(project,slide,null,view);
  if (conflicts.length && !command.confirmDiscardOverrides) throw Error('重绘影响人工修改：' + conflicts.join('、'));
  slide.chartView = view;
  slide.elements = elements;
  slide.layoutVariants = layoutVariants;
}

export function updateChart(project, slide, command) {
  const {data, elements, layoutVariants, conflicts} = planChart(project, slide, command.draft);
  if (conflicts.length && !command.confirmDiscardOverrides) throw Error('请先确认重绘影响的人工修改：' + conflicts.join('、'));
  const region = project.contentPlan.slides.find(s => s.slideId === slide.slideId).regions.find(r => r.zoneId === 'lineChart');
  const previous = structuredClone(region);
  region.bindings = data.categories.map((_, i) => ({ ref: slide.slideId + ':line-' + (i+1), elementIds: ['lc-cat-' + (i+1)] }));
  region.representation = region.module.variant = data.categories.length + '-' + (slide.semanticPage.lineChartStyle || 'line');
  if (copyLocked(project,slide)) throw Error('原稿已锁定，不能更改图表数据');
  slide.chartReview = collectReview(slide,data);
  slide.semanticPage.lineChart = data;
  slide.chartReviewPending = !slide.chartReview.length || slide.chartReview.some(r => r.state === 'pending');
  slide.elements = elements;
  slide.layoutVariants = layoutVariants;
  return { previous, current: structuredClone(region) };
}
