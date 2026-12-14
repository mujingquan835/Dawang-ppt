// Membership comes from the renderer, never from a label, coordinate or ID prefix.
export function boundLineChart(project, slide, elements) {
  const data = slide.semanticPage?.lineChart;
  if (!Array.isArray(data?.categories) || !data.categories.length || !Array.isArray(data.series) ||
      !data.series.length || !data.series.every(s => Array.isArray(s?.values) && s.values.length === data.categories.length)) return null;
  const plans = project.contentPlan?.slides;
  const plan = Array.isArray(plans) && plans.find(s => s?.slideId === slide.slideId);
  if (!Array.isArray(plan?.regions)) return null;
  const regions = plan.regions.filter(r => r?.zoneId === 'lineChart' && r.module?.name === 'multiLineChart');
  if (regions?.length !== 1) return null;
  const region = regions[0];
  if (!Array.isArray(region.bindings) || region.bindings.length !== data.categories.length) return null;
  const labels = region.bindings.map(b => Array.isArray(b?.elementIds) && b.elementIds.length === 1 ? b.elementIds[0] : null);
  const frame = elements.find(e => e.id === region.frameElementId);
  const members = frame?.chartMemberIds;
  if (frame?.component !== 'multiLineChart' || !Array.isArray(members) || members[0] !== frame.id || members.length < 2) return null;
  const ids = new Set(members);
  const hidden = slide.chartView?.style?.axis === false ? frame.hiddenCategoryIds : null;
  if (hidden && (!Array.isArray(hidden) || hidden.length !== labels.length ||
      labels.some((id, i) => id !== hidden[i] || ids.has(id) || elements.some(e => e.id === id)))) return null;
  const items = elements.filter(e => ids.has(e.id));
  if (ids.size !== members.length || items.length !== ids.size || new Set(items.map(e => e.id)).size !== ids.size ||
      new Set(labels).size !== labels.length || labels.some(id => !id || id === frame.id || (!hidden && !ids.has(id)))) return null;
  return { frame, ids, items, data };
}
