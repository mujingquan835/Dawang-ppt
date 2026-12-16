import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceRows } from '../../skills/dawang-ppt/project/src/fusion/authoring/report-deck.mjs';

const page = {statements:[{id:'scope'},{id:'next',tone:'judgment'}],photos:[{caption:'入库'}]};
const zones=['scope','metrics','photos','next','table'];
test('双栏将条件放在照片上方，通栏将条件放在表格上方，保留收束句',()=>{
  const rows=lead=>evidenceRows({...page,evidenceLayout:{lead,context:'scope'}},zones);
  assert.deepEqual(rows('column'),[{left:['metrics','table'],right:'photos',above:'scope'},'next']);
  assert.deepEqual(rows('band'),['metrics',{left:['scope','table'],right:'photos'},'next']);
});
test('旧稿维持原路径，不丢弃额外区域或猜测缺失的说明',()=>{
  assert.equal(evidenceRows(page,zones),undefined);
  const p={...page,evidenceLayout:{lead:'column',context:'scope'}};
  for(const ids of [zones.slice(1),[...zones,'items'],zones.filter(z=>z!=='table')])
    assert.throws(()=>evidenceRows(p,ids),/evidenceLayout/);
  assert.throws(()=>evidenceRows({...p,photos:[]},zones),/evidenceLayout/);
});
