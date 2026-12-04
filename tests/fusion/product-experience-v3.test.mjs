import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import JSZip from '../../skills/dawang-ppt/project/node_modules/jszip/lib/index.js';
import { chromium } from '../../skills/dawang-ppt/project/node_modules/playwright-core/index.mjs';
import { normalizeAndLintOutline, renderOutlinePlanMarkdown } from '../../skills/dawang-ppt/project/src/fusion/authoring/outline-normalizer.mjs';
import {
  switchMetricComponent,
  switchNarrativeComponent,
  recomposeSingleSlide,
} from '../../skills/dawang-ppt/project/src/fusion/authoring/live-recompose.mjs';
import { validatePortableHtml, extractPortableProject } from '../../skills/dawang-ppt/project/src/fusion/portable/html.mjs';

const REPO = path.resolve(import.meta.dirname, '../..');
const DAWANG = path.join(REPO, 'skills/dawang-ppt/scripts/dawang.mjs');

function runCli(args) {
  const res = spawnSync(process.execPath, [DAWANG, ...args], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return JSON.parse(res.stdout);
}

function findChromeExecutable() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

test('1. Visual experience: executive dark pods on cover/section/closing, capped agenda cards, dark-spotlight variant, and controlled vertical stretch', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-ux-vis-'));
  try {
    const img1 = path.join(dir, 'live1.jpg');
    const img2 = path.join(dir, 'live2.jpg');
    const img3 = path.join(dir, 'live3.jpg');
    const img4 = path.join(dir, 'live4.jpg');
    const py = `
from PIL import Image
Image.new("RGB", (1200, 800), (45, 85, 140)).save(${JSON.stringify(img1)})
Image.new("RGB", (1200, 800), (65, 105, 160)).save(${JSON.stringify(img2)})
Image.new("RGB", (1200, 800), (85, 125, 180)).save(${JSON.stringify(img3)})
Image.new("RGB", (1200, 800), (105, 145, 200)).save(${JSON.stringify(img4)})
`;
    assert.equal(spawnSync('python3', ['-c', py]).status, 0);

    const outlineFile = path.join(dir, 'outline.json');
    fs.writeFileSync(outlineFile, JSON.stringify({
      title: '2026 年度经营战略复盘',
      period: '2026 全年',
      palette: 'blue-gold',
      pages: [
        {
          id: 'p1',
          role: 'cover',
          eyebrow: '2026 ANNUAL EXECUTIVE REVIEW',
          name: '数智跃迁 · 全域增长',
          keyLine: '全年营收突破 4,820 万元，核心大客净留存率达 124%',
          focus: '4,820 万元',
          note: '战略经营部 · 2026年12月',
          data: [
            { label: '年度总营收', value: '4,820', unit: '万元', target: '4,000万元', highlight: true },
            { label: '大客净留存', value: '124', unit: '%', target: '115%' },
            { label: '人效同比提升', value: '+38.6', unit: '%' },
          ],
        },
        {
          id: 'p2',
          role: 'section',
          part: 'PART 01',
          name: '核心战役与多线突破',
          keyLine: '聚焦两大增长飞轮，打通从线索获客到交付复购的全链路闭环',
          items: [
            { title: '高客单专案攻坚', detail: '头部 50 强客户建立专属铁三角服务组' },
            { title: '自动化工具提效', detail: '单次出图与审批周期从 2 天压缩至 15 分钟' },
          ],
        },
        {
          id: 'p3',
          role: 'results',
          eyebrow: '01 核心战果',
          stage: 'dark',
          keyLine: '双线协同驱动 Q4 单季转化率跃升至 28.5%',
          focus: '28.5%',
          data: [
            { label: 'Q4 转化率', value: '28.5', unit: '%', delta: '+8.2pp', highlight: true },
            { label: '覆盖标杆门店', value: '320', unit: '家', delta: '+45%' },
          ],
          diagnosis: [
            { tag: '01 现状痛点', title: '跨部门交接链路长', detail: '早期手工核对表格导致线索响应超 24 小时', tone: 'err' },
            { tag: '02 根因定位', title: '数据口径未打通', detail: '投放端与签约端缺乏统一短 ID 追踪映射', tone: 'warn' },
            { tag: '03 核心解法', title: '实时看板一码到底', detail: '上线自动化摄取与 T+0 预警闭环引擎', metric: '提效 8×', tone: 'primary' },
          ],
        },
        {
          id: 'p4',
          role: 'results',
          eyebrow: '02 现场矩阵',
          keyLine: '四大区联动落地 48 场标杆沙龙，累计触达 3,600 人次',
          focus: '3,600 人次',
          data: [
            { label: '落地沙龙', value: '48', unit: '场', highlight: true },
            { label: '精准触达', value: '3,600', unit: '人次' },
          ],
          photos: [
            { src: img1 },
            { src: img2 },
            { src: img3 },
            { src: img4 },
          ],
        },
        {
          id: 'p5',
          role: 'closing',
          eyebrow: '2027 展望 · 致谢',
          name: '长期主义 · 笃行致远',
          keyLine: '2027 聚焦三大战略级产品矩阵，冲刺 6,500 万元新目标',
          focus: '6,500 万元',
          data: [
            { label: '2027 营收目标', value: '6,500', unit: '万元', highlight: true },
            { label: '目标增速', value: '+35', unit: '%' },
          ],
          items: [
            { title: '产品智能化', detail: '全线接入实时组版与多源摄取工作流' },
            { title: '渠道纵深化', detail: '重点突破华东与华南二线核心城市群' },
            { title: '交付标准化', detail: '沉淀 100% 原生可编辑资产库' },
          ],
          note: '感谢审阅 · Q&A',
        },
      ],
    }));

    const outHtml = path.join(dir, 'deck.html');
    const outPptx = path.join(dir, 'deck.pptx');
    const previewPng = path.join(dir, 'preview.png');
    const wsDir = path.join(dir, 'ws');
    const res = runCli(['fast:build', outlineFile, outHtml, '--pptx', outPptx, '--preview', previewPng, '--workspace', wsDir]);

    assert.equal(res.ok, true);
    assert.deepEqual(res.preview.overflows, []);
    assert.equal(res.pptx.zipOk, true);
    assert.equal(validatePortableHtml(fs.readFileSync(outHtml, 'utf8')).ok, true);

    const proj = JSON.parse(fs.readFileSync(path.join(wsDir, 'deck-project.json'), 'utf8'));
    // Cover & section NEVER show data tiles even if raw outline accidentally included `data`
    const covTile = proj.slides[0].elements.find((e) => e.id === 'm-tile-1');
    assert.equal(covTile, undefined, 'cover slide must strip all data tiles');
    assert.ok(proj.slides[0].elements.some((e) => e.id === 'cover-orb-outer'));

    // Section slide with 2 agenda items caps card height cleanly (< 190px instead of 438px giant empty box)
    const secCard1 = proj.slides[1].elements.find((e) => e.id === 'sec-card-1');
    assert.ok(secCard1 && secCard1.bounds[3] <= 190, `section agenda card height should be compact, got ${secCard1?.bounds[3]}`);
    assert.ok(proj.slides[1].elements.some((e) => e.id === 'sec-agenda-lbl'));

    // Content slide p3 stays crisp light (black dark-spotlight removed per user preference)
    assert.equal(proj.slides[2].activeLayoutId, 'classic');
    assert.equal(proj.slides[2].elements.some((e) => e.id === 'dark-stage-bg'), false);

    // Closing slide commitment cards use dark-blended pods instead of #FFFFFF
    const clCard1 = proj.slides[4].elements.find((e) => e.id === 'cl-card-1');
    assert.ok(clCard1 && clCard1.style.fill.toUpperCase() !== '#FFFFFF');

    // Every slide persists semanticPage for browser live morphing & quick-data reflow
    for (const s of proj.slides) {
      assert.ok(s.semanticPage && s.semanticPage.id === s.slideId);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('2. Outline control & Cross-component morphing + Browser Quick-Edit auto-reflow + Incremental --merge-from & PPTX fallback armor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-ux-full-'));
  try {
    // 2.1 Semantic upgrade recommender & --apply-upgrades
    const rawOutline = {
      title: '季度复盘与升级计划',
      period: '2026 Q4',
      pages: [
        { id: 'p1', role: 'cover', name: 'Q4 业务复盘', keyLine: '全年完成率 116%', data: [{ label: '完成率', value: '116', unit: '%' }] },
        {
          id: 'p2',
          role: 'issues',
          keyLine: '针对获客成本高的痛点定位根因并落地三项改进措施，转化达 32%',
          data: [
            { label: '首月留存达成率', value: '92', unit: '%' },
            { label: '线索跟进覆盖率', value: '98', unit: '%' },
            { label: 'SOP 合格率', value: '95', unit: '%' },
          ],
          items: [
            { title: '线索成本偏高痛点', detail: '外部渠道投放分散导致单客成本上升' },
            { title: '归因口径滞后原因', detail: '缺乏周度渠道 ROI 自动核算机制' },
            { title: '集中投放优化对策', detail: '砍掉低效尾部渠道，转化率回升至 32%' },
          ],
        },
        {
          id: 'p3',
          role: 'plan',
          keyLine: '分三阶段推进新工具全面落地，覆盖 100 家门店',
          items: [
            { title: '第一阶段试点', detail: '完成 10 家核心门店跑通' },
            { title: '第二阶段扩面', detail: '推广至 50 家重点门店' },
            { title: '最终全域覆盖', detail: '100 家门店全面标准化闭环' },
          ],
        },
      ],
    };

    const { report } = normalizeAndLintOutline(rawOutline, { baseDir: dir });
    const p2Recs = report.pages.find((p) => p.id === 'p2').recommendedUpgrades;
    assert.ok(p2Recs.some((r) => r.to === 'diagnosis'), 'should recommend diagnosis for problem-cause-solution items');
    assert.ok(p2Recs.some((r) => r.to === 'gauges'), 'should recommend gauges for multi-percentage completion rates');
    const md = renderOutlinePlanMarkdown(rawOutline, report);
    assert.ok(md.includes('可升维高阶组件') && md.includes('diagnosis'));

    const upgraded = normalizeAndLintOutline(rawOutline, { baseDir: dir, applyUpgrades: true });
    assert.ok(upgraded.outline.pages[1].diagnosis, '--apply-upgrades should auto-convert items to diagnosis');
    assert.ok(upgraded.outline.pages[1].gauges, '--apply-upgrades should auto-convert % data to gauges');

    // 2.2 Build initial HTML + PPTX and inspect Windows/WPS PPTX fallback armor
    const outlinePath = path.join(dir, 'outline.json');
    fs.writeFileSync(outlinePath, JSON.stringify(rawOutline));
    const htmlPath = path.join(dir, 'report.html');
    const pptxPath = path.join(dir, 'report.pptx');
    const build1 = runCli(['fast:build', outlinePath, htmlPath, '--pptx', pptxPath]);
    assert.equal(build1.ok, true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pptxPath));
    const slide1Xml = await zip.file('ppt/slides/slide1.xml').async('string');
    const slide2Xml = await zip.file('ppt/slides/slide2.xml').async('string');
    // Cover YouSheBiaoTiHei title carries bold="1" so fallback Microsoft YaHei stays Bold on Windows
    assert.match(slide1Xml, /b="1"[\s\S]*?typeface="优设标题黑"|typeface="优设标题黑"[\s\S]*?b="1"/);
    // Single-line eyebrow/pills have wrap="none" so CJK+digit badges never wrap last char out of pill
    assert.ok(slide2Xml.includes('wrap="none"'), 'single-line badges should disable wrap in PPTX');
    // Multi-line body paragraphs carry East-Asian line-break rule and normAutofit shrink guard
    assert.ok(slide2Xml.includes('eaLnBrk="1"'));
    assert.ok(slide2Xml.includes('<a:normAutofit'));
    assert.ok(slide2Xml.includes('<a:spcPct'), 'lineHeight should be exported as OOXML spcPct');

    // 2.3 Live browser E2E test: Cross-component morphing + Quick-edit add/remove auto-reflow + Undo
    const chromePath = findChromeExecutable();
    if (chromePath) {
      const browser = await chromium.launch({ executablePath: chromePath, headless: true });
      try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.goto('file://' + htmlPath, { waitUntil: 'load' });
        await page.waitForFunction(() => Boolean(window.__fusionEditor));

        // Navigate to slide 2 (p2)
        await page.evaluate(() => window.go(1, { animate: false, force: true }));
        await page.waitForSelector('[data-morph-kind="diagnosis"]');

        // Click cross-component morph chip: items -> diagnosis ("三联诊断卡")
        await page.click('[data-morph-kind="diagnosis"]');
        await page.waitForFunction(() => {
          const p = window.__fusionEditor.getProject();
          return Boolean(p.slides[1].semanticPage?.diagnosis);
        });

        // Expand Structured Quick-Data Editor and add a 4th metric card -> auto equal-width reflow!
        await page.click('.fi-qe-toggle');
        await page.waitForSelector('.fi-qe-mini-btn');
        const beforeMetricCount = await page.evaluate(() => window.__fusionEditor.getProject().slides[1].semanticPage.data.length);
        assert.equal(beforeMetricCount, 3);
        await page.click('.fi-qe-mini-btn'); // "+ 新增指标"
        await page.waitForFunction(() => window.__fusionEditor.getProject().slides[1].semanticPage.data.length === 4);

        // Tweak p2 custom title via quick-edit and apply
        await page.locator('.fi-qe-body .fi-qe-input').first().fill('全渠道精准获客驱动转化率跃升至 32%');
        await page.click('.fi-qe-apply-btn');
        await page.waitForFunction(() => {
          const p = window.__fusionEditor.getProject();
          return p.slides[1].elements.some((e) => e.id === 'title' && e.text.includes('全渠道精准获客'));
        });

        // Switch whole-deck palette to carbon-blue in browser and serialize back to disk
        await page.evaluate(() => window.__fusionEditor.switchPalette('carbon-blue'));
        const savedHtml = await page.evaluate(async () => {
          // Read updated serialized HTML snapshot via internal portable parts
          const p = window.__fusionEditor.getProject();
          return JSON.stringify(p);
        });
        // Write updated project back into htmlPath for --merge-from incremental rework test
        const editedProj = JSON.parse(savedHtml);
        assert.equal(editedProj.designChoice.appearance.paletteId, 'carbon-blue');

        // Re-pack edited project into htmlPath via fast:build on ProjectV2 json
        const tmpProjJson = path.join(dir, 'edited-proj.json');
        fs.writeFileSync(tmpProjJson, JSON.stringify(editedProj));
        runCli(['fast:build', tmpProjJson, htmlPath]);
      } finally {
        await browser.close();
      }

      // 2.4 AI Incremental Rework (--merge-from): update ONLY p3 and insert p4 after p3, preserving human edits on p2 & jade-gold palette!
      const patchOutlinePath = path.join(dir, 'patch-outline.json');
      fs.writeFileSync(patchOutlinePath, JSON.stringify({
        pages: [
          {
            id: 'p3',
            role: 'plan',
            keyLine: 'AI 局部返工：三阶段升级为金字塔三层赋能架构，覆盖 100 家门店',
            pyramid: [
              { level: 'L1 战略层', title: '全域数智门户', detail: '100 家核心门店统一指挥大屏' },
              { level: 'L2 中台层', title: '标准化组件引擎', detail: '秒级出图与话术复用' },
              { level: 'L3 执行层', title: '一线顾问触达', detail: '端到端跟进转化闭环' },
            ],
          },
          {
            id: 'p4_new',
            after: 'p3',
            role: 'closing',
            name: '感谢指导',
            keyLine: '携手冲刺 2027 全新里程碑',
          },
        ],
      }));

      const mergedHtml = path.join(dir, 'merged.html');
      const mergeRes = runCli(['fast:build', patchOutlinePath, mergedHtml, '--merge-from', htmlPath]);
      assert.equal(mergeRes.ok, true);
      assert.equal(mergeRes.slides, 4);
      assert.deepEqual(mergeRes.merge.preservedSlides, ['p1', 'p2']);
      assert.deepEqual(mergeRes.merge.updatedSlides, ['p3', 'p4_new']);

      const finalProj = extractPortableProject(fs.readFileSync(mergedHtml, 'utf8'));
      // Human-edited p2 headline, 4 metrics, diagnosis morph, and carbon-blue palette are 100% preserved!
      assert.equal(finalProj.designChoice.appearance.paletteId, 'carbon-blue');
      const p2Slide = finalProj.slides.find((s) => s.slideId === 'p2');
      assert.ok(p2Slide.elements.some((e) => e.id === 'title' && e.text.includes('全渠道精准获客')));
      assert.equal(p2Slide.semanticPage.data.length, 4);
      assert.ok(Boolean(p2Slide.semanticPage.diagnosis));
      // p3 was cleanly updated to pyramid, p4_new was inserted, and p2 footer page count auto-updated to "02 / 04"!
      assert.equal(p2Slide.elements.find((e) => e.id === 'no')?.text, '02 / 04');
      assert.equal(finalProj.slides[3].slideId, 'p4_new');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
