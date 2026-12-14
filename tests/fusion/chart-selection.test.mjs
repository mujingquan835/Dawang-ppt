import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { boundLineChart } from '../../skills/dawang-ppt/project/src/fusion/editor/chart-selection.mjs';

test('月报图表在离线工作台整组选中，内部编辑可退出，绑定缺失时放弃识别', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chart-selection-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'outline.json'), html = path.join(dir, 'report.html');
  const values = [104, 92, 112, 106, 84, 115, 108, 111, 119, 114, 121, 126];
  const lineChart = {
    title: '月度完成率', unit: '%', emphasis: { mode: 'shortfall' },
    categories: values.map((_, i) => (i + 1) + '月'),
    series: [{ name: '实际', values }, { name: '目标', dashed: true, values: values.map(() => 100) }],
  };
  fs.writeFileSync(input, JSON.stringify({
    title: '合成月报', palette: 'blue-gold', audience: '负责人', goal: '比较月份', throughLine: '五月缺口最大',
    pages: [{ id: 'chart', role: 'analysis', keyLine: '五月缺口最大', order: ['lineChart'], lineChart }],
  }));
  const result = spawnSync(process.execPath, ['skills/dawang-ppt/scripts/dawang.mjs', 'fast:build', input, html,
    '--workspace', path.join(dir, 'ws')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true });
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(html).href);
  await page.evaluate(() => window.__fusionEditor.ready());
  const read = () => page.evaluate(() => window.__fusionEditor.getProject());
  const project = await read(), slide = project.slides[0];
  const element = id => page.locator('#deck > .active [data-fusion-element="' + id + '"]');
  const box = page.locator('#deck .fusion-selection');
  const panel = page.locator('#fusion-inspector');
  for (const id of ['lc-panel', 'lc-seg-4', 'lc-dot-1-5', 'lc-cat-5', 'lc-vl-1-5']) {
    await element(id).click(id === 'lc-panel' ? { position: { x: 10, y: 10 } } : {});
    assert.equal(await box.getAttribute('data-chart'), 'lc-panel');
    assert.match(await panel.innerText(), /折线图/);
  }
  await element('lc-vl-1-5').dblclick();
  assert.equal(await page.locator('#deck [contenteditable=true]').count(), 0);
  await panel.getByText('进入内部编辑', { exact: true }).click();
  await element('lc-title').click();
  assert.match(await panel.innerText(), /文字排版/);
  await panel.getByText('返回整体', { exact: true }).click();
  assert.equal(await box.getAttribute('data-chart'), 'lc-panel');
  assert.deepEqual(await read(), project);
  assert.equal(await page.locator('#fusion-save-state[data-state=dirty]').count(), 0);

  const resolve = () => boundLineChart(project, slide, slide.elements);
  const { frame } = resolve();
  const region = project.contentPlan.slides[0].regions.find(r => r.zoneId === 'lineChart');
  for (const [target, key, replacement] of [
    [slide, 'semanticPage', undefined], [frame, 'chartMemberIds', undefined],
    [frame, 'chartMemberIds', [...frame.chartMemberIds, 'missing']],
    [region, 'bindings', []], [region, 'bindings', region.bindings.map(() => region.bindings[0])],
  ]) {
    const original = target[key];
    target[key] = replacement;
    assert.equal(resolve(), null);
    target[key] = original;
  }
});
