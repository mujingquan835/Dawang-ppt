import test from 'node:test';
import assert from 'node:assert/strict';
import { chartDraft, pasteCells, parseDraft, summarize } from '../../skills/dawang-ppt/project/src/fusion/editor/chart-data.mjs';
import { applyEditCommand, undoProject, redoProject } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { createTheme, multiLineChart } from '../../skills/dawang-ppt/project/src/fusion/authoring/layout-kit.mjs';
import { importGoal } from '../../skills/dawang-ppt/project/src/fusion/project/import-goal.mjs';

const data = { title:'达成率', unit:'%', categories:['2月','5月','6月'], emphasis:{mode:'shortfall'},
  series:[{name:'实际',values:[92,84,115]}, {name:'目标',values:[100,100,100],dashed:true}] };
const draft = chartDraft(data);
test('按单元格解析单位，拒绝混用、缺失、越界和非法目标',()=>{
  for (const value of ['', '￥2', '1,20', 'NaN','-1','2.3.4','8万元','1e4','10000000000000001']) {
    assert.throws(()=>parseDraft(data,pasteCells(draft,0,1,value)));
  }
  assert.throws(()=>parseDraft(data,pasteCells(draft,0,2,'96')),/固定/);
  assert.throws(()=>parseDraft(data,{...draft,names:['x','y','z']}),/仅支持/);
  assert.throws(()=>pasteCells(draft,11,0,'1\n2'),/超出/);
  assert.throws(()=>pasteCells(draft,0,1,'1\t2\n3'),/不一致/);
  assert.throws(()=>pasteCells(draft,0,2,'1\t2'),/超出/);
  assert.equal(draft.rows[0][1],'92');
});
test('金额、百分比、自动扩行及显示精度独立于源值',()=>{
  const edited=pasteCells(draft,1,1,'104％\t100%\r\n115.25\t100%\r\n');
  const parsed=parseDraft(data,{...edited,decimals:1});
  assert.deepEqual(parsed.series[0].values,[92,104,115.25]);
  assert.match(summarize(parsed),/2月 8 个百分点/);
  const money=parseDraft(data,{...pasteCells(draft,3,0,'7月\t￥1,250.50\t100元'),unit:'元'});
  assert.equal(money.series[0].values[3],1250.5);
});
function sample() {
  const render=variant=>multiLineChart({...data,id:'lc',theme:createTheme(),x:96,y:176,width:1728,height:501,variant}).elements;
  const slide={slideId:'s',authoring:{engine:'dawang-authored-v1'},styleId:'authored/custom',mode:'composition',semanticPage:{lineChart:data},activeLayoutId:'classic',
    elements:render('line'),layoutVariants:[{id:'classic',elements:render('line')},{id:'lc-bars',elements:render('bars')}]};
  const p=importGoal({slides:[slide]});
  p.contentPlan.slides[0].regions=[{zoneId:'lineChart',frameElementId:'lc-panel',module:{name:'multiLineChart',variant:'3-line'},
    bindings:data.categories.map((_,i)=>({ref:'s:line-'+(i+1),elementIds:['lc-cat-'+(i+1)]}))}];
  return p;
}
const edit=(project,command)=>applyEditCommand(project,{slideId:'s',...command});
test('增删行重建绑定，完整撤销、重做，保留手工图题与样式',()=>{
  const p=sample(),s=p.slides[0];
  s.elements.find(e=>e.id==='lc-title').text='手工图题';
  const dot=s.elements.find(e=>e.id==='lc-dot-1-2');
  dot.manualStyle={stroke:'#abcdef'};
  Object.assign(dot.style,dot.manualStyle);
  const updated=edit(p,{type:'chart-data',draft:pasteCells(draft,1,1,'104%')});
  assert.ok(updated.ok,JSON.stringify(updated.conflicts));
  assert.equal(updated.project.slides[0].elements.find(e=>e.id===dot.id).style.stroke,'#abcdef');
  const cmd={type:'chart-data',draft:{...draft,rows:draft.rows.slice(0,2)}};
  assert.ok(!edit(p,cmd).ok);
  const result=edit(p,{...cmd,confirmDiscardOverrides:true});
  assert.ok(result.ok);
  const bindings=q=>q.contentPlan.slides[0].regions[0].bindings;
  assert.equal(bindings(result.project).length,2);
  assert.equal(result.project.slides[0].elements.find(e=>e.id==='lc-title').text,'手工图题');
  const undo=undoProject(result.project).project;
  assert.deepEqual(bindings(undo),bindings(p));
  assert.deepEqual(undo.slides,p.slides);
  assert.deepEqual(redoProject(undo).project.slides,result.project.slides);
});
test('内部改字不触碰源值，重绘冲突须确认，任一版绑定损坏则整笔拒绝',()=>{
  const p=edit(sample(),{type:'text',elementId:'lc-cat-1',text:'手工月份'}).project;
  assert.deepEqual(p.slides[0].semanticPage.lineChart,data);
  const cmd={type:'chart-data',draft:pasteCells(draft,1,1,'104%')};
  assert.match(edit(p,cmd).conflicts[0].message,/lc-cat-1/);
  delete p.slides[0].layoutVariants[1].elements[0].chartMemberIds;
  assert.match(edit(p,{...cmd,confirmDiscardOverrides:true}).conflicts[0].message,/绑定/);
  assert.deepEqual(p.slides[0].semanticPage.lineChart,data);
});
