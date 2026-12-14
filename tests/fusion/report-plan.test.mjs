import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAndLintOutline, renderOutlinePlanMarkdown } from '../../skills/dawang-ppt/project/src/fusion/authoring/outline-normalizer.mjs';

function sample() {
  return {
    audience: '项目组', goal: '决定试点', throughLine: '先对账再试点', openingLine: '今天定范围',
    reportPlan: {
      budgetSeconds: 90, required: ['进度'],
      materials: [
        { id: '进度', source: '日报', use: '必讲', page: 'a', evidence: '尚未核对', reason: '确定范围' },
        { id: '方案', source: '建议', use: '略讲', page: 'b', evidence: '试点', reason: '交代动作' },
        { id: '名单', source: '台账', use: '备查', reason: '只在追问时展开' }
      ]
    },
    pages: ['a','b'].map((id,i) => ({
      id, role: 'analysis', keyLine: i ? '先试点' : '尚未核对', readerTask: '怎么办', evidenceReason: '看台账',
      items: [{ title: i ? '试点' : '尚未核对' }],
      talk: { chapter: i ? '决策' : '现状', claim: id, seconds: 40,
        ...(i ? { action: '请确定试点' } : { bridge: '下一步试点选在哪？' }) }
    }))
  };
}
const lint = o => normalizeAndLintOutline(o).report;
test('planned report shares review with Markdown and respects arbitrary budgets', () => {
  const o = sample(), r = lint(o);
  assert.equal(r.reportPlan.remainingSeconds,10);
  assert.equal(r.reportPlan.blocked,false);
  assert.deepEqual(r.warnings.filter(w=>w.code.startsWith('plan-')),[]);
  const md = renderOutlinePlanMarkdown(o,r);
  for (const s of ['标题顺读','台账','请确定试点','下一步试点选在哪','先对账再试点']) assert.ok(md.includes(s));
  delete o.reportPlan;
  assert.equal(lint(o).reportPlan,undefined);
});
for (const [code, change, blocked] of [
  ['required',o=>o.reportPlan.materials.shift(),true],
  ['required',o=>o.reportPlan.materials[0].use='备查',true],
  ['evidence',o=>o.pages[0].items=[],true],
  ['destination',o=>o.reportPlan.materials[0].page='gone',true],
  ['repeat',o=>o.pages[1].talk.claim='a'],
  ['repeat',o=>o.pages[1].keyLine='尚未核对！'],
  ['cause',o=>o.pages[0].talk.bridge='这导致客户流失'],
  ['budget',o=>o.reportPlan.budgetSeconds=65],
  ['timing',o=>o.pages[0].talk.seconds=-1],
  ['bridge',o=>delete o.pages[0].talk.bridge],
  ['action',o=>delete o.pages[1].talk.action],
  ['material',o=>o.reportPlan.materials.push(null)],
  ['orphan',o=>o.reportPlan.materials.splice(1,1)]
]) test('plan-'+code+' '+change,()=>{
  const o=sample(); change(o);
  const r=lint(o);
  assert.ok(r.warnings.some(w=>w.code==='plan-'+code));
  if (blocked) assert.ok(r.reportPlan.blocked);
});

test('a numeric fragment cannot match part of another figure',()=>{
  const o=sample();
  o.pages[0].items=[{title:'168 天'}];
  o.reportPlan.materials[0].evidence='68 天';
  assert.ok(lint(o).reportPlan.blocked);
});
test('multi-row evidence covers every cited row, no time limit is assumed',()=>{
  const o=sample();
  delete o.reportPlan.budgetSeconds;
  o.pages[0].table={columns:['名称','件数'],rows:[['甲','12'],['乙','13']]};
  o.reportPlan.materials[0].evidence=['甲 12','乙 13'];
  assert.equal(lint(o).reportPlan.blocked,false);
  assert.equal(lint(o).reportPlan.remainingSeconds,null);
  o.pages[0].table.rows.pop();
  assert.ok(lint(o).reportPlan.blocked);
});
test('fast build protects existing output and workspace if a required item disappears',async t=>{
  const fs=await import('node:fs');
  const {spawnSync}=await import('node:child_process');
  const dir=fs.mkdtempSync((await import('node:os')).tmpdir()+'/report-plan-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const o=sample();
  o.reportPlan.materials.shift();
  fs.writeFileSync(dir+'/input.json',JSON.stringify(o));
  fs.writeFileSync(dir+'/saved.html','prior');
  const cli=new URL('../../skills/dawang-ppt/scripts/dawang.mjs',import.meta.url);
  const run=spawnSync(process.execPath,[(await import('node:url')).fileURLToPath(cli),'fast:build',dir+'/input.json',dir+'/saved.html','--workspace',dir+'/ws'],{encoding:'utf8'});
  assert.equal(run.status,1);
  assert.ok(JSON.parse(run.stdout).outlineLint.reportPlan.blocked);
  assert.equal(fs.readFileSync(dir+'/saved.html','utf8'),'prior');
  assert.equal(fs.existsSync(dir+'/ws/deck-project.json'),false);
});
test('a blocked lint can write review feedback but not overwrite the outline',async t=>{
  const fs=await import('node:fs');
  const {spawnSync}=await import('node:child_process');
  const dir=fs.mkdtempSync((await import('node:os')).tmpdir()+'/report-plan-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const o=sample();
  o.reportPlan.required.push('未登记');
  const file=dir+'/input.json', original=JSON.stringify(o);
  fs.writeFileSync(file,original);
  const cli=new URL('../../skills/dawang-ppt/scripts/dawang.mjs',import.meta.url);
  const r=spawnSync(process.execPath,[(await import('node:url')).fileURLToPath(cli),'outline:lint',file,'--md',dir+'/plan.md','--write'],{encoding:'utf8'});
  assert.equal(r.status,1);
  assert.match(fs.readFileSync(dir+'/plan.md','utf8'),/必讲未落实：未登记/);
  assert.equal(fs.readFileSync(file,'utf8'),original);
});
