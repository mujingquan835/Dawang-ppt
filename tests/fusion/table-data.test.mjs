import test from 'node:test';
import assert from 'node:assert/strict';
import { importGoal } from '../../skills/dawang-ppt/project/src/fusion/project/import-goal.mjs';
import { applyEditCommand, undoProject, redoProject } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';

function sample(){
  const table={columns:['区域','占比'],rows:[['甲','20%'],['乙','80%']]};
  const elements=[{id:'frame',type:'shape',bounds:[0,0,600,300],tableGrid:{
    members:['frame','a','b','c','d','e','f','g','h'],cells:[['a','b'],['c','d'],['e','f']],share:1,bars:['g','h'],room:[200,200]
  }}, ...[table.columns,...table.rows].flat().map((text,i)=>({type:'text',id:'abcdef'[i],text,bounds:[0,0,200,40],style:{fontSize:20}})),
    ...['g','h'].map((id,i)=>({id,type:'shape',bounds:[0,0,i?200:50,10]}))];
  const p=importGoal({slides:[{slideId:'s',mode:'composition',styleId:'authored/custom',authoring:{engine:'dawang-authored-v1'},semanticPage:{table},elements,layoutVariants:[{id:'classic',elements:structuredClone(elements)}]}]});
  p.contentPlan.slides[0].regions=[{zoneId:'table',module:{name:'capacityTable'},bindings:[]}];
  return p;
}
const edit=(p,changes={})=>applyEditCommand(p,{type:'table-data',slideId:'s',columns:['区域','占比'],rows:[['甲','40%'],['乙','80%']],...changes});
test('改数同步当前页、换版、占比条与复核历史',()=>{
  const p=sample(), result=edit(p);
  assert.ok(result.ok,JSON.stringify(result.conflicts));
  const s=result.project.slides[0];
  for(const view of [s,...s.layoutVariants])assert.equal(view.elements.find(e=>e.id==='g').bounds[2],100);
  assert.ok(s.tableReviewPending);
  assert.deepEqual(undoProject(result.project).project.slides,p.slides);
  assert.deepEqual(redoProject(undoProject(result.project).project).project.slides,[s]);
});
test('错列、非法占比、合并、缺绑定、精修冲突和锁稿均不覆盖',()=>{
  for(const change of [p=>p.slides[0].semanticPage.table.merges=[{}],p=>delete p.slides[0].elements[0].tableGrid,
    p=>p.slides[0].layoutVariants[0].elements[4].text='自定义',p=>p.slides[0].copyMode='locked-copy']){
    const p=sample();change(p);assert.equal(edit(p).ok,false);
  }
  for(const v of ['-1%','101%','a','',null])assert.equal(edit(sample(),{rows:[['甲',v],['乙','80%']]}).ok,false);
  assert.equal(edit(sample(),{columns:['区域']}).ok,false);
});

test('排序保留行引用，撤销同时恢复引用，重点行禁止误排',()=>{
  const p=sample(), region=p.contentPlan.slides[0].regions[0];
  region.bindings=[['c','d'],['e','f']].flatMap((elementIds,i)=>[
    {ref:'source'+i,elementIds},{ref:'table',rowId:'row'+i,elementIds}]);
  const sorted={rows:[['乙','80%'],['甲','20%']],order:[1,0]};
  const result=edit(p,sorted);
  assert.ok(result.ok,JSON.stringify(result.conflicts));
  assert.equal(result.project.contentPlan.slides[0].regions[0].bindings[0].ref,'source1');
  assert.deepEqual(undoProject(result.project).project.contentPlan.slides,p.contentPlan.slides);
  p.slides[0].semanticPage.table.highlight=[0];
  assert.equal(edit(p,sorted).ok,false);
});
test('列名同步、复核可撤销，改数重新待办，禁止画布直改绑定值',()=>{
  const q=edit(sample(),{columns:['片区','占比']}).project;
  assert.equal(q.slides[0].layoutVariants[0].elements[1].text,'片区');
  const reviewed=applyEditCommand(q,{type:'table-review',slideId:'s'}).project;
  assert.equal(reviewed.slides[0].tableReviewPending,false);
  assert.ok(undoProject(reviewed).project.slides[0].tableReviewPending);
  assert.ok(edit(reviewed,{rows:[['甲','30%'],['乙','80%']]}).project.slides[0].tableReviewPending);
  assert.equal(applyEditCommand(q,{type:'text',elementId:'d',slideId:'s',text:'60%'}).ok,false);
});
test('普通数值列保留数字类型，非占比表拒绝混入单位',()=>{
  const p=sample(), s=p.slides[0];
  s.semanticPage.table={columns:['区域','成交'],rows:[['甲',20],['乙',80]]};
  for(const v of [s,...s.layoutVariants]){
    v.elements[0].tableGrid.share=-1;
    for(const [i,t] of [[2,'成交'],[4,'20'],[6,'80']])v.elements[i].text=t;
  }
  const change=v=>edit(p,{columns:['区域','成交'],rows:[['甲',v],['乙','80']]});
  assert.equal(change('30套').ok,false);
  assert.equal(change('30').project.slides[0].semanticPage.table.rows[0][1],30);
});
