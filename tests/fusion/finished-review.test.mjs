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
