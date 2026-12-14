import { copyLocked } from './chart-review.mjs';
import { estWidth } from '../authoring/ui-kit.mjs';

export function boundTable(project, slide, elements) {
  const data = slide.semanticPage?.table;
  if (!Array.isArray(data?.columns) || !data.columns.length || !Array.isArray(data.rows) || !data.rows.length ||
      data.merges?.length || slide.semanticPage.tables?.length || data.rows.some(row => !Array.isArray(row) ||
        row.length !== data.columns.length || row.some(v => !['string','number'].includes(typeof v)))) return null;
  const plan = project.contentPlan?.slides?.find(p => p.slideId === slide.slideId);
  const regions = plan?.regions?.filter(r => r.zoneId === 'table' && r.module?.name === 'capacityTable');
  if (regions?.length !== 1) return null;
  const frames = elements.filter(e => e.tableGrid);
  if (frames.length !== 1) return null;
  const frame = frames[0], {members,cells,bars=[]} = frame.tableGrid;
  if (!Array.isArray(members) || members[0] !== frame.id || !Array.isArray(cells) ||
      cells.length !== data.rows.length+1 || cells.some(row => !Array.isArray(row) || row.length !== data.columns.length)) return null;
  const ids = new Set(members), items = elements.filter(e => ids.has(e.id)), map = new Map(items.map(e => [e.id,e]));
  if (ids.size !== members.length || items.length !== ids.size || map.size !== ids.size ||
      new Set(cells.flat()).size !== cells.flat().length || cells.flat().some(id => map.get(id)?.type !== 'text') ||
      !Array.isArray(bars) || bars.some(id => id && map.get(id)?.type !== 'shape')) return null;
  return {kind:'table', frame, ids, items, data, map, region:regions[0]};
}

const numeric = /^[-+]?\d+(?:\.\d+)?$/;
const percent = /^[-+]?\d+(?:\.\d+)?%$/;
const total = row => /^(合计|总计|小计|总盘)/.test(String(row[0]).replace(/[*\s]/g,''));
export function tableDraft(data) {
  return {columns:[...data.columns], rows:data.rows.map(row=>row.map(String)), order:data.rows.map((_,i)=>i)};
}
export function sortTable(draft,c,dir) {
  const {rows,order} = draft;
  const values = rows.map(row=>row[c]);
  const numbers = values.every(v=>numeric.test(v)) || values.every(v=>percent.test(v));
  const indices = rows.map((_,i)=>i).sort((a,b)=>dir*(numbers ? parseFloat(values[a])-parseFloat(values[b])
    : values[a].localeCompare(values[b],'zh-CN',{numeric:true})));
  return {...draft, rows:indices.map(i=>rows[i]), order:indices.map(i=>order[i])};
}

// Work only on the command's cloned project. A conflict in any layout cancels the entire edit.
export function updateTable(p,s,cmd) {
  const bound = boundTable(p,s,s.elements);
  if (!bound || copyLocked(p,s)) throw Error('表格未绑定或原稿已锁定');
  if (cmd.type === 'table-review') {
    if (!s.tableReviewPending) throw Error('没有待复核的表格');
    s.tableReviewPending = false;
    return;
  }
  const {data,region} = bound, {columns,rows,order=data.rows.map((_,i)=>i)} = cmd;
  if (columns.length !== data.columns.length || rows.length !== data.rows.length ||
      columns.some(v=>typeof v !== 'string' || !v.trim()) || new Set(columns.map(v=>v.trim())).size !== columns.length ||
      order.length !== rows.length || new Set(order).size !== rows.length || order.some(i=>!Number.isInteger(i)||!data.rows[i]))
    throw Error('请保持行列数，列名不能为空或重复');
  const sorted = order.some((v,i)=>v!==i);
  const views = [...new Set([s.elements,...(s.layoutVariants||[]).map(v=>v.elements)])].map(els=>boundTable(p,s,els));
  if (views.some(v=>!v)) throw Error('有版式缺少完整表格绑定，已保留原稿');
  const share = views.find(v=>v.frame.tableGrid.share>0)?.frame.tableGrid.share;
  if (sorted && (data.highlight?.length || data.rows.some(total) || views.some(v=>v.items.some(e=>e.manualStyle))))
    throw Error('含重点、汇总或人工样式的表格暂不支持排序');
  const changes = [];
  const next = rows.map((row,r)=>{
    if (!Array.isArray(row) || row.length!==columns.length) throw Error('行列数不匹配');
    return row.map((raw,c)=>{
      const old = data.rows[order[r]][c], v = String(raw).trim();
      if (typeof raw!=='string' || !v || /[\r\n\t]/.test(v) ||
          (percent.test(old) && !percent.test(v)) || (numeric.test(old) && !numeric.test(v)) ||
          ((numeric.test(v)||percent.test(v)) && Math.abs(parseFloat(v))>Number.MAX_SAFE_INTEGER) ||
          (c===share && (!percent.test(v) || parseFloat(v)<0 || parseFloat(v)>100)))
        throw Error(`请检查第 ${r+1} 行第 ${c+1} 列的内容和单位`);
      if (v!==String(old)) changes.push(`${row[0]} · ${columns[c]}  ${old} → ${v}`);
      return typeof old==='number' ? Number(v) : v;
    });
  });
  columns.forEach((v,c)=>{
    if (v!==data.columns[c]) changes.push(`表头 ${data.columns[c]} → ${v}`);
    if (/占比|比例|份额|比重|占总/.test(v)!==/占比|比例|份额|比重|占总/.test(data.columns[c]))
      throw Error('改变占比列类型需重新排版');
  });
  if (sorted) changes.push('行顺序已调整，请核对排名和行引用');
  if (!changes.length) throw Error('请先修改表格');
  for (const {frame,map} of views) {
    const {cells,share:c,bars,room} = frame.tableGrid;
    const old = [data.columns,...data.rows], values = [columns,...next];
    cells.forEach((row,i)=>row.forEach((id,j)=>{
      const el = map.get(id), value = String(values[i][j]);
      if (String(el.text)!==String(old[i][j]) || el.runs || el.contentRef)
        throw Error('检测到人工改字或独立引用，请先核对并保留原稿');
      if (value!==String(el.text) && estWidth(value,el.style.fontSize)>el.bounds[2])
        throw Error(`第 ${j+1} 列文字过长，请缩短或重新排版`);
      el.text = value;
    }));
    if (!(c>0)) continue;
    const previousMax = Math.max(0,...data.rows.map((r,j)=>bars[j]?parseFloat(r[c]):0));
    const max = Math.max(0,...next.map((row,i)=>bars[i]?parseFloat(row[c]):0));
    next.forEach((row,i)=>{
      if (!!bars[i] !== (!total(row) && parseFloat(row[c])!==100))
        throw Error('汇总行或占比条数量变化，需重新排版');
      if (!bars[i]) return;
      const bar = map.get(bars[i]);
      const width = (v,m)=>Math.max(6,Math.round(room[i]*parseFloat(v)/(m||1)));
      if (bar.bounds[2]!==width(data.rows[i][c],previousMax)) throw Error('占比条已人工调整，未覆盖');
      bar.bounds[2] = width(row[c],max);
    });
  }
  if (sorted) {
    const groups = data.rows.map((_,i)=>region.bindings.filter(b=>b.elementIds?.some(id=>bound.frame.tableGrid.cells[i+1].includes(id))));
    if (groups.some(group=>group.length!==2)) throw Error('行引用不完整，无法排序');
    const refs = groups.map(group=>group.map(({ref,rowId})=>({ref,rowId})));
    groups.forEach((group,i)=>group.forEach((b,j)=>Object.assign(b,refs[order[i]][j])));
  }
  s.semanticDirtyRefs = [...new Set([...(s.semanticDirtyRefs||[]),...region.bindings.map(b=>b.ref)])];
  data.columns = [...columns];
  data.rows = next;
  s.tableReview = [...(s.tableReviewPending?s.tableReview:[]),...changes];
  s.tableReviewPending = true;
}
