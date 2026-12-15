import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAndLintOutline } from '../../skills/dawang-ppt/project/src/fusion/authoring/outline-normalizer.mjs';

const original = {title:'汇报',copyMode:'locked-copy',pages:[
  {id:'a',title:'月度',table:{columns:['区','收入'],rows:[['东',12],['西',21]]},
   lineChart:{categories:['五月','六月'],unit:'%',series:[{name:'达成率',values:[84,115]}]},
   photos:[{src:'one.png',caption:'到货'}],tracker:{items:[{label:'五月',value:84}]},
   data:[{label:'收入',value:'12',unit:'万',target:'15',delta:'同比 +1%'}]},
  {id:'b',title:'后续'}]};
const compare = (change)=>{
  const next=structuredClone(original);
  change(next.pages[0],next.pages);
  return normalizeAndLintOutline(next,{baseOutline:original}).report.baseComparison.pages;
};
for (const [name,change] of Object.entries({
  cell:p=>p.table.rows.reverse(),point:p=>p.lineChart.series[0].values.reverse(),
  caption:p=>p.photos[0].caption='兑付',tracker:p=>p.tracker.items[0].value=90,
  target:p=>p.data[0].target='12',delta:p=>p.data[0].delta='环比 +1%',
  removed:(_,pages)=>pages.pop(),duplicate:(_,pages)=>pages.push(structuredClone(pages[0])),
  reordered:(_,pages)=>pages.reverse(),added:(_,pages)=>pages.push({id:'c',title:'新增'})
})) test('base lock protects '+name,()=>{
  assert.ok(compare(change).some(p=>p.status==='locked-violation'));
});
test('locked data permits styling only',()=>{
  assert.ok(compare(p=>{p.lineChart.series[0].color='#111111';p.table.highlight=[1]}).every(p=>p.status==='preserved'));
});

import { applyEditCommand } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { createAuthoredProject } from '../../skills/dawang-ppt/project/src/fusion/authoring/create-project.mjs';
import { authored } from '../../skills/dawang-ppt/examples/authored-minimal.mjs';
test('locked prose protects text and structural edits, while permitting styling',()=>{
  const project=createAuthoredProject(structuredClone(authored));
  project.requirements.copyMode='locked-copy';
  const edit = type => applyEditCommand(project,{type,slideId:project.slides[0].slideId,elementId:'claim',
    resetRuns:true,text:'不应写入',style:{color:'#123456'}});
  for (const type of ['text','delete-element','duplicate-slide','add-slide','replace-slide-composition'])
    assert.equal(edit(type).ok,false,type);
  assert.equal(edit('style').ok,true);
});
