import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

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
