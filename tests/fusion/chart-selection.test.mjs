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
  const dialog = page.getByRole("dialog", { name: "编辑图表数据" });
  assert.equal(await dialog.count(), 1);
  await dialog.getByText("取消").click();
  assert.equal(await page.locator('#deck [contenteditable=true]').count(), 0);
  await panel.getByText('进入内部编辑', { exact: true }).click();
  await element('lc-title').click();
  assert.match(await panel.innerText(), /文字排版/);
  await panel.getByText('返回整体', { exact: true }).click();
  assert.equal(await box.getAttribute('data-chart'), 'lc-panel');
  assert.deepEqual(await read(), project);
  assert.equal(await page.locator('#fusion-save-state[data-state=dirty]').count(), 0);

  await panel.getByText('数据', { exact: true }).click();
  const cell = dialog.getByLabel('第5行第2列');
  await cell.fill('');
  assert.ok(await dialog.getByText('应用', { exact: true }).isDisabled());
  await cell.fill('104%');
  assert.match(await dialog.innerText(), /最大缺口 2月 8 个百分点/);
  assert.deepEqual(await read(), project);
  await dialog.getByText('应用', { exact: true }).click();
  const updated = (await read()).slides[0];
  assert.equal(updated.semanticPage.lineChart.series[0].values[4], 104);
  assert.ok(updated.chartReviewPending);
  for (const v of updated.layoutVariants) {
    const get = id => v.elements.find(e => e.id === id);
    assert.equal(get('lc-vl-1-5').text, '104%');
    assert.ok(get('lc-gap-2') && !get('lc-gap-5'));
    assert.equal(get('lc-target').text, '100%');
    assert.ok((get('lc-dot-1-5') || get('lc-cb-5')).bounds[1] < get('lc-target-line').bounds[1]);
  }
  await page.locator('#fusion-undo').click();
  assert.deepEqual((await read()).slides[0].semanticPage.lineChart, slide.semanticPage.lineChart);

  await element('lc-panel').click({ position: { x: 10, y: 10 } });
  const settings = page.getByRole('dialog', { name: '图表设置' });
  await panel.getByText('重点', { exact: true }).click();
  await settings.getByLabel('自动规则').selectOption('range-end');
  assert.match(await settings.innerText(), /7月 至 12月/);
  await settings.getByText('应用', { exact: true }).click();
  const closing = (await read()).slides[0];
  assert.deepEqual(closing.semanticPage, slide.semanticPage);
  assert.ok(closing.layoutVariants.every(v => v.elements.some(e => e.id === 'lc-range')));
  await panel.getByText('布局', { exact: true }).click();
  await settings.getByLabel('宽度').fill('500');
  assert.ok(await settings.getByText('应用', { exact: true }).isDisabled());
  await settings.getByText('取消', { exact: true }).click();
  assert.deepEqual((await read()).slides[0], closing);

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
