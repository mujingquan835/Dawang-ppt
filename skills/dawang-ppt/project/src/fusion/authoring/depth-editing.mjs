// Only derive a subtotal for a ranked breakdown that reconciles exactly.
// No rounding tolerance, implicit units, mixed measures or inferred periods.
function breakdown({table, keyLine}) {
  const claim = /^前([二三四五2-5])(?:大区|区域|地区)占(?:全年)?(营收|收入|销售额)的?(\d{1,2})%$/.exec(
    String(keyLine?.text ?? keyLine).replace(/\s/g, ''));
  if (!claim || !Array.isArray(table?.columns) || table.columns.length !== 3) return;
  const [, rank, metric, percent] = claim;
  const n = Number(rank) || '〇一二三四五'.indexOf(rank);
  const [group, amount, ratio] = table.columns;
  const unit = new RegExp('^' + metric + '（(元|万元|亿元)）$').exec(amount)?.[1];
  const rows = table.rows;
  if (!unit || !/^(大区|区域|地区)$/.test(group) || ratio !== metric + '占比'
      || !Array.isArray(rows) || rows.length <= n) return;
  const names = new Set(), values = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3) return;
    const [name, value, share] = row;
    if (!/^[\p{Script=Han}]{1,8}$/u.test(name) || /合计|总计|小计|汇总|其他|全部/.test(name)
        || names.has(name) || !/^[1-9]\d*(?:,\d{3})*$/.test(value)
        || (String(value).includes(',') && !/^\d{1,3},/.test(value)) || !/^[1-9]\d?%$/.test(share)) return;
    const v = Number(String(value).replaceAll(',', ''));
    if (v > values.at(-1)) return;
    names.add(name);
    values.push(v);
  }
  const sum = a => a.reduce((x,y)=>x+y,0);
  const total = sum(values), top = sum(values.slice(0,n));
  if (!Number.isSafeInteger(total * 100) || values[n-1] === values[n]
      || values.some((v,i)=>v*100 !== total*parseInt(rows[i][2],10))
      || top * 100 !== total * Number(percent)) return;
  return [...names].slice(0,n).join('、') + '合计 ' + top.toLocaleString('en-US') + ' ' + unit
    + '，全部区域合计 ' + total.toLocaleString('en-US') + ' ' + unit + '。';
}

export function editForPresentation(page, depth) {
  if (page.itemForm || page.manualOverrides || !page.readerTask || page.order || page.statements || page.layout || page.photos || page.data
      || page.lineChart || page.compare || page.role !== 'analysis') return;
  if (page.table && !page.items) {
    const text = breakdown(page);
    if (!text || page.table.title?.includes?.(text)) return;
    page.statements = [{label:'区域合计', text, place:'top'}];
    return {source:'table.rows', reason:'核对各行占比、排名和分母后列明合计', evidence:[text]};
  }
  const items = page.items;
  if (page.table || page.itemStyle || page.itemsHeading || !Array.isArray(items)
      || items.length < 3 || items.length > 4 || !items.every(i=>i?.title && i.detail && (i.title+i.detail).length<=60)) return;
  const quarters = items.map(i=>'〇一二三四'.indexOf(/^([一二三四])季度/.exec(i.title)?.[1]));
  if (quarters.every((q,i)=>q>0 && (!i || q===quarters[i-1]+1))) {
    page.itemStyle = 'cards';
    return {source:'items', reason:'按连续季度横向展示计划，并保留建议和待确认条件', evidence:items.flatMap(i=>[i.title,i.detail])};
  }
  const action = page.talk?.action;
  if (typeof action !== 'string' || action.length>85 || /内部|勿展示|不公开|仅供|备注|保密/.test(action) || !/^请[^。！？]+。[^。！？]*(?:暂缓|暂不|不得|不予)[^。！？]*。$/.test(action)) return;
  const parts = action.match(/[^。]+。/g);
  const visible = [page.keyLine?.text ?? page.keyLine,...items.flatMap(i=>[i.title,i.detail])].join('').replace(/\s/g,'');
  if (parts.some(s=>visible.includes(s.slice(0,-1).replace(/\s/g,'')))) return;
  const split = depth === 'fine';
  page.statements = split
    ? [{label:'行动建议',text:parts[0],place:'top'}, {label:'建议限制',text:parts[1],tone:'judgment'}]
    : [{label:'行动建议',text:action,tone:'judgment'}];
  return {source:'talk.action', reason:split?'先讲行动，再列分工，最后单列限制条件':'补齐行动和限制条件', evidence:parts, split};
}
