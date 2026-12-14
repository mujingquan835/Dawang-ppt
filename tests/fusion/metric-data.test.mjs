import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { applyEditCommand, undoProject, redoProject } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { extractPortableProject } from '../../skills/dawang-ppt/project/src/fusion/portable/html.mjs';

function build(data) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'metric-'));
  try {
    const input=path.join(dir,'input.json'), output=path.join(dir,'out.html');
    fs.writeFileSync(input,JSON.stringify({title:'验证',pages:[{id:'p1',role:'content',eyebrow:'经营',title:'成交 42 套',data}]}));
    execFileSync(process.execPath,[path.resolve(import.meta.dirname,'../../skills/dawang-ppt/scripts/dawang.mjs'),'fast:build',input,output,'--workspace',dir]);
    return extractPortableProject(fs.readFileSync(output,'utf8'));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
const data=[{label:'成交',value:'42',unit:'套',delta:'同比 +8%'},{label:'成本',value:'42',unit:'万',highlight:true,delta:'环比 -3%'},{label:'转化率',value:'12.5',unit:'%'}];
const p=build(data);
const rows=[['签约','45','单','-3%','+1%'],['成本','42','万','','0%'],['转化率','12.5','%','','']];
const edit=(project=p,patch={})=>applyEditCommand(project,{slideId:'p1',type:'metric-data',rows,...patch});
const get=(v,id)=>v.elements.find(e=>e.id===id);
test('指标重排、同值、两种比较、撤销重做及复核',()=>{
  const r=edit();
  assert.ok(r.ok,JSON.stringify(r.conflicts));
  const s=r.project.slides[0];
  for(const v of [s,...s.layoutVariants]){
    const texts=v.elements.map(e=>e.text);
    for(const t of ['签约','45 单','42 万','同比 -3%  环比 +1%','环比 0%']) assert.ok(texts.includes(t),v.id+' '+t);
    assert.ok(!texts.includes('稳步推进') && !v.elements.some(e=>e.id.includes('-pg-fil-')));
  }
  assert.equal(get(s,'title').text,'成交 42 套');
  assert.ok(s.metricReviewPending);
  const undo=undoProject(r.project).project;
  assert.deepEqual(undo.slides,p.slides);
  assert.deepEqual(redoProject(undo).project.slides,[s]);
  assert.equal(edit(r.project,{type:'metric-review'}).project.slides[0].metricReviewPending,false);
});
test('非法输入、锁稿、错位绑定及人工改字整体拒绝',()=>{
  for(const [i,v] of [[0,'成本'],[0,''],[1,'42套'],[1,'NaN'],[1,'1e4'],[2,'10单'],[3,'+3'],[4,'-+1%'],[4,'增长'],[1,'1'.repeat(90)]]){
    const copy=structuredClone(rows);copy[0][i]=v;
    assert.equal(edit(p,{rows:copy}).ok,false,v);
  }
  for(const change of [
    a=>a.slides[0].copyMode='locked-copy',
    a=>a.contentPlan.slides[0].regions[0].bindings[0].elementIds=['m-value-2'],
    a=>get(a.slides[0].layoutVariants.at(-1),'v-split-pg-val-0').text='手工覆盖',
    a=>a.slides[0].layoutVariants[1].elements.splice(0),
  ]){
    const a=structuredClone(p);change(a);
    const before=structuredClone(a);
    assert.equal(edit(a).ok,false);
    assert.deepEqual(a,before);
  }
});
test('目标对与多目标进度仅按显式同单位目标重绘，零值不填充',()=>{
  for(const count of [1,2]){
    const a=build(data.map((d,i)=>({...d,delta:undefined,target:i<count?'50':undefined})));
    const copy=[['成交','0','套','',''],['成本','42','万','',''],['转化率','12.5','%','','']];
    const zero=edit(a,{rows:copy});
    assert.ok(zero.ok,JSON.stringify(zero.conflicts));
    const split=s=>s.slides[0].layoutVariants.find(v=>v.id==='split-focus');
    assert.equal(get(split(zero.project),'v-split-pg-fil-0').style.fill,'none');
    copy[0][1]='60';
    const r=edit(zero.project,{rows:copy});
    assert.ok(r.ok,JSON.stringify(r.conflicts));
    assert.equal(get(split(r.project),'v-split-pg-bdg-0-tx').text,'实际/目标 120%');
    if(count===2) assert.notEqual(get(r.project.slides[0],'m-prog-fg-1').bounds[2],get(a.slides[0],'m-prog-fg-1').bounds[2]);
    else assert.equal(get(r.project.slides[0],'m-cp-before-value').text,'50 套');
    copy[0][2]='万套';
    assert.equal(edit(a,{rows:copy}).ok,false);
  }
});
test('单独改数不补比较，不改变未知比较口径',()=>{
  const a=build([{label:'费用',value:'30',unit:'元',delta:'+2%'}]);
  const r=edit(a,{rows:[['费用','-20','元','','']]});
  assert.ok(r.ok,JSON.stringify(r.conflicts));
  assert.equal(r.project.slides[0].semanticPage.data[0].delta,'+2%');
  for(const v of r.project.slides[0].layoutVariants){
    assert.ok(v.elements.some(e=>e.text==='+2%'));
    assert.ok(!v.elements.some(e=>/同比|环比|稳步推进/.test(e.text)));
  }
});

test('方向与好坏分离，零变化中性，清除和重新填写比较',()=>{
  const r=edit();
  const mark=s=>get(s.slides[0],'m-label-1-comparison');
  assert.deepEqual(mark(r.project).runs.map(v=>v.style.color),['#984000','#1257A1']);
  assert.equal(get(r.project.slides[0],'m-label-2-comparison').runs[0].style.color,'#E2E8F0');
  const copy=structuredClone(rows);
  copy[0].splice(3,2,'','');
  const clean=edit(r.project,{rows:copy});
  assert.equal(mark(clean.project),undefined);
  assert.ok(!('delta' in clean.project.slides[0].semanticPage.data[0]));
  copy[0][4]='-2个百分点';
  const next=edit(clean.project,{rows:copy});
  assert.ok(next.ok,JSON.stringify(next.conflicts));
  assert.equal(mark(next.project).text,'环比 -2个百分点');
});
test('保护人工定位，指标改字同样触发复核',()=>{
  const a=structuredClone(p);
  get(a.slides[0],'m-label-1-comparison').bounds[0]+=30;
  assert.equal(edit(a).ok,false);
  const r=edit(p,{type:'text',elementId:'m-value-1',text:'43 套',resetRuns:true});
  assert.ok(r.project.slides[0].metricReviewPending);
  assert.equal(r.project.slides[0].semanticPage.data[0].delta,'同比 +8%');
});
