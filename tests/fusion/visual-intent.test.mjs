import test from 'node:test';
import assert from 'node:assert/strict';
import { applyIntent, inspectIntent } from '../../skills/dawang-ppt/project/src/fusion/authoring/visual-intent.mjs';

const sample = () => ({
  title:'待核实', readerTask:'先确认哪项？', evidenceReason:'记录有缺项',
  data:[{label:'提交',value:17},{label:'复核',value:9}],
  visualIntent:{metric:'复核', support:['提交'], limit:'待查', source:'ai'}
});
const view = {cards:[{label:'复核',value:'9',solid:true}],texts:['提交','待查']};
test('同义改写和换序不改变选中对象，独立实测可发现错位',()=>{
  const p=sample();
  p.title='尚需确认';
  p.data.reverse();
  applyIntent(p);
  assert.equal(p.data[0].highlight,true);
  assert.equal(inspectIntent(p,view).status,'matched');
  assert.equal(inspectIntent(p,{...view,cards:[{label:'提交',value:'17',solid:true}]}).status,'conflict');
  assert.equal(inspectIntent(p,{...view,texts:[]}).status,'manual');
});
test('锁稿、显式人工标记、重复标签和旧稿均保留',()=>{
  for(const p of [ {...sample(),copyMode:'locked-copy'}, {...sample(),visualIntent:null}]){
    if(p.copyMode || !p.visualIntent) {
      const before=structuredClone(p);
      applyIntent(p);
      assert.deepEqual(p,before);
    }
  }
  const p=sample();
  p.data[0].highlight=true;
  applyIntent(p);
  assert.equal(p.data[1].highlight,undefined);
  assert.equal(inspectIntent({...p,visualIntent:null},view).status,'unchecked');
  delete p.data[0].highlight;
  p.data[0].label='复核';
  applyIntent(p);
  assert.equal(p.data[0].highlight,undefined);
  assert.equal(inspectIntent(p,view).status,'manual');
});
test('月报按类别核对目标点',()=>{
  const p={...sample(),lineChart:{categories:['甲','乙']},visualIntent:{...sample().visualIntent,metric:undefined,point:'乙'}};
  assert.equal(inspectIntent(p,{...view,hot:[1]}).status,'conflict');
  assert.equal(inspectIntent(p,{...view,hot:[2]}).status,'matched');
});
test('不完整的判断或整稿锁定时不生成重点',()=>{
  const p=sample();
  applyIntent(p,{}, {copyMode:'layout-only'});
  assert.equal(p.data[1].highlight,undefined);
  p.visualIntent.limit='';
  applyIntent(p);
  assert.equal(p.data[1].highlight,undefined);
  assert.equal(inspectIntent(p,view).status,'manual');
});
