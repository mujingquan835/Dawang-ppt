import { isDeepStrictEqual as equal } from 'node:util';
import { editForPresentation } from './depth-editing.mjs';
import { chartFocus } from './chart-focus.mjs';

const compact = s => String(s ?? '').replace(/\s/g,'');
const title = p => p.keyLine?.text ?? p.keyLine;
const locked = p => ['layout-only','locked-copy'].includes(p?.copyMode?.trim());
const repeated = s => typeof s === 'string' && /^([^。！？]{3,}[。！？])\1+$/su.exec(s)?.[1];
const fields = ['keyLine','table','items','lineChart','data','statements','focus'];

function classify(path, value, source) {
  if (path.startsWith('lineChart.emphasis') || path === 'focus') return 'visual';
  if (repeated(value) || (typeof source === 'string' && source && typeof value === 'string' && value.length > source.length && value === source.repeat(Math.floor(value.length/source.length)))) return 'duplicate';
  if (value == null || value === '' || (typeof value === 'string' && source?.includes?.(value))) return 'omission';
  const status = s => String(s).match(/计划|预计|实际|目标|已签约|已完成|拟定|建议/g);
  if (!equal(status(value),status(source))) return 'status';
  if (path.startsWith('keyLine')) return 'headline';
  const numbers = s => String(s).match(/[+-]?\d[\d,.]*[%％]?/g);
  return equal(numbers(value),numbers(source)) ? 'copy' : 'number';
}

// Only walk existing properties. No writes through arbitrary paths, no reordering.
function compare(current, base, key, path, report, restore) {
  const a = current[key], b = base[key];
  if (equal(a,b) || /\.(tone|color|style|fontSize|fontFamily|source|from)$/.test(path)) return;
  const paired = a && b && typeof a === 'object' && typeof b === 'object'
    && Array.isArray(a) === Array.isArray(b) && equal(Object.keys(a).sort(),Object.keys(b).sort());
  if (paired) {
    for (const k of Object.keys(b)) compare(a,b,k,path+'.'+k,report,restore);
    return;
  }
  // Never rewrite arbitrary nested strings (IDs, links, notes, styling or provenance).
  const supported = /^(keyLine(\.text)?|focus|table\.(title|columns\.\d+|rows\.\d+\.\d+)|items\.\d+\.(title|detail)|statements\.\d+\.text|data\.\d+\.(label|value|unit)|lineChart\.(title|unit|emphasis\.(mode|category|from|to)|series\.\d+\.values\.\d+))$/.test(path);
  const safe = supported && restore && Object.hasOwn(current,key) && Object.hasOwn(base,key)
    && [a,b].every(x => ['string','number'].includes(typeof x));
  report({kind:classify(path,a,b), path, before:a, expected:b, action:safe?'restore':'block'});
  if (safe) current[key]=b;
}

function chartClaim(page, report) {
  const c=page.lineChart;
  if (!c?.series?.[1]?.dashed || !Array.isArray(c.categories)) return;
  const target=c.series[1].values?.[0], values=c.series[0].values;
  if (!Number.isFinite(target) || !c.series[1].values.every(v=>v===target) || !Array.isArray(values)) return;
  const main=rule=>[...chartFocus(c.categories,values,target,rule).main].map(i=>i+1);
  const hot=main(c.emphasis || {mode:'off'});
  const match=compact(title(page)).match(/(?<!\d)(1[012]|[1-9])月缺口最大/);
  if (match) {
    const expected=main({mode:'shortfall'});
    if (!expected.some(i=>compact(c.categories[i-1])===match[1]+'月'))
      report({kind:'logic',action:'block',expected});
    const gap=compact(title(page)).match(/低于目标(\d+(?:\.\d+)?)个百分点/);
    if (gap && c.unit==='%' && expected.length) {
      const actual=target-values[expected[0]-1];
      if (Math.abs(actual-Number(gap[1]))>1e-7) report({kind:'number',action:'block',actual,claimed:Number(gap[1])});
    }
    if (!equal(hot,expected)) report({kind:'visual',action:'block',hot,expected});
  }
  return c.emphasis ? hot : undefined;
}

export function reviewDraft(input, base, depth, restore=false, repair=false) {
  if (!['fast','standard','fine'].includes(depth)) throw Error('--depth fast|standard|fine');
  if (restore && !base) throw Error('--restore-base 需要独立原稿 --base');
  if (repair && (base || locked(input) || input.pages.some(locked)))
    throw Error('--repair-draft 仅用于未锁定、无原稿的新草稿');
  const outline=structuredClone(input), findings=[], zoom=[], checks=[];
  const ids=outline.pages.map(p=>p.id);
  if (base && (!equal(ids,base.pages.map(p=>p.id)) || ids.some(id=>!id) || new Set(ids).size!==ids.length))
    return {outline,depth,blocked:true,findings:[{kind:'page-order',action:'block'}]};
  const seen=new Set(), decisions=[];
  const editable=!base && !locked(input) && !input.pages.some(locked) && !input.layouts;
  for (const [i,p] of outline.pages.entries()) {
    const original=base?.pages[i], id=p.id || 'p'+(i+1);
    const report=f=>findings.push({page:id,...f});
    if (original) {
      const permitted=restore && ![input,base,p,original].some(locked);
      for (const field of fields) compare(p,original,field,field,report,permitted);
    }
    // Re-evaluate against the same data. A wrong claim, manual focus or tie
    // needs a human decision, even if changing the highlight looks tempting.
    const conflicts=[];
    let hot=chartClaim(p,f=>conflicts.push(f));
    const rule=p.lineChart?.emphasis;
    if (repair && conflicts.length===1 && conflicts[0].kind==='visual'
      && conflicts[0].expected.length===1 && ['max','min','excess'].includes(rule?.mode)) {
      report({...conflicts[0],path:'lineChart.emphasis.mode',before:rule.mode,action:'repair',after:'shortfall'});
      rule.mode='shortfall';
      hot=chartClaim(p,report);
    } else conflicts.forEach(report);
    if (repair) {
      for (const [index,item] of (p.items || []).entries()) {
        const once=repeated(item.detail);
        if (!once) continue;
        report({kind:'duplicate',path:'items.'+index+'.detail',before:item.detail,expected:once,action:'repair'});
        item.detail=once;
      }
    }
    const restored=findings.filter(f=>f.page===id && ['restore','repair'].includes(f.action) && f.kind!=='visual');
    const restoredText=restored.map(f=>f.expected);
    const evidence=[];
    if (depth!=='fast') {
      const line=compact(title(p));
      if (line && seen.has(line)) report({kind:'repeated-title',action:'review'});
      if (line) seen.add(line);
      for (const item of p.items || []) {
        if (repeated(item.detail)) report({kind:'duplicate',action:'review',text:item.detail});
      }
      for (const m of outline.reportPlan?.materials || []) {
        if (m.page===id && m.use==='必讲') evidence.push(...[m.evidence].flat().filter(Boolean));
      }
      const decision = editable && evidence.length && editForPresentation(p,depth);
      if (decision) {
        decisions.push({page:id,...decision});
        evidence.push(...decision.evidence);
      }
      if (decision || depth==='fine' || p.lineChart || p.table || p.data || p.reviewKey || findings.some(f=>f.page===id && f.action==='review'))
        zoom.push(i+1);
    }
    checks.push({id,headline:title(p),hot,evidence,restoredText});
  }
  if (depth==='standard' && !zoom.length) zoom.push(1);
  return {outline,depth,zoom,checks,findings,decisions,compared:!!base,blocked:findings.some(f=>f.action==='block')};
}

// Keep numeric boundaries even when rendered lines contain spaces.
function contains(text, part) {
  const needle=compact(part);
  if (!needle) return false;
  for (let i=text.indexOf(needle); i>=0; i=text.indexOf(needle,i+1)) {
    if (/^\d/.test(needle) && /[\d.,+-]/.test(text[i-1] || '')) continue;
    if (/\d$/.test(needle) && /[\d.,]/.test(text[i+needle.length] || '')) continue;
    return true;
  }
  return false;
}

export function checkRender(review,{views,overflows}) {
  const issues=overflows.map(o=>({kind:'overflow',...o}));
  if (views.length!==review.checks.length) issues.push({kind:'count'});
  review.checks.forEach(({id,headline,hot,evidence,restoredText},i)=>{
    const view=views[i], text=compact(view?.text);
    if (!text || view.id!==id) issues.push({page:id,kind:'missing-slide'});
    if (headline && !compact(view?.heading ?? text).includes(compact(headline))) issues.push({page:id,kind:'headline',headline});
    if (hot?.length && !equal(view?.hot,hot)) issues.push({page:id,kind:'visual',expected:hot,actual:view?.hot});
    for (const part of restoredText) if (!(view?.texts || [text]).some(t=>contains(compact(t),part)))
      issues.push({page:id,kind:'restoration',part});
    for (const part of evidence) if (!contains(text,part)) issues.push({page:id,kind:'evidence',part});
  });
  return issues;
}
