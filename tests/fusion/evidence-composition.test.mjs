import test from 'node:test';
import assert from 'node:assert/strict';
import { designBrief, compareEvidence, measureEvidence } from '../../skills/dawang-ppt/project/src/fusion/authoring/evidence-composition.mjs';

const composition={primary:'metrics',metrics:'context',related:[['metrics','note']],reason:'供查阅'};
const p={readerTask:'任务',evidenceReason:'依据',title:'结论',visualIntent:{metric:'A',source:'ai',support:['B'],limit:'范围',composition},data:[{label:'A'},{label:'B'}]};
test('缺意图、锁定、显式布局、高亮、无效引用不接管',()=>{
  const zones=['metrics','note','table'];
  assert.deepEqual(designBrief(p,{},zones),composition);
  for(const extra of [{copyMode:'layout-only'},{order:['table']},{visualIntent:{}},{evidenceLayout:{}},{figureStyle:'tiles'},{data:[{label:'A',highlight:false}]}])
    assert.equal(designBrief({...p,...extra},{},zones),undefined);
  assert.equal(designBrief(p,{copyMode:'locked-copy'},zones),undefined);
  assert.equal(designBrief(p,{},['metrics','table']),undefined);
});
test('同样的几何候选按业务权重改变选择，关联说明优先就近',()=>{
 const sample=(w,x=0)=>measureEvidence({boxes:{metrics:[0,0,w,200],note:[x,220,300,80],table:[0,320,1200,300]},fill:.9,blank:0,maxUpscale:0,slide:{elements:[]}},composition);
 const a=sample(600),b=sample(1200);
 assert.ok(compareEvidence(a,b,composition)<0);
 assert.ok(compareEvidence(a,b,{...composition,metrics:'decisive'})>0);
 assert.ok(compareEvidence(a,sample(600,1000),composition)<0);
});
test('取景受保护时避免把窄图单独放在低利用率通栏',()=>{
 const sample=w=>measureEvidence({boxes:{metrics:[0,0,600,200],note:[0,220,300,80],photos:[660,0,w,400]},fill:.8,blank:0,maxUpscale:1,photoArea:90000,slide:{elements:[]}},composition);
 assert.ok(compareEvidence(sample(480),sample(1728),composition)<0);
});
test('首要证据转为表格时表格优先，不能只看数字面积',()=>{
 const b={...composition,primary:'table'};
 const sample=y=>measureEvidence({boxes:{metrics:[0,300,600,200],note:[0,520,300,80],table:[0,y,800,250]},fill:.8,blank:0,maxUpscale:1,slide:{elements:[]}},b);
 assert.ok(compareEvidence(sample(0),sample(640),b)<0);
});

import { inspectIntent } from '../../skills/dawang-ppt/project/src/fusion/authoring/visual-intent.mjs';
test('浅色重点须由实测唯一底色区分；两个浅色卡片无法确定主次时转目检',()=>{
 const page={...p,data:[{label:'A',value:1},{label:'B',value:2},{label:'C',value:3}]};
 const cards=page.data.map((d,i)=>({...d,value:String(d.value),bg:i?'white':'pale'}));
 const inspect=cards=>inspectIntent(page,{cards,texts:['B','范围']}).status;
 assert.equal(inspect(cards),'matched');
 assert.equal(inspect(cards.slice(0,2)),'manual');
 assert.equal(inspect(cards.map((c,i)=>({...c,bg:i===1?'pale':'white'}))),'conflict');
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
test('fast:build 无图同文仅变证据权重，实测数字层级不同且保留明细',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'composition-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const build=metrics=>{
   const input=path.join(dir,metrics+'.json');
   const page={id:'p1',role:'content',title:'登记量仍需核实',readerTask:'复核登记量',evidenceReason:'以登记表核对数量',
     data:['目标量','登记量','待核量'].map((label,i)=>({label,value:['70','60','10'][i],unit:'件'})),
     statements:[{id:'note',text:'统计范围仅限内部台账。'}],
     table:{columns:['项目','计划','登记'],rows:[['甲组','70','60']]},
     visualIntent:{source:'ai',metric:'登记量',limit:'仅限内部台账',support:['目标量'],composition:{...composition,metrics}}};
   fs.writeFileSync(input,JSON.stringify({title:'核查',audience:'主管',period:'本月',goal:'核实登记',palette:'blue-gold',pages:[page]}));
   const run=spawnSync(process.execPath,['skills/dawang-ppt/scripts/dawang.mjs','fast:build',input,input+'.html','--depth','standard','--preview',input+'.png','--workspace',input+'.ws'],{encoding:'utf8'});
   assert.equal(run.status,0,run.stderr+run.stdout.slice(0,500));
   const report=JSON.parse(run.stdout), choice=report.compose.compositions[0];
   assert.ok(choice.winner>=0 && choice.trials.length>1);
   assert.ok(choice.trials[choice.winner].measured.boxes.table);
   assert.equal(report.review.visualIntent[0].status,'matched');
   return report.review.visualIntent[0].actual.cards[0].fontSize;
 };
 const base=build('context'), key=build('decisive'); assert.ok(key>base && key<=Math.ceil(base*1.12));
});
test('同一张照片旁，优先上下齐边的说明和指标组合',()=>{
 const sample=y=>measureEvidence({boxes:{metrics:[0,y,600,190],note:[0,y+210,600,190],photos:[628,0,450,400]},fill:.85,blank:0,maxUpscale:1,photoArea:160000,slide:{elements:[]}},composition);
 assert.ok(compareEvidence(sample(0),sample(70),composition)<0);
});
