import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewDraft, checkRender } from '../../skills/dawang-ppt/project/src/fusion/authoring/finished-review.mjs';

const base = {pages:[
  {id:'a', keyLine:'5 月缺口最大', lineChart:{categories:['5月','6月'],series:[{values:[84,110]},{values:[100,100],dashed:true}], emphasis:{mode:'shortfall'}}},
  {id:'b', table:{rows:[['华北','100']]}, items:[{title:'计划',detail:'计划签约。'}]},
  {id:'c',keyLine:'结论'}
]};
function changed(){
  const d=structuredClone(base);
  d.pages[0].lineChart.emphasis.mode='max';
  d.pages[1].table.rows[0][1]='101';
  d.pages[1].items[0].detail='已签约。';
  return d;
}
test('有明确授权才恢复，保留输入与风格',()=>{
  const d=changed(); d.palette='green';
  assert.equal(reviewDraft(d,base,'fast').blocked,true);
  const r=reviewDraft(d,base,'standard',true);
  assert.deepEqual(r.outline.pages,base.pages);
  assert.equal(r.outline.palette,'green');
  assert.equal(r.blocked,false);
  assert.deepEqual(d.pages,changed().pages);
  assert.deepEqual(r.findings.map(f=>f.kind),['visual','number','status']);
});
test('锁稿、缺页、错序和非独立来源不能自动恢复',()=>{
  for(const d of [{...changed(),copyMode:'locked-copy'}, {pages:base.pages.slice(1)}, {pages:[...base.pages].reverse()}])
    assert.equal(reviewDraft(d,base,'fast',true).blocked,true);
  assert.throws(()=>reviewDraft(base,null,'fast',true));
  assert.throws(()=>reviewDraft(base,null,'other'));
});
test('无原稿时从标题反查图表，不能猜测改数',()=>{
  assert.equal(reviewDraft(changed(),null,'standard').blocked,true);
  assert.equal(reviewDraft(base,null,'standard').blocked,false);
  const d=structuredClone(base); d.pages[0].keyLine='6 月缺口最大';
  assert.equal(reviewDraft(d,null,'fine').blocked,true);
});
test('分级取图和重复提示',()=>{
  assert.deepEqual(reviewDraft(base,null,'fast').zoom,[]);
  assert.deepEqual(reviewDraft(base,null,'standard').zoom,[1,2]);
  assert.deepEqual(reviewDraft(base,null,'fine').zoom,[1,2,3]);
  const d=structuredClone(base); d.pages[1].items[0].detail+='计划签约。';
  assert.ok(reviewDraft(d,null,'standard').findings.some(f=>f.kind==='duplicate'));
});
test('截断、空白、焦点错位和漏页均阻止交付',()=>{
  const r=reviewDraft({pages:[base.pages[0]]},null,'standard');
  const good={id:'a',text:'5 月缺口最大',hot:[1]};
  assert.deepEqual(checkRender(r,{views:[good],overflows:[]}),[]);
  for(const views of [[],[{...good,text:''}],[{...good,hot:[2]}]])
    assert.ok(checkRender(r,{views,overflows:[]}).length);
  assert.ok(checkRender(r,{views:[good],overflows:[{overflowPx:40}]}).length);
});
test('样式和来源不参与自动改写，原稿缺字段或结构变化须复核',()=>{
  const src=structuredClone(base), d=structuredClone(base);
  src.pages[1].items[0].tone='warm';
  d.pages[1].items[0].tone='cool';
  assert.equal(reviewDraft(d,src,'standard',true).outline.pages[1].items[0].tone,'cool');
  d.pages[1].table.rows=[];
  assert.ok(reviewDraft(d,src,'fast',true).blocked);
});
test('标题与正文分开验证，修正后实际文案缺失也要拦截',()=>{
  const r=reviewDraft(changed(),base,'fast',true);
  const views=[{id:'a',text:'5 月缺口最大',hot:[1]},{id:'b',text:'华北100 已签约。'},{id:'c',text:'结论'}];
  assert.ok(checkRender(r,{views,overflows:[]}).some(f=>f.kind==='restoration'));
});
test('原稿本身的图文冲突不能靠恢复消除，时间跨度不误认月份',()=>{
  assert.ok(reviewDraft(changed(),changed(),'fast',true).blocked);
  const d=changed(); d.pages[0].keyLine='第15月缺口最大';
  assert.equal(reviewDraft(d,null,'standard').blocked,false);
});

test('同月缺口幅度与正文不同、数字后缀误命中、页内锁稿',()=>{
  const d=structuredClone(base);
  d.pages[0].keyLine+='，低于目标 15 个百分点';
  d.pages[0].lineChart.unit='%';
  assert.ok(reviewDraft(d,null,'fast').blocked);
  const edited=changed();
  edited.pages[1].copyMode='layout-only';
  assert.ok(reviewDraft(edited,base,'standard',true).blocked);
  const r=reviewDraft(changed(),base,'fast',true);
  const views=[{id:'a',text:'5 月缺口最大',hot:[1]},{id:'b',text:'华北1100 计划签约。'},{id:'c',text:'结论'}];
  assert.ok(checkRender(r,{views,overflows:[]}).some(f=>f.kind==='restoration'));
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('实际 fast:build 从 DOM 拦截表头溢出，按原稿修正并重绘复验', {
  skip: !fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
}, t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finished-review-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('../../skills/dawang-ppt/scripts/dawang.mjs',import.meta.url));
  const d={title:'区域简报',pages:[{id:'area',role:'analysis',keyLine:'华北营收',
    table:{title:'本年各区域营收（万元）',columns:['区域','营收'],rows:[['华北','100'],['华南','80'],['华东','70']]}}]};
  fs.writeFileSync(path.join(dir,'base.json'),JSON.stringify(d));
  d.pages[0].table.title=d.pages[0].table.title.repeat(60);
  fs.writeFileSync(path.join(dir,'bad.json'),JSON.stringify(d));
  function build(name,...extra){
    const p=spawnSync(process.execPath,[cli,'fast:build','bad.json',name+'.html','--workspace',name+'-ws',
      '--depth','standard','--preview',name+'.png',...extra],{cwd:dir,env:{...process.env,INIT_CWD:dir},encoding:'utf8'});
    assert.ok(p.stdout,p.stderr);
    return [p.status,JSON.parse(p.stdout)];
  }
  const [bad,before]=build('before');
  assert.equal(bad,1);
  assert.ok(before.review.renderIssues.some(i=>i.kind==='overflow'));
  const [ok,after]=build('after','--base','base.json','--restore-base');
  assert.equal(ok,0,JSON.stringify(after.review));
  assert.equal(after.review.findings[0].kind,'duplicate');
  assert.deepEqual(after.review.renderIssues,[]);
  assert.ok(fs.existsSync(after.preview.details[0].file));
});

test('无原稿的新草稿只有数据支持标题时才可调整焦点和删连续复句',()=>{
  const d=changed();
  d.pages[1].items[0].detail='计划签约。计划签约。';
  const r=reviewDraft(d,null,'standard',false,true);
  assert.equal(r.blocked,false);
  assert.equal(r.outline.pages[0].lineChart.emphasis.mode,'shortfall');
  assert.equal(r.outline.pages[1].items[0].detail,'计划签约。');
  assert.equal(r.outline.pages[1].table.rows[0][1],'101');
  assert.equal(d.pages[0].lineChart.emphasis.mode,'max');
  d.pages[0].lineChart.emphasis={mode:'manual',category:'6月'};
  assert.ok(reviewDraft(d,null,'standard',false,true).blocked);
  d.pages[0].lineChart.emphasis={mode:'max'};
  d.pages[0].keyLine='6 月缺口最大';
  assert.ok(reviewDraft(d,null,'standard',false,true).blocked);
  assert.throws(()=>reviewDraft({...d,copyMode:'layout-only'},null,'standard',false,true));
  assert.throws(()=>reviewDraft(d,base,'standard',false,true));
});

function planned(page) {
  return {pages:[{id:'area',role:'analysis',readerTask:'怎么安排？',...page}],
    reportPlan:{materials:[{page:'area',use:'必讲',evidence:'甲'}]}};
}
const ranked = planned({keyLine:'前二大区占全年收入的80%',table:{
  columns:['区域','收入（万元）','收入占比'],rows:[['甲','500','50%'],['乙','300','30%'],['丙','200','20%']]
}});
test('同源分级，合计来自可相加且逐行核对的金额，必须在成稿可见',()=>{
  const src=structuredClone(ranked);
  const fast=reviewDraft(src,null,'fast'), standard=reviewDraft(src,null,'standard');
  assert.deepEqual(src,ranked);
  assert.deepEqual(fast.outline,src);
  const text=standard.outline.pages[0].statements[0].text;
  assert.equal(text,'甲、乙合计 800 万元，全部区域合计 1,000 万元。');
  const view={id:'area',heading:src.pages[0].keyLine,text:'甲'};
  assert.ok(checkRender(standard,{views:[view],overflows:[]}).some(i=>i.part===text));
  assert.deepEqual(checkRender(standard,{views:[{...view,text}],overflows:[]}),[]);
});
test('缺单位、分母不符、并列、重复区域和原稿保护时不添加计算结论',()=>{
  for (const change of [p=>p.table.columns[1]='收入',p=>p.table.rows[0][2]='49%',p=>p.table.rows[1][1]='2,00',
    p=>p.table.rows[2][0]='甲',p=>p.table.rows[2][0]='总计',p=>p.keyLine='前二大区占全年收入的81%',
    p=>{p.table.rows=[['甲','60','60%'],['乙','20','20%'],['丙','20','20%']];},
    p=>p.copyMode='layout-only',p=>p.order=['table'],p=>p.manualOverrides={}]){
    const src=structuredClone(ranked); change(src.pages[0]);
    assert.deepEqual(reviewDraft(src,null,'fine').outline,src);
  }
  for(const src of [ranked,{...ranked,copyMode:'locked-copy'},{pages:ranked.pages}])
    assert.deepEqual(reviewDraft(src,src===ranked?ranked:null,'standard').outline,src);
});
test('时序与行动按语义分别组织，锁定样式、私密备注和显式编排保持原样',()=>{
  const items=['甲','乙','丙'].map(title=>({title,detail:'确认分工。'}));
  const talk={action:'请各区周五提交排期。缺少报价暂不追加。'};
  const src=planned({items,talk});
  const standard=reviewDraft(src,null,'standard'),fine=reviewDraft(src,null,'fine');
  assert.equal(standard.outline.pages[0].statements[0].text,talk.action);
  assert.equal(fine.outline.pages[0].statements.length,2);
  assert.equal(fine.outline.pages[0].statements.map(s=>s.text).join(''),talk.action);
  assert.ok(!src.pages[0].statements);
  for(const p of [{itemStyle:'list'},{talk:{action:'请保密。暂不追加。'}},{statements:[]}]){
    const d=planned({items,talk,...p});
    assert.deepEqual(reviewDraft(d,null,'fine').outline,d);
  }
  const quarters=planned({items:['一季度','二季度建议','三季度'].map(title=>({title,detail:'确认分工。'}))});
  assert.equal(reviewDraft(quarters,null,'standard').outline.pages[0].itemStyle,'cards');
});
