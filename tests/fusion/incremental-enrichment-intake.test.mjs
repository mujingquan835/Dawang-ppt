import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizeAndLintOutline } from '../../skills/dawang-ppt/project/src/fusion/authoring/outline-normalizer.mjs';
import { extractPortableProject } from '../../skills/dawang-ppt/project/src/fusion/portable/html.mjs';

const cli = path.resolve(import.meta.dirname, '../../skills/dawang-ppt/scripts/dawang.mjs');

// Minimal valid 1x1 PNG bytes
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('ingest 文档/图片去重与隐私标记，outline:lint 增量边界与仅改排版兼容', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-intake-boundary-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srcDir = path.join(dir, 'src');
  const outDir = path.join(dir, 'ingest');
  fs.mkdirSync(srcDir, { recursive: true });

  // Duplicate doc files + normal image + privacy-risk image
  fs.writeFileSync(path.join(srcDir, 'a-活动申请单.txt'), '58神奇日活动预算 4720.37 元\n');
  fs.writeFileSync(path.join(srcDir, 'b-活动申请单副本.txt'), '58神奇日活动预算 4720.37 元\n');
  fs.writeFileSync(path.join(srcDir, '现场陈列.png'), PNG_1X1);
  // Slightly different 1x1 PNG (different pixel) for privacy image
  const pngPrivacy = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  fs.writeFileSync(path.join(srcDir, '附件6-物料签收单.png'), pngPrivacy);

  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  const ing = run('ingest', srcDir, '--out', outDir);
  assert.equal(ing.status, 0, ing.stderr);
  const ingJson = JSON.parse(ing.stdout);
  assert.equal(ingJson.docCount, 1, 'duplicate doc should be deduplicated');
  assert.equal(ingJson.duplicateFilesCount, 1);

  const pack = JSON.parse(fs.readFileSync(path.join(outDir, 'material-pack.json'), 'utf8'));
  const privImg = pack.images.find((i) => i.rel.includes('签收单'));
  assert.ok(privImg && privImg.privacyRisk === true, 'privacyRisk flag expected on 签收单 image');
  const brief = fs.readFileSync(path.join(outDir, 'material-brief.md'), 'utf8');
  assert.ok(brief.includes('自动跳过 **1** 个完全重复文件'));
  assert.ok(brief.includes('含签收/订单隐私风险，默认勿上屏'));

  // 1) Normal outline: privacy warning + enrichment-opportunity warning + enrichmentNote rendering
  const outlineNormal = {
    title: '增量修饰与隐私检查',
    audience: '市场负责人',
    goal: '核验大纲评审边界',
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '预算 4,720.37 元落地活动',
        items: [
          { title: '要点一', detail: '预算 4,720.37 元' },
          { title: '要点二', detail: '双线采购落地' },
        ],
        photos: [privImg.id],
      },
      {
        id: 'p2',
        role: 'summary',
        keyLine: '已有收束条不触发补位提示',
        enrichmentNote: '保留原稿事实主干，仅在页底补充立项定位小结',
        items: [
          { title: '执行一', detail: '在原稿基础上补充了业务背景与推进衔接说明，确保矩形框视觉饱满。' },
          { title: '执行二', detail: '双渠道奖品按价位梯次配置，兼顾高值吸引与普惠覆盖。' },
        ],
        statements: [{ id: 'verdict', label: '阶段小结', text: '整体支出稳妥控制在预算线以内。', tone: 'judgment' }],
      },
    ],
  };
  const outlinePath = path.join(outDir, 'outline.json');
  const planPath = path.join(outDir, 'plan.md');
  fs.writeFileSync(outlinePath, JSON.stringify(outlineNormal, null, 2));

  const lint1 = run('outline:lint', outlinePath, '--md', planPath);
  assert.equal(lint1.status, 0, lint1.stderr);
  const rep1 = JSON.parse(lint1.stdout);
  assert.ok(rep1.warnings.some((w) => w.page === 'p1' && w.code === 'privacy-image-used'));
  assert.ok(rep1.warnings.some((w) => w.page === 'p1' && w.code === 'enrichment-opportunity'));
  assert.ok(!rep1.warnings.some((w) => w.page === 'p2' && w.code === 'enrichment-opportunity'));
  const planMd = fs.readFileSync(planPath, 'utf8');
  assert.ok(planMd.includes('## 增量修饰说明（基础内容未改）'));
  assert.ok(planMd.includes('保留原稿事实主干，仅在页底补充立项定位小结'));

  // 2) layout-only / locked-copy mode: zero enrichment-opportunity warning + allowPrivacy opt-in
  const outlineLocked = {
    title: '仅改排版模式',
    copyMode: 'layout-only',
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '原样保留文案',
        items: [
          { title: '要点一', detail: '简短原句' },
          { title: '要点二', detail: '原样保留' },
        ],
        photos: [{ id: privImg.id, allowPrivacy: true }],
      },
    ],
  };
  const lockedPath = path.join(outDir, 'outline-locked.json');
  const lockedPlanPath = path.join(outDir, 'plan-locked.md');
  fs.writeFileSync(lockedPath, JSON.stringify(outlineLocked, null, 2));
  const lint2 = run('outline:lint', lockedPath, '--md', lockedPlanPath);
  assert.equal(lint2.status, 0, lint2.stderr);
  const rep2 = JSON.parse(lint2.stdout);
  assert.ok(!rep2.warnings.some((w) => w.code === 'enrichment-opportunity'), 'layout-only must not suggest copy enrichment');
  assert.ok(!rep2.warnings.some((w) => w.code === 'privacy-image-used'), 'allowPrivacy: true should suppress warning');
  assert.ok(fs.readFileSync(lockedPlanPath, 'utf8').includes('保留原文不变，不做增量修饰'));
});

test('ingest P0: 空列裁剪、前导说明跳过、非首列合计行防双倍、全表展示、隐私列脱敏与证据归类索引', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-ingest-p0-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srcDir = path.join(dir, 'src');
  const outDir = path.join(dir, 'out');
  fs.mkdirSync(srcDir, { recursive: true });

  // Generate realistic Chinese enterprise XLSX via python openpyxl:
  // 1) Leading empty column A + title row + 15 data rows + total row ("合计") -> must NOT double-count and must show all rows
  // 2) Instruction banner + privacy columns (姓名/电话) + 20-digit OA serial ID -> must redact privacy cols & skip summing serial/phone
  const pyGen = `
import openpyxl, pathlib
root = pathlib.Path(${JSON.stringify(srcDir)})

wb1 = openpyxl.Workbook()
ws1 = wb1.active
ws1.title = "预算明细"
ws1.append([None, "2026年5月活动预算明细表"])
ws1.append([None, "类别", "项目名称", "预计费用", "实际费用"])
for i in range(1, 16):
    ws1.append([None, "奖品" if i <= 10 else "物料", f"物料项-{i:02d}", 100.0, 90.0])
ws1.append([None, "合计", None, 1500.0, 1350.0])
wb1.save(root / "01-活动预算使用明细表.xlsx")

wb2 = openpyxl.Workbook()
ws2 = wb2.active
ws2.title = "领用台账"
ws2.append([None, "填写说明：金额>=50元需登记客户信息"])
ws2.append([None, "物料使用台账"])
ws2.append([None, "序号", "礼品来源", "数量", "申请oa流水编号", "使用人姓名", "使用人电话", "公司名称"])
ws2.append([None, 1, "自采", 2, 20260507144259874370, "张三", 13800138000, "美家房产"])
ws2.append([None, 2, "代采", 5, 20260507145337757181, "李四", 13900139000, "鑫管家"])
ws2.append([None, 3, "代采", 3, 20260507145337757181, "王五", 13700137000, "众禾房产"])
wb2.save(root / "02-物料使用明细表.xlsx")

(root / "03-活动申请单.txt").write_text("活动预算 1500 元", encoding="utf-8")
(root / "04-自采审批单.txt").write_text("自采审批通过", encoding="utf-8")
(root / "05-电子发票报销单.txt").write_text("电子发票合计 1350 元", encoding="utf-8")
`;
  const genRes = spawnSync('python3', ['-c', pyGen], { encoding: 'utf8' });
  assert.equal(genRes.status, 0, genRes.stderr);

  const ing = spawnSync(process.execPath, [cli, 'ingest', srcDir, '--out', outDir], { encoding: 'utf8' });
  assert.equal(ing.status, 0, ing.stderr);
  const pack = JSON.parse(fs.readFileSync(path.join(outDir, 'material-pack.json'), 'utf8'));
  const brief = fs.readFileSync(path.join(outDir, 'material-brief.md'), 'utf8');

  // 1) Budget table: excluded total row, exact sums (1500 / 1350, not doubled 3000 / 2700), all 15 rows + total visible
  const tBudget = pack.tables.find((x) => x.source.includes('活动预算使用明细表'));
  assert.ok(tBudget, 'budget table should be parsed');
  assert.equal(tBudget.excludedTotalRows, 1);
  assert.equal(tBudget.stats.find((s) => s.column === '预计费用')?.sum, 1500);
  assert.equal(tBudget.stats.find((s) => s.column === '实际费用')?.sum, 1350);
  assert.ok(brief.includes('物料项-15'), 'row 15 must not be truncated at 5 rows');
  assert.ok(brief.includes('| 合计 |'), 'total row must stay visible in markdown');

  // 2) Usage table: skipped banner rows, redacted privacy columns, skipped summing phone & OA serial ID
  const tUsage = pack.tables.find((x) => x.source.includes('物料使用明细表'));
  assert.ok(tUsage, 'usage table should be parsed');
  assert.deepEqual(tUsage.redactedColumns, ['使用人姓名', '使用人电话']);
  assert.equal(tUsage.stats.find((s) => s.column === '数量')?.sum, 10);
  assert.ok(!tUsage.stats.some((s) => s.column.includes('电话') || s.column.includes('流水')), 'must not sum phone or serial ID');
  for (const secret of ['张三', '李四', '王五', '13800138000', '13900139000', '13700137000']) {
    assert.ok(!brief.includes(secret), `privacy value ${secret} must be redacted in brief`);
  }
  assert.ok(brief.includes('美家房产') && brief.includes('[已脱敏]'), 'company name preserved while personal cols redacted');

  // 3) Evidence index groups docs into stage buckets
  assert.ok(brief.includes('## 📂 证据归类索引'));
  assert.ok(pack.evidenceIndex?.docGroups?.['方案与立项']?.length === 1);
  assert.ok(pack.evidenceIndex?.docGroups?.['审批与采买']?.length === 1);
  assert.ok(pack.evidenceIndex?.docGroups?.['票据与核销']?.length === 1);
  assert.ok(pack.evidenceIndex?.docGroups?.['预算与台账']?.length === 2);
});

test('outline:lint --base 确定性边界校验：增量修饰放行、丢数/改标题报警、layout-only 拦截正文改动', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-base-guard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, obj) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, JSON.stringify(obj, null, 2));
    return p;
  };
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  const base = {
    title: '年度活动复盘',
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '预算 4,720.37 元撬动 6.8 万元增量',
        items: [
          { title: '端口绑定抽奖', detail: '开通季度端口获抽奖资格。' },
          { title: '轻资产零场租', detail: '预算 4,720.37 元，预计业绩增量 6.8 万元。' },
        ],
      },
    ],
  };
  const basePath = write('base.json', base);

  // 1) Pure incremental enrichment: keyLine & figures & item titles 100% preserved, added bottom summary + card detail
  const enriched = {
    ...base,
    pages: [
      {
        id: 'p1',
        role: 'summary',
        itemStyle: 'cards',
        keyLine: '预算 4,720.37 元撬动 6.8 万元增量',
        items: [
          { title: '端口绑定抽奖', detail: '开通季度端口获抽奖资格，进一步增强长周期版本转化动力。' },
          { title: '轻资产零场租', detail: '预算 4,720.37 元，预计业绩增量 6.8 万元，力求将投入落在核心渠道。' },
        ],
        statements: [{ id: 'verdict', label: '立项定位小结', text: '整体以零场租为核心思路，支撑一线业务冲刺。', tone: 'judgment' }],
      },
    ],
  };
  const enrichedPath = write('enriched.json', enriched);
  const planEnriched = path.join(dir, 'plan-enriched.md');
  const r1 = run('outline:lint', enrichedPath, '--base', basePath, '--md', planEnriched);
  assert.equal(r1.status, 0, r1.stderr);
  const rep1 = JSON.parse(r1.stdout);
  assert.equal(rep1.baseComparison.figureRetentionPct, 100);
  assert.equal(rep1.baseComparison.pages[0].status, 'preserved');
  assert.ok(!rep1.warnings.some((w) => w.code.startsWith('base-') || w.code === 'locked-copy-modified'));
  const md1 = fs.readFileSync(planEnriched, 'utf8');
  assert.ok(md1.includes('## 🛡️ 基础内容边界核对'));
  assert.ok(md1.includes('新增页底收束条「立项定位小结」'));
  assert.ok(md1.includes('2 个要点框内增量扩充修饰/衔接说明'));

  // 2) Drift case: dropped figure 6.8万 + rewritten keyLine + dropped item title
  const drifted = {
    ...base,
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '小预算撬动大促',
        items: [
          { title: '全新标题', detail: '预算 4,720.37 元落地。' },
        ],
      },
    ],
  };
  const driftedPath = write('drifted.json', drifted);
  const r2 = run('outline:lint', driftedPath, '--base', basePath);
  assert.equal(r2.status, 0, r2.stderr);
  const rep2 = JSON.parse(r2.stdout);
  assert.equal(rep2.baseComparison.pages[0].status, 'drift-warning');
  assert.ok(rep2.warnings.some((w) => w.code === 'base-keyline-changed'));
  assert.ok(rep2.warnings.some((w) => w.code === 'base-figure-missing' && w.message.includes('6.8')));
  assert.ok(rep2.warnings.some((w) => w.code === 'base-item-title-missing'));

  // 3) layout-only mode: any text addition triggers locked-copy-modified
  const lockedModified = {
    ...enriched,
    copyMode: 'layout-only',
  };
  const lockedPath = write('locked.json', lockedModified);
  const r3 = run('outline:lint', lockedPath, '--base', basePath);
  assert.equal(r3.status, 0, r3.stderr);
  const rep3 = JSON.parse(r3.stdout);
  assert.equal(rep3.baseComparison.pages[0].status, 'locked-violation');
  assert.ok(rep3.warnings.some((w) => w.code === 'locked-copy-modified'));
});

test('P2: periods status="done" 全完成态渲染 + fast:build 直接出稿透出 selectionNotes/enrichmentNotes', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-p2-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  const outline = {
    title: 'P2 完成态与备查透出验证',
    copyMode: 'incremental',
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '全流程 4 阶段全部按期结案',
        selectionNote: '13.81 元尾差留后台备查，正文不展开',
        enrichmentNote: '保留原稿4阶段主干，仅补充推进衔接说明',
        periodsHeading: '复盘推进节奏',
        periods: [
          { label: '5月7日', title: '立项审批', status: 'done', points: ['三级批复完成'] },
          { label: '5月9日', title: '下单采买', status: 'done', points: ['双线采购启动'] },
          { label: '5月15日', title: '签收发放', status: 'done', points: ['79件奖品签收'] },
          { label: '5月26日', title: '报销结案', status: 'done', points: ['审批归档闭环'] },
        ],
      },
      {
        id: 'p2',
        role: 'summary',
        keyLine: '未传 status 保持默认三态步进',
        periods: [
          { label: 'Q1', title: '筹备', points: ['完成立项'] },
          { label: 'Q2', title: '试点', points: ['完成试点'] },
          { label: 'Q3', title: '推广', points: ['正在推进'] },
          { label: 'Q4', title: '收官', points: ['待启动'] },
        ],
      },
    ],
  };
  const outlinePath = path.join(dir, 'outline.json');
  const htmlPath = path.join(dir, 'out.html');
  fs.writeFileSync(outlinePath, JSON.stringify(outline, null, 2));

  const built = run('fast:build', outlinePath, htmlPath, '--workspace', path.join(dir, 'ws'));
  assert.equal(built.status, 0, built.stderr);
  const res = JSON.parse(built.stdout);

  // 1) fast:build surfaces copyMode, selectionNotes, enrichmentNotes in outlineLint
  assert.equal(res.outlineLint.copyMode, 'incremental');
  assert.equal(res.outlineLint.selectionNotes.length, 1);
  assert.ok(res.outlineLint.selectionNotes[0].note.includes('13.81 元尾差'));
  assert.equal(res.outlineLint.enrichmentNotes.length, 1);
  assert.ok(res.outlineLint.enrichmentNotes[0].note.includes('保留原稿4阶段主干'));

  // 2) p1 (all status="done"): all 4 nodes show ✓, zero halo, fg rail spans full bg rail
  const proj = extractPortableProject(fs.readFileSync(htmlPath, 'utf8'));
  const els1 = proj.slides[0].elements;
  const nums1 = [1, 2, 3, 4].map((n) => els1.find((e) => e.id === `pd-num-${n}`)?.text);
  assert.deepEqual(nums1, ['✓', '✓', '✓', '✓'], 'all 4 done periods must render checkmarks');
  assert.ok(!els1.some((e) => String(e.id || '').startsWith('pd-halo-')), 'no active halo when all periods are done');
  const bg1 = els1.find((e) => e.id === 'pd-rail-bg');
  const fg1 = els1.find((e) => e.id === 'pd-rail-fg');
  assert.equal(fg1.bounds[2], bg1.bounds[2], 'foreground rail should span full width when all periods are done');
  // Variants (including uiVerticalTimeline) also honor all-done status without showing "重点推进"
  const variantTexts1 = (proj.slides[0].layoutVariants || []).flatMap((v) => (v.elements || []).map((e) => e.text || ''));
  assert.ok(!variantTexts1.includes('重点推进'), 'all-done variants must not label final stage as 重点推进');

  // 3) p2 (no status): preserves legacy default 3-state behavior (done, done, active, pending)
  const els2 = proj.slides[1].elements;
  const nums2 = [1, 2, 3, 4].map((n) => els2.find((e) => e.id === `pd-num-${n}`)?.text);
  assert.deepEqual(nums2, ['✓', '✓', '3', '4'], 'legacy default without status must stay unchanged');
  assert.ok(els2.some((e) => e.id === 'pd-halo-3'), 'legacy default highlights 3rd step');
});

test('大纲评审口头主线、纯标题顺读与占比/漏斗确定性前提校验', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-plan-checks-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  const outline = {
    title: '五分钟经营汇报',
    audience: '经营负责人',
    goal: '听清经营结果并讨论明年交付重点',
    throughLine: '今年营收 4,800 万超额达标，明年聚焦把平均交付从 68 天压到 35 天。',
    pages: [
      {
        id: 'p1',
        role: 'summary',
        keyLine: '营收构成占比合计 120% 触发偏离提示',
        breakdown: {
          title: '错误占比示例',
          items: [
            { label: '订阅', value: '2400万', pct: 60 },
            { label: '增购', value: '2400万', pct: 60 },
          ],
        },
      },
      {
        id: 'p2',
        role: 'analysis',
        keyLine: '同单位漏斗不降反升触发提示',
        funnel: {
          title: '非递减漏斗',
          steps: [
            { label: '线索', value: '300', unit: '个' },
            { label: '签约', value: '450', unit: '个' },
          ],
        },
      },
      {
        id: 'p3',
        role: 'analysis',
        keyLine: '混用单位漏斗触发单位提示',
        funnel: {
          title: '跨单位漏斗',
          steps: [
            { label: '商机', value: '3000', unit: '个' },
            { label: '签约客户', value: '432', unit: '家' },
          ],
        },
      },
      {
        id: 'p4',
        role: 'analysis',
        keyLine: '合规占比与递减漏斗均不误报',
        breakdown: {
          title: '正常占比',
          items: [
            { label: '订阅', value: '2400万', pct: 50 },
            { label: 'AI增购', value: '1200万', pct: 25 },
            { label: '定制与运维', value: '1200万', pct: 25 },
          ],
        },
        funnel: {
          title: '正常漏斗',
          steps: [
            { label: '立项商机', value: '3000', unit: '个' },
            { label: '意向推进', value: '1200', unit: '个' },
            { label: '成交单', value: '432', unit: '个' },
          ],
        },
      },
    ],
  };

  const outlinePath = path.join(dir, 'outline.json');
  const planPath = path.join(dir, 'plan.md');
  fs.writeFileSync(outlinePath, JSON.stringify(outline, null, 2));

  const lint = run('outline:lint', outlinePath, '--md', planPath);
  assert.equal(lint.status, 0, lint.stderr);
  const rep = JSON.parse(lint.stdout);
  assert.ok(rep.warnings.some((w) => w.page === 'p1' && w.code === 'breakdown-pct-sum-mismatch'));
  assert.ok(rep.warnings.some((w) => w.page === 'p2' && w.code === 'funnel-non-monotonic'));
  assert.ok(rep.warnings.some((w) => w.page === 'p3' && w.code === 'funnel-unit-mismatch'));
  assert.ok(!rep.warnings.some((w) => w.page === 'p4' && (w.code.startsWith('breakdown-') || w.code.startsWith('funnel-'))));

  const md = fs.readFileSync(planPath, 'utf8');
  assert.ok(md.includes('- **口头主线**：今年营收 4,800 万超额达标'));
  assert.ok(md.includes('## 📖 纯标题顺读检查'));
  assert.ok(md.includes('- **P4** [analysis]：合规占比与递减漏斗均不误报'));
});





function metricLint(copyMode, edit, prepare = () => {}) {
  const data = [
    { label: '目标营收', value: '4200', unit: '万' },
    { label: '实际营收', value: '4800', unit: '万' },
    { label: '立项预计增量', value: '6.8', unit: '万' },
  ];
  prepare(data);
  const baseOutline = { copyMode, pages: [{ id: 'rev', role: 'analysis', keyLine: '年度营收', data }] };
  const next = structuredClone(baseOutline);
  edit(next.pages[0].data);
  const { report } = normalizeAndLintOutline(next, { baseOutline });
  return { ...report.baseComparison.pages[0], warnings: report.warnings };
}

for (const mode of [undefined, 'layout-only', 'locked-copy']) {
  for (const [name, edit, expected] of [
    ['互换', d => { [d[0].value, d[1].value] = [d[1].value, d[0].value]; },
      [/data\[0\].value.*目标营收.*4200.*4800/, /data\[1\].value.*实际营收.*4800.*4200/]],
    ['口径', d => { d[2].label = '实际增量'; }, [/data\[2\].label.*口径.*立项预计增量.*实际增量/]],
    ['单位', d => { d[1].unit = '元'; }, [/data\[1\].unit.*实际营收.*万.*元/]],
    ['换数', d => { d[1].value = '4900'; }, [/data\[1\].value.*实际营收.*4800.*4900/]],
  ]) {
    test(`指标核对 ${mode ?? '默认'} ${name}`, () => {
      const result = metricLint(mode, edit);
      assert.equal(result.status, mode ? 'locked-violation' : 'drift-warning');
      const changes = result.warnings.filter(w => w.page === 'rev' && w.code === 'base-metric-changed');
      assert.equal(changes.length, expected.length);
      expected.forEach((pattern, i) => assert.match(changes[i].message, pattern));
      assert.equal(result.warnings.some(w => w.code === 'base-figure-missing'), name === '换数');
    });
  }

  test(`指标核对 ${mode ?? '默认'} 配色、换序、同值、重名`, () => {
    const sameValue = d => { d[1].value = '4200'; };
    const duplicate = d => { d[1].label = '目标营收'; };
    for (const prepare of [sameValue, duplicate]) {
      const result = metricLint(mode, d => { d.reverse(); d[0].color = '#112233'; }, prepare);
      assert.equal(result.status, 'preserved');
      assert.deepEqual(result.modifiedFields, []);
      assert.equal(result.metricOrderChanged, true);
    }
    const equal = metricLint(mode, d => { d[1].unit = '元'; }, sameValue);
    assert.equal(equal.modifiedFields.length, 1);
    assert.match(equal.modifiedFields[0], /实际营收/);
    const ambiguous = metricLint(mode, d => { d[1].value = '4200'; }, duplicate);
    assert.equal(ambiguous.status, mode ? 'locked-violation' : 'drift-warning');
    assert.ok(ambiguous.warnings.some(w => w.code === 'base-metric-ambiguous' && /无法唯一/.test(w.message)));
    assert.ok(!ambiguous.warnings.some(w => w.code === 'base-metric-changed'));
  });
}

test('fast:build --base 在写入前阻止锁稿违规，保留旧稿和工作区', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawang-base-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  const write = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value));
  const base = { title: '经营简报', copyMode: 'locked-copy', pages: [{
    id: 'p1', role: 'analysis', keyLine: '年度营收', data: [{ label: '预计增量', value: '6.8', unit: '万' }],
  }] };
  const next = structuredClone(base);
  next.pages[0].data[0].label = '实际增量';
  const run = (...args) => spawnSync(process.execPath, [cli, 'fast:build', file('next.json'), file('out.html'),
    '--workspace', file('ws'), ...args], { encoding: 'utf8' });
  const compare = () => run('--base', file('base.json'));
  write('base.json', base);
  write('next.json', next);
  fs.writeFileSync(file('out.html'), '手工编辑保留');
  const blocked = compare();
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.match(blocked.stderr, /p1.*data\[0\].label.*预计增量.*实际增量/);
  const failed = JSON.parse(blocked.stdout);
  assert.equal(failed.ok, false);
  assert.equal(failed.outlineLint.baseComparison.pages[0].status, 'locked-violation');
  assert.equal(fs.readFileSync(file('out.html'), 'utf8'), '手工编辑保留');
  assert.equal(fs.existsSync(file('ws')), false);

  delete next.copyMode;
  write('next.json', next);
  assert.equal(compare().status, 1, '新稿遗漏模式也要保留原稿锁定');
  assert.match(run('--base').stderr, /--base/);
  write('base.json', { pages: [] });
  assert.match(compare().stderr, /--base/);
  assert.equal(fs.readFileSync(file('out.html'), 'utf8'), '手工编辑保留');

  write('base.json', base);
  write('next.json', base);
  const good = compare();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(JSON.parse(good.stdout).outlineLint.baseComparison.pages[0].status, 'preserved');
  const missing = run();
  assert.equal(missing.status, 0, missing.stderr);
  assert.match(missing.stderr, /未核对原稿/);
  assert.equal(JSON.parse(missing.stdout).outlineLint.baseComparison, null);

  delete base.copyMode;
  write('base.json', base);
  write('next.json', next);
  const review = compare();
  assert.equal(review.status, 0, review.stderr);
  assert.equal(JSON.parse(review.stdout).outlineLint.baseComparison.pages[0].status, 'drift-warning');
  assert.match(review.stderr, /请复核指标/);
});
