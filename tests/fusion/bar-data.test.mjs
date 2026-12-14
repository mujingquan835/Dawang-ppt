import test from 'node:test';
import assert from 'node:assert/strict';
import { importGoal } from '../../skills/dawang-ppt/project/src/fusion/project/import-goal.mjs';
import { applyEditCommand, undoProject, redoProject } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { createTheme, groupedBarChart } from '../../skills/dawang-ppt/project/src/fusion/authoring/layout-kit.mjs';
function sample(count=2){
  const barChart={categories:['甲','乙'],series:[{name:'旧',values:[10,20]},{name:'新',values:[40,30]}]};
  if (count===1) barChart.series.pop();
  if (count===3) barChart.series.push({name:'预测',values:[50,60]});
  const layoutVariants=['grouped','stacked','horizontal','grouped'].map((variant,i)=>({
    id:['classic','bc-stack','bc-horiz','bc-exec'][i],
    elements:groupedBarChart({...barChart,id:'bc',theme:createTheme(),x:60,y:120,width:1500,height:600,variant}).elements
  }));
  const p=importGoal({slides:[{slideId:'s',mode:'composition',styleId:'authored/custom',authoring:{engine:'dawang-authored-v1'},semanticPage:{barChart},elements:structuredClone(layoutVariants[0].elements),layoutVariants}]});
  p.contentPlan.slides[0].regions=[{zoneId:'barChart',frameElementId:'bc-panel',module:{name:'groupedBarChart'},bindings:barChart.categories.map((_,i)=>({ref:'s:bar-'+(i+1),elementIds:['bc-cat-'+(i+1)]}))}];
  return p;
}
const get=(view,id)=>view.elements.find(e=>e.id==='bc-'+id);
const edit=(p,changes={})=>applyEditCommand(p,{type:'bar-data',slideId:'s',names:['旧','现'],rows:[['丙','0.1','0.2'],['乙','20','60']],...changes});
test('四版分类与系列、峰值、合计、长度和历史',()=>{
  const p=sample(),r=edit(p);
  assert.ok(r.ok,JSON.stringify(r.conflicts));
  const s=r.project.slides[0], [classic,stack,horiz,exec]=s.layoutVariants;
  for(const v of [s,...s.layoutVariants]){
    assert.equal(get(v,'cat-1').text,'丙');
    assert.equal(get(v,'lgt-2').text,'现');
  }
  assert.equal(get(stack,'sv-1').text,'0.3');
  assert.equal(get(stack,'sv-2').text,'80');
  assert.equal(get(stack,'sb-2-2').bounds[3],327);
  assert.equal(get(horiz,'hb-2-2').bounds[2],1182);
  for(const v of [s,classic,exec]){
    assert.equal(get(v,'b-2-2').bounds[3],436);
    assert.equal(get(v,'b-2-2').style.fill,get(p.slides[0],'b-1-2').style.fill);
  }
  assert.ok(s.barReviewPending);
  const undo=undoProject(r.project).project;
  assert.deepEqual(undo.slides,p.slides);
  assert.deepEqual(redoProject(undo).project.slides,[s]);
});
test('非法输入与越界拒绝',()=>{
  for(const change of [{names:['a','a']},{rows:[]},{rows:[['A','1','2'],['A','2','3']]},
    ...['','-1','42套','NaN','1e9','9007199254740992'].map(v=>({rows:[['A',v,'1'],['B','2','3']]}))])
    assert.equal(edit(sample(),change).ok,false);
});
test('缺绑定、旧稿、手改冲突和锁稿不被覆盖',()=>{
  for(const change of [s=>delete s.elements[0].barGrid,s=>s.layoutVariants[1].elements.pop(),
    s=>get(s,'v-1-1').text='自定义',s=>get(s,'b-1-1').bounds[2]++,s=>s.copyMode='locked-copy']){
    const p=sample();change(p.slides[0]);const before=structuredClone(p);
    assert.equal(edit(p).ok,false);assert.deepEqual(p,before);
  }
});
test('零值不画正柱，手工色保留，复核可撤销，禁止内部改数',()=>{
  const p=sample(), s=p.slides[0];
  const label=get(s,'v-1-1');
  label.manualStyle={color:'#911111'}; Object.assign(label.style,label.manualStyle);
  assert.equal(applyEditCommand(p,{type:'text',slideId:'s',elementId:label.id,text:'17'}).ok,false);
  const r=edit(p,{rows:[['甲','0','0'],['乙','20','40']]});
  assert.ok(r.ok,JSON.stringify(r.conflicts));
  const next=r.project.slides[0];
  assert.equal(get(next,'b-1-1').style.fill,'none');
  assert.equal(get(next,'v-1-1').style.color,'#911111');
  assert.equal(get(next.layoutVariants[1],'sv-1').text,'0');
  const review=applyEditCommand(r.project,{type:'bar-review',slideId:'s'});
  assert.equal(review.project.slides[0].barReviewPending,false);
  assert.ok(undoProject(review.project).project.slides[0].barReviewPending);
});
test('错位系列绑定、错误精度和未绑定旧稿不能提交',()=>{
  const p=sample();
  p.slides[0].layoutVariants[2].elements[0].barGrid.legends.reverse();
  assert.equal(edit(p).ok,false);
  assert.equal(edit(sample(),{rows:[['甲','0.10000000000000001','1'],['乙','2','3']]}).ok,false);
});
test('单系列和三系列各版逐点对应，非末系列也可编辑',()=>{
  for (const count of [1,3]) {
    const p=sample(count);
    const names=['第一','第二','第三'].slice(0,count);
    const rows=['甲','乙'].map((c,i)=>[c,...names.map((_,j)=>String(11+i+j))]);
    const result=edit(p,{names,rows});
    assert.ok(result.ok,JSON.stringify(result.conflicts));
    const s=result.project.slides[0];
    assert.deepEqual(s.semanticPage.barChart.series.map(v=>v.values[0]),[11,12,13].slice(0,count));
    for (const v of s.layoutVariants) {
      const {legends,rows:bindings,variant}=get(v,'panel').barGrid;
      const text=id=>v.elements.find(e=>e.id===id).text;
      assert.deepEqual(legends.map(([,id])=>text(id)),names);
      bindings.forEach((ids,i)=>assert.deepEqual(ids.slice(count+1).map(text),
        variant==='stacked'?[String(count===3?36+3*i:11+i)]:rows[i].slice(1)));
    }
  }
});
test('分类引用错位不能提交',()=>{
  const p=sample();
  p.contentPlan.slides[0].regions[0].bindings.reverse();
  assert.equal(edit(p).ok,false);
});
