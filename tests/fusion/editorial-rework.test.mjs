import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import JSZip from '../../skills/dawang-ppt/project/node_modules/jszip/lib/index.js';
import { applyEditCommand } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { extractPortableProject } from '../../skills/dawang-ppt/project/src/fusion/portable/html.mjs';

const cli = path.resolve(import.meta.dirname, '../../skills/dawang-ppt/scripts/dawang.mjs');
test('编辑评审、同值指标换版保存导出、显式局部返工与底稿失败保护', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-editorial-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const write = (name, obj) => fs.writeFileSync(file(name), JSON.stringify(obj));
  const build = (input, output, ...args) => {
    const r = run('fast:build', file(input), file(output), '--workspace', file('ws-' + output), ...args);
    assert.equal(r.status, 0, r.stderr);
    return extractPortableProject(fs.readFileSync(file(output), 'utf8'));
  };
  const pages = ['p1','p2','p3'].map(id => ({ id, role:'summary', keyLine:'经营简报' }));
  Object.assign(pages[1], {
    readerTask:'签约和带看各有多少？', evidenceReason:'并列核对两个不同指标', selectionNote:'区域详情留备查',
    data:[{label:'签约',value:'30',unit:'家'}, {label:'带看',value:'30',unit:'家',highlight:true}],
  });
  write('base.json', { title:'指标核验', audience:'经营负责人', goal:'核对结果', pages });
  const lint = run('outline:lint', file('base.json'), '--md', file('plan.md'));
  assert.equal(lint.status, 0, lint.stderr);
  const md = fs.readFileSync(file('plan.md'),'utf8');
  for (const field of ['经营负责人','核对结果',pages[1].readerTask,pages[1].evidenceReason,pages[1].selectionNote]) assert.ok(md.includes(field));
  let p = build('base.json','base.html');
  const edit = props => {
    const r = applyEditCommand(p, { slideId:'p2', ...props });
    assert.ok(r.ok, JSON.stringify(r.conflicts));
    p = r.project;
  };
  edit({type:'text',elementId:'m-value-1',text:'31 家',resetRuns:true});
  const values = () => Object.fromEntries(p.slides[1].elements.map(e => [e.id,e.text]));
  for (const v of p.slides[1].layoutVariants) {
    edit({type:'switch-layout',layoutId:v.id});
    const els = values();
    if (v.id === 'bento-grid') assert.deepEqual([els['v-bento-rkpi-val-0'],els['v-bento-hval']],['31 家','30 家']);
    else if (v.id === 'split-focus') assert.deepEqual([els['v-split-pg-val-0'],els['v-split-pg-val-1'],els['v-split-skv']],['31 家','30 家','30 家']);
    else assert.deepEqual([els['m-value-1'],els['m-value-2']],['31 家','30 家']);
  }
  edit({type:'switch-layout',layoutId:'split-focus'});
  edit({type:'text',elementId:'v-split-skv',text:'32 家',resetRuns:true});
  assert.equal(values()['v-split-pg-val-1'],'32 家');
  assert.deepEqual(p.slides[1].semanticPage.data.map(d=>d.value),['31','32']);
  p.editorState.slideOrder=['p3','p1','p2'];
  write('edited.json',p);
  const reopened=build('edited.json','edited.html','--pptx',file('edited.pptx'));
  assert.deepEqual(reopened.slides[1].semanticPage.data.map(d=>d.value),['31','32']);
  const zip=await JSZip.loadAsync(fs.readFileSync(file('edited.pptx')));
  const slides=await Promise.all(Object.keys(zip.files).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).map(k=>zip.file(k).async('string')));
  assert.ok(slides.some(x=>x.includes('31') && x.includes('32') && x.includes('签约') && x.includes('带看')));
  write('patch.json',{pages:[{...pages[1],keyLine:'更新后'}, {id:'p4',after:'p2',keyLine:'新增页'}]});
  for (const [only,ids] of [['p2',['p3','p1','p2']],['p2,p4',['p3','p1','p2','p4']]]) {
    const merged=build('patch.json','merged.html','--merge-from',file('edited.html'),'--only',only);
    assert.deepEqual(merged.slides.map(s=>s.slideId),ids);
    assert.equal(merged.slides.find(s=>s.slideId==='p2').semanticPage.keyLine.text,'更新后');
  }
  const original = {title:'指标核验',copyMode:'locked-copy',pages};
  write('locked.json',original);
  const locked = build('base.json','locked.html','--base',file('locked.json'));
  assert.equal(locked.requirements.copyMode,'locked-copy');
  const blocked=run('fast:build',file('patch.json'),file('forbidden.html'),'--merge-from',file('locked.html'),'--only','p2');
  assert.notEqual(blocked.status,0);
  assert.match(blocked.stderr,/锁稿/);
  assert.ok(!fs.existsSync(file('forbidden.html')));

  const manual=structuredClone(locked);
  delete manual.requirements.copyMode;
  const title=manual.slides[0].elements.find(e=>e.id==='title');
  title.manualStyle={color:'#654321'};
  title.style.color=title.manualStyle.color;
  title.bounds[0]+=7;
  title.manualBounds=true;
  write('manual.json',manual);
  build('manual.json','manual.html');
  write('update.json',{pages:[{...pages[0],keyLine:'更新标题'}]});
  const updated=build('update.json','updated.html','--merge-from',file('manual.html'),'--only','p1');
  const headline=updated.slides[0].elements.find(e=>e.id==='title');
  assert.deepEqual(headline.bounds,title.bounds);
  assert.equal(headline.style.color,title.manualStyle.color);
  assert.equal(headline.text,'更新标题');
  assert.deepEqual(updated.slides[1],manual.slides[1]);
  fs.writeFileSync(file('invalid.html'),'<html></html>');
  for(const bad of ['absent.html','invalid.html']){
    const before=fs.readFileSync(file('merged.html'));
    const r=run('fast:build',file('patch.json'),file('merged.html'),'--merge-from',file(bad),'--workspace',file('unused'));
    assert.notEqual(r.status,0);
    assert.ok(r.stderr.includes(file(bad)));
    assert.deepEqual(fs.readFileSync(file('merged.html')),before);
    assert.ok(!fs.existsSync(file('unused')));
  }
});
