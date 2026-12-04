import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import JSZip from '../../skills/dawang-ppt/project/node_modules/jszip/lib/index.js';
import { chromium } from '../../skills/dawang-ppt/project/node_modules/playwright-core/index.mjs';
import { sampleSvgPath } from '../../skills/dawang-ppt/project/src/fusion/export/svg-path.mjs';
import { ICONS } from '../../skills/dawang-ppt/project/src/fusion/authoring/icons.mjs';
import { extractPortableProject } from '../../skills/dawang-ppt/project/src/fusion/portable/html.mjs';
import { applyEditCommand } from '../../skills/dawang-ppt/project/src/fusion/editor/commands.mjs';
import { applyPaletteToProject, REPORT_PALETTES } from '../../skills/dawang-ppt/project/src/fusion/editor/palette-switch.mjs';
import { recomposeSingleSlide, switchNarrativeComponent } from '../../skills/dawang-ppt/project/src/fusion/authoring/live-recompose.mjs';

const REPO = path.resolve(import.meta.dirname, '../..');
const DAWANG = path.join(REPO, 'skills/dawang-ppt/scripts/dawang.mjs');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function runCli(args) {
  const res = spawnSync(process.execPath, [DAWANG, ...args], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return JSON.parse(res.stdout);
}

test('Issue 1.1: sampleSvgPath handles compact arc flags, F.6.5 precision, mixed subpaths, and xMidYMid meet scaling', () => {
  // Compact relative arc flags (00-14.5-4.5) in icons.mjs
  for (const [name, d] of Object.entries(ICONS)) {
    const res = sampleSvgPath(d, [0, 0, 24, 24], [10, 20, 48, 48]);
    assert.ok(res.points.length >= 4, `icon ${name} should sample >= 4 points`);
    for (const pt of res.points) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `icon ${name} has NaN/Inf coordinate`);
    }
    if (name === 'check') {
      const closes = res.points.filter((p) => p.close).length;
      const moves = res.points.filter((p) => p.move).length;
      assert.equal(moves, 2, 'check icon has 2 subpaths (circle + tick)');
      assert.equal(closes, 1, 'check icon closes circle only, leaving tick open');
    }
  }

  // Exact full-circle diameter arc (no NaN from lambda > 1 rounding)
  const r = 64;
  const c = 80;
  const fullCircle = `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c} ${c + r} A ${r} ${r} 0 1 1 ${c} ${c - r}`;
  const circleSample = sampleSvgPath(fullCircle, [0, 0, 160, 160], [0, 0, 160, 160]);
  assert.ok(circleSample.points.length >= 50);
  assert.ok(circleSample.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.equal(circleSample.points.some((p) => p.close), false);

  // Non-square aspect preserveAspectRatio="xMidYMid meet"
  const arrowSample = sampleSvgPath('M4,4 L24,24 L4,44', [0, 0, 28, 48], [0, 0, 56, 48]);
  assert.equal(arrowSample.scale, 1);
  assert.equal(arrowSample.points[0].x, 18); // (56 - 28)/2 + 4
});

test('Issue 1.2: Headless & Browser IR->PPTX exports non-empty valid custGeom for gauges, lineChart, radar, orbit, section chevrons, and icons', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-vec-fix-'));
  try {
    const outlinePath = path.join(dir, 'outline.json');
    fs.writeFileSync(outlinePath, JSON.stringify({
      title: '矢量几何导出回归验收',
      period: '2026 Q4',
      palette: 'blue-gold',
      pages: [
        {
          id: 'p1',
          role: 'cover',
          name: '矢量导出全覆盖测试',
          keyLine: '验证图表、仪表盘、雷达图、飞轮与图标原生矢量导出',
        },
        {
          id: 'p2',
          role: 'section',
          part: 'PART 01',
          name: '核心组件矢量专项',
          keyLine: '覆盖章节箭头与流程图标',
          items: [
            { title: '章节项一', detail: '含右侧矢量 chevron 箭头' },
            { title: '章节项二', detail: '验证开放路径不自动闭合' },
          ],
        },
        {
          id: 'p3',
          role: 'results',
          eyebrow: '01 仪表与图标',
          keyLine: '环形达成率平均 84%，核心指标全量达成',
          data: [
            { label: '年度营收', value: '482', unit: '万元', highlight: true },
            { label: '续费金额', value: '120', unit: '万元' },
          ],
          gauges: {
            title: '达成率仪表盘',
            items: [
              { label: '营收达成', pct: 75, value: '75%', highlight: true },
              { label: '覆盖率', pct: 100, value: '100%' },
            ],
          },
        },
        {
          id: 'p4',
          role: 'results',
          eyebrow: '02 趋势与雷达',
          keyLine: '趋势面积图与五维能力雷达完整导出原生可编辑路径',
          lineChartStyle: 'area',
          lineChart: {
            title: '季度趋势面积图',
            categories: ['Q1', 'Q2', 'Q3', 'Q4'],
            series: [{ name: '增速', values: [18, 24, 31, 42] }],
          },
          radar: {
            title: '五维成熟度评估',
            items: [
              { label: '效率', value: 92 },
              { label: '体验', value: 88 },
              { label: '稳定', value: 95 },
              { label: '安全', value: 86 },
              { label: '复用', value: 90 },
            ],
          },
        },
        {
          id: 'p5',
          role: 'actions',
          eyebrow: '03 飞轮闭环',
          keyLine: '生态飞轮外环与流程连接箭头精准导出',
          orbit: {
            title: '增长飞轮',
            center: { title: 'AI 引擎', sub: '核心闭环' },
            nodes: [
              { title: '摄取', detail: '多源资产统一入库' },
              { title: '组版', detail: '确定性组件编排' },
              { title: '精修', detail: '离线工作台调优' },
              { title: '交付', detail: '原生双端同步导出' },
            ],
          },
        },
      ],
    }));

    const htmlPath = path.join(dir, 'deck.html');
    const pptxPath = path.join(dir, 'deck.pptx');
    const res = runCli(['fast:build', outlinePath, htmlPath, '--pptx', pptxPath]);
    assert.equal(res.ok, true);
    assert.equal(res.pptx.zipOk, true);

    const inspectZip = async (buf, label) => {
      const zip = await JSZip.loadAsync(buf);
      let totalCust = 0;
      const byName = new Map();
      for (const name of Object.keys(zip.files).sort()) {
        if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
        const xml = await zip.file(name).async('string');
        for (const sp of xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) || []) {
          if (!sp.includes('<a:custGeom>')) continue;
          totalCust++;
          const oid = /<p:cNvPr[^>]*name="([^"]+)"/.exec(sp)?.[1] || '?';
          const ptMatches = sp.match(/<a:pt\b[^>]*\/>/g) || [];
          assert.ok(ptMatches.length >= 2, `${label} ${name}:${oid} has empty or <2 point custGeom`);
          assert.ok(!/NaN|undefined|Infinity/.test(sp), `${label} ${name}:${oid} has invalid numeric XML`);
          byName.set(oid, sp);
        }
      }
      assert.ok(totalCust >= 15, `${label} expected >= 15 custGeom shapes, got ${totalCust}`);

      // Open paths must NOT emit <a:close/>
      for (const openId of ['sec-chev-1', 'gg-g1-arc', 'lc-ln-1']) {
        const sp = byName.get(openId);
        assert.ok(sp, `${label} missing expected vector ${openId}`);
        assert.equal(sp.includes('<a:close/>'), false, `${label} ${openId} should remain open path without <a:close/>`);
        assert.equal(sp.includes('<a:noFill/>'), true, `${label} ${openId} fill=none should emit <a:noFill/>`);
      }
      // Closed paths must emit <a:close/>
      for (const closedId of ['rd-poly', 'rd-web-1', 'lc-area']) {
        const sp = byName.get(closedId);
        assert.ok(sp, `${label} missing expected vector ${closedId}`);
        assert.equal(sp.includes('<a:close/>'), true, `${label} ${closedId} should emit <a:close/>`);
      }
      return totalCust;
    };

    const headlessCount = await inspectZip(fs.readFileSync(pptxPath), 'headless');

    // Also verify browser-side exportEditablePptxInBrowser uses the exact same SVG sampler
    if (fs.existsSync(CHROME)) {
      const browser = await chromium.launch({ executablePath: CHROME, headless: true });
      try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
        await page.waitForFunction(() => Boolean(window.__dawangExport?.exportEditablePptxInBrowser));
        const b64 = await page.evaluate(async () => {
          const { blob } = await window.__dawangExport.exportEditablePptxInBrowser();
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 16384) bin += String.fromCharCode(...buf.subarray(i, i + 16384));
          return btoa(bin);
        });
        const browserCount = await inspectZip(Buffer.from(b64, 'base64'), 'browser');
        assert.equal(browserCount, headlessCount);
      } finally {
        await browser.close();
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function hexLum(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastOf(a, b) {
  const la = hexLum(a), lb = hexLum(b);
  if (la == null || lb == null) return 21;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('Issue 2.1: Canvas edits sync across layoutVariants & semanticPage, user elements survive switches, and single-slide recompose preserves navTabs & sectionNo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-sync-fix-'));
  try {
    const outlinePath = path.join(dir, 'outline.json');
    fs.writeFileSync(outlinePath, JSON.stringify({
      title: '多章节战略复盘',
      period: '2026 Q4',
      palette: 'blue-gold',
      pages: [
        { id: 'p1', role: 'cover', name: '全链路同步测试', keyLine: '2026 核心成果总结' },
        { id: 'p2', role: 'section', part: 'PART 01', name: '核心业务增长', keyLine: '聚焦转化与效率提升', items: [{ title: '获客增长', detail: '渠道结构优化' }] },
        {
          id: 'p3',
          role: 'results',
          eyebrow: '01 增长战果',
          keyLine: '营收达成 482 万元，人效提升 38%',
          focus: '482 万元',
          data: [
            { label: '年度营收', value: '482', unit: '万元', highlight: true },
            { label: '人效提升', value: '38', unit: '%' },
          ],
          items: [
            { title: '线索提质', detail: '高意向占比升至 46%' },
            { title: '口径拉齐', detail: '消除跨部门手工对齐' },
            { title: '标杆复制', detail: '推广至 12 个核心大区' },
          ],
        },
        { id: 'p4', role: 'section', part: 'PART 02', name: '产研工具升级', keyLine: '确定性组版与无损导出', items: [{ title: '组件升维', detail: '现代 UI 矩阵' }] },
        {
          id: 'p5',
          role: 'actions',
          eyebrow: '02 关键动作',
          keyLine: '围绕三大环节完成标准化落地，交付耗时压缩 80%',
          focus: '80%',
          data: [
            { label: '交付提速', value: '80', unit: '%', highlight: true },
            { label: '一次通过率', value: '98', unit: '%' },
          ],
          items: [
            { title: '多源摄取混乱', detail: '旧版散图对齐耗时长' },
            { title: '口径未打通', detail: '跨工具转换丢失结构' },
            { title: '确定性组版', detail: '一键重排与原生导出' },
          ],
        },
        { id: 'p6', role: 'closing', name: '持续深耕 · 感谢指导', keyLine: '2027 冲刺新目标' },
      ],
    }));

    const htmlPath = path.join(dir, 'deck.html');
    const res = runCli(['fast:build', outlinePath, htmlPath]);
    assert.equal(res.ok, true);
    let proj = extractPortableProject(fs.readFileSync(htmlPath, 'utf8'));

    // Chain A: edit canvas title, metric value, item title + insert free user-text on p5
    let r = applyEditCommand(proj, { slideId: 'p5', elementId: 'title', type: 'text', text: '人工精修标题：标准化落地提速 92%', resetRuns: true });
    assert.equal(r.ok, true); proj = r.project;
    r = applyEditCommand(proj, { slideId: 'p5', elementId: 'm-value-1', type: 'text', text: '92%', resetRuns: true });
    assert.equal(r.ok, true); proj = r.project;
    r = applyEditCommand(proj, { slideId: 'p5', elementId: 'acts-title-1', type: 'text', text: '精修痛点标签', resetRuns: true });
    assert.equal(r.ok, true); proj = r.project;
    r = applyEditCommand(proj, {
      slideId: 'p5',
      type: 'add-element',
      element: { id: 'user-text-pin1', type: 'text', text: '保留的自由批注', bounds: [120, 900, 320, 40], style: { fontSize: 18, color: '#FA6500' } },
    });
    assert.equal(r.ok, true); proj = r.project;

    // Switch to bento-right -> edits & user-text must stay intact!
    r = applyEditCommand(proj, { slideId: 'p5', type: 'switch-layout', layoutId: 'bento-right' });
    assert.equal(r.ok, true); proj = r.project;
    assert.ok(proj.slides[4].elements.some((e) => e.id === 'user-text-pin1'));
    assert.ok(proj.slides[4].elements.some((e) => e.text?.includes('人工精修标题：标准化落地提速 92%')));
    assert.ok(proj.slides[4].elements.some((e) => e.text?.includes('精修痛点标签')));

    // Morph items -> diagnosis and recompute single slide -> edits, navTabs, and page progress 5/6 are preserved!
    const morphed = switchNarrativeComponent(proj.slides[4].semanticPage, 'diagnosis');
    const rebuilt = await recomposeSingleSlide({ semanticPage: morphed, project: proj, slideId: 'p5' });
    r = applyEditCommand(proj, { slideId: 'p5', type: 'replace-slide-composition', ...rebuilt });
    assert.equal(r.ok, true); proj = r.project;

    const p5Els = proj.slides[4].elements;
    assert.equal(proj.slides[4].activeLayoutId, 'classic');
    assert.ok(p5Els.some((e) => e.id === 'user-text-pin1'), 'free user element must survive recompose');
    assert.ok(p5Els.some((e) => e.id === 'title' && e.text.includes('人工精修标题：标准化落地提速 92%')));
    assert.ok(p5Els.some((e) => e.text?.includes('精修痛点标签')));
    assert.ok(p5Els.some((e) => e.id === 'hdr-nav-bg'), 'multi-section segmented nav tabs must survive single-slide recompose');
    assert.ok(p5Els.some((e) => e.id === 'hdr-nav-act-2'), 'p5 is under section 2 so tab 2 should be active');
    const prog = p5Els.find((e) => e.id === 'hdr-progress');
    assert.ok(prog && prog.bounds[2] > 1400, `p5 (5/6) progress width should be ~1440, got ${prog?.bounds[2]}`);

    // Chain B: single-slide recompose on 2nd section slide (p4) preserves watermark "02"
    const rebuiltSec2 = await recomposeSingleSlide({ semanticPage: proj.slides[3].semanticPage, project: proj, slideId: 'p4' });
    assert.equal(rebuiltSec2.elements.find((e) => e.id === 'sec-watermark')?.text, '02');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue 2.2: All 3x3 (9 pairwise) light palette transitions preserve cover/section/closing contrast and lightHero polarity (zero black inner slides)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-pal-fix-'));
  try {
    const baseOutline = {
      title: '3 套精修企业配色全景审查',
      period: '2026 Q4',
      pages: [
        { id: 'p1', role: 'cover', eyebrow: '2026 REPORT', name: '全域数智跃迁', keyLine: '聚焦高增长与高质量交付', note: '战略部' },
        { id: 'p2', role: 'section', part: 'PART 01', name: '核心突破', keyLine: '三大重点方向全速落地', items: [{ title: '方向一', detail: '细节一' }, { title: '方向二', detail: '细节二' }] },
        { id: 'p3', role: 'results', eyebrow: '01 核心战果', keyLine: '核心指标达成 124%', focus: '124%', data: [{ label: '净留存率', value: '124', unit: '%', highlight: true }, { label: '覆盖率', value: '96', unit: '%' }], items: [{ title: '要点一', detail: '清爽亮底卡片测试' }, { title: '要点二', detail: '对比度与层次测试' }] },
        { id: 'p4', role: 'closing', eyebrow: '致谢', name: '笃行致远', keyLine: '感谢审阅与指导', items: [{ title: '下一步一', detail: '推进落地' }, { title: '下一步二', detail: '持续复盘' }], note: 'Q&A' },
      ],
    };

    for (const srcEntry of REPORT_PALETTES) {
      const outlinePath = path.join(dir, `outline-${srcEntry.id}.json`);
      const htmlPath = path.join(dir, `deck-${srcEntry.id}.html`);
      fs.writeFileSync(outlinePath, JSON.stringify({ ...baseOutline, palette: srcEntry.id }));
      const res = runCli(['fast:build', outlinePath, htmlPath]);
      assert.equal(res.ok, true);
      const baseProj = extractPortableProject(fs.readFileSync(htmlPath, 'utf8'));

      for (const dstEntry of REPORT_PALETTES) {
        const pairTag = `${srcEntry.id}->${dstEntry.id}`;
        const p = structuredClone(baseProj);
        applyPaletteToProject(p, dstEntry.id);

        // 1. Cover orb layers stay visually distinct from cover-panel
        const covPanel = p.slides[0].elements.find((e) => e.id === 'cover-panel')?.style?.fill;
        const covOrb = p.slides[0].elements.find((e) => e.id === 'cover-orb-outer')?.style?.fill;
        assert.notEqual(covPanel, covOrb, `${pairTag}: cover-orb-outer must remain distinct from cover-panel`);

        // 2. Section panel & watermark keep polarity (white-hero minimalist vs deep hero)
        const secPanel = p.slides[1].elements.find((e) => e.id === 'sec-panel')?.style?.fill;
        const secWm = p.slides[1].elements.find((e) => e.id === 'sec-watermark')?.style?.color;
        const secTitle = p.slides[1].elements.find((e) => e.id === 'sec-name' || e.id === 'title')?.style?.color;
        assert.notEqual(secPanel, secWm, `${pairTag}: sec-watermark must remain distinct from sec-panel`);
        if (dstEntry.palette.lightHero) {
          assert.ok(hexLum(secPanel) > 0.75, `${pairTag}: lightHero sec-panel should stay light (lum > 0.75), got ${secPanel}`);
          assert.ok(contrastOf(secTitle, secPanel) >= 7.0, `${pairTag}: lightHero section title contrast must be >= 7.0`);
        } else {
          assert.ok(hexLum(secPanel) < 0.28, `${pairTag}: sec-panel should remain deep enough for white headline text, got ${secPanel}`);
          assert.ok(contrastOf(secTitle, secPanel) >= 4.5, `${pairTag}: section title contrast must be >= 4.5`);
        }

        // 3. Inner slide stays crisp light surface (zero black dark-stage-bg) with readable title contrast
        assert.equal(p.slides[2].elements.some((e) => e.id === 'dark-stage-bg'), false, `${pairTag}: inner slide must not inject black dark-stage-bg`);
        const slideBg = p.designChoice.appearance.palette.bg || '#FFFFFF';
        const innerTitle = p.slides[2].elements.find((e) => e.id === 'title')?.style?.color;
        assert.ok(hexLum(slideBg) > 0.9, `${pairTag}: inner slide bg must remain crisp light, got ${slideBg}`);
        assert.ok(contrastOf(innerTitle, slideBg) >= 4.5, `${pairTag}: inner slide title contrast must be >= 4.5 (${innerTitle} on ${slideBg})`);

        // 4. Closing cards remain distinct from closing panel & title stays readable
        const clPanel = p.slides[3].elements.find((e) => e.id === 'cl-panel')?.style?.fill;
        const clCard = p.slides[3].elements.find((e) => e.id === 'cl-card-1')?.style?.fill;
        const clTitle = p.slides[3].elements.find((e) => e.id === 'cl-name' || e.id === 'title')?.style?.color;
        assert.notEqual(clPanel, clCard, `${pairTag}: cl-card-1 must stay distinct from cl-panel`);
        assert.ok(contrastOf(clTitle, clPanel) >= 4.5, `${pairTag}: closing title contrast must be >= 4.5`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue 4.1: Multi-module decks across all 4 palettes emit zero legacy hardcoded green/red/pink colors and maintain pop-badge contrast', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-restraint-'));
  const FORBIDDEN_RE = /^#(047857|059669|10B981|34D399|6EE7B7|ECFDF5|11302B|DC2626|EF4444|FB7185|FEF2F2|321820|38BDF8|FDA4AF|FCD34D|86EFAC)$/i;
  try {
    const richOutline = {
      title: '配色克制化组件回归',
      period: '2026 Q4',
      pages: [
        { id: 'p1', role: 'cover', eyebrow: '2026 REPORT', name: '克制配色回归', keyLine: '三色体系稳态交付', data: [{ label: '达成率', value: '118', unit: '%', highlight: true }] },
        {
          id: 'p2', role: 'results', eyebrow: '01 指标与诊断', keyLine: '核心指标超额 18.4% 达成', focus: '18.4%',
          data: [
            { label: '核心营收', value: '1.28', unit: '亿元', delta: '+18.4%', target: '1.08 亿元', highlight: true },
            { label: '交付周期', value: '4.2', unit: '天', delta: '-32%', target: '6.0 天' },
          ],
          diagnosis: [
            { tag: '01 痛点', title: '审批链路阻塞', detail: '跨部门串行耗时高', metric: '-12% 耗时' },
            { tag: '02 根因', title: '规则未前置校验', detail: '人工返工比例偏高', metric: '占比 34%' },
            { tag: '03 解法', title: '自动化并行引擎', detail: '规则前置即时校验', metric: '+28% 人效' },
          ],
        },
        {
          id: 'p3', role: 'other', eyebrow: '02 象限与追踪', keyLine: '四大任务象限与月度达成率保持稳健',
          quadrants: [
            { tag: 'Q1', title: '高影响高紧迫', items: ['旗舰方案交付'] },
            { tag: 'Q2', title: '长期底座建设', items: ['组件体系统一'] },
            { tag: 'Q3', title: '敏捷试点验证', items: ['核心客户陪跑'] },
            { tag: 'Q4', title: '日常运营清理', items: ['历史包袱收口'] },
          ],
          tracker: [
            { label: 'M1', status: 'ok', value: '98%' },
            { label: 'M2', status: 'warn', value: '86%' },
            { label: 'M3', status: 'miss', value: '74%' },
          ],
        },
        {
          id: 'p4', role: 'actions', eyebrow: '03 OKR 与风险预案', keyLine: '年度 OKR 全面对齐与风险前置闭环',
          okr: {
            objective: { title: '实现企业级配色零杂色交付', progress: 96 },
            krs: [
              { code: 'KR1', title: '核心模块配色统一', progress: 100 },
              { code: 'KR2', title: '双极对比度达标', progress: 92 },
              { code: 'KR3', title: '高危风险降级', progress: 65 },
            ],
          },
          risks: [
            { severity: 'high', title: '亮金徽章白字对比不足', impact: '可读性下降', mitigation: '启用 onPop 深色反白字' },
            { severity: 'low', title: '常规中性灰底兼容', impact: '轻度层次差异', mitigation: '沿用系统表面分层' },
          ],
        },
      ],
    };

    for (const entry of REPORT_PALETTES) {
      const outlinePath = path.join(dir, `rich-${entry.id}.json`);
      const htmlPath = path.join(dir, `rich-${entry.id}.html`);
      fs.writeFileSync(outlinePath, JSON.stringify({ ...richOutline, palette: entry.id }));
      const res = runCli(['fast:build', outlinePath, htmlPath]);
      assert.equal(res.ok, true, `${entry.id} build failed`);
      const proj = extractPortableProject(fs.readFileSync(htmlPath, 'utf8'));
      const popHex = entry.palette.pop.toUpperCase();

      for (const slide of proj.slides) {
        const shapes = (slide.elements || []).filter((e) => e.type === 'shape');
        for (const el of slide.elements || []) {
          for (const hex of [el.style?.fill, el.style?.stroke, el.style?.color, ...(el.runs || []).map((r) => r.style?.color)]) {
            if (typeof hex === 'string') {
              assert.equal(FORBIDDEN_RE.test(hex), false, `${entry.id}/${slide.slideId}/${el.id}: forbidden legacy color ${hex}`);
            }
          }
          if (el.type === 'text' && Array.isArray(el.bounds)) {
            const cx = el.bounds[0] + el.bounds[2] / 2;
            const cy = el.bounds[1] + el.bounds[3] / 2;
            let enc = null;
            for (const s of shapes) {
              if (!Array.isArray(s.bounds)) continue;
              const [sx, sy, sw, sh] = s.bounds;
              if (sw >= 24 && sh >= 18 && cx >= sx && cx <= sx + sw && cy >= sy && cy <= sy + sh) enc = s.style?.fill;
            }
            if (enc && enc.toUpperCase() === popHex && /^#[0-9a-f]{6}$/i.test(el.style?.color || '')) {
              assert.ok(contrastOf(el.style.color, enc) >= 4.2, `${entry.id}/${slide.slideId}/${el.id}: low contrast on pop pill (${el.style.color} on ${enc})`);
            }
          }
        }
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue 3.1: Portable HTML retains >=4000 codepoints across all 5 embedded fonts, covers blank-slide & business edit glyphs, and edits offline in Chrome', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-font-fix-'));
  try {
    const outlinePath = path.join(dir, 'outline.json');
    fs.writeFileSync(outlinePath, JSON.stringify({
      title: '离线字体子集与可编辑性验证',
      period: '2026 Q4',
      palette: 'blue-gold',
      pages: [
        { id: 'p1', role: 'cover', eyebrow: '2026 REPORT', name: '全链路增长跃迁', keyLine: '聚焦高增长与高质量交付', note: '战略部' },
        { id: 'p2', role: 'results', eyebrow: '01 核心指标', keyLine: '季度营收同比增长 32%', focus: '32%', data: [{ label: '营收增速', value: '32', unit: '%', highlight: true }], items: [{ title: '关键举措', detail: '推进区域协同与精细化运营' }] },
      ],
    }));

    const htmlPath = path.join(dir, 'portable-optimized.html');
    const res = runCli(['fast:build', outlinePath, htmlPath]);
    assert.equal(res.ok, true);

    const pyAudit = spawnSync('python3', ['-c', `
import base64, io, json, re, sys
from pathlib import Path
from fontTools.ttLib import TTFont

html = Path(sys.argv[1]).read_text('utf-8')
m = re.search(r'<script id="portable-fonts" type="application/json">(.*?)</script>', html, re.S)
assert m, 'missing #portable-fonts script'
fonts = json.loads(m.group(1))
corpus = (
    '双击输入本页核心结论标题'
    '双击编辑正文内容，或使用顶部工具栏插入文本框、色块与图片。'
    '深圳杭州上海广州销售额采购供应链赋能敏捷考核利润亏损审批培训门店阈值颗粒度'
)
out = []
for f in fonts:
    raw = base64.b64decode(f['data'])
    cmap = set((TTFont(io.BytesIO(raw)).getBestCmap() or {}).keys())
    missing = [ch for ch in sorted(set(corpus)) if ord(ch) not in cmap]
    out.append({'family': f['family'], 'weight': str(f['weight']), 'cps': len(cmap), 'missing': missing})
print(json.dumps(out, ensure_ascii=False))
`, htmlPath], { encoding: 'utf8' });
    assert.equal(pyAudit.status, 0, pyAudit.stderr || pyAudit.stdout);

    const fontStats = JSON.parse(pyAudit.stdout);
    assert.equal(fontStats.length, 5, `expected 5 embedded font entries, got ${fontStats.length}`);
    for (const item of fontStats) {
      assert.ok(item.cps >= 4000, `${item.family} (${item.weight}) should have >= 4000 codepoints, got ${item.cps}`);
      assert.deepEqual(item.missing, [], `${item.family} (${item.weight}) missing edit glyphs: ${item.missing.join('')}`);
    }

    const browser = await chromium.launch({ executablePath: CHROME, headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(pathToFileURL(htmlPath).href);
      await page.waitForFunction(() => window.__fusionEditor);
      await page.evaluate(() => window.__fusionEditor.ready());
      await page.evaluate(() => window.__exitPresentMode?.());

      // Edit cover YouSheBiaoTiHei title with business characters absent from original outline
      const coverTitle = page.locator('#deck [data-slide-id="p1"] [data-fusion-element="cover-name"]');
      await coverTitle.dblclick();
      await coverTitle.evaluate((el) => {
        el.innerText = '深圳供应链敏捷复盘';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.waitForFunction(() => {
        const s = window.__fusionEditor.getProject().slides[0];
        return s.elements.find((e) => e.id === 'cover-name')?.text === '深圳供应链敏捷复盘';
      });

      // Click "+ 新建空白页" and verify new blank slide + placeholder texts render cleanly
      const slidesBefore = await page.evaluate(() => window.__fusionEditor.getProject().slides.length);
      await page.locator('#deck-add-slide').click();
      await page.waitForFunction((n) => window.__fusionEditor.getProject().slides.length === n + 1, slidesBefore);

      const newSlideCheck = await page.evaluate(async () => {
        await document.fonts.ready;
        const projNow = window.__fusionEditor.getProject();
        const added = projNow.slides.find((s) => s.label === '新建空白页');
        const activeId = window.__fusionEditor.activeSlideId();
        const activeTitle = document.querySelector(`#deck > .fusion-slide.active [data-fusion-element$="-title"]`);
        return {
          addedSlideId: added?.slideId || null,
          activeSlideId: activeId || null,
          titleText: activeTitle?.textContent || '',
          fontStatus: document.fonts.status,
          loadedFaces: [...document.fonts].filter((f) => f.status === 'loaded').length,
        };
      });
      assert.ok(newSlideCheck.addedSlideId, 'blank slide should exist in project');
      assert.equal(newSlideCheck.activeSlideId, newSlideCheck.addedSlideId);
      assert.equal(newSlideCheck.titleText, '双击输入本页核心结论标题');
      assert.equal(newSlideCheck.fontStatus, 'loaded');
      assert.ok(newSlideCheck.loadedFaces >= 2, 'offline portable fonts must load cleanly on file://');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue 4: PPTX export normalizes boolean/invalid arrow types to valid OOXML ST_LineEndType (preventing PowerPoint repair dialog)', async () => {
  const { composeEditablePptx } = await import('../../skills/dawang-ppt/project/src/fusion/export/pptx-core.mjs');
  const { writeEditablePackage } = await import('../../skills/dawang-ppt/project/src/fusion/export/write.mjs');
  const PptxGenJS = (await import('pptxgenjs')).default;

  const collection = {
    revision: 'arrow-ooxml-check',
    fonts: [],
    slides: [
      {
        notes: 'Speaker note with ctrl\x07char',
        objects: [
          {
            id: 'line-bool-arrow',
            type: 'line',
            bounds: [100, 100, 300, 20],
            points: [0, 10, 300, 10],
            startArrow: true,
            endArrow: true,
            style: { stroke: '#FA6500', strokeWidth: 3 },
          },
          {
            id: 'line-str-true-arrow',
            type: 'line',
            bounds: [100, 160, 300, 20],
            points: [0, 10, 300, 10],
            endArrow: 'true',
            style: { stroke: '#0F62FE', strokeWidth: 2 },
          },
          {
            id: 'line-false-arrow',
            type: 'line',
            bounds: [100, 220, 300, 20],
            points: [0, 10, 300, 10],
            startArrow: false,
            endArrow: 'none',
            style: { stroke: '#333', strokeWidth: 2 },
          },
          {
            id: 'grad-neg-angle',
            type: 'shape',
            bounds: [100, 280, 400, 120],
            style: {
              fill: '#0F62FE',
              gradient: {
                kind: 'linear',
                angle: -45,
                stops: [
                  { offset: 0, color: '#0f6', opacity: 1 },
                  { offset: 1, color: '#0F62FE', opacity: 0.8 },
                ],
              },
            },
          },
          {
            id: 'text-ctrl',
            type: 'text',
            text: 'Clean\x0BTitle\x00Text',
            bounds: [100, 440, 500, 60],
            style: { fontSize: 32, color: '#111', fontFamily: 'Source Han Sans SC' },
          },
        ],
      },
    ],
  };

  const { pptx } = composeEditablePptx(PptxGenJS, collection, { title: 'OOXML\x07Safe' });
  const bytes = await writeEditablePackage(pptx, collection);
  const zip = await JSZip.loadAsync(bytes);
  const slideXml = await zip.file('ppt/slides/slide1.xml').async('string');
  const notesXml = await zip.file('ppt/notesSlides/notesSlide1.xml').async('string');

  const arrowTags = [...slideXml.matchAll(/<a:(?:headEnd|tailEnd)\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(arrowTags.length >= 3, 'expected arrow tags for lines with boolean/string true arrows');
  for (const tag of arrowTags) {
    assert.match(tag, /type="(?:none|triangle|stealth|diamond|oval|arrow)"/, `invalid OOXML arrow tag: ${tag}`);
  }
  assert.doesNotMatch(slideXml, /type="true"/);
  assert.doesNotMatch(slideXml, /type="false"/);

  const angMatch = /<a:lin\b[^>]*ang="(-?\d+)"/.exec(slideXml);
  assert.ok(angMatch, 'expected linear gradient angle');
  const ang = Number(angMatch[1]);
  assert.ok(ang >= 0 && ang < 21600000, `gradient ang out of OOXML range: ${ang}`);

  assert.doesNotMatch(slideXml, /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/);
  assert.doesNotMatch(notesXml, /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/);
});



