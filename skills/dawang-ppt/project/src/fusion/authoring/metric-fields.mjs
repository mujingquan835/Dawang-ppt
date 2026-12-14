import { textWidth } from './layout-kit.mjs';

// Renderer IDs identify the same source metric even when a layout promotes or reorders it.
export function metricField(id, elements, page) {
  const data = Array.isArray(page?.data) ? page.data : [];
  const lead = Math.max(0, data.findIndex(d => d.highlight));
  const target = data.findIndex(d => d.target != null);
  const ordinary = /^m-(value|label)-(\d+)$/.exec(id);
  if (ordinary) {
    let index = Number(ordinary[2]) - 1;
    if (target >= 0 && index >= target && elements.some(e => e.id === 'm-cp-after-value')) index++;
    return { index, field: ordinary[1] };
  }
  if (id === 'm-cp-after-value' || id === 'm-cp-after-label') {
    return { index: target, field: id.endsWith('value') ? 'value' : 'label' };
  }
  if (['v-bento-hval', 'v-bento-hlbl', 'v-split-skv', 'v-split-skl'].includes(id)) {
    return { index: lead, field: /hval$|skv$/.test(id) ? 'value' : 'label' };
  }
  const card = /^(v-modern-kpi|v-bento-rkpi|v-(?:split|exec)-pg|(?:cv|sc|cl)-[a-z]+-pills)-(lbl|val)-(\d+)$/.exec(id);
  if (!card) return null;
  let index = Number(card[3]);
  if (card[1] === 'v-bento-rkpi' && elements.some(e => e.id === 'v-bento-hval') && index >= lead) index++;
  return { index, field: card[2] === 'lbl' ? 'label' : 'value' };
}


export const comparisonPattern = /^[+\-−]?\d+(?:\.\d+)?(?:%|％|个百分点|pp)$/i;
export function comparisons(d) {
  const raw=String(d.delta ?? '').trim();
  const match=/^(?:同比\s*(\S+))?(?:\s*环比\s*(\S+))?$/.exec(raw);
  if (!match || match.slice(1).some(v=>v && !comparisonPattern.test(v))) return null;
  return [match[1]||'',match[2]||''];
}

export function comparisonText(yoy,mom) {
  return [yoy && '同比 '+yoy,mom && '环比 '+mom].filter(Boolean).join('  ');
}

// Keep period and sign in the text. Blue and orange encode direction, never performance.
export function directionColor(n,dark) {
  return n>0 ? (dark?'#91DEFF':'#1257A1') : n<0 ? (dark?'#FFD09A':'#984000') : (dark?'#E2E8F0':'#475569');
}

export function paintComparison(elements,label,d,strict=false) {
  const slot=label.metricSlot, id=label.id+'-comparison';
  const old=elements.find(e=>e.id===id);
  const pair=comparisons(d), text=pair ? comparisonText(...pair) : String(d.delta ?? '');
  const [x,y,,h]=label.bounds;
  if (strict && (slot.labelBounds.some((v,i)=>v!==label.bounds[i]) ||
      old && slot.markBounds?.some((v,i)=>v!==old.bounds[i])))
    throw Error('指标名称或比较已手动定位，原稿已保留');
  if (!text) {
    if (old) elements.splice(elements.indexOf(old),1);
    label.bounds[2]=slot.width;
    slot.labelBounds=[...label.bounds];
    delete slot.markBounds;
    return;
  }
  const dark=slot.dark;
  const size=old?.manualStyle?.fontSize ?? 16;
  const runs=(pair ? pair.map((v,i)=>v && {text:(i?'环比 ':'同比 ')+v,value:v}).filter(Boolean) : [{text}]).map(({text,value},i)=>{
    const n=value ? parseFloat(value.replace('−','-')) : 0;
    const color=directionColor(n,dark);
    return {text:(i?'  ':'')+text,style:{fontSize:size,fontWeight:700,color:old?.manualStyle?.color ?? color}};
  });
  const width=Math.ceil(textWidth(text,size)*1.10)+8;
  const available=slot.width-width-10;
  if (strict && (available<textWidth(label.text,label.style.fontSize) || size*1.2>h))
    throw Error(d.label+' 的名称或比较过长，请缩短');
  label.bounds[2]=Math.max(1,available);
  const mark=old || {id,type:'text',metricFor:label.id};
  mark.bounds=[x+slot.width-width,y+Math.max(0,Math.floor((h-size*1.25)/2)),width,Math.ceil(size*1.25)];
  slot.labelBounds=[...label.bounds];
  slot.markBounds=[...mark.bounds];
  mark.text=text;
  mark.runs=runs;
  mark.style={fontSize:size,fontWeight:700,lineHeight:1.2,...old?.style,color:runs[0].style.color};
  if (!old) elements.push(mark);
}

export function attachMetricSlots(slide,page) {
  if (!Array.isArray(page.data) || !slide.elements.some(e=>e.id==='metrics-panel' || e.id==='m-tile-1')) return;
  for (const elements of new Set([slide.elements,...slide.layoutVariants.map(v=>v.elements)])) {
    for (const label of [...elements]) {
      const field=metricField(label.id,elements,page);
      if (field?.field!=='label' || !page.data[field.index]) continue;
      const d=page.data[field.index];
      const badge=label.id.replace(/^m-label-(\d+)$/,'m-delta-$1').replace(/-lbl-(\d+)$/,'-dl-$1-tx');
      const old=elements.find(e=>e.id===badge && e!==label);
      let width=label.bounds[2];
      if (old && (d.delta || d.target==null)) {
        const bg=badge.replace(/^m-delta-/,'m-delta-bg-').replace(/-tx$/,'-bg');
        if (Math.abs(old.bounds[1]-label.bounds[1])<12)
          width=Math.max(width,old.bounds[0]+old.bounds[2]-label.bounds[0]);
        for (const id of [badge,bg]) {
          const i=elements.findIndex(e=>e.id===id);
          if (i>=0) elements.splice(i,1);
        }
      }
      label.metricSlot={width,index:field.index,dark:/^#(?:[89A-F][0-9A-F]){3}$/i.test(label.style.color)};
      paintComparison(elements,label,d);
    }
  }
}
