import { copyLocked } from './chart-review.mjs';
import { createTheme, groupedBarChart, textWidth } from '../authoring/layout-kit.mjs';

const numeric = v => ['string','number'].includes(typeof v) && /^\d+(?:\.\d+)?$/.test(String(v)) &&
  String(v).replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/,'') === String(Number(v)) &&
  Number(v) <= Number.MAX_SAFE_INTEGER && Number(v) === Number(Number(v).toPrecision(15));
const namesValid = names => names.every(n=>typeof n==='string' && n.trim() && !/[\r\n\t]/.test(n)) &&
  new Set(names.map(n=>n.trim())).size === names.length;

export function boundBar(project,slide,elements) {
  const data = slide.semanticPage?.barChart;
  const {categories,series} = data || {};
  if (!Array.isArray(categories) || !categories.length || categories.length>10 || !namesValid(categories) ||
      !Array.isArray(series) || !series.length || series.length>3 || !namesValid(series.map(s=>s?.name)) ||
      series.some(s=>!Array.isArray(s.values) || s.values.length!==categories.length || !s.values.every(numeric))) return null;
  const regions = project.contentPlan?.slides?.find(p=>p.slideId===slide.slideId)?.regions?.filter(r=>r.zoneId==='barChart');
  if (regions?.length!==1) return null;
  const [region]=regions;
  if (region.module?.name!=='groupedBarChart' || region.bindings?.length!==categories.length ||
      region.bindings.some((b,i)=>!b.ref || b.elementIds?.length!==1 || b.elementIds[0]!=='bc-cat-'+(i+1))) return null;
  const frame = elements.find(e=>e.id===region.frameElementId);
  if (frame?.component!=='groupedBarChart' || frame.id!=='bc-panel') return null;
  const {members,variant,rows,legends} = frame?.barGrid || {};
  if (!Array.isArray(members) || members[0]!==frame.id || !['grouped','stacked','horizontal'].includes(variant)) return null;
  const ids = new Set(members), items = elements.filter(e=>ids.has(e.id));
  if (ids.size!==members.length || items.length!==ids.size || new Set(items.map(e=>e.id)).size!==ids.size) return null;
  if (!Array.isArray(rows) || rows.length!==categories.length || !Array.isArray(legends) || legends.length!==series.length)
    return null;
  const marks=new Set([...rows.flat(),...legends.flat()]);
  if ([...marks].some(id=>!ids.has(id))) return null;
  return {kind:'bar',data,frame,ids,items,region,marks};
}

function draw(frame,data,appearance) {
  const [x,y,width,height] = frame.bounds;
  const {variant,compact} = frame.barGrid;
  const theme = {...createTheme(appearance),compact};
  return new Map(groupedBarChart({...data,id:'bc',variant,theme,x,y,width,height}).elements.map(e=>[e.id,e]));
}

export function barPaletteStyles(chart,appearance) {
  return new Map([...draw(chart.frame,chart.data,appearance)].map(([id,e])=>[id,e.style]));
}

// Rebuild only data-dependent marks. Keep frame, title, badge and manual styles in place.
function redraw({frame,data,items,marks},next,appearance) {
  const base=draw(frame,data,appearance), output=draw(frame,next,appearance);
  const expected=base.get(frame.id).barGrid;
  if (JSON.stringify(expected.rows)!==JSON.stringify(frame.barGrid.rows) ||
      JSON.stringify(expected.legends)!==JSON.stringify(frame.barGrid.legends) ||
      base.size!==items.length || items.some(e=>base.get(e.id)?.type!==e.type))
    throw Error('柱状图成员不完整，未修改任何版式');
  for (const e of items) {
    if (!marks.has(e.id)) continue;
    const old=base.get(e.id), mark=output.get(e.id);
    if (old.text!==e.text || e.runs || e.contentRef || old.bounds.some((v,i)=>Math.abs(v-e.bounds[i])>0.01))
      throw Error('检测到人工改字或位置调整，请先核对，原稿已保留');
    if (mark.type==='text') {
      if (textWidth(mark.text,e.style.fontSize)>mark.bounds[2]+1)
        throw Error('标签过长，请缩短分类、系列名或数值');
      e.text=mark.text;
    }
    e.bounds=mark.bounds;
    for (const key of ['fill','color']) {
      if (mark.style[key]!=null && !Object.hasOwn(e.manualStyle||{},key) && e.style[key]===old.style[key])
        e.style[key]=mark.style[key];
    }
    if (mark.style.fill==='none' && e.style.fill!=='none') throw Error('零值与人工填色冲突，请先核对');
  }
  const title=items.find(e=>e.id==='bc-title'), legend=output.get('bc-lgd-1');
  if (title.bounds[0]+textWidth(title.text,title.style.fontSize)>legend.bounds[0]-8)
    throw Error('系列名称与图标题重叠，请缩短');
}

export function updateBar(p,s,cmd) {
  const chart=boundBar(p,s,s.elements);
  if (!chart || copyLocked(p,s)) throw Error('柱状图未绑定或原稿已锁定');
  if (cmd.type==='bar-review') {
    if (!s.barReviewPending) throw Error('没有待复核的柱状图');
    s.barReviewPending=false;
    return;
  }
  const {data,region}=chart, {names,rows}=cmd;
  if (!Array.isArray(names) || !Array.isArray(rows) || names.length!==data.series.length ||
      rows.length!==data.categories.length || rows.some(row=>!Array.isArray(row)||row.length!==names.length+1) ||
      !namesValid(names) || !namesValid(rows.map(row=>row[0])))
    throw Error('保持分类与系列数量，名称不能为空或重复');
  const changes=[];
  const categories=rows.map(([name],i)=>{
    if (name.trim()!==data.categories[i]) changes.push('分类 '+data.categories[i]+' → '+name.trim());
    return name.trim();
  });
  const series=data.series.map((source,j)=>{
    const name=names[j].trim();
    if (name!==source.name) changes.push('系列 '+source.name+' → '+name);
    const values=rows.map((row,i)=>{
      const v=row[j+1].trim();
      if (!numeric(v)) throw Error(categories[i]+' · '+name+' 请填非负数，不带单位');
      if (Number(v)!==Number(source.values[i])) changes.push(categories[i]+' · '+name+'  '+source.values[i]+' → '+v);
      return Number(v);
    });
    return {...source,name,values};
  });
  if (!changes.length) throw Error('请先修改柱状图数据');
  const next={...data,categories,series};
  for (const elements of new Set([s.elements,...(s.layoutVariants||[]).map(v=>v.elements)])) {
    const view=boundBar(p,s,elements);
    if (!view) throw Error('有版式缺少柱状图绑定，已保留原稿');
    redraw(view,next,p.designChoice?.appearance);
  }
  s.semanticPage.barChart=next;
  s.semanticDirtyRefs=[...new Set([...(s.semanticDirtyRefs||[]),...region.bindings.map(b=>b.ref)])];
  s.barReview=[...(s.barReviewPending?s.barReview:[]),...changes];
  s.barReviewPending=true;
}
