// Use category names for saved choices so that sorting cannot retarget them.
export function chartFocus(categories, values, target, rule) {
  const main = new Set(), secondary = new Set();
  let start = -1, end = -1;
  const { mode } = rule;
  if (mode === 'range-end') {
    start = categories.indexOf(rule.from);
    end = categories.indexOf(rule.to);
    if (start < 0 || end <= start) throw Error('请按类别顺序选择区间起止点（from、to）');
    main.add(end);
  } else if (mode === 'manual') {
    const index = categories.indexOf(rule.category);
    if (index < 0) throw Error('手动指定的类别不存在，请先恢复自动重点');
    main.add(index);
  } else if (mode === 'growth') {
    // Longest strictly increasing run, at least two consecutive increases.
    // For ties prefer the most recent run.
    let first = 0;
    for (let i = 1; i < values.length; i++) {
      if (values[i] <= values[i - 1]) first = i;
      if (i - first >= 2 && i - first >= end - start) {
        start = first;
        end = i;
      }
    }
    if (end >= 0) main.add(end);
  } else if (['max','min','shortfall','excess'].includes(mode)) {
    const extreme = ['max','excess'].includes(mode) ? Math.max(...values) : Math.min(...values);
    values.forEach((value, i) => {
      if (mode === 'shortfall' && value >= target) return;
      if (mode === 'excess' && value <= target) return;
      if (value === extreme) main.add(i);
      else if (mode === 'shortfall') secondary.add(i);
    });
  } else if (mode !== 'off') throw Error('不支持的重点规则');
  return { main, secondary, start, end };
}
