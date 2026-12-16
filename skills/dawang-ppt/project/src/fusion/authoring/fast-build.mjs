// Fast pure-Node build pipeline: Semantic Outline JSON -> composeReportDeck -> ProjectV2 -> Single-File HTML (+ optional PPTX).
// Zero Chrome launches, zero multi-round LLM contract ceremony, < 1 second end-to-end.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createFastMeasurer } from '../planning/fast-measurer.mjs';
import { composeReportDeck, draftDeckClaims } from './report-deck.mjs';
import { createAuthoredProject } from './create-project.mjs';
import { stageMedia } from './media.mjs';
import { workspacePath } from './workspace.mjs';
import { saveProject, loadProject } from '../project/store.mjs';
import { writePortableDeckHtml } from '../shell/page.jsx';
import { exportProjectPptxHeadless } from '../export/pptx.mjs';
import { reportPalette } from './report-palettes.mjs';
import { applyIntent, inspectIntent } from './visual-intent.mjs';
import { reviewDraft, checkRender } from './finished-review.mjs';
import { renderPreviewGrid } from './preview-grid.mjs';
import { attachLayoutVariants } from './layout-variants.mjs';
import { compareOutlineAgainstBase, normalizeAndLintOutline } from './outline-normalizer.mjs';
import { extractPortableProject } from '../portable/html.mjs';

import { copyLocked } from '../editor/chart-review.mjs';

function restoreManualOverrides(old, next, edits) {
  const layouts = slide => new Map((slide.layoutVariants || []).map(v => [v.id, v]));
  const variants = layouts(next);
  const prior = layouts(old);
  const active = old.activeLayoutId || 'classic';
  prior.set(active, old);
  if (Object.values(old.chartView?.layouts || {}).some(layout => layout.locked))
    throw new Error(`${old.slideId} 图表已锁位，请在副本解锁后再重建该页`);
  for (const [layout, source] of prior) {
    const targets = [variants.get(layout)];
    if (layout === (next.activeLayoutId || 'classic')) targets.push(next);
    for (const e of source.elements || []) {
      const moved = e.manualBounds || (layout === active && edits.some(edit =>
        edit.slideId === old.slideId && edit.type === 'geometry' && edit.elementId === e.id));
      if (!e.manualStyle && !moved) continue;
      const destinations = targets.filter(Boolean);
      if (!destinations.length) throw new Error(`${old.slideId} 人工调整的版式 ${layout} 已不存在`);
      for (const target of destinations) {
        const found = target.elements.find(item => item.id === e.id && item.type === e.type);
        if (!found || (e.text !== found.text && e.id !== 'title'))
          throw new Error(`${old.slideId}/${e.id} 人工调整与重建内容冲突，已停止写入`);
        if (e.manualStyle) {
          found.manualStyle = structuredClone(e.manualStyle);
          found.style = {...found.style, ...found.manualStyle};
        }
        if (moved) { found.bounds = [...e.bounds]; found.manualBounds = true; }
      }
    }
  }
}

function mergeProjectSlidesPreservingEdits(baseProject, incomingProject, rawPages = [], onlySlides = null) {
  const baseById = new Map((baseProject.slides || []).map((s) => [s.slideId, s]));
  const incomingById = new Map((incomingProject.slides || []).map((s) => [s.slideId, s]));
  const explicitOnly = Array.isArray(onlySlides) && onlySlides.length
    ? new Set(onlySlides.map((s) => String(s).trim()).filter(Boolean))
    : null;
  const isPartialPatch = Boolean(explicitOnly) || rawPages.length > 0 && rawPages.length < baseProject.slides.length && rawPages.every((p) => Boolean(p.id));
  const targetSet = explicitOnly || (isPartialPatch ? new Set(rawPages.map((p) => p.id)) : new Set(incomingProject.slides.map((s) => s.slideId)));

  // Determine final slide ordering
  const baseOrder = baseProject.editorState?.slideOrder?.length
    ? [...new Set([...baseProject.editorState.slideOrder, ...baseById.keys()])]
    : baseProject.slides.map((s) => s.slideId);
  const deletedSet = new Set(baseProject.editorState?.deletedSlides || []);

  let finalIds;
  if (isPartialPatch) {
    finalIds = baseOrder.filter((id) => !deletedSet.has(id) && (baseById.has(id) || incomingById.has(id)));
    for (const p of rawPages) {
      const pid = p.id;
      if (!targetSet.has(pid) || deletedSet.has(pid) || finalIds.includes(pid)) continue;
      const afterIdx = p.after ? finalIds.indexOf(p.after) : -1;
      if (afterIdx >= 0) finalIds.splice(afterIdx + 1, 0, pid);
      else finalIds.push(pid);
    }
  } else {
    finalIds = incomingProject.slides.map((s) => s.slideId);
  }

  const locked = slide => copyLocked(baseProject, slide);
  if (copyLocked(baseProject,{}) && JSON.stringify(finalIds) !== JSON.stringify(baseOrder.filter(id=>!deletedSet.has(id))))
    throw new Error('锁稿不能增删页面或调整顺序');
  for (const [sid, old] of baseById) {
    if (!locked(old) || deletedSet.has(sid)) continue;
    if (!finalIds.includes(sid)) throw new Error(`锁稿页面 ${sid} 缺失`);
    if (!targetSet.has(sid)) continue;
    const next = incomingById.get(sid);
    const single = slide => ({copyMode:'locked-copy',pages:[{...slide.semanticPage,id:sid}]});
    if (!old.semanticPage || !next?.semanticPage ||
        compareOutlineAgainstBase(single(old),single(next),[]).pages[0].status !== 'preserved')
      throw new Error(`锁稿页面 ${sid} 不允许修改内容`);
  }
  const mergedSlides = [];
  const preservedIds = [];
  const updatedIds = [];
  for (const sid of finalIds) {
    if (!targetSet.has(sid) && baseById.has(sid)) {
      mergedSlides.push(structuredClone(baseById.get(sid)));
      preservedIds.push(sid);
    } else if (incomingById.has(sid)) {
      const updated = structuredClone(incomingById.get(sid));
      const old = baseById.get(sid);
      if (old) {
        if (locked(old)) updated.copyMode = old.copyMode || old.semanticPage?.copyMode || baseProject.requirements.copyMode;
        restoreManualOverrides(old, updated, baseProject.sources?.userEdits || []);
      }
      mergedSlides.push(updated);
      updatedIds.push(sid);
    } else if (baseById.has(sid)) {
      mergedSlides.push(structuredClone(baseById.get(sid)));
      preservedIds.push(sid);
    }
  }

  // Re-sync page counter footers ("01 / N") across all slides after insert/merge
  const totalStr = String(mergedSlides.length).padStart(2, '0');
  mergedSlides.forEach((sl, idx) => {
    if (preservedIds.includes(sl.slideId) && baseOrder.length === finalIds.length && baseOrder[idx] === sl.slideId) return;
    const curStr = String(idx + 1).padStart(2, '0');
    const syncFooterEls = (els) => {
      for (const el of els || []) {
        if (el.manualStyle || el.manualBounds || !/^\s*\d+\s*\/\s*\d+\s*$/.test(el.text || '')) continue;
        if ((el.id === 'no' || el.id === 'num') && typeof el.text === 'string') {
          el.text = `${curStr} / ${totalStr}`;
        } else if (/^v-.*-ft-r$|^v-split-spg$/.test(el.id || '') && typeof el.text === 'string') {
          el.text = `${idx + 1} / ${mergedSlides.length}`;
        }
      }
    };
    syncFooterEls(sl.elements);
    for (const v of sl.layoutVariants || []) syncFooterEls(v.elements);
  });

  // Merge media entries & contentPlan nodes/slides cleanly
  const mediaById = new Map((baseProject.media?.entries || []).map((m) => [m.mediaId, m]));
  for (const m of incomingProject.media?.entries || []) {
    mediaById.set(m.mediaId, m);
  }
  const mergedNodes = { ...(baseProject.contentPlan?.nodes || {}), ...(incomingProject.contentPlan?.nodes || {}) };
  const basePlanById = new Map((baseProject.contentPlan?.slides || []).map((sp) => [sp.slideId, sp]));
  const incPlanById = new Map((incomingProject.contentPlan?.slides || []).map((sp) => [sp.slideId, sp]));
  const mergedPlanSlides = finalIds
    .map((sid) => (!targetSet.has(sid) && basePlanById.has(sid) ? basePlanById.get(sid) : (incPlanById.get(sid) || basePlanById.get(sid))))
    .filter(Boolean);

  const out = {
    ...incomingProject,
    sources: {...incomingProject.sources, userEdits: [...(baseProject.sources?.userEdits || []), ...(incomingProject.sources?.userEdits || [])]},
    requirements: {
      ...incomingProject.requirements,
      ...(baseProject.requirements?.copyMode ? {copyMode:baseProject.requirements.copyMode} : {}),
      projectId: baseProject.requirements?.projectId || incomingProject.requirements.projectId,
      title: isPartialPatch ? (baseProject.requirements?.title || incomingProject.requirements.title) : incomingProject.requirements.title,
    },
    designChoice: baseProject.designChoice?.appearance
      ? structuredClone(baseProject.designChoice)
      : incomingProject.designChoice,
    contentPlan: {
      ...incomingProject.contentPlan,
      nodes: mergedNodes,
      slides: mergedPlanSlides,
    },
    media: { entries: [...mediaById.values()] },
    slides: mergedSlides,
    editorState: {
      ...(baseProject.editorState || {}),
      slideOrder: mergedSlides.map((s) => s.slideId),
      deletedSlides: [],
    },
  };
  return { project: out, preservedSlides: preservedIds, updatedSlides: updatedIds };
}

function slugifyProjectId(title) {
  const ascii = String(title || 'deck')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return (ascii || 'deck') + '-' + Date.now().toString(36);
}

// Convert a minimal semantic outline (even without verbose sources/from/baseline ceremony)
// into a complete scaffold ready for composeReportDeck.
function normalizeSemanticOutline(raw) {
  const title = raw.title || '工作汇报';
  const projectId = raw.projectId || slugifyProjectId(title);
  const period = raw.period || '';
  const scenario = raw.scenario || 'management-report';
  const pages = (raw.pages || []).map((p, idx) => {
    const id = p.id || `p${idx + 1}`;
    const role = p.role || (idx === 0 && p.isCover ? 'cover' : 'summary');
    const fallbackText = p.subtitle || p.name || p.title || (role === 'closing' ? '感谢聆听 · 欢迎指正' : role === 'section' ? `章节 ${idx + 1}` : `第 ${idx + 1} 页`);
    const keyLine = typeof p.keyLine === 'string'
      ? { text: p.keyLine, source: 'quoted', from: 'outline' }
      : (p.keyLine || { text: fallbackText, source: 'quoted', from: 'outline' });
    return {
      ...p,
      id,
      role,
      keyLine,
    };
  });
  return {
    ...raw,
    title,
    projectId,
    period,
    scenario,
    reportType: raw.reportType || 'report',
    scope: raw.scope || 'full',
    pages,
  };
}

function buildLightweightScaffold(outline, paletteId) {
  const palette = typeof paletteId === 'string' ? reportPalette(paletteId) : paletteId;
  const contentNodes = {};
  const slidePlans = outline.pages.map((p, idx) => {
    const slideId = p.id || `p${idx + 1}`;
    const zones = [];
    const regions = [];
    const addZone = (id, role = 'evidence') => {
      if (zones.some((z) => z.id === id)) return;
      zones.push({ id, role, bounds: [96, 146, 1728, 864] });
      regions.push({ zoneId: id, role, bindings: [] });
    };

    if (p.role === 'cover') {
      addZone('cover', 'focus');
      if (p.data?.length) addZone('metrics', 'data');
      if (p.photos?.length) addZone('photos', 'media');
    } else if (p.role === 'section' || p.role === 'closing') {
      addZone(p.role, 'focus');
      if (p.data?.length) addZone('metrics', 'data');
      if (p.items?.length) addZone('items', 'evidence');
      if (p.photos?.length) addZone('photos', 'media');
    } else {
      if (p.data?.length) addZone('metrics', 'data');
      if (p.items?.length) addZone('items', 'evidence');
      if (p.table) addZone('table', 'data');
      if (Array.isArray(p.tables)) p.tables.forEach((_, ti) => addZone(`table-${ti + 1}`, 'data'));
      if (p.compare) addZone('compare', 'evidence');
      if (p.breakdown) addZone('breakdown', 'data');
      if (p.funnel) addZone('funnel', 'data');
      if (p.hub) addZone('hub', 'flow');
      if (p.matrix) addZone('matrix', 'evidence');
      if (p.diagnosis) addZone('diagnosis', 'evidence');
      if (p.tracker) addZone('tracker', 'data');
      if (p.featureMatrix) addZone('featureMatrix', 'data');
      if (p.gauges) addZone('gauges', 'data');
      if (p.pyramid) addZone('pyramid', 'flow');
      if (p.gantt) addZone('gantt', 'flow');
      if (p.quotes) addZone('quotes', 'evidence');
      if (p.barChart) addZone('barChart', 'data');
      if (p.lineChart) addZone('lineChart', 'data');
      if (p.rankList) addZone('rankList', 'data');
      if (p.execBrief) addZone('execBrief', 'data');
      if (p.orbit) addZone('orbit', 'flow');
      if (p.iceberg) addZone('iceberg', 'evidence');
      if (p.radar) addZone('radar', 'data');
      if (p.specCard) addZone('specCard', 'evidence');
      if (p.okr) addZone('okr', 'flow');
      if (p.risks) addZone('risks', 'evidence');
      if (p.dualTrack) addZone('dualTrack', 'flow');
      if (p.periods?.length) addZone('periods', 'flow');
      if (Array.isArray(p.flows)) p.flows.forEach((_, fi) => addZone(`flow-${fi + 1}`, 'flow'));
      if (Array.isArray(p.chains)) p.chains.forEach((_, ci) => addZone(`chain-${ci + 1}`, 'flow'));
      if (Array.isArray(p.statements)) {
        p.statements.forEach((st, si) => addZone(st.id || `statement-${si + 1}`, 'note'));
      }
      if (p.photos?.length) addZone('photos', 'media');
    }

    contentNodes[`${slideId}:title`] = { text: p.keyLine.text, kind: 'headline', importance: 'required' };

    return {
      slideId,
      role: p.role,
      readerTask: p.readerTask || `理解${p.keyLine.text}`,
      keyLine: { text: p.keyLine.text, source: p.keyLine.source || 'quoted', from: p.keyLine.from || 'outline' },
      requiredRefs: [],
      visualDecision: {
        pattern: 'free',
        focus: { elementId: 'title', text: p.focus || p.keyLine.text },
        layout: '确定性组版',
        zones,
      },
      regions,
    };
  });

  return {
    requirements: {
      ...(outline.copyMode ? { copyMode: outline.copyMode } : {}),
      projectId: outline.projectId,
      title: outline.title,
      audience: outline.audience || '管理层与团队',
      goal: outline.goal || outline.title,
      scope: outline.scope || 'full',
      scenario: outline.scenario || 'management-report',
    },
    designChoice: {
      layoutEngine: 'dawang-authored-v1',
      styleId: 'authored/custom',
      appearance: { palette },
    },
    contentPlan: {
      scenario: outline.scenario || 'management-report',
      audience: outline.audience || '管理层与团队',
      purpose: outline.goal || outline.title,
      nodes: contentNodes,
      slides: slidePlans,
      throughLine: outline.throughLine || outline.title,
      ruleChecklist: { scenario: outline.scenario || 'management-report', items: {} },
    },
    media: { entries: [] },
    sources: {
      entries: Array.isArray(outline.sources) && outline.sources.length
        ? outline.sources
        : [{ sourceId: 'outline', kind: 'outline', label: outline.title }],
    },
    slides: [],
  };
}

/**
 * Pure-Node ultra-fast deck builder:
 * Accepts either a lightweight Semantic Outline JSON, an authored.json, or an existing deck-project.json.
 * Outputs a single self-contained offline HTML (with FontFace WOFF2 dual fonts + AssetPool + fast editor)
 * and optionally a native editable PPTX directly from Deck IR.
 */
export async function fastBuildDeck(options = {}) {
  return build(options);
}

async function build(options, originalDraft = null) {
  const {
    inputFile,
    outFile,
    pptxFile = null,
    previewFile = null,
    packFile = null,
    palette = null,
    header = 'tag',
    footer,
    fontFamily = 'Source Han Sans SC',
    displayFamily = 'YouSheBiaoTiHei',
    workspaceDir,
    depth, restoreBase = false, repairDraft = false,
    baseFile = null,
    mergeFromHtml = null,
    onlySlides = null,
  } = options;
  const start = performance.now();
  const phases = {};
  const absInput = path.resolve(inputFile);
  const inputDir = path.dirname(absInput);
  const combined = originalDraft !== null;
  let raw = originalDraft ?? JSON.parse(fs.readFileSync(absInput, 'utf8'));
  const sourceDraft = raw;
  let baseOutline = null;
  if (baseFile) {
    if (!Array.isArray(raw.pages) || !raw.pages.length) throw new Error('--base 仅支持有 pages 的非空大纲输入');
    baseOutline = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
    if (!Array.isArray(baseOutline?.pages) || !baseOutline.pages.length ||
        baseOutline.pages.some(page => !page || typeof page !== 'object' || Array.isArray(page))) {
      throw new Error('--base 需要包含非空 pages 的原始大纲');
    }
  }
  let review;
  if ((restoreBase || repairDraft) && !depth) throw Error('自动修正需要 --depth');
  if (depth) {
    if (!raw.pages?.length || mergeFromHtml || onlySlides || !previewFile)
      throw Error('--depth 仅用于完整大纲且需要 --preview，局部返工沿用原路径');
    if (restoreBase && baseFile && fs.realpathSync(baseFile) === fs.realpathSync(absInput))
      throw Error('需要独立原稿');
    const {outline, ...result} = reviewDraft(raw,baseOutline,combined ? 'standard' : depth,restoreBase,repairDraft);
    review = result;
    if (combined) {
      review.depth = depth;
      review.zoom = outline.pages.map((_,i)=>i+1);
    }
    raw = outline;
    if (review.blocked) return {ok:false, review, error:'成稿复核存在未解决的差异，未写入输出'};
  }
  // Compare the same source under the same full-page audit. Never stage the
  // alternate deck into the user's workspace or export it over their files.
  const splitPages = review?.decisions?.filter(d=>d.split) || [];
  let alternative;
  if (splitPages.length) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'dawang-review-'));
    try {
      const alt = await build({...options, workspaceDir:path.join(dir,'workspace'),
        outFile:path.join(dir,'combined.html'), pptxFile:null, previewFile:path.join(dir,'combined.png')}, sourceDraft);
      alternative = {ok:alt.ok, issues:alt.review?.renderIssues, observed:alt.review?.observed};
    } finally {
      fs.rmSync(dir,{recursive:true,force:true});
    }
  }
  let baseHtmlProject = null;
  if (mergeFromHtml) {
    const basePath = path.resolve(mergeFromHtml);
    try {
      baseHtmlProject = extractPortableProject(fs.readFileSync(basePath, 'utf8'));
    } catch (error) {
      throw new Error(`无法读取返工底稿 ${basePath}：${error.message}`, { cause: error });
    }
    if (!Array.isArray(raw.pages)) throw new Error('局部返工需要带 pages 的大纲');
  }
  const explicitWsDir = workspaceDir ? path.resolve(workspaceDir) : null;
  const existingWsFile = explicitWsDir ? path.join(explicitWsDir, 'deck-project.json') : null;
  const prevWorkspaceProject = existingWsFile && fs.existsSync(existingWsFile)
    ? (() => { try { return loadProject(existingWsFile); } catch { return null; } })()
    : null;

  let project;
  let composeInfo = null;
  let outlineLintInfo = null;
  let mergeInfo = null;

  const composeStart = performance.now();
  if (Array.isArray(raw.pages)) {
    // Pre-compose normalizer: resolve IMG-XX / TBL-XX short IDs, strip duplicate numberings, auto-fill pct & focus
    const { outline: lintedOutline, report: lintReport } = normalizeAndLintOutline(raw, {
      baseOutline,
      packFile,
      baseDir: inputDir,
    });
    const selectionNotes = (lintReport.pages || [])
      .filter((p) => p.selectionNote)
      .map((p) => ({ page: p.id, pageNo: p.pageNo, note: p.selectionNote }));
    const enrichmentNotes = (lintReport.pages || [])
      .filter((p) => p.enrichmentNote)
      .map((p) => ({ page: p.id, pageNo: p.pageNo, note: p.enrichmentNote }));
    const baseComparison = lintReport.baseComparison ?? null;
    outlineLintInfo = {
      baseComparison,
      packFile: lintReport.packFile,
      resolvedPhotos: lintReport.resolvedPhotosCount,
      resolvedTables: lintReport.resolvedTablesCount,
      autoFixes: lintReport.autoFixes.length,
      warnings: lintReport.warnings,
      ...(lintReport.reportPlan ? { reportPlan: lintReport.reportPlan } : {}),
      overloadPages: lintReport.overloadPages,
      sparsePages: lintReport.sparsePages,
      ...(lintedOutline.copyMode ? { copyMode: lintedOutline.copyMode } : {}),
      ...(selectionNotes.length ? { selectionNotes } : {}),
      ...(enrichmentNotes.length ? { enrichmentNotes } : {}),
    };
    // Stop before composing, saving a revision, or touching any output.
    if (baseComparison?.pages.some(page => page.status === 'locked-violation')) {
      return { ok: false, mode: 'fast-build-node', ...(review ? {review} : {}), outlineLint: outlineLintInfo, error: '锁稿违规，已停止构建，未写入输出' };
    }
    if (lintReport.reportPlan?.blocked) {
      return { ok: false, mode: 'fast-build-node', ...(review ? {review} : {}), outlineLint: outlineLintInfo, error: '材料去向或必讲证据缺失，已停止构建，未写入输出' };
    }
    // A revision that omits copyMode must still open locked in the offline editor.
    if (baseOutline) {
      const locks = new Set(['locked-copy','layout-only']);
      if (locks.has(baseOutline.copyMode)) lintedOutline.copyMode = baseOutline.copyMode;
      const modes = new Map(baseOutline.pages.map((page,i)=>[page.id || `p${i+1}`,page.copyMode]));
      lintedOutline.pages.forEach((page,i)=>{
        const mode = modes.get(page.id || `p${i+1}`);
        if (locks.has(mode)) page.copyMode = mode;
      });
    }
    const designPages = review && !baseHtmlProject && !baseOutline
      ? lintedOutline.pages.map(p=>p.visualIntent?.composition ? structuredClone(p) : null) : [];
    if (review) {
      for (const page of lintedOutline.pages) applyIntent(page,lintedOutline,baseOutline);
    }
    const inheritedProjectId = lintedOutline.projectId
      || baseHtmlProject?.requirements?.projectId
      || prevWorkspaceProject?.requirements?.projectId;
    const inheritedTitle = lintedOutline.title || baseHtmlProject?.requirements?.title;
    // Lightweight semantic outline -> deterministic whole-deck composer (pure Node)
    const outline = normalizeSemanticOutline({
      ...lintedOutline,
      ...(inheritedTitle ? { title: inheritedTitle } : {}),
      ...(inheritedProjectId ? { projectId: inheritedProjectId } : {}),
    });
    const paletteChoice = palette || raw.palette || baseHtmlProject?.designChoice?.appearance?.palette || 'blue-gold';
    const deck = buildLightweightScaffold(outline, paletteChoice);
    const measurer = createFastMeasurer();
    try {
      const composed = await composeReportDeck({
        outline,
        deck,
        palette: paletteChoice,
        measurer,
        footer: footer ?? raw.footer ?? [outline.title, outline.period].filter(Boolean).join(' · '),
        designPages,
        layouts: raw.layouts || {},
        header: raw.header || header,
        baseDir: inputDir,
        fontFamily: raw.fontFamily || fontFamily,
        displayFamily: raw.displayFamily || displayFamily,
      });
      const claims = draftDeckClaims({
        deck,
        outline,
        palette: paletteChoice,
        projectId: outline.projectId,
      });
      if (claims?.throughLine) deck.contentPlan.throughLine = claims.throughLine;
      if (claims?.ruleChecklist) deck.contentPlan.ruleChecklist = claims.ruleChecklist;
      // Attach 4-5 modern Web UI switchable layout variants to every slide for one-click "换版式"
      const resolvedPalette = typeof paletteChoice === 'string' ? reportPalette(paletteChoice) : paletteChoice;
      const effectiveFooter = footer ?? raw.footer ?? [outline.title, outline.period].filter(Boolean).join(' · ');
      attachLayoutVariants({
        deck,
        outline,
        palette: resolvedPalette,
        footer: effectiveFooter,
        baseDir: inputDir,
      });
      // Persist normalized semanticPage per slide so browser editor can perform instant cross-component morphing & structured item add/delete auto-reflow!
      deck.slides.forEach((s, idx) => {
        const pg = outline.pages.find((p, pi) => (p.id || `p${pi + 1}`) === s.slideId) || outline.pages[idx];
        if (pg) {
          const clonedPg = structuredClone(pg);
          if (Array.isArray(clonedPg.photos)) {
            clonedPg.photos = clonedPg.photos.map((ph) => ({
              ...ph,
              src: ph.src && !/^(data:|https?:|portable-asset:)/.test(ph.src) ? path.resolve(inputDir, ph.src) : ph.src,
            }));
          }
          s.semanticPage = clonedPg;
        }
      });
      composeInfo = {
        scales: composed.scales,
        compositions: composed.compositions,
        rearranged: composed.rearranged,
        sparse: composed.sparse,
        loose: composed.loose,
        layoutVariants: deck.slides.map((s) => ({ slideId: s.slideId, count: s.layoutVariants?.length || 1 })),
      };
    } finally {
      await measurer.close();
    }
    project = createAuthoredProject(deck);
    if (baseHtmlProject) {
      const merged = mergeProjectSlidesPreservingEdits(baseHtmlProject, project, raw.pages, onlySlides);
      project = merged.project;
      mergeInfo = {
        mergedFrom: path.resolve(mergeFromHtml),
        preservedSlides: merged.preservedSlides,
        updatedSlides: merged.updatedSlides,
      };
    }
  } else if ((raw.schemaVersion || (raw.version === 2 && raw.editorState)) && Array.isArray(raw.slides)) {
    // Existing ProjectV2 (deck-project.json)
    project = loadProject(absInput);
  } else {
    // Authored JSON
    project = createAuthoredProject(raw);
  }
  phases.composeMs = Math.round(performance.now() - composeStart);

  // Stage into internal workspace so preview:start / patch:project still work seamlessly
  const stageStart = performance.now();
  const wsDir = workspacePath(project.requirements.projectId, workspaceDir);
  const staged = stageMedia(project, inputDir, wsDir);
  const projectFile = path.join(wsDir, 'deck-project.json');
  const existingRev = fs.existsSync(projectFile)
    ? (() => { try { return loadProject(projectFile)?.revision || null; } catch { return null; } })()
    : null;
  const saved = saveProject(projectFile, staged, existingRev);
  if (!saved.ok) throw new Error('Failed to save workspace project: ' + JSON.stringify(saved));
  project = saved.project;
  phases.workspaceMs = Math.round(performance.now() - stageStart);

  // Pure-Node single-file portable HTML generation (zero Chrome!)
  const htmlStart = performance.now();
  const absOut = path.resolve(outFile);
  const htmlResult = writePortableDeckHtml(project, absOut, { baseDir: wsDir });
  phases.htmlMs = Math.round(performance.now() - htmlStart);

  // Optional pure-Node headless IR -> editable PPTX export
  let pptxResult = null;
  if (pptxFile) {
    const pptxStart = performance.now();
    const absPptx = path.resolve(pptxFile);
    const report = await exportProjectPptxHeadless(htmlResult.tokenizedProject, {
      fileName: absPptx,
      baseDir: wsDir,
      assetPool: htmlResult.assetPool,
      title: project.requirements.title,
    });
    phases.pptxMs = Math.round(performance.now() - pptxStart);
    pptxResult = {
      file: absPptx,
      bytes: fs.statSync(absPptx).size,
      texts: report.texts,
      images: report.images,
      shapes: report.shapes,
      lines: report.lines,
      zipOk: report.zipIntegrity?.ok === true,
    };
  }

  // Optional 1-image visual overview grid + real DOM overflow audit
  let previewResult = null;
  if (previewFile) {
    previewResult = await renderPreviewGrid({
      htmlFile: absOut,
      previewFile: path.resolve(previewFile),
      zoom: review?.zoom,
    });
    phases.previewMs = previewResult.previewMs;
    if (review) {
      review.renderIssues = checkRender(review,previewResult);
      review.visualIntent = raw.pages.map((page,i) =>
        inspectIntent(page,previewResult.views.find(v=>v.id===(page.id || 'p'+(i+1)))));
      for (const result of review.visualIntent) {
        if (result.status === 'conflict') review.renderIssues.push({kind:'visual-intent',...result});
      }
      review.blocked = review.renderIssues.length > 0;
      review.observed = previewResult.views.map(({id,hot,texts})=>{
        const action = review.decisions.find(d=>d.page===id && d.source==='talk.action');
        if (!action) return {id,hot};
        const blocks = texts.filter(t=>action.evidence.some(s=>t.replace(/\s/g,'').includes(s.replace(/\s/g,'')))).length;
        return {id,hot,blocks};
      });
      if (alternative) {
        const improved = splitPages.every(({page})=>{
          const count = candidate=>candidate.observed?.find(v=>v.id===page)?.blocks || 0;
          return count(review)===2 && count(review)>count(alternative);
        });
        const comparison = {combined:alternative, split:{ok:!review.blocked,issues:review.renderIssues,observed:review.observed}};
        if (alternative.ok && (review.blocked || !improved)) {
          const fallback = await build(options,sourceDraft);
          fallback.review.comparison = {...comparison, selected:'combined',reason:'分写未通过复核或未产生独立提示'};
          fallback.durationMs = Math.round(performance.now()-start);
          return fallback;
        }
        review.comparison = {...comparison,selected:review.blocked ? null : 'split',
          reason:review.blocked ? '两个方案均未通过' : alternative.ok ? '行动与限制条件可分开阅读' : '合写未通过复核'};
      }
      delete previewResult.views;
    }
  }

  return {
    ok: !review?.blocked,
    ...(review ? {review} : {}),
    ...(review?.blocked ? {error:'预览复核未通过，输出仅供诊断，禁止交付'} : {}),
    mode: 'fast-build-node',
    projectId: project.requirements.projectId,
    revision: project.revision,
    slides: project.slides.length,
    workspaceDir: wsDir,
    outFile: absOut,
    htmlBytes: htmlResult.bytes,
    htmlMB: Number((htmlResult.bytes / (1024 * 1024)).toFixed(2)),
    embeddedFonts: htmlResult.fonts,
    pooledAssets: htmlResult.assets,
    ...(pptxResult ? { pptx: pptxResult } : {}),
    ...(previewResult ? { preview: previewResult } : {}),
    ...(composeInfo ? { compose: composeInfo } : {}),
    ...(outlineLintInfo ? { outlineLint: outlineLintInfo } : {}),
    ...(mergeInfo ? { merge: mergeInfo } : {}),
    phases,
    durationMs: Math.round(performance.now() - start),
  };
}
