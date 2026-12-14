import { boundLineChart } from './chart-selection.mjs';

export function effectiveRule(data, view = {}) {
  return view.manual != null ? { mode: 'manual', category: view.manual } : view.rule || data.emphasis;
}

export function layoutFor(slide, view = slide.chartView, id = slide.activeLayoutId) {
  return view?.layouts?.[id] || {};
}

export function checkFrame(bounds, elements, ids) {
  const [x,y,w,h] = bounds;
  if (!bounds.every(Number.isFinite) || w < 680 || h < 440 || x < 0 || y < 0 || x+w > 1920 || y+h > 1080)
    throw Error('布局空间不足，请保证图表至少 680 × 440 且位于画布内');
  const hit = elements.find(e => {
    if (ids.has(e.id)) return false;
    const [a,b,c,d] = e.bounds;
    return !(c >= 1916 && d >= 1076) && x < a+c && x+w > a && y < b+d && y+h > b;
  });
  if (hit) throw Error('图表与其他内容重叠，请调整位置或尺寸（' + hit.id + '）');
}

// A canvas drag is a local adjustment. Remember the automatic frame only once.
export function guardChartGeometry(project, slide, command) {
  const frame = boundLineChart(project, slide, slide.elements)?.frame;
  if (!frame) return;
  const updates = command.type === 'geometry' ? [command] : command.updates || [];
  const ids = new Set(frame.chartMemberIds);
  const layout = layoutFor(slide);
  if (layout.locked && updates.some(u => ids.has(u.elementId))) throw Error('图表位置已锁定，请先在布局中解锁');
  const move = updates.find(u => u.elementId === frame.id);
  if (!move) return;
  const moved = new Set(updates.map(u => u.elementId));
  if (frame.chartMemberIds.some(id => !moved.has(id))) throw Error('请从布局调整整张图表');
  // The renderer snaps coordinates to pixels. Keep group drags on that same
  // grid instead of turning subpixel rounding into dozens of manual edits.
  const dx = Math.round(move.bounds[0] - frame.bounds[0]);
  const dy = Math.round(move.bounds[1] - frame.bounds[1]);
  for (const u of updates) {
    if (!ids.has(u.elementId)) continue;
    const [x,y,w,h] = slide.elements.find(e => e.id === u.elementId).bounds;
    u.bounds = [x+dx,y+dy,w,h];
  }
  checkFrame(move.bounds, slide.elements, moved);
  slide.chartView ??= {};
  slide.chartView.layouts ??= {};
  slide.chartView.layouts[slide.activeLayoutId] = { ...layout, auto: layout.auto || frame.bounds, bounds: move.bounds };
}
