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

test('展示切换不改源数据，隐藏轴后仍能重绘，手动和自动重点可来回切换',()=>{
  const original=sample();
  const view={rule:{mode:'max'},manual:'2月',style:{axis:false,type:'combo',dash:true,primary:'#102030'}};
  const run=(p,v)=> {
    const result=edit(p,{type:'chart-view',view:v});
    assert.ok(result.ok,JSON.stringify(result.conflicts));
    return result.project;
  };
  const p=run(original,view);
  assert.deepEqual(p.slides[0].semanticPage,original.slides[0].semanticPage);
  assert.equal(p.slides[0].chartReviewPending,undefined);
  for(const v of p.slides[0].layoutVariants){
    const get=id=>v.elements.find(e=>e.id==='lc-'+id);
    assert.ok(get('band-1') && get('cb-1') && !get('cat-1'));
    assert.equal(get('seg-1').style.stroke,'#102030');
    assert.equal(get('seg-1').style.strokeDash,'dash');
  }
  const changed=edit(p,{type:'chart-data',draft:pasteCells(draft,1,1,'132%')});
  assert.ok(changed.ok,JSON.stringify(changed.conflicts));
  const restored=run(changed.project,{rule:{mode:'max'}});
  assert.ok(restored.slides[0].elements.find(e=>e.id==='lc-band-2'));
  assert.ok(restored.slides[0].elements.find(e=>e.id==='lc-cat-2'));
  assert.ok(restored.slides[0].chartReviewPending);
});

test('局部布局限制尺寸和锁位，其他版式保留原始位置',()=>{
  const p=sample();
  const apply=bounds=>edit(p,{type:'chart-view',view:{layouts:{classic:{auto:[96,176,1728,501],bounds,locked:true}}}});
  assert.ok(!apply([96,176,500,501]).ok);
  assert.ok(!apply([960,176,1728,501]).ok);
  const updated=apply([200,176,1400,501]).project;
  assert.equal(updated.slides[0].elements[0].bounds[0],200);
  assert.equal(updated.slides[0].layoutVariants[1].elements[0].bounds[0],96);
  assert.match(edit(updated,{type:'geometry',elementId:'lc-panel',bounds:[200,200,1400,501]}).conflicts[0].message,/锁定/);
  assert.deepEqual(undoProject(updated).project.slides,p.slides);
});

function reviewSample() {
  const p=sample(), s=p.slides[0];
  const title='两个月未达标，5 月缺口最大，低于目标 16 个百分点';
  const item={title:'5 月 · 低于目标 16 个百分点',detail:'业务调整当月达成率为 84%，6 月回升至 115%。'};
  Object.assign(s.semanticPage,{keyLine:{text:title},focus:'16 个百分点',itemsHeading:'两次未达标的背景与改进建议',items:[item]});
  for(const v of [s,...s.layoutVariants]) {
    for(const [id,text] of Object.entries({title,'acts-heading':s.semanticPage.itemsHeading,'acts-title-1':item.title,'acts-detail-1':item.detail,'acts-detail-2':'预算 84%'}))
      v.elements.push({id,text,type:'text',bounds:[0,0,500,50],style:{}});
  }
  return p;
}
const changeMay=p=>edit(p,{type:'chart-data',draft:pasteCells(draft,1,1,'104')});
test('月报按位置复核，保留原因，撤销还原引用和重点',()=>{
  const p=changeMay(reviewSample()).project,s=p.slides[0];
  assert.deepEqual(s.chartReview.map(r=>r.id),['title','acts-heading','acts-title-1','acts-detail-1']);
  assert.equal(s.chartReview[0].suggestion,'仅 2 月未达标，低于目标 8 个百分点');
  assert.equal(s.chartReview[3].suggestion,null);
  const cmd={type:'chart-review',elementId:'title',action:'accept'};
  const q=edit(p,cmd).project;
  assert.equal(q.slides[0].semanticPage.focus,'8 个百分点');
  assert.equal(q.slides[0].semanticPage.items[0].detail,s.semanticPage.items[0].detail);
  assert.deepEqual(undoProject(q).project.slides,p.slides);
  assert.equal(edit(q,cmd).ok,false);
  assert.equal(edit(p,{...cmd,elementId:'acts-detail-1'}).ok,false);
  const kept=edit(p,{...cmd,action:'keep'}).project;
  assert.deepEqual(kept.slides[0].elements,s.elements);
});
test('锁稿拒绝数据、复核写入及直接改字，允许查看和保留',()=>{
  for(const mode of ['layout-only','locked-copy']){
    const p=changeMay(reviewSample()).project;
    if(mode==='layout-only')p.requirements.copyMode=mode;
    else p.slides[0].semanticPage.copyMode=mode;
    assert.equal(changeMay(p).ok,false);
    for(const action of ['accept','edit','keep'])
      assert.equal(edit(p,{type:'chart-review',action,elementId:'title',text:'替换'}).ok,action==='keep');
    assert.equal(edit(p,{type:'text',elementId:'title',text:'替换'}).ok,false);
  }
});
test('并列和全达标按实计算，人工版式差异不覆盖，单位变更只核对',()=>{
  const p=reviewSample();
  const change=d=>edit(p,{type:'chart-data',draft:d}).project.slides[0].chartReview[0];
  assert.equal(change(pasteCells(draft,1,1,'92')).suggestion,'2 个月未达标，2 月、5 月缺口最大，低于目标 8 个百分点');
  assert.equal(change(pasteCells(draft,0,1,'101\n104')).suggestion,'各月均达标');
  assert.equal(change({...draft,unit:'元'}).suggestion,null);
  const q=changeMay(p).project;
  const el=q.slides[0].layoutVariants[1].elements.find(e=>e.id==='title');
  el.text='人工精修';
  assert.equal(edit(q,{type:'chart-review',action:'accept',elementId:'title'}).ok,false);
  assert.equal(el.text,'人工精修');
});

test('精修后换版换肤，保留手工颜色，重绘不制造冲突，历史可跨过换肤',()=>{
  let p=changeMay(reviewSample()).project;
  const style={color:'#23338B',fontSize:22};
  p=edit(p,{type:'style',elementId:'lc-title',style}).project;
  p=edit(p,{type:'switch-layout',layoutId:'lc-bars'}).project;
  const q=edit(p,{type:'switch-palette',paletteId:'carbon-blue'}).project;
  const title=q.slides[0].layoutVariants[0].elements.find(e=>e.id==='lc-title');
  assert.deepEqual(title.manualStyle,style);
  assert.equal(title.style.color,style.color);
  assert.deepEqual(q.slides[0].chartReview,p.slides[0].chartReview);
  const next=edit(q,{type:'chart-data',draft:pasteCells(draft,1,1,'106')});
  assert.ok(next.ok,JSON.stringify(next.conflicts));
  const back=undoProject(undoProject(next.project).project).project;
  assert.deepEqual(back.slides,p.slides);
  assert.deepEqual(back.designChoice,p.designChoice);
  assert.deepEqual(redoProject(redoProject(back).project).project.slides,next.project.slides);
});

test('连续改数只重开受影响的已处理引用，未处理项更新建议',()=>{
  let p=changeMay(reviewSample()).project;
  for(const [elementId,action] of [['title','accept'],['acts-heading','accept'],['acts-detail-1','edit']])
    p=edit(p,{type:'chart-review',elementId,action,text:'5 月达成率 104%，6 月达成率 115%。'}).project;
  const change=(row,value)=>edit(p,{type:'chart-data',draft:pasteCells(chartDraft(p.slides[0].semanticPage.lineChart),row,1,value)}).project;
  const states=()=>p.slides[0].chartReview.map(r=>r.state);
  p=change(0,'91');
  assert.deepEqual(states(),['pending','accept','pending','edit']);
  p=change(1,'106');
  assert.deepEqual(states(),['pending','accept','pending','pending']);
  assert.match(p.slides[0].chartReview[2].suggestion,/6 个百分点/);
});

test('全达标后再次出现缺口，标题仍可复核，已处理且引用不变时无待办',()=>{
  let p=reviewSample();
  for(const v of [p.slides[0],...p.slides[0].layoutVariants]){
    const e=v.elements.find(e=>e.id==='title');
    e.runs=[{text:e.text.slice(0,-"16 个百分点".length)},{text:e.text.slice(-"16 个百分点".length)}];
  }
  const change=(row,value)=>edit(p,{type:'chart-data',draft:pasteCells(chartDraft(p.slides[0].semanticPage.lineChart),row,1,value)}).project;
  p=change(0,'101\n104');
  for(const r of p.slides[0].chartReview){
    const result=edit(p,{type:'chart-review',elementId:r.id,action:r.suggestion?'accept':'keep'});
    assert.ok(result.ok,JSON.stringify(result.conflicts));
    p=result.project;
  }
  p=change(0,'102');
  assert.equal(p.slides[0].chartReviewPending,false);
  const legacy=structuredClone(p);
  const slide=legacy.slides[0];
  slide.semanticPage.focus='各月均达标';
  for(const v of [slide,...slide.layoutVariants])
    v.elements.find(e=>e.id==='title').runs=[{text:'各月均达标'}];
  const reopened=edit(legacy,{type:'chart-data',draft:pasteCells(chartDraft(slide.semanticPage.lineChart),0,1,'92')}).project;
  assert.ok(edit(reopened,{type:'chart-review',elementId:'title',action:'accept'}).ok);
  p=change(0,'92');
  const accepted=edit(p,{type:'chart-review',elementId:'title',action:'accept'});
  assert.ok(accepted.ok,JSON.stringify(accepted.conflicts));
  for(const v of accepted.project.slides[0].layoutVariants)
    assert.equal(v.elements.find(e=>e.id==='title').runs.map(r=>r.text).join(''),'仅 2 月未达标，低于目标 8 个百分点');
});
