import { copyLocked } from './chart-review.mjs';
import { metricField, comparisons, comparisonPattern, comparisonText, paintComparison } from '../authoring/metric-fields.mjs';
import { metricProgress } from '../authoring/metric-progress.mjs';
import { textWidth } from '../authoring/layout-kit.mjs';

const columns=['名称','数值','单位','同比','环比'];
const figure=d=>String(d.value)+(d.unit?' '+d.unit:'');
export function metricDraft(data) {
  return {columns,rows:data.map(d=>[d.label,String(d.value),d.unit||'',...(comparisons(d)||['',''])])};
}

export function boundMetrics(p,s,elements) {
  const data=s.semanticPage?.data;
  if (!Array.isArray(data) || !data.length || !elements?.some(e=>e.metricSlot)) return null;
  const regions=p.contentPlan?.slides?.find(a=>a.slideId===s.slideId)?.regions?.filter(r=>r.zoneId==='metrics');
  const region=regions?.[0];
  if (regions?.length!==1 || !['metrics-panel','m-tile-1'].includes(region.frameElementId) || region.bindings?.length!==data.length) return null;
  const classic=s.layoutVariants?.find(v=>v.id==='classic')?.elements || s.elements;
  const rows=data.map(()=>({label:[],value:[]}));
  for (const e of elements) {
    const key=metricField(e.id,elements,s.semanticPage);
    if (!key) continue;
    if (e.type!=='text' || !rows[key.index] || (key.field==='label' && e.metricSlot?.index!==key.index)) return null;
    rows[key.index][key.field].push(e);
  }
  for (const [i,row] of rows.entries()) {
    const binding=region.bindings.find(b=>b.ref===s.slideId+':data-'+(i+1));
    if (!row.label.length || row.label.length!==row.value.length || !binding?.elementIds?.some(id=>{
      const key=metricField(id,classic,s.semanticPage);
      return key?.field==='value' && key.index===i && classic.some(e=>e.id===id);
    })) return null;
  }
  const items=elements.filter(e=>/^(metrics-panel$|m-|v-modern-kpi-|v-bento-(?:rkpi-|hero$|hchip-|hval|hlbl|htgt)|v-split-sk|v-(?:split|exec)-pg-)/.test(e.id));
  const ids=new Set(items.map(e=>e.id));
  if (!items.length || ids.size!==items.length) return null;
  const edge=(axis,max)=>Math[max?'max':'min'](...items.map(e=>e.bounds[axis]+(max?e.bounds[axis+2]:0)));
  const x=edge(0,false),y=edge(1,false);
  const frame={id:items[0].id,bounds:[x,y,edge(0,true)-x,edge(1,true)-y],chartMemberIds:[...ids]};
  return {kind:'metric',data,items,ids,rows,frame,region};
}

function updateProgress(elements,el,d,next) {
  const prefix=el.id.match(/^(v-(?:split|exec)-pg-)val-/)?.[1];
  const i=el.id.split('-').at(-1);
  const find=part=>elements.find(e=>e.id===(prefix||'m-prog-')+part+'-'+i);
  const track=find(prefix?'trk':'bg'),fill=find(prefix?'fil':'fg'),pin=find('pin');
  if (!prefix && (!/^m-value-/.test(el.id) || !track)) return;
  const before=metricProgress(d,track?.bounds[2]),after=metricProgress(next,track?.bounds[2]);
  if (!before && !after && !track) return;
  const badge=elements.find(e=>e.id===prefix+'bdg-'+i+'-tx');
  if (!before || !after || !track || !fill || !pin || (prefix && (badge?.text!==before.text || badge.runs)) ||
      fill.bounds[2]!==Math.max(1,before.width) || pin.bounds[0]!==track.bounds[0]+before.pin)
    throw Error('目标进度或位置冲突，请核对原稿');
  if (prefix) {
    if (textWidth(after.text,badge.style.fontSize)>badge.bounds[2]) throw Error('目标比例过长');
    badge.text=after.text;
  }
  fill.bounds[2]=Math.max(1,after.width);
  pin.bounds[0]=track.bounds[0]+after.pin;
  if (!after.width) {
    if (fill.manualStyle?.fill && fill.style.fill!=='none') throw Error('零进度与人工填色冲突');
    if (before.width) fill.metricFill=fill.style.fill;
    fill.style.fill='none';
  } else if (!before.width) fill.style.fill=fill.metricFill || el.style.color;
}

function redraw(elements,view,next) {
  for (const [i,row] of view.rows.entries()) {
    const d=view.data[i],n=next[i];
    for (const label of row.label) {
      const mark=elements.find(e=>e.metricFor===label.id);
      const pair=comparisons(d);
      if (mark && (mark.runs?.map(r=>r.text).join('')!==mark.text || mark.contentRef)) throw Error('比较已手工修改，请先核对');
      if (label.text!==d.label || label.runs || label.contentRef ||
          (mark?.text||'')!==(pair?comparisonText(...pair):String(d.delta).trim()))
        throw Error('指标名称或比较已手工修改，请先核对');
      label.text=n.label;
      if (d.delta!==n.delta || d.label!==n.label) {
        if (mark && mark.manualStyle && !n.delta) throw Error('清除比较会丢失人工样式');
        paintComparison(elements,label,n,true);
        if (textWidth(n.label,label.style.fontSize)>label.bounds[2]+1) throw Error('指标名称过长');
      }
    }
    for (const e of row.value) {
      if (e.text!==figure(d) || e.contentRef || (e.runs && (e.runs[0]?.text!==String(d.value) ||
          e.runs.length!==(d.unit?2:1) || e.runs.map(r=>r.text).join('')!==e.text)))
        throw Error('指标数值或单位与原稿不符，已保留原稿');
      if (figure(d)===figure(n)) continue;
      e.text=figure(n);
      if (e.runs) {
        e.runs[0].text=String(n.value);
        if (n.unit) e.runs[1]={text:' '+n.unit,style:e.runs[1]?.style || {fontSize:Math.max(16,Math.round(e.style.fontSize*0.4)),color:e.style.color}};
        else e.runs.length=1;
      }
      const width=(e.runs||[e]).reduce((a,r)=>a+textWidth(r.text,r.style?.fontSize??e.style.fontSize),0);
      if (width>e.bounds[2]+1) throw Error(n.label+' 数值或单位过长');
      updateProgress(elements,e,d,n);
    }
  }
}

export function updateMetrics(p,s,cmd) {
  const view=boundMetrics(p,s,s.elements);
  if (!view || copyLocked(p,s)) throw Error('指标卡未绑定或原稿已锁定');
  if (cmd.type==='metric-review') {
    if (!s.metricReviewPending) throw Error('没有待复核的指标卡');
    s.metricReviewPending=false;
    return;
  }
  if (!Array.isArray(cmd.rows) || cmd.rows.length!==view.data.length) throw Error('请保持指标数量');
  const changes=[],refs=[];
  const draft=metricDraft(view.data);
  const next=view.data.map((d,i)=>{
    const row=cmd.rows[i];
    if (!Array.isArray(row) || row.length!==5 || !row.every(v=>typeof v==='string' && !/[\r\n\t]/.test(v))) throw Error('指标字段不完整');
    const values=row.map(v=>v.trim());
    const [label,value,unit,yoy,mom]=values;
    if (!label || !/^[+−-]?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value.replace('−','-')))) throw Error('请填写指标名和普通数值，单位单独填写');
    if (unit!==draft.rows[i][2] && unit && !/^[\p{L}%％‰㎡²³/·]+$/u.test(unit)) throw Error('请核对单位');
    if (d.target!=null && unit!==(d.unit||'')) throw Error('已有目标，请保持原单位');
    if ([yoy,mom].some(v=>v && !comparisonPattern.test(v))) throw Error('同比、环比请注明 % 或个百分点，如 -3%');
    if (!comparisons(d) && (yoy||mom)) throw Error('已有其他口径的变化，请先人工核对');
    const out={...d};
    values.forEach((v,j)=>{
      const old=draft.rows[i][j];
      if (v===old) return;
      changes.push(d.label+' · '+columns[j]+' '+(old||'空')+' → '+(v||'空'));
      refs.push(s.slideId+':data-'+(i+1));
      if (j<3) out[['label','value','unit'][j]]=v;
      else out.delta=comparisonText(yoy,mom);
    });
    if (out.delta==='' && d.delta) delete out.delta;
    return out;
  });
  if (!changes.length) throw Error('请先修改指标数据');
  if (new Set(next.map(d=>d.label)).size!==next.length) throw Error('指标名重复，请标明口径');
  for (const els of new Set([s.elements,...(s.layoutVariants||[]).map(v=>v.elements)])) {
    const bound=boundMetrics(p,s,els);
    if (!bound) throw Error('有版式缺少指标绑定，已保留原稿');
    redraw(els,bound,next);
  }
  s.semanticPage.data=next;
  s.semanticDirtyRefs=[...new Set([...(s.semanticDirtyRefs||[]),...refs])];
  s.metricReview=[...(s.metricReviewPending?s.metricReview:[]),...changes];
  s.metricReviewPending=true;
}
