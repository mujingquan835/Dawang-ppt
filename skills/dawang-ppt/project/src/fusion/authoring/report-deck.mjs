import { designBrief, compareEvidence, measureEvidence } from './evidence-composition.mjs';
import { imageElement } from './elements.mjs';
import { validImageCrop } from '../scene/image-crop.mjs';
import { REPORT_ROLES, REPORT_ROLES_COMFY, REPORT_ROLES_COMPACT, REPORT_ROLES_HERO, REPORT_ROLES_LARGE, REPORT_ROLES_ROOMY, actionPanel, categoryBreakdownCard, conversionFunnel, createTheme, diagnosisTrio, dualTrackRoadmap, executiveBriefCard, featureMatrixCard, groupedBarChart, hubArchitecture, icebergModel, imageSize, kpiStrip, labelBand, metricBento, metricTiles, modernGantt, multiLineChart, okrGoalTree, orbitFlywheel, periodTracker, photoGroup, pyramidStack, quadrantMatrix, quoteCards, radarScoreCard, radialGauges, rankedBarList, readableInk, riskMitigationStrip, specProfileCard, textWidth, colorRoles, lighten, pointList, pointsHeight } from './layout-kit.mjs';
import { comparePair, periodBand, periodTimeline } from './report-kit.mjs';
import { capacityFlow, capacityTable, flowEdgeBindings, measureModule } from './capacity-kit.mjs';
import { reportPalette } from './report-palettes.mjs';
import { figuresIn } from './wording.mjs';

function resolvePhotoSrc(baseDir, src) {
  const s = String(src || '');
  if (!s || !baseDir || /^(data:|blob:|https?:|portable-asset:|\/|[A-Za-z]:[\\/])/i.test(s)) return s;
  const nodePath = typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function'
    ? process.getBuiltinModule('node:path')
    : null;
  if (nodePath) return nodePath.resolve(baseDir, s);
  return `${String(baseDir).replace(/\/+$/, '')}/${s.replace(/^\.\//, '')}`;
}

function activeRulesProvider() {
  return typeof process !== 'undefined' && process.env?.DAWANG_PPT_RULES_PROVIDER === 'original'
    ? 'original'
    : 'bundled';
}

// Whole-deck composer for work reports. The agent decides content and reading order in the outline; this code does the
// geometry, the equal heights, the fit to the page and the region bindings, so a deck comes out the same way whichever
// model wrote it. Pages it cannot express can still be written by hand and added to the deck afterwards.
//
// layouts: { pageId: rows } is optional; each row is 'zone', ['zone', 'zone'] (side by side) or { left: ['zone', …], right: 'photos' }.
// Without one, defaultLayout orders the page by its role.
const L = 96, W = 1728, TOP = 150, BOTTOM = 1010, GAP = 18;
const asList = (v) => (Array.isArray(v) ? v : []);
// The measurer works on one page at a time, so modules in a row are measured one after another.
const inOrder = async (list, fn) => { const out = []; for (const [i, item] of list.entries()) out.push(await fn(item, i)); return out; };
const ROLE_TAG = { summary: '整体结论', results: '成果数据', actions: '关键动作', resources: '资源支持', issues: '问题差距', causes: '原因复盘', cause: '原因复盘', plan: '下一步', asks: '需要支持', duties: '职责定位' };
const VERDICT = /复盘|判断|结论|启示/, CLOSING = /复盘|判断|结论|启示|AI|工具|下一步|建议/;

const TEXT_GROWTH = [1.06, 1.03];
// A target as it reads under its figure; the cover shows it too, so one figure reads the same on every page.
const targetText = (d) => `${d.target}${d.unit && !String(d.target).endsWith(d.unit) ? ` ${d.unit}` : ''}`;
const coverItem = ({ label, value, unit, icon, target }) => ({ label, value, unit, ...(icon ? { icon } : {}), ...(target != null ? { note: `目标 ${targetText({ target, unit })}` } : {}) });
// A hugging row of figures is centred only when its tiles are nearly square (width up to 1.5 times the height).
const SQUARE_TILE = 1.5;
// Side by side, a module is drawn as tall as its row only when its own content needs at least this share of the row.
const EQUAL_HEIGHT_SHARE = 0.65;
// The primary column's share of a row of two different modules, tried widest first.
const PRIMARY_SHARES = [0.6, 0.56, 0.53];
// The figure size of the second group of figures on a page, as a share of the first group's.
const SECONDARY_FIGURES = 0.74;
const LANE_MIN_COVERAGE = 0.75, SCALE_UP_BELOW = 0.86, MAX_FILL = 0.98, FILL_TARGET = 0.72, MIN_FILL_GAIN = 0.06, MAX_ALTERNATIVES = 12, LOOSE_BLANK = 0.25, VARY_FILL_LOSS = 0.04, MAX_PHOTO_UPSCALE = 1.5;

// Which side of a comparison stands for this period or the way forward (now), and whether one side leads to the other (onward).
// The outline can say so with compare.current: 'left' | 'right'; otherwise the labels do (去年 → 今年, 问题 → 改进, 2025 → 2026).
const EARLIER = /问题|现状|差距|去年|上期|上半年|上月|上季|之前|改进前|调整前|待改进|挑战|风险|H1/i, LATER = /本期|今年|本年|当前|现在|本月|本季|下半年|改进|调整后|之后|对策|解法|措施|目标|计划|下一步|H2/i;
export function compareSides(c) {
  const l = c.leftLabel || '现状', r = c.rightLabel || '改进', year = (t) => +(t.match(/20\d\d/)?.[0] || 0), earlier = (t) => EARLIER.test(t), later = (t) => !earlier(t) && LATER.test(t);
  if (c.current === 'left' || c.current === 'right') return { now: c.current, onward: true };
  if (year(l) && year(r) && year(l) !== year(r)) return { now: year(l) > year(r) ? 'left' : 'right', onward: true };
  if (later(l) && !later(r)) return { now: 'left', onward: true };
  if (earlier(l) || later(r)) return { now: 'right', onward: true };
  return { now: 'left', onward: earlier(r) };
}
// Both sides list the same measures and every value is a figure: [{ label, before, value, unit }] in the order written, or null.
const FIGURE = /^([+\-−≤≥<>约]?\d[\d.,]*)\s*(\D{0,6})$/;
function changeItems(c) {
  const { now, onward } = compareSides(c), from = asList(now === 'left' ? c.right : c.left), to = asList(now === 'left' ? c.left : c.right), items = [];
  if (!onward || c.paired === false || from.length !== to.length || to.length < 2 || to.length > 5) return null;
  for (const [i, after] of to.entries()) {
    const before = from[i], a = FIGURE.exec(String(after.detail || '').trim()), b = FIGURE.exec(String(before.detail || '').trim());
    if (!after.title || after.title !== before.title || !a || !b) return null;
    const unit = a[2].trim(), was = b[2].trim();
    items.push({ label: after.title, before: was && was !== unit ? `${b[1]} ${was}` : b[1], value: a[1], ...(unit ? { unit } : {}) });
  }
  return items;
}

class PageOverflow extends Error {}
const cannotFit = (e) => e instanceof PageOverflow || e instanceof TypeError || /放不下|超出|overflow|too narrow/i.test(e.message);

function pageParts(page, zoneIds) {
  const has = (z) => zoneIds.includes(z), statements = asList(page.statements).map((st, i) => ({ ...st, zone: st.id || `statement-${i + 1}` }));
  const tops = statements.filter((st) => !st.asMetric && !(st.tone === 'judgment' || st.place === 'bottom' || (st.place !== 'top' && CLOSING.test(st.label || '')))).map((st) => st.zone);
  const bottoms = statements.filter((st) => !st.asMetric && !tops.includes(st.zone)).map((st) => st.zone), phrases = statements.filter((st) => st.asMetric).map((st) => st.zone);
  const moduleOrder = page.role === 'summary' ? ['metrics', 'items', 'table'] : ['table', 'items', 'metrics'];
  const tables = zoneIds.filter((z) => /^table-\d+$/.test(z)), core = [...moduleOrder.filter(has), ...tables, ...phrases, ...['breakdown', 'funnel', 'hub', 'matrix', 'diagnosis', 'tracker', 'featureMatrix', 'gauges', 'pyramid', 'gantt', 'quotes', 'barChart', 'lineChart', 'rankList', 'execBrief', 'orbit', 'iceberg', 'radar', 'specCard', 'okr', 'risks', 'dualTrack', 'compare', 'periods'].filter(has)];
  const flows = zoneIds.filter((z) => /^(flow|chain)-\d+$/.test(z)), order = asList(page.order);
  if (!order.length) return { has, tops, bottoms, core, flows, order };
  // page.order states the reading order: sentences listed before the first module open the page, the others close it.
  const at = (z) => { const i = order.indexOf(z); return i < 0 ? 999 : i; }, byOrder = (a, b) => at(a) - at(b), firstBody = Math.min(...[...core, ...flows].map(at), 999), said = [...tops, ...bottoms];
  const opening = said.filter((z) => (order.includes(z) ? at(z) < firstBody : tops.includes(z))).sort(byOrder), closing = said.filter((z) => !opening.includes(z)).sort(byOrder);
  return { has, tops: opening, bottoms: closing, core: [...core].sort(byOrder), flows: [...flows].sort(byOrder), order };
}

// A lone figure is not given a row of its own: it sits in a tight tile with the sentence next to it following on the same line.
// A row of figures that hugs its content and leaves much of the line free (tightGroup) takes the neighbouring sentence the same way.
function pairSoloFigure(page, rows, tightGroup = false) {
  const data = asList(page.data), solo = data.length === 1 && data[0].target == null && !data[0].note;
  if (!solo && !tightGroup) return rows;
  const sentence = (z) => typeof z === 'string' && asList(page.statements).some((st, i) => (st.id || `statement-${i + 1}`) === z && !st.asMetric);
  // A photo row between them does not break the pair: the sentence belongs with its figure.
  const pairIn = (list) => { const at = list.indexOf('metrics'), step = (d) => (list[at + d] === 'photos' ? at + d * 2 : at + d), other = at < 0 ? undefined : [step(1), step(-1)].find((k) => sentence(list[k])); if (other === undefined) return list; return list.flatMap((z, k) => (k === at ? [['metrics', list[other]]] : k === other ? [] : [z])); };
  return pairIn(rows).map((r) => (r?.left && solo ? { ...r, left: pairIn(r.left) } : r));
}

// A deliberate comparison of two reading orders. No automatic choice on old pages.
export function evidenceRows(page, zones) {
  if (!page.evidenceLayout) return;
  const { lead, context } = page.evidenceLayout;
  const statements = asList(page.statements);
  const ending = statements.filter(st => st.id !== context).map(st => st.id);
  const expected = ['metrics','table','photos',context,...ending];
  if (!['column','band'].includes(lead) || !context || !statements.some(st=>st.id===context) ||
      asList(page.photos).length !== 1 || !page.photos[0]?.caption?.trim() || expected.length !== zones.length ||
      new Set(expected).size !== zones.length || !expected.every(id=>zones.includes(id))) {
    throw new Error('evidenceLayout 需要明确的指标、表格、单图与说明引用，请核对所有区域');
  }
  return lead === 'column'
    ? [{left:['metrics','table'],right:'photos',above:context},...ending]
    : ['metrics',{left:[context,'table'],right:'photos'},...ending];
}

export function defaultLayout(page, zoneIds) {
  const { has, tops, bottoms, core, flows, order } = pageParts(page, zoneIds), pairs = [];
  const photos = asList(page.photos);
  // Portrait-only small groups (1–2 tall posters/screenshots) belong in a tall side column where they fill naturally,
  // instead of being squashed into a short horizontal bottom strip.
  const allTallPortrait = photos.length > 0 && photos.length <= 2 && photos.every((ph) => {
    try { return (validImageCrop(ph.crop) ? aspect(ph.src) * ph.crop[2] / ph.crop[3] : aspect(ph.src)) < 0.88; } catch { return false; }
  });
  // Single non-panoramic photo (e.g. 16:10 app screenshot, 4:3 photo, or portrait poster, ratio < 2.35) must NEVER be
  // dumped into a 1728px full-width bottom strip where it shrinks into a tiny centered stamp flanked by wide grey voids!
  const singleCompactPhoto = photos.length === 1 && (() => {
    try { return (validImageCrop(photos[0].crop) ? aspect(photos[0].src) * photos[0].crop[2] / photos[0].crop[3] : aspect(photos[0].src)) < 2.35; } catch { return false; }
  })();
  const hasWideMetrics = has('metrics') && asList(page.data).length >= 3;
  const nonMetricCore = core.filter((z) => z !== 'metrics');
  const preferFullBand = has('photos') && !allTallPortrait && !singleCompactPhoto && (photos.length >= 3 || (hasWideMetrics && nonMetricCore.length > 0));
  if (order.length) {
    // Modules follow the stated order; neighbouring flows share a row.
    const at = (z) => order.indexOf(z) < 0 ? 999 : order.indexOf(z), seq = [...core, ...flows].sort((a, b) => at(a) - at(b)), isFlow = (z) => flows.includes(z), mid = [];
    for (const z of seq) { const last = mid[mid.length - 1]; if (isFlow(z) && Array.isArray(last) && last.length === 1 && isFlow(last[0])) last.push(z); else mid.push(isFlow(z) ? [z] : z); }
    const flat = mid.map((r) => (Array.isArray(r) && r.length === 1 ? r[0] : r));
    if (has('photos')) {
      if (singleCompactPhoto && hasWideMetrics && nonMetricCore.length > 0) {
        return [...tops, 'metrics', { left: nonMetricCore, right: 'photos' }, ...flows, ...(bottoms.length ? [bottoms.length > 1 ? bottoms : bottoms[0]] : [])];
      }
      if (preferFullBand || order.includes('photos')) {
        const ordered = [...tops, ...flat, 'photos', ...bottoms].sort((a, b) => {
          const za = Array.isArray(a) ? a[0] : a, zb = Array.isArray(b) ? b[0] : b;
          const ia = order.indexOf(za), ib = order.indexOf(zb);
          if (ia >= 0 && ib >= 0) return ia - ib;
          return 0;
        });
        return ordered;
      }
      const firstCore = flat.findIndex((r) => core.includes(r)), rows = [...tops, ...flat.slice(0, Math.max(firstCore, 0)).filter(Boolean)], rest = flat.slice(Math.max(firstCore, 0)), beside = rest.filter((r) => core.includes(r)), after = rest.filter((r) => !core.includes(r));
      rows.push({ left: beside.length ? beside : after.splice(0, 1).flat(), right: 'photos' }, ...after);
      if (bottoms.length) rows.push(bottoms.length > 1 ? bottoms : bottoms[0]);
      return rows;
    }
    return [...tops, ...flat, ...(bottoms.length ? [bottoms.length > 1 ? bottoms : bottoms[0]] : [])];
  }
  for (let i = 0; i < flows.length; i += 2) pairs.push(flows.length - i > 1 ? [flows[i], flows[i + 1]] : flows[i]);
  const rows = [];
  if (has('photos')) {
    if (singleCompactPhoto && hasWideMetrics && nonMetricCore.length > 0) {
      rows.push(...tops, 'metrics', { left: nonMetricCore, right: 'photos' }, ...pairs);
      if (bottoms.length) rows.push(bottoms.length > 1 ? bottoms : bottoms[0]);
      return rows;
    }
    if (preferFullBand) {
      rows.push(...tops, ...core, ...pairs, 'photos');
      if (bottoms.length) rows.push(bottoms.length > 1 ? bottoms : bottoms[0]);
      return rows;
    }
    rows.push({ left: [...tops, ...core], right: 'photos' });
  } else {
    rows.push(...tops);
    const side = core.includes('items') && core.includes('metrics') && !core.includes('table');
    if (side) rows.push(['items', 'metrics']);
    rows.push(...core.filter((z) => !side || !['items', 'metrics'].includes(z)));
  }
  rows.push(...pairs);
  if (bottoms.length) rows.push(bottoms.length > 1 ? bottoms : bottoms[0]);
  return rows;
}

// The structure a reader sees on a page: which kinds of module sit in which kind of row (full width, a pair, beside the
// photos, a photo band). Sentence bands that open or close the page are left out, and flows and chains count as one kind.
// Two neighbouring pages with the same structure look like one template filled twice (blind review 2026-11-12).
const zoneKind = (z) => { const k = String(z).replace(/-\d+$/, ''); return k === 'chain' ? 'flow' : ['metrics', 'items', 'table', 'flow', 'compare', 'periods', 'breakdown', 'funnel', 'hub', 'matrix', 'diagnosis', 'tracker', 'featureMatrix', 'gauges', 'pyramid', 'gantt', 'quotes', 'barChart', 'lineChart', 'rankList', 'execBrief', 'orbit', 'iceberg', 'radar', 'specCard', 'okr', 'risks', 'dualTrack', 'photos'].includes(k) ? k : 'st'; };
export function layoutSignature(rows) {
  const kinds = (zs) => zs.flat().map(zoneKind).filter((k) => k !== 'st').join(',');
  const parts = asList(rows).map((r) => (r === 'photos' ? 'band' : typeof r === 'string' ? zoneKind(r) : Array.isArray(r) ? (kinds(r) ? `pair:${kinds(r)}` : 'st') : `${r.photosLeft ? 'side-left' : 'side'}:${kinds(r.left)}`));
  return parts.filter((p) => p !== 'st').join('|');
}

// Every way to split a list, in order, into rows of one or two.
const splits = (list) => (list.length <= 1 ? [list.length ? [list[0]] : []] : [...splits(list.slice(1)).map((rest) => [list[0], ...rest]), ...splits(list.slice(2)).map((rest) => [[list[0], list[1]], ...rest])]);
const pairCount = (rows) => rows.filter(Array.isArray).length;
const subsets = (list, max) => { let out = [[]]; for (const item of list) out = [...out, ...out.filter((s) => s.length < max).map((s) => [...s, item])]; return out; };

// Other arrangements of the same modules for a page that does not fit its default layout, closest to the default first.
// Reading order is kept; only what sits side by side and what goes beside the photos changes.
export function layoutCandidates(page, zoneIds, limit = 48) {
  const { has, tops, bottoms, core, flows } = pageParts(page, zoneIds), body = [...core, ...flows], closing = bottoms.length ? [bottoms.length > 1 ? bottoms : bottoms[0]] : [], out = [];
  const add = (rows, cost) => out.push({ rows, cost });
  // Opening sentences stay stacked, or the first two or three share a row and any others join the column beside the photos.
  const opening = [{ rows: tops, extra: [], cost: 0 }];
  for (let k = 2; k <= Math.min(3, tops.length); k++) opening.push({ rows: [tops.slice(0, k)], extra: tops.slice(k), cost: 1 });
  const bodies = body.length >= 3 && body.includes('metrics') && body[0] !== 'metrics'
    ? [{ list: body, extra: 0 }, { list: ['metrics', ...body.filter((z) => z !== 'metrics')], extra: 1 }]
    : [{ list: body, extra: 0 }];
  for (const bSpec of bodies) {
    const curBody = bSpec.list, bCost = bSpec.extra;
    for (const top of opening) {
      if (!has('photos')) { for (const rows of splits(curBody)) add([...top.rows, ...top.extra, ...rows, ...closing], top.cost + bCost + pairCount(rows)); continue; }
      for (const beside of subsets(curBody, 3)) {
        const rest = curBody.filter((z) => !beside.includes(z)), left = [...top.extra, ...beside];
        for (const rows of splits(rest)) {
          if (left.length) add([...top.rows, { left, right: 'photos' }, ...rows, ...closing], top.cost + bCost + pairCount(rows));
          else add([...top.rows, ...rows, 'photos', ...closing], top.cost + bCost + pairCount(rows) + 1);
        }
      }
      if (top.cost === 0 && tops.length) for (const beside of subsets(curBody, 2).filter((s) => s.length)) { const rest = curBody.filter((z) => !beside.includes(z)); for (const rows of splits(rest)) add([{ left: [...tops, ...beside], right: 'photos' }, ...rows, ...closing], bCost + pairCount(rows)); }
    }
  }
  const seen = new Set(), base = JSON.stringify(defaultLayout(page, zoneIds));
  return out.sort((x, y) => x.cost - y.cost).map((c) => c.rows).filter((rows) => { const key = JSON.stringify(rows); if (key === base || seen.has(key)) return false; seen.add(key); return true; }).slice(0, limit);
}

const aspect = (src) => { const s = imageSize(src); return (s.width ?? s.w ?? s[0]) / (s.height ?? s.h ?? s[1]); };
// A crop maps its region onto the frame on each axis separately, so a region of another shape would stretch the photo.
// fitCrop trims the region (around its centre, or the focal point) to the frame's shape before it is used.
export function fitCrop(crop, size, frameRatio, focal) {
  const [cx, cy, cw, ch] = validImageCrop(crop) ? crop : [0, 0, 1, 1], r = (size.width * cw) / (size.height * ch);
  const pct = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n / 100)) : d; }, [fx, fy] = String(focal || '').split(/\s+/);
  if (Math.abs(r - frameRatio) < 1e-3) return [cx, cy, cw, ch];
  if (r > frameRatio) { const w = cw * frameRatio / r; return [cx + (cw - w) * pct(fx, 0.5), cy, w, ch]; }
  const h = ch * r / frameRatio; return [cx, cy + (ch - h) * pct(fy, 0.4), cw, h];
}

export function isContainPhoto(ph) {
  if (!ph || ph.fit === 'cover' || validImageCrop(ph.crop)) return false;
  return ph.fit === 'contain' || ph.kind === 'screenshot' || ph.kind === 'poster';
}

export function framedContainPhoto({ id, ph, bounds: [cx, cy, cw, cellH], theme, surfaceFill }) {
  const p = theme.palette;
  const s = imageSize(ph.src);
  const r = Math.max(1, s.width) / Math.max(1, s.height);
  const hasChrome = ph.kind === 'screenshot' && ph.windowChrome !== false && r >= 0.85 && cw >= 220 && cellH >= 140;
  const padX = 10, padTop = hasChrome ? 28 : 10, padBottom = 10;
  const availW = Math.max(32, cw - padX * 2), availH = Math.max(32, cellH - padTop - padBottom);
  let iw = Math.min(availW, availH * r), ih = iw / r;
  if (ih > availH) { ih = availH; iw = ih * r; }
  iw = Math.max(1, Math.round(iw));
  ih = Math.max(1, Math.round(ih));
  // Always fill the allocated column width `cw` so adjacent cards align edge-to-edge with full-width modules above,
  // eliminating awkward narrow-strip gaps in multi-column photo bands.
  const cardW = cw;
  const cardX = cx;
  const ix = cardX + Math.round((cardW - iw) / 2);
  const iy = cy + padTop + Math.round((availH - ih) / 2);
  const cardFill = surfaceFill || (p.dark ? '#162238' : (p.pale || '#F4F7FB'));
  const cardStroke = p.dark ? (p.line || '#334155') : (p.line || '#CBD5E1');
  const elements = [
    { type: 'shape', id: `${id}-card`, bounds: [cardX, cy, cardW, cellH], style: { fill: cardFill, stroke: cardStroke, strokeWidth: 1.5, radius: Math.max(12, theme.radius ?? 14) } },
  ];
  if (hasChrome) {
    elements.push({ type: 'shape', id: `${id}-chrome-ln`, bounds: [cardX + 1, cy + 22, Math.max(1, cardW - 2), 1], style: { fill: cardStroke } });
    const winDot = p.dark ? '#475569' : '#CBD5E1';
    [winDot, winDot, winDot].forEach((dotCol, di) => {
      elements.push({ type: 'shape', id: `${id}-dot-${di + 1}`, shape: 'ellipse', bounds: [cardX + 12 + di * 13, cy + 8, 7, 7], style: { fill: dotCol, radius: 4 } });
    });
  }
  const imageId = `${id}-img-1`;
  elements.push(imageElement({
    id: imageId,
    src: ph.src,
    bounds: [ix, iy, iw, ih],
    fit: 'contain',
    naturalSize: [s.width, s.height],
    style: { radius: 6 },
    ...(ph.caption ? { alt: ph.caption } : {}),
  }));
  return { elements, cardBounds: [cardX, cy, cardW, cellH], imageId };
}

// Editorial mosaic & balanced columns so mixed aspect-ratio photos never squash into thin strips or leave dead caption gaps.
function photoCells(photos) {
  return asList(photos).map((ph, index) => {
    const rawR = validImageCrop(ph.crop) ? aspect(ph.src) * ph.crop[2] / ph.crop[3] : aspect(ph.src);
    const r = isContainPhoto(ph) && rawR < 0.58 ? Math.max(0.58, rawR) : rawR;
    return { ...ph, index, r };
  });
}
function photoColumns(photos) {
  const cells = photoCells(photos);
  if (cells.length <= 1) return cells.length ? [[cells[0]]] : [];
  if (cells.length === 2) {
    if (cells[0].r < 1 && cells[1].r < 1) return [[cells[0]], [cells[1]]];
    if (cells[0].r >= 1 && cells[1].r >= 1) return [[cells[0], cells[1]]];
    // 1 portrait + 1 landscape: side-by-side keeps portrait full-height without brutal vertical crop
    return [[cells[0]], [cells[1]]];
  }
  if (cells.length === 3) {
    const portrait = cells.filter((c) => c.r < 1), land = cells.filter((c) => c.r >= 1);
    if (portrait.length === 1 && land.length === 2) return [[portrait[0]], [land[0], land[1]]];
    if (portrait.length === 0) return [[cells[0]], [cells[1], cells[2]]];
    if (portrait.length === 3) return portrait.map((c) => [c]);
    return [...portrait.map((c) => [c]), ...(land.length ? [land] : [])];
  }
  // 4+ photos in sidebar: clean 2-column editorial mosaic grid instead of 4 pancake rows
  const mid = Math.ceil(cells.length / 2);
  return [cells.slice(0, mid), cells.slice(mid)];
}
const singleColumns = (photos, rowH = 0) => {
  const cells = photoCells(photos);
  if (cells.length === 4 && rowH >= 340) {
    return [[cells[0], cells[2]], [cells[1], cells[3]]];
  }
  return cells.map((c) => [c]);
};
const lineElement = ({ id, from: [ax, ay], to: [bx, by], style }) => { const left = Math.min(ax, bx), top = Math.min(ay, by), w = Math.abs(bx - ax), h = Math.abs(by - ay); return { type: 'line', id, bounds: [left, top, w || 1, h || 1], x1: ax - left, y1: ay - top, x2: bx - left, y2: by - top, style }; };
const CAP = 32, PHOTO_GAP = 18;
const capHeightOf = (ph) => (ph && String(ph.caption || '').trim() ? CAP : 0);
const colCaptionSum = (col) => col.reduce((s, c) => s + capHeightOf(c), 0);
const naturalPhotoWidth = (cols, H) => cols.reduce((w, col) => {
  const cellH = Math.max(48, (H - colCaptionSum(col) - (col.length - 1) * PHOTO_GAP) / col.length);
  return w + cellH * (col.reduce((a, c) => a + c.r, 0) / col.length);
}, 0) + (cols.length - 1) * 24;

// The height at which a photo group exactly fills the given width.
const naturalPhotoHeight = (cols, width) => { let lo = 80, hi = 834; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (naturalPhotoWidth(cols, mid) > width) hi = mid; else lo = mid; } return Math.round(lo); };

function pageWriter({ page, zones, theme, measurer }) {
  const pid = page.id, p = theme.palette, surf = p.surface || '#FFFFFF', pageBg = p.bg || '#FFFFFF';
  const readableTheme = { ...theme, palette: { ...p, accent: readableInk(p.accent, surf) } };
  const solidFill = p.dark ? p.primary : readableInk(colorRoles(p).primary, pageBg);
  const solidTheme = { ...theme, palette: { ...p, primary: solidFill } };
  const roles = theme.roles, body = roles.body.fontSize, label = roles.stepTitle.fontSize, metricSize = body >= 21 ? 62 : body >= 20 ? 56 : body >= 19 ? 52 : 48, typography = (title = label) => ({ title: Math.max(title, body), body });
  const statement = (z) => asList(page.statements).find((st, i) => (st.id || `statement-${i + 1}`) === z);
  const panel = (id, bounds, white) => ({ id, type: 'shape', bounds, style: white ? { fill: surf, stroke: p.line, strokeWidth: 1.5, radius: theme.radius } : { fill: p.pale, ...(p.dark ? { stroke: p.line, strokeWidth: 1 } : {}), radius: theme.radius } });
  const text = (id, t, bounds, style) => ({ id, type: 'text', text: t, bounds, style });
  // A module heading is one line of the section-title size; its box follows that size, so larger type scales do not spill out of it.
  const headBox = Math.max(40, Math.ceil(roles.sectionTitle.fontSize * 1.3) + 2);
  async function measured(builder, spec) {
    const first = builder(spec), texts = first.elements.filter((e) => e.type === 'text' && e.text);
    const results = await measurer.texts(texts);
    return builder({ ...spec, measurements: new Map(results.map((m) => [m.id, m])) });
  }
  // A tile is only emphasised for a reason: the outline marks it, or the title names it.
  const metricFocus = (items) => {
    const marked = items.findIndex((d) => d.highlight); if (marked >= 0) return marked;
    const title = page.keyLine.text.replace(/\s/g, '');
    return items.findIndex((d) => title.includes(`${d.value}${d.unit || ''}`.replace(/\s/g, '')) || (String(d.label || '').length >= 2 && title.includes(d.label)));
  };
  // The title has to stay among the two largest sizes on a page, so figures only grow when one group of tiles is on it.
  const tileGroups = (asList(page.data).length ? 1 : 0) + asList(page.statements).filter((st) => st.asMetric).length + (page.compare && changeItems(page.compare) ? 1 : 0);
  const tiles = (id, x, y, w, items, h, stretch = 0, highlight = 0, { size = metricSize, grow = tileGroups === 1 } = {}) => {
    const cols = items.length <= 5 && w >= 240 * items.length ? items.length : items.length > 6 ? 4 : items.length % 3 === 0 || items.length === 5 ? 3 : 2;
    const columns = Math.min(cols, items.length), common = { id, x: x + 16, width: w - 32, size, columns, gap: 12, highlight, highlightStyle: items.length > 1 ? 'solid' : 'bar', fill: surf, theme: solidTheme, items, growValue: grow, iconCap: 96 };
    const probe = metricTiles({ ...common, y: 0 }), rows = Math.ceil(items.length / columns), natural = probe.height + 32, height = Math.max(natural + stretch, h || 0);
    const real = metricTiles({ ...common, y: y + 16, tileHeight: (height - 32 - (rows - 1) * 12) / rows });
    return { natural, height, elements: real.elements, valueSize: real.valueSize };
  };
  // A row of figures hugs its content. The figure first grows until the fullest tile is filled at an equal split of the
  // line; when even the largest size leaves a wide empty strip, the tiles narrow to their content and the row stops short
  // of the line. Icons are shown only when the outline names one for every figure, so a group never mixes tiles with and without.
  // Two groups of figures on one page (results and a before → after row) are not equals either: the group holding a
  // figure the title states keeps the full figure size; the other steps down clearly, so the reader sees which row
  // answers the title. Without a hint the results row leads.
  const figureGroups = [...(asList(page.data).length > 1 ? ['metrics'] : []), ...(page.compare && changeItems(page.compare) ? ['compare'] : [])];
  const secondaryGroup = (() => {
    if (figureGroups.length < 2) return null;
    const said = new Set(figuresIn(page.keyLine.text).map((f) => f.value)), plain = (v) => figuresIn(String(v ?? ''))[0]?.value;
    const hits = { metrics: asList(page.data).some((d) => said.has(plain(d.value))), compare: changeItems(page.compare).some((it) => said.has(plain(it.value)) || said.has(plain(it.before))) };
    return hits.compare && !hits.metrics ? 'metrics' : 'compare';
  })();
  // The lead group's figure size once measured (it can step down to fit), so the second group stays clearly below it.
  const settled = new Map(), primaryGroup = secondaryGroup && figureGroups.find((g) => g !== secondaryGroup);
  const settleFigures = async (zone, common) => {
    const lead = zone === secondaryGroup && settled.get(metricSize);
    if (lead) common.figureSize = Math.min(common.figureSize, Math.max(24, Math.round(lead * SECONDARY_FIGURES / 2) * 2));
    common.figureSize = await measuredSize(common);
    if (zone === primaryGroup) settled.set(metricSize, common.figureSize);
  };
  const baseSize = (zone) => (zone === secondaryGroup ? Math.max(28, Math.round(metricSize * SECONDARY_FIGURES / 2) * 2) : metricSize);
  const figureRow = (items, w, { grow = tileGroups === 1, base = metricSize } = {}) => {
    const n = items.length, gap = 12, even = Math.floor((w - 32 - gap * (n - 1)) / n), icons = items.every((it) => it.icon), iconW = icons ? 64 + 16 : 0;
    // Labels keep their size; only the figure grows, so a long label cannot make a small figure count as a full tile.
    const ls = Math.max(20, Math.round(metricSize * 0.3)), labels = Math.max(...items.map((it) => Math.max(textWidth(it.label || '', ls), textWidth(it.note || '', ls)))) + iconW;
    const figure = (s) => Math.max(...items.map((it) => (it.before != null ? textWidth(`${it.before} → `, Math.max(20, Math.round(s * 0.6))) : 0) + textWidth(String(it.value), s) + (it.unit ? textWidth(' ' + it.unit, Math.max(20, Math.round(s * 0.32))) : 0))) + iconW, content = (s) => Math.max(labels, figure(s));
    if (n < 2 || n > 5 || even < Math.min(240, content(base) + 72)) return null;
    const room = even - 56, largest = grow ? Math.min(120, Math.round(base * 0.75) * 2) : base;
    const spare = Math.max(160, even * 0.26);
    let size = base; while (size + 2 <= largest && even - 28 - figure(size) >= spare && figure(size + 2) <= room) size += 2;
    if (even - 28 - content(size) < spare) return { size, width: w, icons };
    return { size: base, width: Math.min(w, n * (Math.ceil(content(base)) + 72) + gap * (n - 1) + 32), icons, tight: true };
  };
  // Widths above are estimates. The figure size is settled by measuring the real text: it steps down until no label or figure wraps in its tile.
  const measuredSize = async (common) => {
    for (let size = common.figureSize; ; size -= 2) {
      const texts = metricTiles({ ...common, figureSize: size, y: 0 }).elements.filter((e) => e.type === 'text' && e.text), real = await measurer.texts(texts.map((e) => ({ ...e, bounds: [0, 0, 3000, e.bounds[3]] })));
      if (size <= 24 || texts.every((e, i) => real[i].naturalWidth <= e.bounds[2] || (/-label-/.test(e.id) && e.bounds[3] >= e.style.fontSize * 2.5 && real[i].naturalWidth <= e.bounds[2] * 1.85))) return size;
    }
  };
  const figureItems = () => { const goals = page.data.filter((d) => d.target != null).length; return goals === 1 ? null : page.data.map((d) => tileItem(d, goals > 1)); };
  // The width a row of figures takes when it hugs its content, or null when it fills the line.
  // An anchored strip spans its line, or stands upright beside another module: it is not narrowed to its content, and
  // it is not turned into a hero row.
  const stripped = () => page.figureForm === 'strip' && tileGroups === 1 && !asList(page.data).some((d) => d.target != null);
  const tightFiguresWidth = (limit) => { if (stripped()) return null; const items = asList(page.data).length > 1 && figureItems(), fit = items && figureRow(items, limit, { base: baseSize('metrics') }); return fit?.tight ? fit.width : null; };
  // A comparison of figures as a row of change tiles under one heading, or null when the two sides are not the same measures.
  const changeRow = (limit) => {
    const items = page.compare && changeItems(page.compare); if (!items) return null;
    const c = page.compare, l = c.leftLabel || '现状', r = c.rightLabel || '改进', heading = compareSides(c).now === 'left' ? `${r} → ${l}` : `${l} → ${r}`, first = figureRow(items, limit, { base: baseSize('compare') }); if (!first) return null;
    const width = Math.min(limit, Math.max(first.width, Math.ceil(textWidth(heading, roles.sectionTitle.fontSize)) + 72)), fit = width === first.width ? first : figureRow(items, width, { base: baseSize('compare') }) || first;
    return { items, fit, width, heading };
  };
  // The width a zone takes when it hugs its content, or null when it fills the line.
  const tightWidth = (zone, limit) => { if (zone === 'metrics') return tightFiguresWidth(limit); const change = zone === 'compare' ? changeRow(limit) : null; return change && change.width < limit ? change.width : null; };
  const tileItem = (d, showTarget) => ({ label: d.label, value: d.value, unit: d.unit, ...(d.icon ? { icon: d.icon } : {}), ...(d.delta ? { delta: d.delta } : {}), ...(Array.isArray(d.trend) && d.trend.length >= 2 ? { trend: d.trend } : {}), ...(showTarget && d.target != null ? { target:d.target, note: `目标 ${targetText(d)}` } : {}) });
  // Sizes that grow with the room are declared with the region, so the type-scale check knows they are intended.
  const sizesOf = (elements, ids) => [...new Set(elements.filter((e) => ids.includes(e.id)).flatMap((e) => [e.style?.fontSize, ...(e.runs || []).map((run) => run.style?.fontSize)]).filter(Number.isFinite))];
  // A box may only get bigger if what is inside it gets bigger too: try larger type, and if none fits keep the box at its natural height.
  const evenSize = (n) => Math.min(24, Math.round(n / 2) * 2);
  const grownToFill = async (build, natural, room, scales = TEXT_GROWTH) => {
    if (room <= natural.height) return natural;
    for (const scale of scales) { const t = await build(scale); if (t.height <= room) return { ...t, scale }; }
    return natural;
  };
  // Parallel or overlapping periods on a shared time axis: one row per lane, bars placed and sized by their dates, each bar's words under it.
  const periodLanes = async ({ x, y, w, h, heading, pds, timeline }) => {
    const headH = heading ? 20 + headBox : 16, axisH = 40, names = [...new Set(pds.map((pd) => pd.lane || ''))], laneW = names.some(Boolean) ? 176 : 0, axisX = x + 24 + laneW, axisW = w - 48 - laneW, r = colorRoles(p);
    const at = (t) => Math.round(axisX + (t - timeline.start) * axisW / (timeline.end - timeline.start)), barH = 48, wordsW = 300;
    const lay = async (scale) => {
      const titleStyle = theme.roleStyle('stepTitle', { color: p.ink, lineHeight: 1.35, fontSize: evenSize(label * scale) }), pointSize = evenSize(body * scale), lanes = [];
      for (const name of names) {
        const rows = [], items = pds.flatMap((pd, i) => ((pd.lane || '') === name ? [{ i, pd, x: at(timeline.ranges[i][0]), barW: at(timeline.ranges[i][1]) - at(timeline.ranges[i][0]) - 6 }] : [])).sort((a, b) => a.x - b.x || a.i - b.i);
        for (const item of items) { let row = rows.find((c) => c.reach <= item.x); if (!row) { row = { items: [], reach: 0 }; rows.push(row); } row.items.push(item); row.reach = item.x + Math.max(item.barW, wordsW); }
        for (const row of rows) {
          row.items.forEach((item, k) => { item.textW = (row.items[k + 1]?.x ?? axisX + axisW) - item.x - 20; });
          const titles = row.items.flatMap((item) => (item.pd.title ? [item.title = { id: `pd-title-${item.i + 1}`, type: 'text', text: item.pd.title, bounds: [item.x, 0, item.textW, 40], style: titleStyle }] : [])), sizes = titles.length ? await measurer.texts(titles) : [];
          titles.forEach((e, k) => { e.bounds[3] = Math.ceil(sizes[k].height); });
          row.height = barH + 8 + Math.max(...row.items.map((item) => (item.title ? item.title.bounds[3] + 6 : 0) + pointsHeight(asList(item.pd.points), pointSize, item.textW, 1.45)));
        }
        lanes.push({ name, rows, height: rows.reduce((a, c) => a + c.height, 0) + (rows.length - 1) * 14 + 28 });
      }
      return { lanes, pointSize, height: headH + axisH + lanes.reduce((a, c) => a + c.height, 0) + 12 };
    };
    const naturalLay = await lay(1), covered = naturalLay.lanes.flatMap((lane) => lane.rows.flatMap((row) => row.items.map((item) => Math.max(item.barW, Math.min(item.textW, Math.max(item.pd.title ? textWidth(item.pd.title, label) : 0, ...asList(item.pd.points).map((t) => textWidth(t, body)))))))).reduce((a, b) => a + b, 0), rowCount = naturalLay.lanes.reduce((a, lane) => a + lane.rows.length, 0);
    // Separating the lanes must not cost more than it shows: if bars and words leave much of each row empty, the equal-width band reads better.
    if (covered / (rowCount * axisW) < LANE_MIN_COVERAGE) return null;
    const { lanes, pointSize, height: natural } = await grownToFill(lay, naturalLay, h || 0), height = Math.max(natural, h || 0), elements = [panel('periods-panel', [x, y, w, height])];
    if (heading) elements.push(text('periods-head', heading, [x + 24, y + 12, w - 48, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 })));
    const axisY = y + headH;
    for (let m = timeline.start / 3, n = 1; m < timeline.end / 3; m++, n++) elements.push({ type: 'shape', id: `pd-axis-${n}`, bounds: [at(m * 3), axisY, at(m * 3 + 3) - at(m * 3) - 2, axisH - 8], style: { fill: r.soft } }, text(`pd-axis-label-${n}`, `${m}月`, [at(m * 3) + 12, axisY + 3, 120, 26], theme.font(20, { fontWeight: 700, color: readableInk(p.muted, r.soft), lineHeight: 1.3 })));
    let laneY = axisY + axisH + 6;
    lanes.forEach((lane, l) => {
      const fill = l % 2 ? lighten(r.secondary, 0.1) : solidFill, ink = l % 2 ? readableInk(p.ink, fill) : p.inverse;
      if (l) elements.push({ type: 'shape', id: `pd-lane-rule-${l}`, bounds: [x + 24, laneY - 8, w - 48, 1], style: { fill: p.line } });
      if (lane.name) elements.push(text(`pd-lane-${l + 1}`, lane.name, [x + 24, laneY + 8, laneW - 20, 80], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 })));
      let rowY = laneY + 8;
      for (const row of lane.rows) {
        for (const item of row.items) {
          elements.push({ type: 'shape', id: `pd-seg-${item.i + 1}`, ...(item.i === 0 ? { component: 'periodBand' } : {}), bounds: [item.x, rowY, item.barW, barH], style: { fill } }, text(`pd-label-${item.i + 1}`, item.pd.label, [item.x, rowY + 9, item.barW, 30], theme.font(22, { fontWeight: 700, color: ink, textAlign: 'center', lineHeight: 1.3 })));
          let ty = rowY + barH + 8;
          if (item.title) { item.title.bounds[1] = ty; elements.push(item.title); ty += item.title.bounds[3] + 6; }
          elements.push(...pointList({ id: `pd-point-${item.i + 1}`, x: item.x, y: ty, width: item.textW, points: asList(item.pd.points), size: pointSize, color: p.ink, theme, lh: 1.45 }));
        }
        rowY += row.height + 14;
      }
      laneY += lane.height;
    });
    const ids = pds.map((pd, i) => [`pd-label-${i + 1}`, ...(pd.title ? [`pd-title-${i + 1}`] : []), ...asList(pd.points).map((_, k) => `pd-point-${i + 1}-${k + 1}`)]);
    return { height, elements, frame: 'periods-panel', module: 'periodBand', variant: `${pds.length}-periods-lanes`, title: roles.sectionTitle.fontSize, sizes: sizesOf(elements, ids.flat()), reason: '并行或重叠的阶段按真实时间排列', bindings: [...pds.map((_, i) => ({ ref: `${pid}:period-${i + 1}`, elementIds: ids[i] })), ...pds.slice(1).map((_, i) => ({ ref: `${pid}:periods`, edgeId: `e${i + 1}`, elementIds: [`pd-seg-${i + 1}`, `pd-seg-${i + 2}`] }))] };
  };
  // Steps are cards whenever each has the width for one, so a short line of text is never left bare in a wide panel. room is set only in a row of equal heights.
  const flowCards = async ({ fid, x, y, w, steps, room }) => {
    const n = steps.length, gap = 36, cardW = Math.floor((w - gap * (n - 1)) / n), pad = theme.compact ? 16 : 22, badge = 34, ink = readableInk(p.accent, surf);
    if (cardW < 240) return null;
    for (const scale of room ? [...TEXT_GROWTH, 1] : [1]) {
      const titleStyle = theme.roleStyle('stepTitle', { color: p.ink, lineHeight: 1.3, fontSize: evenSize(label * scale) }), detailStyle = theme.roleStyle('stepDetail', { color: p.body || '#334155', fontWeight: 400, lineHeight: 1.45, fontSize: Math.min(20, evenSize(body * scale)) });
      const titles = steps.map((s, i) => text(`${fid}-title-${s.id}`, s.title, [0, 0, cardW - pad * 2 - badge - 12, 36], titleStyle)), details = steps.map((s) => (s.detail ? text(`${fid}-detail-${s.id}`, s.detail, [0, 0, cardW - pad * 2, 40], detailStyle) : null)), measuredAll = [...titles, ...details.filter(Boolean)], sizes = await measurer.texts(measuredAll);
      measuredAll.forEach((e, i) => { e.bounds[3] = Math.ceil(sizes[i].height); });
      const head = Math.max(badge, ...titles.map((e) => e.bounds[3])), detailH = Math.max(0, ...details.filter(Boolean).map((e) => e.bounds[3])), need = pad * 2 + head + (detailH ? 10 + detailH : 0);
      if (room && need > room) continue;
      const cardH = room || need, top = y + pad + Math.round((cardH - need) / 2), elements = [];
      steps.forEach((s, i) => {
        const cx = x + i * (cardW + gap), title = titles[i], detail = details[i];
        Object.assign(title, { bounds: [cx + pad + badge + 12, top + Math.round((head - title.bounds[3]) / 2), title.bounds[2], title.bounds[3]] });
        const rFlow = colorRoles(p), altStep = i % 2 === 1;
        const stepBadgeFill = altStep ? rFlow.secondary : ink;
        const stepNumInk = altStep ? (p.dark ? rFlow.onSecondary : readableInk(rFlow.onSecondary || rFlow.secondaryInk, rFlow.secondary, 3.2)) : p.inverse;
        elements.push(
          { type: 'shape', id: `${fid}-card-${s.id}`, bounds: [cx, y, cardW, cardH], style: { fill: surf, ...(p.dark ? { stroke: p.line, strokeWidth: 1 } : {}), radius: theme.radius ?? 0 } },
          { type: 'shape', id: `${fid}-cap-${s.id}`, bounds: [cx + 16, y, cardW - 32, 4], style: { fill: stepBadgeFill, radius: 2 } },
          { type: 'shape', id: `${fid}-node-${s.id}`, bounds: [cx + pad, top + Math.round((head - badge) / 2), badge, badge], style: { fill: stepBadgeFill, radius: badge / 2 } },
          text(`${fid}-num-${s.id}`, String(i + 1).padStart(2, '0'), [cx + pad, top + Math.round((head - badge) / 2) + 6, badge, 22], theme.font(15, { fontWeight: 800, color: stepNumInk, textAlign: 'center', lineHeight: 1.3 })),
          title
        );
        if (detail) { detail.bounds[0] = cx + pad; detail.bounds[1] = top + head + 10; elements.push(detail); }
        if (i < n - 1) elements.push({ type: 'vector', id: `${fid}-link-${s.id}-${steps[i + 1].id}`, bounds: [cx + cardW + 7, y + Math.round(cardH / 2) - 16, 22, 32], viewBox: [0, 0, 28, 48], path: 'M4,4 L24,24 L4,44', style: { fill: 'none', stroke: ink, strokeWidth: 4.5 } });
      });
      return { elements, cardH, bindings: steps.map((s, i) => ({ ref: s.ref, elementIds: [titles[i].id, ...(details[i] ? [details[i].id] : [])] })) };
    }
    return null;
  };
  // Every renderer takes a box and returns { height, elements, cap (how much taller it may grow), and its region design }.
  // A row of figures alone on its line that would hug its content as wide tiles and leave much of the line empty: the
  // tiles become one long strip across the line. The figure that matters most (marked, or the one the title names,
  // else the first) gets the widest tile and a larger figure; the others share the rest at their own size
  // (user decisions 2026-11-10 and 2026-11-11: a square block with tiles stacked beside it looked wrong).
  const heroFor = (zone, limit) => {
    if (zone !== 'metrics' || tileGroups !== 1 || asList(page.data).length < 2 || stripped()) return false;
    const items = figureItems(), fit = items && figureRow(items, limit, { base: baseSize('metrics') }); if (!fit?.tight) return false;
    const probe = metricTiles({ id: 'm', x: 0, y: 0, width: fit.width - 32, size: metricSize, figureSize: fit.size, columns: items.length, gap: 12, items, theme: solidTheme, iconCap: 0 }).elements.find((e) => e.id === 'm-tile-1').bounds;
    return probe[2] / probe[3] > SQUARE_TILE;
  };
  // The anchored strip (template data pages 10, 15, 45, 47, 54): the figure that matters most sits in a solid block at the
  // left, the others share a light band divided by thin rules, with no box around each. It is the second form of a
  // figure group, chosen by the deck so that two figure pages in a row do not look alike (user decision 2026-11-11).
  // Every figure takes one size, so the page title keeps its place among the two largest sizes.
  const stripRow = async (fit, x, y, w, h) => {
    const n = page.data.length, focus = metricFocus(page.data), k = focus >= 0 ? focus : 0, others = page.data.map((_, i) => i).filter((i) => i !== k);
    const ls = Math.max(20, Math.round(metricSize * 0.3)), unitOf = (sz) => Math.max(20, Math.round(sz * 0.32)), item = (d) => ({ label: d.label || '', value: String(d.value), unit: d.unit });
    const valueAt = (d, sz) => textWidth(String(d.value), sz) + (d.unit ? textWidth(' ' + d.unit, unitOf(sz)) : 0), labelW = (d) => textWidth(d.label || '', ls);
    // A long label takes a second line instead of pushing the strip back to tiles (template page 15 wraps its labels too).
    const inner = w - 32, layoutAt = (sz) => { const aw = Math.max(Math.round(inner * 0.24), Math.ceil(valueAt(page.data[k], sz)) + 72); return { aw, colW: (inner - aw) / others.length }; };
    const fits = (sz) => { const { aw, colW } = layoutAt(sz); return valueAt(page.data[k], sz) <= aw - 48 && labelW(page.data[k]) <= (aw - 48) * 1.85 && others.every((i) => valueAt(page.data[i], sz) <= colW - 48 && labelW(page.data[i]) <= (colW - 48) * 1.85); };
    // The figures grow until a column is full (a wide band with small figures wastes it, as tiles would), up to about 2.2× the base size (120px at most).
    let size = fit?.size ?? metricSize; while (size > 32 && !fits(size)) size -= 2;
    if (!fits(size)) return null;
    const cap = Math.min(120, Math.round(metricSize * 2.2)); while (size + 2 <= cap && fits(size + 2)) size += 2;
    const { aw, colW } = layoutAt(size), lineH = Math.round(ls * 1.4);
    // How many lines each label really takes, measured: one long label gives every label a two-line slot, and the
    // one-line labels sit at the bottom of it, so every figure starts on the same line right under its label.
    const probes = page.data.map((d, i) => ({ id: `probe-${i}`, type: 'text', text: d.label || ' ', bounds: [0, 0, Math.floor((i === k ? aw : colW) - 24), 80], style: theme.font(ls, { textAlign: 'center' }), lastLine: true }));
    const lines = (await measurer.texts(probes)).map((m) => m.lines || 1);
    if (lines.some((l) => l > 2)) return null;
    const labelLines = Math.max(...lines), valueH = Math.ceil(size * 1.34), natural = lineH * labelLines + 6 + valueH + 56 + 32, height = Math.max(natural, h || 0);
    const made = kpiStrip({ id: 'm', x: x + 16, y: y + 16, width: inner, height: height - 32, anchor: item(page.data[k]), anchorWidth: aw, items: others.map((i) => item(page.data[i])), size, anchorSize: size, labelSize: ls, labelLines, labelPosition: 'above', theme: solidTheme });
    // Element ids follow the data order, as the tiles' do: m-value-3 is the third figure wherever it sits.
    const rename = (id) => id === 'm-anchor-value' ? `m-value-${k + 1}` : id === 'm-anchor-label' ? `m-label-${k + 1}` : id.replace(/^m-(value|label)-(\d+)$/, (_, kind, j) => `m-${kind}-${others[Number(j) - 1] + 1}`);
    const elements = made.elements.filter((e) => e.id !== 'm-band').map((e) => ({ ...e, id: rename(e.id) })).map((e) => {
      const at = /^m-label-(\d+)$/.exec(e.id); if (!at || labelLines === 1) return e;
      const i = Number(at[1]) - 1, spare = (labelLines - lines[i]) * lineH;
      return spare ? { ...e, bounds: [e.bounds[0], e.bounds[1] + spare, e.bounds[2], e.bounds[3] - spare] } : e;
    });
    const bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`] }));
    return { height, width: w, elements: [panel('metrics-panel', [x, y, w, height]), ...elements], frame: 'metrics-panel', module: 'kpiStrip', variant: `${n}-strip`, title: size, sizes: sizesOf(elements, bindings.flatMap((b) => b.elementIds)), reason: '重点数字放进左侧实心块，其余在浅色带上并排，和相邻页的色块错开', bindings };
  };
  // The strip turned upright, for a figure group that shares its row with another module (template page 45's side
  // column): the figure that matters most in a solid block on top, the others as rows below with the label at the left
  // and the figure at the right, divided by thin rules. One figure size, as in the strip. A taller row spreads the rows.
  const stripColumn = async (fit, x, y, w, h) => {
    const n = page.data.length, focus = metricFocus(page.data), k = focus >= 0 ? focus : 0, others = page.data.map((_, i) => i).filter((i) => i !== k);
    const ls = Math.max(20, Math.round(metricSize * 0.3)), unitOf = (sz) => Math.max(20, Math.round(sz * 0.32)), lineH = Math.round(ls * 1.4), inner = w - 32, pad = 24;
    const valueAt = (d, sz) => textWidth(String(d.value), sz) + (d.unit ? textWidth(' ' + d.unit, unitOf(sz)) : 0);
    // A row holds its label and figure side by side; the label keeps at least 40% of the row.
    const fits = (sz) => valueAt(page.data[k], sz) <= inner - pad * 2 && others.every((i) => valueAt(page.data[i], sz) <= (inner - pad * 2) * 0.6);
    let size = Math.min(fit?.size ?? metricSize, metricSize); while (size > 32 && !fits(size)) size -= 2;
    if (!fits(size)) return null;
    const valueH = Math.ceil(size * 1.34), valueRun = (d, color, align) => ({ type: 'text', text: `${d.value}${d.unit ? ' ' + d.unit : ''}`, runs: [{ text: String(d.value), style: { fontSize: size, fontWeight: 900, color } }, ...(d.unit ? [{ text: ' ' + d.unit, style: { fontSize: unitOf(size), fontWeight: 300, color } }] : [])], style: theme.font(size, { fontWeight: 900, color, textAlign: align, lineHeight: 1.15 }) });
    // Figure widths are measured, not estimated: a right-aligned figure box has to hold its figure exactly.
    const real = await measurer.texts(page.data.map((d, i) => ({ ...valueRun(d, p.ink, 'left'), id: `fig-${i}`, bounds: [0, 0, 3000, valueH] }))), figW = (i) => Math.ceil(real[i].naturalWidth) + 8;
    if (others.some((i) => figW(i) > (inner - pad * 2) * 0.6) || figW(k) > inner - pad * 2) return null;
    const labelRoom = (i) => (i === k ? inner - pad * 2 : Math.floor((inner - pad * 2) - figW(i) - 24));
    const probes = page.data.map((d, i) => ({ id: `probe-${i}`, type: 'text', text: d.label || ' ', bounds: [0, 0, labelRoom(i), 80], style: theme.font(ls), lastLine: true }));
    const lines = (await measurer.texts(probes)).map((m) => m.lines || 1);
    if (lines.some((l) => l > 2)) return null;
    const anchorH = pad * 2 + lines[k] * lineH + 6 + valueH, rowNatural = (i) => Math.max(lines[i] * lineH, valueH) + 28;
    const natural = 32 + anchorH + others.reduce((t, i) => t + rowNatural(i), 0), height = Math.max(natural, h || 0), extra = Math.floor((height - natural) / Math.max(1, others.length));
    const r = colorRoles(solidTheme.palette), elements = [], ax = x + 16, ay = y + 16;
    elements.push({ type: 'shape', id: 'm-anchor', bounds: [ax, ay, inner, anchorH], style: { fill: r.primary } });
    elements.push(text(`m-label-${k + 1}`, page.data[k].label || '', [ax + pad, ay + pad, inner - pad * 2, lines[k] * lineH], theme.font(ls, { fontWeight: 300, color: p.inverse })));
    elements.push({ ...valueRun(page.data[k], p.inverse, 'left'), id: `m-value-${k + 1}`, bounds: [ax + pad, ay + pad + lines[k] * lineH + 6, inner - pad * 2, valueH] });
    let ry = ay + anchorH;
    others.forEach((i, j) => {
      const rh = rowNatural(i) + extra, vw = figW(i), lh = lines[i] * lineH;
      if (j > 0) elements.push({ type: 'shape', id: `m-rule-${j}`, bounds: [ax + pad, ry, inner - pad * 2, 2], style: { fill: p.line } });
      elements.push(text(`m-label-${i + 1}`, page.data[i].label || '', [ax + pad, ry + Math.round((rh - lh) / 2), labelRoom(i), lh], theme.font(ls, { fontWeight: 300, color: p.muted })));
      elements.push({ ...valueRun(page.data[i], r.primary, 'right'), id: `m-value-${i + 1}`, bounds: [ax + inner - pad - vw, ry + Math.round((rh - valueH) / 2), vw, valueH] });
      ry += rh;
    });
    const bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`] }));
    return { height, width: w, elements: [panel('metrics-panel', [x, y, w, height]), ...elements], frame: 'metrics-panel', module: 'kpiStrip', variant: `${n}-strip-column`, title: size, sizes: sizesOf(elements, bindings.flatMap((b) => b.elementIds)), reason: '和其他模块并排时，重点数字在上方实心块，其余逐行列出，和相邻页的色块错开', bindings };
  };
  // Parallel items as equal-width cards (template pages 121, 138, 161): each card has a colour cap, a large number, its
  // title and its detail. The second form of an item list, chosen by the deck so that two item pages in a row do not
  // look alike (user decision 2026-11-11). Cards are peers, so they share one width and one height (HS-02).
  const itemCards = async (items, x, y, w, h) => {
    const n = items.length, gap = 16, pad = 22, inner = w - 32, cardW = Math.floor((inner - gap * (n - 1)) / n), textW = cardW - pad * 2;
    const heading = page.itemsHeading, headStyle = theme.roleStyle('sectionTitle', { color: readableInk(p.accent, surf), lineHeight: 1.3 });
    const titleStyle = theme.roleStyle('stepTitle', { color: p.ink, fontWeight: 700, fontSize: Math.min(22, roles.stepTitle.fontSize), lineHeight: 1.32 });
    const detailStyle = theme.roleStyle('stepDetail', { color: p.body || '#334155', fontSize: Math.min(19, Math.max(17, roles.stepDetail.fontSize)), fontWeight: 400, lineHeight: 1.45 });
    const probes = items.flatMap((it, i) => [text(`t${i}`, it.title, [0, 0, textW, 36], titleStyle), ...(it.detail ? [text(`d${i}`, it.detail, [0, 0, textW, 40], detailStyle)] : [])]);
    const sized = new Map((await measurer.texts(probes)).map((m) => [m.id, Math.ceil(m.height)]));
    // A title over two lines means the cards are too narrow for these items: the list keeps them readable.
    if (items.some((_, i) => sized.get(`t${i}`) > Math.ceil(titleStyle.fontSize * titleStyle.lineHeight * 2) + 2)) return null;
    const pillH = 28, titleH = Math.max(...items.map((_, i) => sized.get(`t${i}`))), body = (i) => (items[i].detail ? sized.get(`d${i}`) : 0);
    const headH = heading ? headBox + 10 : 0, cardNatural = 6 + pad + pillH + 10 + titleH + (items.some((it) => it.detail) ? 8 + Math.max(...items.map((_, i) => body(i))) : 0) + pad;
    const natural = 16 + headH + cardNatural + 16, height = Math.max(natural, h || 0), cardH = height - 32 - headH, cardY = y + 16 + headH, r = colorRoles(p), elements = [];
    if (heading) elements.push(text('acts-heading', heading, [x + 24, y + 16, inner - 16, headBox], headStyle));
    items.forEach((it, i) => {
      const cx = x + 16 + i * (cardW + gap), m = i + 1;
      const isLastKey = i === n - 1 && n >= 3;
      const cardFill = surf;
      const cardStroke = isLastKey ? r.primary : (p.line || '#E2E6EE');
      const capFill = isLastKey ? r.pop : (i % 2 ? r.secondary : r.primary);
      const pillW = 46;
      elements.push({ type: 'shape', id: `acts-card-${m}`, bounds: [cx, cardY, cardW, cardH], style: { fill: cardFill, stroke: cardStroke, strokeWidth: isLastKey ? 2 : 1.5, radius: Math.max(14, theme.radius ?? 14) } });
      elements.push({ type: 'shape', id: `acts-cap-${m}`, bounds: [cx + 18, cardY, cardW - 36, 4], style: { fill: capFill, radius: 2 } });
      elements.push({ type: 'shape', id: `acts-numpill-${m}`, bounds: [cx + pad, cardY + 6 + pad, pillW, pillH], style: { fill: isLastKey ? r.pop : r.band, radius: Math.round(pillH / 2) } });
      elements.push(text(`acts-num-${m}`, String(m).padStart(2, '0'), [cx + pad, cardY + 6 + pad + 5, pillW, 18], theme.font(14, { fontWeight: 800, color: isLastKey ? r.onPop : readableInk(p.accent, r.band), textAlign: 'center', lineHeight: 1.2 })));
      elements.push(text(`acts-title-${m}`, it.title, [cx + pad, cardY + 6 + pad + pillH + 10, textW, titleH], titleStyle));
      if (it.detail) elements.push(text(`acts-detail-${m}`, it.detail, [cx + pad, cardY + 6 + pad + pillH + 10 + titleH + 8, textW, body(i)], detailStyle));
    });
    const ids = items.flatMap((it, i) => [`acts-title-${i + 1}`, ...(it.detail ? [`acts-detail-${i + 1}`] : [])]);
    return { height, elements: [panel('acts-panel', [x, y, w, height]), ...elements], frame: 'acts-panel', module: 'actionCards', variant: `${n}-cards`, title: roles.sectionTitle.fontSize, sizes: sizesOf(elements, ids), reason: '并列事项排成等宽卡片，和相邻页的列表错开', bindings: items.map((it, i) => ({ ref: `${pid}:item-${i + 1}`, elementIds: [`acts-title-${i + 1}`, ...(it.detail ? [`acts-detail-${i + 1}`] : [])] })) };
  };
  const heroRow = async (items, fit, x, y, w, h) => {
    const n = items.length, gap = 12, inner = w - 32, focus = metricFocus(page.data), k = focus >= 0 ? focus : 0, ls = Math.max(20, Math.round(metricSize * 0.3)), unitOf = (s) => Math.max(20, Math.round(s * 0.32));
    const contentAt = (it, s) => Math.max(textWidth(it.label || '', ls), textWidth(it.note || '', ls), textWidth(String(it.value), s) + (it.unit ? textWidth(' ' + it.unit, unitOf(s)) : 0));
    // Every figure in the strip takes one size (user decision 2026-11-11: a large tile with small figures in it wastes the
    // tile). One size also keeps the page title among the two largest sizes. The leading tile stands out by its fill and width.
    const others = items.map((_, i) => i).filter((i) => i !== k), share = Math.floor((inner - gap * (n - 1)) / (n + 1));
    // The large tile counts as two shares of the line. A small tile has no icon, so it stays within its content plus a
    // little room (no wide empty strip) and never goes below its content; the large tile takes what is left.
    const widths = (s) => { const content = Math.ceil(Math.max(...others.map((i) => contentAt(items[i], s)))), otherW = Math.max(content + 72, Math.min(share, content + 190)); return { otherW, heroW: inner - gap * (n - 1) - otherW * others.length }; };
    const fits = (s) => { const { otherW, heroW } = widths(s); return heroW >= otherW * 1.4 && contentAt(items[k], s) <= heroW - 56; };
    // A long strip stays low: the figures grow to about twice the row's size, as far as every tile allows.
    let big = fit.size; if (!fits(big)) return null;
    const cap = Math.min(116, Math.round(fit.size * 2)); while (big + 2 <= cap && fits(big + 2)) big += 2;
    const { otherW, heroW } = widths(big);
    const one = (it, width, figureSize, on) => ({ id: 'm', x: 0, width, size: metricSize, figureSize, columns: 1, gap: 0, highlight: on ? 0 : -1, highlightStyle: 'solid', fill: surf, theme: solidTheme, items: [it], ...(on ? {} : { iconCap: 0 }) });
    big = Math.min(await measuredSize(one(items[k], heroW, big, true)), await measuredSize({ ...one(items[others[0]], otherW * others.length + gap * (others.length - 1), big, false), columns: others.length, gap, items: others.map((i) => items[i]) }));
    const small = big;
    const sizeOf = (i) => (i === k ? big : small), widthOf = (i) => (i === k ? heroW : otherW), naturalOf = (i) => metricTiles({ ...one(items[i], widthOf(i), sizeOf(i), i === k), y: 0 }).height;
    const height = Math.max(Math.max(...items.map((_, i) => naturalOf(i))) + 32, h || 0), elements = [], inside = height - 32;
    const place = (i, px, py, pw, ph) => elements.push(...metricTiles({ ...one(items[i], pw, sizeOf(i), i === k), x: px, y: py, tileHeight: ph }).elements.map((e) => ({ ...e, id: e.id.replace(/^m-([a-z-]+?)-1(?=$|-)/, `m-$1-${i + 1}`) })));
    let cx = x + 16;
    items.forEach((_, i) => { place(i, cx, y + 16, widthOf(i), inside); cx += widthOf(i) + gap; });
    const goals = page.data.filter((d) => d.target != null).length, bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`, ...(goals > 1 && d.target != null ? [`m-note-${i + 1}`] : [])] }));
    return { height, width: w, elements: [panel('metrics-panel', [x, y, w, height]), ...elements], frame: 'metrics-panel', module: 'metricTiles', variant: `${n}-results-hero`, title: big, sizes: sizesOf(elements, bindings.flatMap((b) => b.elementIds)), reason: '数字组排成整行长条，数字统一放大，最重要的数字占最宽的深色色块', bindings };
  };
  async function render(z, { x, y, w, h, stretch = 0, rowNatural, across = false, hero = false, bento = false, sharedWidth = false }) {
    const st = statement(z);
    if (st?.asMetric) {
      const sid = `st-${z}`, t = tiles(sid, x, y, w, [{ label: st.label, value: st.text }], h, stretch);
      return { height: t.height, elements: [panel(`${sid}-panel`, [x, y, w, t.height]), ...t.elements], frame: `${sid}-panel`, module: 'metricTiles', variant: 'phrase-result', title: t.valueSize, sizes: sizesOf(t.elements, [`${sid}-value-1`]), reason: '短语结果和数字一起成组', bindings: [{ ref: `${pid}:${z}`, elementIds: [`${sid}-value-1`] }] };
    }
    if (st) {
      const sid = `st-${z}`, spec = { id: sid, x, y, width: w, label: st.label, text: st.text, theme, tone: st.tone || (VERDICT.test(st.label || '') ? 'judgment' : 'primary'), height: h }, tight = await measured(labelBand, { ...spec, height: undefined }), grown = await grownToFill((scale) => measured(labelBand, { ...spec, scale }), tight, Math.max(tight.height + stretch, h || 0), [1.2, 1.1]), b = grown === tight && h ? await measured(labelBand, spec) : grown;
      return { height: b.height, elements: b.elements, frame: `${sid}-bar`, module: 'labelBand', variant: z, sizes: sizesOf(b.elements, [`${sid}-text`]), reason: '标签先读，一句话说清', bindings: [{ ref: `${pid}:${z}`, elementIds: [`${sid}-text`] }] };
    }
    if (z === 'items') {
      const items = page.items.map((it) => ({ title: it.title, detail: it.detail })), stacked = w < 900 && items.some((it) => it.detail);
      if (page.itemForm === 'cards' && w >= W - 1) { const made = await itemCards(items, x, y, w, h); if (made) return made; }
      const spec = { id: 'acts', x, y, width: w, heading: page.itemsHeading, items, theme, stacked }, base = await measured(actionPanel, spec), room = Math.max(h || 0, base.height + stretch), grown = await grownToFill((scale) => measured(actionPanel, { ...spec, scale }), base, room), a = await measured(actionPanel, { ...spec, scale: grown.scale || 1, height: h || (grown === base ? base.height : Math.min(room, grown.height + 48)) }), ids = items.flatMap((it, i) => [`acts-title-${i + 1}`, ...(it.detail ? [`acts-detail-${i + 1}`] : [])]);
      return { height: a.height, elements: a.elements, frame: 'acts-panel', module: 'actionPanel', variant: `${items.length}-items`, title: roles.sectionTitle.fontSize, sizes: sizesOf(a.elements, ids), reason: '逐项展开，短标签先读', bindings: items.map((it, i) => ({ ref: `${pid}:item-${i + 1}`, elementIds: [`acts-title-${i + 1}`, ...(it.detail ? [`acts-detail-${i + 1}`] : [])] })) };
    }
    if (z === 'metrics') {
      const goals = page.data.flatMap((d, i) => (d.target != null ? [i] : []));
      // One figure with a target reads as target → actual; the others sit beside it without competing.
      if (goals.length === 1) {
        const gi = goals[0], d = page.data[gi], others = page.data.flatMap((o, i) => (i === gi ? [] : [{ o, i }])), pairW = others.length ? Math.round(w * 0.52) : w, restW = w - pairW;
        const tRaw = String(d.target).trim();
        const endsWithSameUnit = Boolean(d.unit && tRaw.endsWith(d.unit));
        const hasOtherUnit = !endsWithSameUnit && /[%％万元亿单个家张份人次秒分天小时套条类]$/.test(tRaw);
        const beforeVal = endsWithSameUnit ? tRaw.slice(0, -d.unit.length).trim() : tRaw;
        const beforeUnit = hasOtherUnit ? '' : (d.unit || '');
        const pair = { id: 'm-cp', before: { label: '目标', value: beforeVal, unit: beforeUnit }, after: { label: d.label, value: d.value, unit: d.unit }, theme: solidTheme, solidAfter: true };
        const items = others.map(({ o }) => tileItem(o, false)), probe = comparePair({ ...pair, x: 0, y: 0, width: pairW - 32 }), restStyle = { size: Math.min(theme.roles.pageTitle.fontSize, metricSize, probe.elements.find((e) => e.id === 'm-cp-after-value').style.fontSize), grow: false }, natural = Math.max(probe.height + 32, others.length ? tiles('m', 0, 0, restW, items, 0, 0, -1, restStyle).natural : 0), height = Math.max(natural + stretch, h || 0);
        const cp = comparePair({ ...pair, x: x + 16, y: y + 16, width: pairW - 32, height: height - 32 }), t = others.length ? tiles('m', x + pairW, y, restW, items, height, 0, -1, restStyle) : { elements: [] }, parts = [...cp.elements, ...t.elements];
        const bindings = [{ ref: `${pid}:data-${gi + 1}`, elementIds: ['m-cp-after-value', 'm-cp-before-value'] }, ...others.map(({ i }, k) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${k + 1}`] }))];
        const sizes = sizesOf(parts, bindings.flatMap((b) => b.elementIds));
        return { height, elements: [panel('metrics-panel', [x, y, w, height]), ...parts], frame: 'metrics-panel', module: 'comparePair', variant: `target-actual-${page.data.length}`, title: Math.max(...sizes), sizes, reason: '目标与实际成对比较', bindings };
      }
      const solo = page.data.length === 1 && !goals.length;
      // A note written for a lone figure follows it inside the panel, in place of the empty middle of a wide tile.
      if (solo && page.data[0].note && w >= 900) {
        const figureW = soloFigureWidth(w), noteX = x + figureW + 8, noteW = w - figureW - 40, note = text('m-note-inline', page.data[0].note, [noteX, 0, noteW, 40], theme.roleStyle('body', { color: p.ink, lineHeight: 1.45 })), [size] = await measurer.texts([note]);
        note.bounds[3] = Math.ceil(size.height);
        const emphasised = { size: Math.round(metricSize * 1.15), grow: false }, natural = Math.max(tiles('m', 0, 0, figureW, [tileItem(page.data[0], false)], 0, 0, 0, emphasised).natural, note.bounds[3] + 48), height = Math.max(natural, h || 0), t = tiles('m', x, y, figureW, [tileItem(page.data[0], false)], height, 0, 0, emphasised), bindings = [{ ref: `${pid}:data-1`, elementIds: ['m-value-1', 'm-note-inline'] }];
        note.bounds[1] = y + Math.round((height - note.bounds[3]) / 2);
        const parts = [...t.elements, note], sizes = sizesOf(parts, bindings[0].elementIds);
        return { height, elements: [panel('metrics-panel', [x, y, w, height]), ...parts], frame: 'metrics-panel', module: 'metricTiles', variant: 'figure-with-note', title: Math.max(...sizes), sizes, reason: '数字突出，相关说明紧跟其后', bindings };
      }
      // Beside its sentence a lone figure is one solid rectangle: no panel around it, and no taller than the figure needs, so the sentence is not stretched to match.
      if (solo && w < 760) {
        const tile = metricTiles({ id: 'm', x, y, width: w, size: Math.round(metricSize * 1.15), columns: 1, gap: 0, highlight: 0, highlightStyle: 'solid', fill: surf, theme: solidTheme, items: [tileItem(page.data[0], false)], ...(h ? { tileHeight: h } : {}), iconCap: 0 }), bindings = [{ ref: `${pid}:data-1`, elementIds: ['m-value-1'] }], sizes = sizesOf(tile.elements, bindings[0].elementIds);
        return { height: tile.height, elements: tile.elements, frame: 'm-tile-1', module: 'metricTiles', variant: 'figure-beside-sentence', title: tile.valueSize, sizes, reason: '单个数字突出，话术紧跟其后', bindings };
      }
      const items = page.data.map((d) => tileItem(d, goals.length > 1));
      // Adaptive Asymmetric Bento Metric Grid when 3-5 metrics sit beside a taller neighbour (zero dead vertical voids!).
      if (bento && h >= 340 && items.length >= 3 && items.length <= 5 && w <= 1180) {
        const b = metricBento({ id: 'm', x, y, width: w, height: h, items, theme: solidTheme, highlight: metricFocus(page.data) });
        const bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`, ...(goals.length > 1 && d.target != null ? [`m-note-${i + 1}`] : [])] }));
        const sizes = sizesOf(b.elements, bindings.flatMap((x2) => x2.elementIds));
        return { height: b.height, width: w, elements: [panel('metrics-panel', [x, y, w, b.height]), ...b.elements], frame: 'metrics-panel', module: 'metricTiles', variant: `${items.length}-bento`, title: b.valueSize, sizes, reason: '重点数据放大形成 Bento 组合格，消除上下大面积留空', bindings };
      }
      const fit = figureRow(items, w, { base: baseSize('metrics') });
      // Use the current theme's type scale. Reserve growth for comparisons or
      // decision evidence; measuredSize still fits long amounts and labels.
      if (fit && page.evidenceWeight === 'context') fit.size = baseSize('metrics');
      if (fit && page.evidenceWeight === 'compare') fit.size = Math.min(fit.size, Math.round(baseSize('metrics') * 1.05));
      if (fit && page.evidenceWeight === 'decisive') {
        fit.size = Math.round(baseSize('metrics') * 1.1);
        fit.width = w;
      }
      if (page.figureForm === 'strip' && !goals.length) { const made = w >= W - 1 ? await stripRow(fit, x, y, w, h) : await stripColumn(fit, x, y, w, h); if (made) return made; }
      if (fit && hero) { const made = await heroRow(items, fit, x, y, w, h); if (made) return made; }
      if (fit) {
        const spanFull = w >= W - 1;
        const useW = spanFull || sharedWidth ? w : fit.width;
        if (spanFull && goals.length > 1 && fit.tight) fit.size = Math.min(100, Math.round(metricSize * 1.5));
        const common = { id: 'm', x: x + 16, width: useW - 32, size: metricSize, figureSize: fit.size, columns: items.length, gap: 12, highlight: metricFocus(page.data), highlightStyle: page.evidenceWeight === 'context' ? 'tint' : 'solid', fill: surf, theme: solidTheme, items, iconCap: fit.icons || (spanFull && items.length === 2) ? 68 : 0 };
        await settleFigures('metrics', common);
        const natural = metricTiles({ ...common, y: 0 }).height + 32, height = Math.max(natural, h || 0), real = metricTiles({ ...common, y: y + 16, tileHeight: height - 32 });
        const bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`, ...(goals.length > 1 && d.target != null ? [`m-note-${i + 1}`] : [])] })), sizes = sizesOf(real.elements, bindings.flatMap((b) => b.elementIds));
        return { height, width: useW, elements: [panel('metrics-panel', [x, y, useW, height]), ...real.elements], frame: 'metrics-panel', module: 'metricTiles', variant: `${page.data.length}-results${!spanFull && fit.tight ? '-tight' : ''}`, title: real.valueSize, sizes, reason: goals.length > 1 ? '实际值和目标放在同一色块' : !spanFull && fit.tight ? '数字色块按内容收紧' : '结果数字成组铺满整行', bindings };
      }
      const t = tiles('m', x, y, w, items, h, stretch, metricFocus(page.data)), bindings = page.data.map((d, i) => ({ ref: `${pid}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`, ...(goals.length > 1 && d.target != null ? [`m-note-${i + 1}`] : [])] })), sizes = sizesOf(t.elements, bindings.flatMap((b) => b.elementIds));
      return { height: t.height, elements: [panel('metrics-panel', [x, y, w, t.height]), ...t.elements], frame: 'metrics-panel', module: 'metricTiles', variant: `${page.data.length}-results`, title: t.valueSize, sizes, reason: goals.length > 1 ? '实际值和目标放在同一色块' : '结果数字成组', bindings };
    }
    if (z === 'breakdown') {
      const bd = page.breakdown || {}, bdStyle = page.breakdownStyle || 'bar';
      const built = categoryBreakdownCard({ id: 'bd', x, y, width: w, height: h, title: bd.title, total: bd.total, badge: bd.badge, items: asList(bd.items), theme, variant: bdStyle });
      const ids = asList(bd.items).map((_, i) => `bd-val-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'bd-panel', module: 'categoryBreakdown', variant: `${asList(bd.items).length}-${bdStyle}`, title: 38, sizes: sizesOf(built.elements, ids), reason: '分段占比条同步展示总量与内部结构', bindings: asList(bd.items).map((_, i) => ({ ref: `${pid}:breakdown-${i + 1}`, elementIds: [`bd-lbl-${i + 1}`, `bd-val-${i + 1}`] })) };
    }
    if (z === 'funnel') {
      const fn = page.funnel || {}, fnStyle = page.funnelStyle || 'centered';
      const built = conversionFunnel({ id: 'fn', x, y, width: w, height: h, title: fn.title, steps: asList(fn.steps), theme, variant: fnStyle });
      const ids = asList(fn.steps).map((_, i) => `fn-val-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'fn-panel', module: 'conversionFunnel', variant: `${asList(fn.steps).length}-${fnStyle}`, title: 24, sizes: sizesOf(built.elements, ids), reason: '居中递减漏斗清晰展示逐级转化效率', bindings: asList(fn.steps).map((_, i) => ({ ref: `${pid}:funnel-${i + 1}`, elementIds: [`fn-lbl-${i + 1}`, `fn-val-${i + 1}`] })) };
    }
    if (z === 'hub') {
      const hb = page.hub || {}, hbStyle = page.hubStyle || 'horizontal';
      const built = hubArchitecture({ id: 'hb', x, y, width: w, height: h, title: hb.title, center: hb.center, inputs: asList(hb.inputs), outputs: asList(hb.outputs), theme, variant: hbStyle });
      return { height: built.height, width: w, elements: built.elements, frame: 'hb-panel', module: 'hubArchitecture', variant: `${asList(hb.inputs).length}-to-${asList(hb.outputs).length}-${hbStyle}`, title: 26, reason: '中心汇聚架构图直观表达多源输入与多端输出', bindings: [{ ref: `${pid}:hub-center`, elementIds: ['hb-hub-t'] }] };
    }
    if (z === 'matrix') {
      const mx = page.matrix || {}, mxStyle = page.matrixStyle || 'grid';
      const built = quadrantMatrix({ id: 'mx', x, y, width: w, height: h, title: mx.title, xLabel: mx.xLabel, yLabel: mx.yLabel, quadrants: asList(mx.quadrants), theme, variant: mxStyle });
      const ids = asList(mx.quadrants).map((_, i) => `mx-qt-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'mx-panel', module: 'quadrantMatrix', variant: `${asList(mx.quadrants).length}-${mxStyle}`, title: 22, sizes: sizesOf(built.elements, ids), reason: '2×2四象限矩阵清晰划分优先级与战略定位', bindings: asList(mx.quadrants).map((_, i) => ({ ref: `${pid}:matrix-${i + 1}`, elementIds: [`mx-qt-${i + 1}`] })) };
    }
    if (z === 'diagnosis') {
      const dg = page.diagnosis || {}, dgStyle = page.diagnosisStyle || 'trio';
      const dItems = Array.isArray(dg) ? dg : asList(dg.items);
      const built = diagnosisTrio({ id: 'dg', x, y, width: w, height: h, title: dg.title || '', items: dItems, theme, variant: dgStyle });
      const ids = dItems.map((_, i) => `dg-t-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: dgStyle === 'stacked' ? 'dg-panel' : 'dg-card-1', module: 'diagnosisTrio', variant: `${dItems.length}-${dgStyle}`, title: 24, sizes: sizesOf(built.elements, ids), reason: '问题→归因→解法三联诊断卡完整闭环复盘逻辑', bindings: dItems.map((_, i) => ({ ref: `${pid}:diagnosis-${i + 1}`, elementIds: [`dg-t-${i + 1}`, `dg-d-${i + 1}`] })) };
    }
    if (z === 'tracker') {
      const tr = page.tracker || {}, trStyle = page.trackerStyle || 'blocks';
      const tItems = Array.isArray(tr) ? tr : asList(tr.items);
      const built = periodTracker({ id: 'tr', x, y, width: w, height: h, title: tr.title, summary: tr.summary, badge: tr.badge, legend: tr.legend, items: tItems, theme, variant: trStyle });
      const ids = tItems.map((_, i) => `tr-lbl-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'tr-panel', module: 'periodTracker', variant: `${tItems.length}-${trStyle}`, title: 22, sizes: sizesOf(built.elements, ids), reason: '多周期达标追踪条直观呈现连续达成与波动状态', bindings: tItems.map((_, i) => ({ ref: `${pid}:tracker-${i + 1}`, elementIds: [`tr-lbl-${i + 1}`] })) };
    }
    if (z === 'featureMatrix') {
      const fm = page.featureMatrix || {}, fmStyle = page.featureMatrixStyle || 'matrix';
      const built = featureMatrixCard({ id: 'fm', x, y, width: w, height: h, title: fm.title, columns: asList(fm.columns), rows: asList(fm.rows), theme, variant: fmStyle });
      const ids = asList(fm.rows).map((_, i) => `fm-rf-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: fmStyle === 'cards' ? 'fm-col-1' : 'fm-panel', module: 'featureMatrix', variant: `${asList(fm.columns).length}x${asList(fm.rows).length}-${fmStyle}`, title: 20, sizes: sizesOf(built.elements, ids), reason: 'SaaS方案能力勾选矩阵直观对比多方案差异与推荐项', bindings: asList(fm.rows).map((_, i) => ({ ref: `${pid}:feature-${i + 1}`, elementIds: [`fm-rf-${i + 1}`] })) };
    }
    if (z === 'gauges') {
      const gg = page.gauges || {}, ggStyle = page.gaugesStyle || 'ring';
      const gItems = Array.isArray(gg) ? gg : asList(gg.items);
      const built = radialGauges({ id: 'gg', x, y, width: w, height: h, title: gg.title || '', items: gItems, theme, variant: ggStyle });
      const ids = gItems.map((_, i) => `gg-pct-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'gg-card-1', module: 'radialGauges', variant: `${gItems.length}-${ggStyle}`, title: 28, sizes: sizesOf(built.elements, ids), reason: '环形达成率仪表以圆弧视觉突出核心目标完成度', bindings: gItems.map((_, i) => ({ ref: `${pid}:gauge-${i + 1}`, elementIds: [`gg-lbl-${i + 1}`, `gg-pct-${i + 1}`] })) };
    }
    if (z === 'pyramid') {
      const py = page.pyramid || {}, pyStyle = page.pyramidStyle || 'pyramid';
      const pLayers = Array.isArray(py) ? py : asList(py.layers);
      const built = pyramidStack({ id: 'py', x, y, width: w, height: h, title: py.title || '', layers: pLayers, theme, variant: pyStyle });
      const ids = pLayers.map((_, i) => `py-t-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'py-panel', module: 'pyramidStack', variant: `${pLayers.length}-${pyStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '金字塔与多层战略栈清晰表达自顶向下或底座支撑层级', bindings: pLayers.map((_, i) => ({ ref: `${pid}:pyramid-${i + 1}`, elementIds: [`py-t-${i + 1}`] })) };
    }
    if (z === 'gantt') {
      const gn = page.gantt || {}, gnStyle = page.ganttStyle || 'gantt';
      const gLanes = Array.isArray(gn) ? gn : asList(gn.lanes);
      const built = modernGantt({ id: 'gn', x, y, width: w, height: h, title: gn.title || '', columns: asList(gn.columns), lanes: gLanes, theme, variant: gnStyle });
      const ids = gLanes.map((_, i) => gnStyle === 'kanban' ? `gn-kt-1` : `gn-tsk-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: gnStyle === 'kanban' ? 'gn-kcol-1' : 'gn-panel', module: 'modernGantt', variant: `${gLanes.length}-${gnStyle}`, title: 20, sizes: sizesOf(built.elements, ids), reason: '多泳道现代甘特图清晰展示跨团队并行排期与状态进度', bindings: gLanes.map((_, i) => ({ ref: `${pid}:gantt-${i + 1}`, elementIds: [gnStyle === 'kanban' ? 'gn-kcol-1' : `gn-tsk-${i + 1}`] })) };
    }
    if (z === 'quotes') {
      const qt = page.quotes || {}, qtStyle = page.quotesStyle || 'cards';
      const qItems = Array.isArray(qt) ? qt : asList(qt.items);
      const built = quoteCards({ id: 'qt', x, y, width: w, height: h, title: qt.title || '', items: qItems, theme, variant: qtStyle });
      const ids = qItems.map((_, i) => `qt-au-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'qt-card-1', module: 'quoteCards', variant: `${qItems.length}-${qtStyle}`, title: 20, sizes: sizesOf(built.elements, ids), reason: '现代证言与负责人卡片直观呈现一线声音与核心角色', bindings: qItems.map((_, i) => ({ ref: `${pid}:quote-${i + 1}`, elementIds: [`qt-au-${i + 1}`, `qt-qt-${i + 1}`] })) };
    }
    if (z === 'barChart') {
      const bc = page.barChart || {}, bcStyle = page.barChartStyle || 'grouped';
      const built = groupedBarChart({ id: 'bc', x, y, width: w, height: h, title: bc.title, unit: bc.unit, badge: bc.badge, categories: asList(bc.categories), series: asList(bc.series), theme, variant: bcStyle });
      const ids = asList(bc.categories).map((_, i) => `bc-cat-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'bc-panel', module: 'groupedBarChart', variant: `${asList(bc.categories).length}-${bcStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '分组柱状图清晰对比同比环比与多周期体量差异', bindings: asList(bc.categories).map((_, i) => ({ ref: `${pid}:bar-${i + 1}`, elementIds: [`bc-cat-${i + 1}`] })) };
    }
    if (z === 'lineChart') {
      const lc = page.lineChart || {}, lcStyle = page.lineChartStyle || 'line';
      const built = multiLineChart({ id: 'lc', x, y, width: w, height: h, title: lc.title, unit: lc.unit, badge: lc.badge, categories: asList(lc.categories), series: asList(lc.series), emphasis: lc.emphasis, decimals: lc.decimals, theme, variant: lcStyle });
      const ids = asList(lc.categories).map((_, i) => `lc-cat-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'lc-panel', module: 'multiLineChart', variant: `${asList(lc.categories).length}-${lcStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '多序列平滑折线图直观呈现增长走势与目标对比', bindings: asList(lc.categories).map((_, i) => ({ ref: `${pid}:line-${i + 1}`, elementIds: [`lc-cat-${i + 1}`] })) };
    }
    if (z === 'rankList') {
      const rl = page.rankList || {}, rlStyle = page.rankListStyle || 'bars';
      const rItems = Array.isArray(rl) ? rl : asList(rl.items);
      const built = rankedBarList({ id: 'rl', x, y, width: w, height: h, title: rl.title, unit: rl.unit, badge: rl.badge, items: rItems, theme, variant: rlStyle });
      const ids = rItems.map((_, i) => `rl-lbl-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'rl-panel', module: 'rankedBarList', variant: `${rItems.length}-${rlStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: 'TOP排行榜进度卡清晰呈现大区/渠道贡献梯队', bindings: rItems.map((_, i) => ({ ref: `${pid}:rank-${i + 1}`, elementIds: [`rl-lbl-${i + 1}`, `rl-val-${i + 1}`] })) };
    }
    if (z === 'execBrief') {
      const eb = page.execBrief || {}, ebStyle = page.execBriefStyle || 'bento';
      const built = executiveBriefCard({ id: 'eb', x, y, width: w, height: h, badge: eb.badge, headline: eb.headline, value: eb.value, unit: eb.unit, summary: eb.summary, metrics: asList(eb.metrics), theme, variant: ebStyle });
      const ids = asList(eb.metrics).map((_, i) => `eb-mv-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'eb-hero', module: 'executiveBrief', variant: `${asList(eb.metrics).length}-${ebStyle}`, title: 28, sizes: sizesOf(built.elements, ids), reason: '高管一页纸Bento总览一屏浓缩核心定调与关键结果', bindings: [{ ref: `${pid}:exec-hero`, elementIds: ['eb-ht'] }] };
    }
    if (z === 'orbit') {
      const ob = page.orbit || {}, obStyle = page.orbitStyle || 'orbit';
      const built = orbitFlywheel({ id: 'ob', x, y, width: w, height: h, title: ob.title, center: ob.center, nodes: asList(ob.nodes), theme, variant: obStyle });
      const ids = asList(ob.nodes).map((_, i) => `ob-nt-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'ob-panel', module: 'orbitFlywheel', variant: `${asList(ob.nodes).length}-${obStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '环形增长飞轮直观呈现核心引擎与生态闭环正循环', bindings: asList(ob.nodes).map((_, i) => ({ ref: `${pid}:orbit-${i + 1}`, elementIds: [`ob-nt-${i + 1}`] })) };
    }
    if (z === 'iceberg') {
      const ic = page.iceberg || {}, icStyle = page.icebergStyle || 'iceberg';
      const deepList = Array.isArray(ic.deep) ? ic.deep : asList(ic.deep?.items);
      const built = icebergModel({ id: 'ic', x, y, width: w, height: h, title: ic.title, waterlineLabel: ic.waterlineLabel, surface: ic.surface, deep: ic.deep, theme, variant: icStyle });
      const ids = deepList.map((_, i) => `ic-dt-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'ic-panel', module: 'icebergModel', variant: `${deepList.length}-${icStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '冰山模型一刀切开水面表象与水下深层根因', bindings: deepList.map((_, i) => ({ ref: `${pid}:iceberg-${i + 1}`, elementIds: [`ic-dt-${i + 1}`] })) };
    }
    if (z === 'radar') {
      const rd = page.radar || {}, rdStyle = page.radarStyle || 'radar';
      const rItems = Array.isArray(rd) ? rd : asList(rd.items);
      const built = radarScoreCard({ id: 'rd', x, y, width: w, height: h, title: rd.title, max: rd.max, badge: rd.badge, items: rItems, theme, variant: rdStyle });
      const ids = rItems.map((_, i) => `rd-lbl-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'rd-panel', module: 'radarScoreCard', variant: `${rItems.length}-${rdStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '多维能力雷达评估卡直观展现各维度均衡度与长短板', bindings: rItems.map((_, i) => ({ ref: `${pid}:radar-${i + 1}`, elementIds: [`rd-lbl-${i + 1}`, `rd-val-${i + 1}`] })) };
    }
    if (z === 'specCard') {
      const sp = page.specCard || {}, spStyle = page.specCardStyle || 'grid';
      const sItems = Array.isArray(sp) ? sp : asList(sp.items);
      const built = specProfileCard({ id: 'sp', x, y, width: w, height: h, title: sp.title, badge: sp.badge, items: sItems, theme, variant: spStyle });
      const ids = sItems.map((_, i) => `sp-v-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'sp-panel', module: 'specProfileCard', variant: `${sItems.length}-${spStyle}`, title: 21, sizes: sizesOf(built.elements, ids), reason: '项目档案键值卡以结构化网格清晰呈现立项与基础要素', bindings: sItems.map((_, i) => ({ ref: `${pid}:spec-${i + 1}`, elementIds: [`sp-k-${i + 1}`, `sp-v-${i + 1}`] })) };
    }
    if (z === 'okr') {
      const ok = page.okr || {}, okStyle = page.okrStyle || 'tree';
      const krs = asList(ok.keyResults);
      const built = okrGoalTree({ id: 'ok', x, y, width: w, height: h, title: ok.title, objective: ok.objective || {}, keyResults: krs, theme, variant: okStyle });
      const ids = krs.map((_, i) => `ok-krl-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'ok-panel', module: 'okrGoalTree', variant: `${krs.length}-${okStyle}`, title: 22, sizes: sizesOf(built.elements, ids), reason: 'OKR目标树清晰连接核心目标与关键结果达成进度', bindings: krs.map((_, i) => ({ ref: `${pid}:okr-${i + 1}`, elementIds: [`ok-krl-${i + 1}`] })) };
    }
    if (z === 'risks') {
      const rk = page.risks || {}, rkStyle = page.risksStyle || 'rows';
      const rItems = Array.isArray(rk) ? rk : asList(rk.items);
      const built = riskMitigationStrip({ id: 'rk', x, y, width: w, height: h, title: rk.title, badge: rk.badge, items: rItems, theme, variant: rkStyle });
      const ids = rItems.map((_, i) => `rk-rt-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'rk-panel', module: 'riskMitigationStrip', variant: `${rItems.length}-${rkStyle}`, title: 20, sizes: sizesOf(built.elements, ids), reason: '风险分级预案条以语义等级清晰呈现风险点与兜底方案', bindings: rItems.map((_, i) => ({ ref: `${pid}:risk-${i + 1}`, elementIds: [`rk-rt-${i + 1}`] })) };
    }
    if (z === 'dualTrack') {
      const dt = page.dualTrack || {}, dtStyle = page.dualTrackStyle || 'tracks';
      const trs = asList(dt.tracks);
      const built = dualTrackRoadmap({ id: 'dt', x, y, width: w, height: h, title: dt.title, tracks: trs, theme, variant: dtStyle });
      const ids = trs.map((_, i) => `dt-tn-${i + 1}`);
      return { height: built.height, width: w, elements: built.elements, frame: 'dt-panel', module: 'dualTrackRoadmap', variant: `${trs.length}-${dtStyle}`, title: 20, sizes: sizesOf(built.elements, ids), reason: '双轨协同路线图清晰对齐业务与技术两条并行推进节奏', bindings: trs.map((_, i) => ({ ref: `${pid}:track-${i + 1}`, elementIds: [`dt-tn-${i + 1}`] })) };
    }
    if (z === 'compare') {
      const c = page.compare, r = colorRoles(p), left = asList(c.left), right = asList(c.right), n = Math.max(left.length, right.length), { now, onward } = compareSides(c), nowLeft = now === 'left', paired = left.length === right.length && c.paired !== false;
      // The same measures on both sides, each a figure: the change is the point, so each pair is one tile reading "before → after" with the later figure large.
      const change = changeRow(w);
      if (change) {
        const { items, fit, width, heading } = change, spanFull = w >= W - 1, useW = spanFull ? w : width, headH = 20 + headBox, common = { id: 'cmp', x: x + 16, width: useW - 32, size: metricSize, figureSize: fit.size, columns: items.length, gap: 12, highlight: metricFocus(items), highlightStyle: 'solid', fill: surf, theme: solidTheme, items, iconCap: spanFull ? 64 : 0 };
        await settleFigures('compare', common);
        const natural = metricTiles({ ...common, y: 0 }).height + headH + 16, height = Math.max(natural, h || 0), real = metricTiles({ ...common, y: y + headH, tileHeight: height - headH - 16 }), ids = (k) => [`cmp-label-${k + 1}`, `cmp-value-${k + 1}`];
        const bindings = [...left.map((_, k) => ({ ref: `${pid}:compare-l${k + 1}`, elementIds: ids(k) })), ...right.map((_, k) => ({ ref: `${pid}:compare-r${k + 1}`, elementIds: ids(k) })), ...left.map((_, k) => ({ ref: `${pid}:compare`, rowId: `row-${k + 1}`, elementIds: ids(k) }))];
        const elements = [panel('cmp-frame', [x, y, useW, height]), text('cmp-head', heading, [x + 24, y + 12, useW - 48, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 })), ...real.elements];
        return { height, width: useW, elements, frame: 'cmp-frame', module: 'metricTiles', variant: `${items.length}-changes`, title: real.valueSize, sizes: sizesOf(real.elements, items.flatMap((_, k) => ids(k))), reason: '前后数值成对，变化放大', bindings };
      }
      // Otherwise two sides. Rows that pair up share a height and are tied by an arrow (one leads to the other) or a number (row by row); sides that do not pair each keep their own rows.
      const mid = paired || c.badge ? 56 : 24, sideW = Math.floor((w - mid) / 2), rightX = x + sideW + mid, capH = 48, pad = 22, innerW = sideW - pad * 2, textInnerW = Math.max(80, innerW - 34);
      const cell = (id, it, cx) => ({ id, type: 'text', text: [it.title, it.detail].filter(Boolean).join('：'), ...(it.title && it.detail ? { runs: [{ text: it.title, style: { fontWeight: 700, color: p.ink, fontSize: Math.min(19, roles.body.fontSize + 1) } }, { text: '：' + it.detail, style: { fontWeight: 400, color: p.body || '#334155', fontSize: Math.min(19, roles.body.fontSize) } }] } : {}), bounds: [cx + pad + 34, 0, textInnerW, 38], style: theme.roleStyle('body', { fontSize: Math.min(19, roles.body.fontSize), fontWeight: 400, color: p.body || '#334155', lineHeight: 1.45 }) });
      const cellsL = left.map((it, k) => cell(`cmp-l-${k + 1}`, it, x)), cellsR = right.map((it, k) => cell(`cmp-r-${k + 1}`, it, rightX)), all = [...cellsL, ...cellsR], sizes = await measurer.texts(all); all.forEach((e, k) => { e.bounds[3] = Math.ceil(sizes[k].height); });
      const need = (e) => e.bounds[3] + 24, sum = (list) => list.reduce((a, b) => a + b, 0), together = paired ? cellsL.map((e, k) => Math.max(need(e), need(cellsR[k]))) : null, needL = together || cellsL.map(need), needR = together || cellsR.map(need);
      const natural = capH + Math.max(sum(needL), sum(needR)) + 16, height = Math.max(natural + stretch, h || 0), spread = (list) => { const extra = Math.floor((height - capH - 16 - sum(list)) / Math.max(1, list.length)); return list.map((v) => v + extra); }, rowsL = spread(needL), rowsR = spread(needR);
      // Modern SaaS Contrast Compare ('saas') OR Dual Solid-Banner Executive Compare ('solid').
      const rad = Math.max(16, theme.radius ?? 14), solidCmp = page.compareStyle === 'solid';
      const mutedBg = p.dark ? (p.band || '#142138') : '#F8FAFC';
      const newBg = p.dark ? (p.surface || '#152238') : '#FFFFFF';
      const elements = [{ id: 'cmp-frame', type: 'shape', bounds: [x, y, w, height], style: { fill: p.bg } }];
      const drawSideSpec = [
        [x, nowLeft, c.leftLabel || '现状'],
        [rightX, !nowLeft, c.rightLabel || '改进'],
      ];
      drawSideSpec.forEach(([sx, isNew, label], k) => {
        elements.push({
          type: 'shape',
          id: `cmp-side-${k + 1}`,
          ...(k === 0 ? { component: 'contrastPair' } : {}),
          bounds: [sx, y, sideW, height],
          style: solidCmp
            ? { fill: newBg, stroke: isNew ? solidFill : (p.line || '#E2E6EE'), strokeWidth: isNew ? 2 : 1.5, radius: rad }
            : isNew
              ? { fill: newBg, stroke: solidFill, strokeWidth: 2.5, radius: rad }
              : { fill: mutedBg, stroke: p.line || '#CBD5E1', strokeWidth: 2, strokeDash: 'dash', radius: rad },
        });
        if (solidCmp) {
          const capFill = isNew ? solidFill : r.secondary;
          const capInk = isNew ? p.inverse : readableInk(p.ink, r.secondary, 4.5);
          elements.push({ type: 'shape', id: `cmp-cap-${k + 1}`, bounds: [sx, y, sideW, capH], style: { fill: capFill, radius: rad } });
          elements.push(text(`cmp-title-${k + 1}`, label, [sx + pad, y + 10, innerW - (isNew && onward ? 124 : 0), 30], theme.font(21, { fontWeight: 700, color: capInk, textAlign: 'left', lineHeight: 1.25 })));
          if (isNew && onward) {
            const pillW = 114, pillH = 26;
            elements.push({ type: 'shape', id: `cmp-newtag-${k + 1}`, bounds: [sx + sideW - pillW - 18, y + 11, pillW, pillH], style: { fill: r.pop, radius: 13 } });
            elements.push(text(`cmp-newtag-tx-${k + 1}`, '★ 升级方案', [sx + sideW - pillW - 18, y + 14, pillW, 20], theme.font(14, { fontWeight: 700, color: r.onPop, textAlign: 'center', lineHeight: 1.2 })));
          }
        } else {
          elements.push({
            type: 'shape',
            id: `cmp-cap-${k + 1}`,
            bounds: [sx + 16, y + 10, sideW - 32, capH - 12],
            style: { fill: isNew ? r.band : (p.dark ? '#1E2C47' : '#EEF2F6'), radius: 10 },
          });
          elements.push(text(`cmp-title-${k + 1}`, label, [sx + pad + 6, y + 15, innerW - 14 - (isNew && onward ? 124 : 0), 28], theme.font(21, { fontWeight: 700, color: isNew ? solidFill : p.muted, textAlign: 'left', lineHeight: 1.25 })));
          if (isNew && onward) {
            const pillW = 114, pillH = 26;
            elements.push({ type: 'shape', id: `cmp-newtag-${k + 1}`, bounds: [sx + sideW - pillW - 24, y + 15, pillW, pillH], style: { fill: r.pop, radius: 13 } });
            elements.push(text(`cmp-newtag-tx-${k + 1}`, '★ 升级方案', [sx + sideW - pillW - 24, y + 18, pillW, 20], theme.font(14, { fontWeight: 700, color: r.onPop, textAlign: 'center', lineHeight: 1.2 })));
          }
        }
      });
      [[cellsL, rowsL, x, nowLeft], [cellsR, rowsR, rightX, !nowLeft]].forEach(([cells, rows, sx, isNew], k) => {
        let ry = y + capH + 8;
        cells.forEach((e, row) => {
          const cyRow = ry + Math.round((rows[row] - e.bounds[3]) / 2);
          e.bounds[0] = sx + pad + 36;
          e.bounds[2] = Math.max(80, innerW - 36);
          e.bounds[1] = cyRow;
          if (solidCmp) {
            elements.push({ type: 'shape', id: `cmp-rowbg-${k + 1}-${row + 1}`, bounds: [sx + 14, ry + 4, sideW - 28, rows[row] - 8], style: { fill: mutedBg, radius: 10 } });
            elements.push({ type: 'shape', id: `cmp-mk-${k + 1}-${row + 1}`, bounds: [sx + pad, cyRow + 3, 26, 26], style: { fill: isNew ? solidFill : r.secondary, radius: 8 } });
            elements.push(text(`cmp-mkx-${k + 1}-${row + 1}`, String(row + 1).padStart(2, '0'), [sx + pad, cyRow + 6, 26, 20], theme.font(13, { fontWeight: 900, color: isNew ? p.inverse : readableInk(p.ink, r.secondary, 4.5), textAlign: 'center', lineHeight: 1.2 })));
            elements.push(e);
          } else {
            elements.push({ type: 'shape', id: `cmp-mk-${k + 1}-${row + 1}`, bounds: [sx + pad, cyRow + 4, 24, 24], style: { fill: isNew ? solidFill : (p.line || '#CBD5E1'), radius: 12 }, shape: 'ellipse' });
            elements.push(text(`cmp-mkx-${k + 1}-${row + 1}`, isNew ? '✓' : '✕', [sx + pad, cyRow + 6, 24, 20], theme.font(14, { fontWeight: 900, color: isNew ? p.inverse : p.muted, textAlign: 'center', lineHeight: 1.2 })));
            elements.push(e);
            if (row < cells.length - 1) elements.push({ type: 'shape', id: `cmp-rule-${k + 1}-${row + 1}`, bounds: [sx + pad, ry + rows[row], innerW, 1], style: { fill: p.line } });
          }
          ry += rows[row];
        });
      });
      if (paired) { let ry = y + capH + 8; rowsL.forEach((rowH, row) => { const cy = ry + Math.round(rowH / 2); if (onward) elements.push({ type: 'vector', id: `cmp-arrow-${row + 1}`, bounds: [x + sideW + 20, cy - 20, 24, 40], viewBox: [0, 0, 28, 48], path: nowLeft ? 'M24,4 L4,24 L24,44' : 'M4,4 L24,24 L4,44', style: { fill: 'none', stroke: solidFill, strokeWidth: 5 } }); else elements.push({ type: 'shape', id: `cmp-dot-${row + 1}`, bounds: [x + sideW + 12, cy - 20, 40, 40], style: { fill: solidFill, radius: 20 } }, text(`cmp-no-${row + 1}`, String(row + 1).padStart(2, '0'), [x + sideW + 12, cy - 14, 40, 28], theme.font(20, { fontWeight: 700, color: p.inverse, textAlign: 'center', lineHeight: 1.4 }))); ry += rowH; }); }
      // A badge between the caps only when the outline asks for one: 问题 and 改进 answer each other, they are not opponents.
      if (c.badge) elements.push({ type: 'shape', id: 'cmp-vs', bounds: [x + sideW + 2, y, 60, 56], style: { fill: '#26262B', radius: 28 } }, text('cmp-vs-text', c.badge, [x + sideW + 2, y + 12, 60, 32], theme.font(24, { fontWeight: 800, color: '#FFFFFF', textAlign: 'center', lineHeight: 1.3 })));
      const at = (side, k) => `cmp-${side}-${k + 1}`, bindings = [...left.map((_, k) => ({ ref: `${pid}:compare-l${k + 1}`, elementIds: [at('l', k)] })), ...right.map((_, k) => ({ ref: `${pid}:compare-r${k + 1}`, elementIds: [at('r', k)] })), ...Array.from({ length: Math.min(left.length, right.length) }, (_, k) => ({ ref: `${pid}:compare`, rowId: `row-${k + 1}`, elementIds: [at('l', k), at('r', k)] }))];
      return { height, elements, frame: 'cmp-frame', module: 'contrastPair', variant: `${n}-rows${paired ? '' : '-unpaired'}`, title: 26, reason: paired ? (onward ? '两侧逐行对应，箭头指向本期或改进' : '两侧逐行对照') : '两侧各自成列', bindings };
    }
    if (z === 'periods') {
      const timeline = periodTimeline(page.periods);
      let pdStyle = page.periodsStyle || 'stepper';
      if (pdStyle === 'stepper') {
        const laned = timeline && await periodLanes({ x, y, w, h, heading: page.periodsHeading, pds: page.periods, timeline });
        if (laned) return laned;
        const estColW = Math.floor((w - 48 - 16 * Math.max(0, asList(page.periods).length - 1)) / Math.max(1, asList(page.periods).length));
        if (estColW < 235) pdStyle = 'vertical';
      }
      const pds = page.periods.map((pd) => (pd.lane && !String(pd.title || '').includes(pd.lane) ? { ...pd, title: pd.title ? `${pd.title}｜${pd.lane}` : pd.lane } : pd));
      const heading = page.periodsHeading, headH = heading ? 16 + headBox : 14, rPd = colorRoles(p);
      const nPd = pds.length, currIdx = Math.max(0, nPd - 2);
      const hasExplicitStatus = pds.some((pd) => pd && pd.status);
      const pdStateOf = (pd, i) => {
        if (hasExplicitStatus) {
          const s = String(pd?.status || '').trim().toLowerCase();
          if (s === 'done' || s === 'completed') return 'done';
          if (s === 'active' || s === 'current') return 'active';
          return 'pending';
        }
        return i < currIdx ? 'done' : i === currIdx ? 'active' : 'pending';
      };
      const fgIdx = hasExplicitStatus
        ? pds.reduce((maxI, pd, i) => (pdStateOf(pd, i) !== 'pending' ? i : maxI), -1)
        : currIdx;

      // Variant 2: Modern Vertical Milestone Timeline (left date badges + vertical rail + crisp stage cards)
      if (pdStyle === 'vertical') {
        const dateW = 186, railX = x + 22 + dateW + 24, nodeD = 32, cardX = railX + 32, cardW = x + w - 22 - cardX, rowGap = 12;
        const titleSz = Math.min(20, label), pointSize = Math.min(18, Math.max(16, body));
        const titleStyle = theme.roleStyle('stepTitle', { color: p.ink, fontWeight: 700, lineHeight: 1.3, fontSize: titleSz });
        const titleColW = Math.min(260, Math.round(cardW * 0.28)), ptsX = cardX + 20 + titleColW + 18, ptsW = cardW - 40 - titleColW - 18;
        const heads = pds.map((pd, i) => (pd.title ? { id: `pd-title-${i + 1}`, type: 'text', text: pd.title, bounds: [cardX + 20, 0, titleColW, 36], style: titleStyle } : null));
        const present = heads.filter(Boolean), sizes = present.length ? await measurer.texts(present) : [];
        present.forEach((e, i) => { e.bounds[3] = Math.ceil(sizes[i].height); });
        const rowHeights = pds.map((pd, i) => {
          const th = heads[i] ? heads[i].bounds[3] : 0;
          const ph = pointsHeight(asList(pd.points), pointSize, heads[i] ? ptsW : cardW - 40, 1.42);
          return Math.max(70, Math.max(th, ph) + 28);
        });
        const natural = headH + rowHeights.reduce((a, b) => a + b, 0) + (nPd - 1) * rowGap + 18;
        const height = Math.max(natural, h || 0), extra = Math.floor((height - natural) / Math.max(1, nPd));
        const finalH = rowHeights.map((rh) => rh + Math.max(0, extra));
        const vEls = [];
        let ry = y + headH;
        const centers = [];
        finalH.forEach((rh, i) => { centers.push(ry + Math.round(rh / 2)); ry += rh + rowGap; });
        if (nPd > 1) {
          vEls.push({ type: 'shape', id: 'pd-rail-bg', bounds: [railX - 2, centers[0], 4, centers[nPd - 1] - centers[0]], style: { fill: p.line || '#E2E6EE', radius: 2 } });
          if (fgIdx > 0) vEls.push({ type: 'shape', id: 'pd-rail-fg', bounds: [railX - 2, centers[0], 4, centers[fgIdx] - centers[0]], style: { fill: solidFill, radius: 2 } });
        }
        ry = y + headH;
        const lists = [];
        pds.forEach((pd, i) => {
          const rh = finalH[i], midY = centers[i], st = pdStateOf(pd, i), isDone = st === 'done', isCurr = st === 'active';
          const lblW = Math.min(dateW, Math.ceil(textWidth(pd.label || '', 15) * 1.15) + 26);
          vEls.push({ type: 'shape', id: `pd-pill-${i + 1}`, bounds: [x + 22 + (dateW - lblW), midY - 15, lblW, 30], style: { fill: isCurr ? rPd.pop : rPd.band, radius: 15 } });
          vEls.push(text(`pd-label-${i + 1}`, pd.label || '', [x + 22 + (dateW - lblW), midY - 10, lblW, 22], theme.font(15, { fontWeight: 700, color: isCurr ? rPd.onPop : readableInk(solidFill, rPd.band), textAlign: 'center', lineHeight: 1.2 })));
          if (isCurr) vEls.push({ type: 'shape', id: `pd-halo-${i + 1}`, bounds: [railX - nodeD / 2 - 5, midY - nodeD / 2 - 5, nodeD + 10, nodeD + 10], style: { fill: rPd.softPop, radius: (nodeD + 10) / 2 }, shape: 'ellipse' });
          vEls.push({ type: 'shape', id: `pd-seg-${i + 1}`, ...(i === 0 ? { component: 'periodBand' } : {}), bounds: [railX - nodeD / 2, midY - nodeD / 2, nodeD, nodeD], style: { fill: isCurr ? rPd.pop : isDone ? solidFill : surf, stroke: isCurr ? rPd.pop : isDone ? solidFill : (p.line || '#CBD5E1'), strokeWidth: 2.5, radius: nodeD / 2 }, shape: 'ellipse' });
          vEls.push(text(`pd-num-${i + 1}`, isDone ? '✓' : String(i + 1), [railX - nodeD / 2, midY - 10, nodeD, 20], theme.font(15, { fontWeight: 900, color: isCurr ? rPd.onPop : isDone ? p.inverse : p.muted, textAlign: 'center', lineHeight: 1.2 })));
          vEls.push({ type: 'shape', id: `pd-card-${i + 1}`, bounds: [cardX, ry, cardW, rh], style: { fill: isCurr ? rPd.softPop : surf, stroke: isCurr ? rPd.pop : (p.line || '#E2E6EE'), strokeWidth: isCurr ? 2 : 1.5, radius: Math.max(14, theme.radius ?? 14) } });
          if (heads[i]) {
            heads[i].bounds[1] = ry + Math.round((rh - heads[i].bounds[3]) / 2);
            vEls.push({ type: 'shape', id: `pd-vdiv-${i + 1}`, bounds: [cardX + 20 + titleColW + 8, ry + 14, 1, rh - 28], style: { fill: p.line || '#E2E6EE' } });
          }
          const ph = pointsHeight(asList(pd.points), pointSize, heads[i] ? ptsW : cardW - 40, 1.42);
          lists.push(...pointList({ id: `pd-point-${i + 1}`, x: heads[i] ? ptsX : cardX + 20, y: ry + Math.round((rh - ph) / 2), width: heads[i] ? ptsW : cardW - 40, points: asList(pd.points), size: pointSize, color: p.body || '#475569', theme, lh: 1.42 }));
          ry += rh + rowGap;
        });
        const elements = [panel('periods-panel', [x, y, w, height]), ...(heading ? [text('periods-head', heading, [x + 22, y + 12, w - 44, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 }))] : []), ...vEls, ...present, ...lists];
        const ids = pds.map((pd, i) => [`pd-label-${i + 1}`, ...(pd.title ? [`pd-title-${i + 1}`] : []), ...asList(pd.points).map((_, k) => `pd-point-${i + 1}-${k + 1}`)]);
        return { height, elements, frame: 'periods-panel', module: 'periodBand', variant: `${pds.length}-periods-vertical`, title: roles.sectionTitle.fontSize, sizes: sizesOf(elements, ids.flat()), reason: '纵向时间轴清晰呈现阶段日期与里程碑明细', bindings: [...pds.map((_, i) => ({ ref: `${pid}:period-${i + 1}`, elementIds: ids[i] })), ...pds.slice(1).map((_, i) => ({ ref: `${pid}:periods`, edgeId: `e${i + 1}`, elementIds: [`pd-seg-${i + 1}`, `pd-seg-${i + 2}`] }))] };
      }

      // Variant 3: Executive Ribbon Band ('band') OR Default Linear Milestone Stepper ('stepper')
      const isBand = pdStyle === 'band';
      const gapPd = isBand ? 14 : 16, innerW = w - 44, colW = Math.floor((innerW - gapPd * (nPd - 1)) / nPd);
      const nodeD = isBand ? 44 : 36, railY = y + headH + Math.round(nodeD / 2), cardTop = y + headH + nodeD + (isBand ? 10 : 14);
      const colsPd = pds.map((_, i) => [x + 22 + i * (colW + gapPd), colW]);
      const lay = async (scale) => {
        const titleSz = Math.min(22, evenSize(label * scale));
        const titleStyle = theme.roleStyle('stepTitle', { color: p.ink, fontWeight: 700, lineHeight: 1.32, fontSize: titleSz }), pointSize = Math.min(19, Math.max(17, Math.round(body * Math.min(scale, 1.05))));
        const topPadInCard = isBand ? 18 : 48;
        const heads = colsPd.map(([cx, cw], i) => (pds[i].title ? { id: `pd-title-${i + 1}`, type: 'text', text: pds[i].title, bounds: [cx + 18, cardTop + topPadInCard, cw - 36, 36], style: titleStyle } : null)), present = heads.filter(Boolean), sizes = present.length ? await measurer.texts(present) : [];
        present.forEach((e, i) => { e.bounds[3] = Math.ceil(sizes[i].height); });
        const columnH = colsPd.map(([, cw], i) => topPadInCard + (heads[i] ? heads[i].bounds[3] + 8 : 0) + pointsHeight(asList(pds[i].points), pointSize, cw - 36, 1.44) + 18);
        return { heads, present, pointSize, cardNeed: Math.max(...columnH), height: headH + nodeD + (isBand ? 10 : 14) + Math.max(...columnH) + 18 };
      };
      const naturalLay = await lay(1), { heads, present, pointSize, cardNeed, height: natural } = await grownToFill(lay, naturalLay, Math.max(naturalLay.height + stretch, h || 0)), height = h ? Math.max(natural, h) : Math.min(naturalLay.height + stretch, natural + 14);
      const cardH = Math.max(cardNeed, height - (cardTop - y) - 18);
      const stepperEls = [];
      if (isBand) {
        colsPd.forEach(([cx, cw], i) => {
          const isCurr = pdStateOf(pds[i], i) === 'active';
          const barFill = isCurr ? rPd.pop : (i % 2 ? rPd.secondary : solidFill);
          const barInk = isCurr ? rPd.onPop : (i % 2 ? readableInk(p.ink, rPd.secondary, 4.5) : p.inverse);
          stepperEls.push({ type: 'shape', id: `pd-seg-${i + 1}`, ...(i === 0 ? { component: 'periodBand' } : {}), bounds: [cx, y + headH, cw, nodeD], style: { fill: barFill, radius: 10 } });
          stepperEls.push(text(`pd-label-${i + 1}`, pds[i].label || '', [cx + 10, y + headH + 10, cw - 20, 24], theme.font(18, { fontWeight: 700, color: barInk, textAlign: 'center', lineHeight: 1.25 })));
          stepperEls.push({ type: 'shape', id: `pd-card-${i + 1}`, bounds: [cx, cardTop, cw, cardH], style: { fill: surf, stroke: isCurr ? rPd.pop : (p.line || '#E2E6EE'), strokeWidth: isCurr ? 2 : 1.5, radius: Math.max(14, theme.radius ?? 14) } });
        });
      } else {
        const firstCx = colsPd[0][0] + Math.round(colW / 2), lastCx = colsPd[nPd - 1][0] + Math.round(colW / 2), fgCx = fgIdx >= 0 ? colsPd[fgIdx][0] + Math.round(colW / 2) : firstCx;
        if (nPd > 1) {
          stepperEls.push({ type: 'shape', id: 'pd-rail-bg', bounds: [firstCx, railY - 2, lastCx - firstCx, 5], style: { fill: p.line || '#E2E6EE', radius: 3 } });
          if (fgCx > firstCx) stepperEls.push({ type: 'shape', id: 'pd-rail-fg', bounds: [firstCx, railY - 2, fgCx - firstCx, 5], style: { fill: solidFill, radius: 3 } });
        }
        colsPd.forEach(([cx, cw], i) => {
          const nx = cx + Math.round((cw - nodeD) / 2), ny = y + headH;
          const st = pdStateOf(pds[i], i), isDone = st === 'done', isCurr = st === 'active';
          if (isCurr) stepperEls.push({ type: 'shape', id: `pd-halo-${i + 1}`, bounds: [nx - 5, ny - 5, nodeD + 10, nodeD + 10], style: { fill: rPd.softPop, radius: (nodeD + 10) / 2 }, shape: 'ellipse' });
          stepperEls.push({ type: 'shape', id: `pd-seg-${i + 1}`, ...(i === 0 ? { component: 'periodBand' } : {}), bounds: [nx, ny, nodeD, nodeD], style: { fill: isCurr ? rPd.pop : isDone ? solidFill : surf, stroke: isCurr ? rPd.pop : isDone ? solidFill : (p.line || '#CBD5E1'), strokeWidth: 2.5, radius: nodeD / 2 }, shape: 'ellipse' });
          stepperEls.push(text(`pd-num-${i + 1}`, isDone ? '✓' : String(i + 1), [nx, ny + 7, nodeD, 22], theme.font(16, { fontWeight: 900, color: isCurr ? rPd.onPop : isDone ? p.inverse : p.muted, textAlign: 'center', lineHeight: 1.2 })));
          stepperEls.push({ type: 'shape', id: `pd-card-${i + 1}`, bounds: [cx, cardTop, cw, cardH], style: { fill: isCurr ? rPd.softPop : surf, stroke: isCurr ? rPd.pop : (p.line || '#E2E6EE'), strokeWidth: isCurr ? 2 : 1.5, radius: Math.max(14, theme.radius ?? 14) } });
          const lblW = Math.min(cw - 36, Math.ceil(textWidth(pds[i].label || '', 15)) + 24);
          stepperEls.push({ type: 'shape', id: `pd-pill-${i + 1}`, bounds: [cx + 18, cardTop + 14, lblW, 26], style: { fill: isCurr ? rPd.pop : rPd.band, radius: 13 } });
          stepperEls.push(text(`pd-label-${i + 1}`, pds[i].label || '', [cx + 18, cardTop + 17, lblW, 20], theme.font(15, { fontWeight: 700, color: isCurr ? rPd.onPop : readableInk(solidFill, rPd.band), textAlign: 'center', lineHeight: 1.2 })));
        });
      }
      const lists = colsPd.flatMap(([cx, cw], i) => pointList({ id: `pd-point-${i + 1}`, x: cx + 18, y: cardTop + (isBand ? 18 : 48) + (heads[i] ? heads[i].bounds[3] + 8 : 0), width: cw - 36, points: asList(pds[i].points), size: pointSize, color: p.body || '#475569', theme, lh: 1.44 }));
      const elements = [panel('periods-panel', [x, y, w, height]), ...(heading ? [text('periods-head', heading, [x + 24, y + 12, w - 48, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 }))] : []), ...stepperEls, ...present, ...lists];
      const ids = pds.map((pd, i) => [`pd-label-${i + 1}`, ...(pd.title ? [`pd-title-${i + 1}`] : []), ...asList(pd.points).map((_, k) => `pd-point-${i + 1}-${k + 1}`)]);
      return { height, elements, frame: 'periods-panel', module: 'periodBand', variant: `${pds.length}-periods-${pdStyle}`, title: roles.sectionTitle.fontSize, sizes: sizesOf(elements, ids.flat()), reason: isBand ? '顶部实色色带配阶段卡片直观呈现推进节奏' : '三态节点时间轴配合现代阶段卡片表达推进节奏', bindings: [...pds.map((_, i) => ({ ref: `${pid}:period-${i + 1}`, elementIds: ids[i] })), ...pds.slice(1).map((_, i) => ({ ref: `${pid}:periods`, edgeId: `e${i + 1}`, elementIds: [`pd-seg-${i + 1}`, `pd-seg-${i + 2}`] }))] };
    }
    const nthTable = /^table-(\d+)$/.exec(z);
    if (z === 'table' || nthTable) {
      const tid = nthTable ? `t${nthTable[1]}` : 't', panelId = nthTable ? `${z}-panel` : 'table-panel', source = nthTable ? asList(page.tables)[+nthTable[1] - 1] : page.table;
      const size = body, innerW = w - 48, keys = source.columns.map((_, i) => `c${i}`), need = source.columns.map((head, i) => Math.max(textWidth(head, size), ...source.rows.map((r) => textWidth(r[i], size * 1.1))) + 40);
      // A share column (占比 with percentages) is drawn as bars in place, so the parts can be compared at a glance
      // while every other column stays as written. The total row (100% or 合计) keeps its figure and gets no bar.
      const totalRow = (r) => /^(合计|总计|小计|总盘|合 计)/.test(String(r[0] || '').replace(/[*\s]/g, '')) || /^100(\.0+)?%$/.test(String(r[shareCol] ?? '').trim());
      const shareCol = source.columns.findIndex((head, i) => i > 0 && /占比|比例|份额|比重|占总/.test(head) && source.rows.filter((r) => /^\d+(\.\d+)?\s*%$/.test(String(r[i] ?? '').trim())).length >= Math.max(3, source.rows.length - 1));
      const shareOf = (r) => Number(String(r[shareCol] ?? '').replace(/[^\d.]/g, '')), shares = shareCol > 0 ? source.rows.filter((r) => !totalRow(r)).map(shareOf) : [], barRoom = 200;
      if (shareCol > 0) need[shareCol] += barRoom;
      // Short columns (amounts, shares) never wrap: when space is tight only the long text columns give way.
      const total = need.reduce((a, b) => a + b, 0), wide = need.map((n) => (n > innerW / need.length ? n : 0)), wideSum = wide.reduce((a, b) => a + b, 0);
      const widths = need.map((n, i) => Math.max(64, Math.floor(total > innerW && wideSum > total - innerW ? n - (total - innerW) * wide[i] / wideSum : n * innerW / total)));
      widths[widths.length - 1] += innerW - widths.reduce((a, b) => a + b, 0);
      const keyCol = source.columns.findIndex((head, i) => !(i === 0 && /^序|编号$/.test(head)));
      // A highlighted row's fill needs 12px before the first column's text. The rules and fills hang out by that much, so
      // the first column still starts level with the table heading and the other modules' text.
      const hang = asList(source.highlight).some((i) => i >= 0 && i < source.rows.length) ? 12 : 0;
      const columns = keys.map((key, i) => ({ key, label: source.columns[i], width: widths[i] + (i === 0 ? hang : 0) + (i === keys.length - 1 ? hang : 0), ...(i === keyCol ? { emphasize: true } : {}) }));
      const rows = source.rows.map((r, i) => ({ id: `row-${i + 1}`, ...Object.fromEntries(keys.map((k, j) => [k, r[j]])), ...({ ref: nthTable ? `${pid}:${z}-row-${i + 1}` : `${pid}:row-${i + 1}` }), ...(asList(source.highlight).includes(i) ? { highlight: true } : {}) }));
      const basePadY = theme.compact ? 8 : 12, vMargin = theme.compact ? 24 : 36, padY = Math.min(22, basePadY + Math.floor(stretch / (2 * (rows.length + 1))));
      const headH = source.title ? (theme.compact ? 6 : 10) + headBox : 0, buildTable = (padY) => measureModule(capacityTable, { id: tid, bounds: [x + 24 - hang, y + Math.round(vMargin / 2) + headH, innerW + hang * 2, Math.max(60, Math.min(1079 - y - Math.round(vMargin / 2) - headH, 900))], theme: readableTheme, size, headSize: roles.tableHeader.fontSize, padY, relationRef: `${pid}:${z}`, columns, rows }, measurer);
      let t = await buildTable(padY);
      // In a row of equal-height modules the table opens up its rows to end level with its neighbour.
      if (h && t.height + vMargin + headH < h) t = await buildTable(Math.min(22, padY + Math.floor((h - t.height - vMargin - headH) / (2 * (rows.length + 1)))));
      const height = Math.max(t.height + vMargin + headH, h || 0);
      const bindings = t.bindings, barRooms = [], bars = [];
      if (shareCol > 0) {
        const most = Math.max(...shares), colX = (i) => x + 24 - hang + columns.slice(0, i).reduce((a, c) => a + c.width, 0) + (i === 0 ? hang : 0), figureW = Math.ceil(textWidth('100.0%', size * 1.1)) + 16;
        const rBar = colorRoles(p);
        source.rows.forEach((r, i) => {
          const cell = t.elements.find((e) => e.id === `${tid}-row-row-${i + 1}-c${shareCol}`); if (!cell || totalRow(r)) return;
          const left = cell.bounds[0], room = Math.max(40, colX(shareCol) + columns[shareCol].width - 24 - (left + figureW)), barW = Math.max(6, Math.round(room * shareOf(r) / (most || 1)));
          barRooms[i] = room;
          bars[i] = `${tid}-share-${i + 1}`;
          cell.bounds[2] = figureW;
          // Three-tone bar chart rhythm: #1 highlighted row pops with accent3 (pop), peers alternate primary & warm secondary!
          const barFill = asList(source.highlight).includes(i) ? rBar.pop : (i % 2 === 1 ? rBar.primary : rBar.secondary);
          t.elements.push({ id: `${tid}-share-${i + 1}`, type: 'shape', component: 'shareBar', bounds: [left + figureW, cell.bounds[1] + Math.round(cell.bounds[3] / 2) - 7, barW, 14], style: { fill: barFill, radius: 4 } });
        });
      }
      const elements = [panel(panelId, [x, y, w, height], true), ...(source.title ? [text(`${tid}-head`, source.title, [x + 24, y + (theme.compact ? 10 : 14), innerW, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, surf), lineHeight: 1.3 }))] : []), ...t.elements];
      if (!nthTable) elements[0].tableGrid = {
        members: elements.map(e => e.id),
        cells: [keys.map(k => `${tid}-head-${k}`), ...rows.map(r => keys.map(k => `${tid}-row-${r.id}-${k}`))],
        share: shareCol, room: barRooms, bars
      };
      return { height, elements, frame: panelId, module: 'capacityTable', variant: `${rows.length}-rows${shareCol > 0 ? '-share-bars' : ''}`, reason: shareCol > 0 ? '逐项对应，占比画成比例条' : '逐项对应', bindings };
    }
    const flowGroup = /^(flow|chain)-(\d+)$/.exec(z);
    if (flowGroup) {
      const group = asList(page[`${flowGroup[1]}s`])[+flowGroup[2] - 1];
      const steps = asList(group.steps).map((s, i) => ({ id: `s${i + 1}`, title: typeof s === 'string' ? s : s.title, detail: typeof s === 'string' ? undefined : s.detail, ref: `${pid}:${z}-${i + 1}` }));
      const heading = group.title, headH = heading ? (theme.compact ? 22 : 32) + headBox : (theme.compact ? 16 : 24), footPad = theme.compact ? 16 : 24, safe = (id) => id.replace(/[^a-z0-9]/gi, '');
      const fid = `f${safe(z)}`, f = await measureModule(capacityFlow, { id: fid, bounds: [x + 24, y + headH, w - 48, Math.min(1079 - y - headH, 420)], theme, titleSize: label, detailSize: body, steps, span: true }, measurer);
      const loop = Number.isInteger(group?.returnTo) && group.returnTo >= 1 && group.returnTo < steps.length ? group.returnTo : 0, natural = f.height + headH + footPad + (loop ? 48 : 0);
      const cards = page.flowStyle === 'compact' ? null : await flowCards({ fid, x: x + 24, y: y + headH, w: w - 48, steps, room: h ? h - headH - footPad - (loop ? 48 : 0) : 0 }), height = cards ? headH + cards.cardH + footPad + (loop ? 48 : 0) : Math.max(natural, h || 0), shift = cards ? 0 : Math.round((height - Math.max(natural, rowNatural || 0)) / 3), parts = cards ? cards.elements : f.elements;
      if (!cards) f.elements.forEach((e) => { if (Array.isArray(e.bounds)) e.bounds[1] += shift; if (e.from) e.from[1] += shift; if (e.to) e.to[1] += shift; });
      // returnTo: the last step leads back to that step, drawn as a line under the labels with an arrow into it.
      const nodeOf = (n) => parts.find((e) => e.id === `${fid}-node-s${n}`).bounds, centre = (n) => nodeOf(n)[0] + Math.round(nodeOf(n)[2] / 2), textBottom = cards ? y + headH + cards.cardH : Math.max(...parts.filter((e) => e.type === 'text' && Array.isArray(e.bounds)).map((e) => e.bounds[1] + e.bounds[3]));
      const loopLines = loop ? [[`${z}-loop-down`, [centre(steps.length), textBottom + 8], [centre(steps.length), textBottom + 36]], [`${z}-loop-back`, [centre(steps.length), textBottom + 36], [centre(loop), textBottom + 36]], [`${z}-loop-up`, [centre(loop), textBottom + 36], [centre(loop), textBottom + 8], true]].map(([id, from, to, arrow]) => ({ ...lineElement({ id, from, to, style: { stroke: p.pop || p.accent, strokeWidth: 3 } }), ...(arrow ? { endArrow: true } : {}) })) : [];
      const elements = [panel(`${z}-panel`, [x, y, w, height]), { type: 'shape', id: `${z}-mark`, bounds: [x, y, 6, height], style: { fill: p.accent } }, ...(heading ? [text(`${z}-head`, heading, [x + 24, y + 20, w - 48, headBox], theme.roleStyle('sectionTitle', { color: readableInk(p.accent, p.pale), lineHeight: 1.3 }))] : []), ...parts, ...loopLines], stepBindings = cards ? cards.bindings : f.bindings;
      return { height, elements, frame: `${z}-panel`, module: 'capacityFlow', variant: `${steps.length}-steps${cards ? '-cards' : ''}`, title: roles.sectionTitle.fontSize, ...(cards ? { sizes: sizesOf(parts, stepBindings.flatMap((b) => b.elementIds)) } : {}), reason: '箭头表达先后', bindings: [...stepBindings, ...flowEdgeBindings(fid, `${pid}:${z}`, steps.map((s) => s.id))] };
    }
    if (z === 'photos') {
      const H = h || 420, cols = across ? singleColumns(page.photos, H) : photoColumns(page.photos);
      const availW = Math.max(120, w - (cols.length - 1) * 24);
      const rawWeights = cols.map((col) => {
        const capSum = colCaptionSum(col);
        const cellH = Math.max(60, Math.floor((H - capSum - (col.length - 1) * PHOTO_GAP) / col.length));
        const avgR = col.reduce((a, c) => a + Math.max(0.68, c.r), 0) / col.length;
        return Math.max(80, cellH * avgR);
      });
      const weightSum = rawWeights.reduce((a, b) => a + b, 0) || 1;
      const elements = [], bindings = [];
      let cx = x;
      cols.forEach((col, ci) => {
        const capSum = colCaptionSum(col);
        const usableH = Math.max(60 * col.length, H - capSum - (col.length - 1) * PHOTO_GAP);
        const baseCellH = Math.floor(usableH / col.length);
        const cw = ci === cols.length - 1 ? x + w - cx : Math.round(availW * rawWeights[ci] / weightSum);
        let cy = y;
        col.forEach((ph, ri) => {
          const id = `ph${ph.index + 1}`;
          const capH = capHeightOf(ph);
          const capBox = roles.caption.fontSize >= 20 ? 29 : 26;
          const cellH = ri === col.length - 1 ? Math.max(52, y + H - cy - capH) : baseCellH;
          const capY = cy + cellH + Math.min(5, CAP - capBox);
          if (page.evidenceWeight && validImageCrop(ph.crop)) {
            // The designated evidence region is indivisible. Fit the photo
            // itself, never stretch it or take a second crop to fill its slot.
            const size = imageSize(ph.src);
            const ratio = size.width * ph.crop[2] / (size.height * ph.crop[3]);
            const iw = Math.min(cw,cellH*ratio), ih = iw/ratio;
            const ix = cx+(cw-iw)/2, iy = cy+(cellH-ih)/2;
            const img = imageElement({id:id+'-img-1',src:ph.src,bounds:[ix,iy,iw,ih],
              fit:'cover',crop:ph.crop,naturalSize:[size.width,size.height],alt:ph.caption || ''});
            elements.push(img);
            if (capH) elements.push(text(id+'-cap',ph.caption,[cx,iy+ih+capY-cy-cellH,cw,capBox],
              theme.roleStyle('caption',{lineHeight:1.25,textAlign:'center'})));
            bindings.push({ref:pid+':photo-'+(ph.index+1),elementIds:[img.id]});
          } else if (isContainPhoto(ph)) {
            const framed = framedContainPhoto({ id, ph, bounds: [cx, cy, cw, cellH], theme });
            elements.push(...framed.elements);
            if (capH) elements.push(text(`${id}-cap`, ph.caption, [framed.cardBounds[0], capY, framed.cardBounds[2], capBox], theme.roleStyle('caption', { lineHeight: 1.25, textAlign: framed.cardBounds[0] > cx + 8 ? 'center' : 'left' })));
            bindings.push({ ref: `${pid}:photo-${ph.index + 1}`, elementIds: [framed.imageId] });
          } else {
            const g = ph.crop ? { elements: [imageElement({ id: `${id}-img-1`, src: ph.src, bounds: [cx, cy, cw, cellH], fit: 'cover', crop: fitCrop(ph.crop, imageSize(ph.src), cw / cellH, ph.focal), naturalSize: [imageSize(ph.src).width, imageSize(ph.src).height], style: { radius: theme.radius ?? 0 }, ...(ph.caption ? { alt: ph.caption } : {}) })] } : photoGroup({ id, x: cx, y: cy, width: cw, height: cellH, theme, images: [{ src: ph.src, alt: ph.caption || '', ...(ph.focal ? { focal: ph.focal } : {}) }] });
            elements.push(...g.elements); if (capH) elements.push(text(`${id}-cap`, ph.caption, [cx, capY, cw, capBox], theme.roleStyle('caption', { lineHeight: 1.25 })));
            bindings.push({ ref: `${pid}:photo-${ph.index + 1}`, elementIds: g.elements.filter((e) => e.type === 'image').map((e) => e.id) });
          }
          cy += cellH + capH + PHOTO_GAP;
        });
        cx += cw + 24;
      });
      return { height: H, elements, frame: null, module: 'photoGroup', variant: `${page.photos.length}-photos`, title: roles.caption.fontSize, reason: '原图作证据', bindings };
    }
    throw new Error(`report-deck: unknown zone ${z} on page ${pid}`);
  }
  // The width a lone figure needs at its emphasised size, tile and panel padding included.
  const soloFigureWidth = (limit) => { const d = page.data[0], size = Math.round(metricSize * 1.15), labelSize = Math.max(20, Math.round(size * 0.3)); return Math.min(Math.round(limit * 0.45), Math.max(260, Math.ceil(Math.max(textWidth(String(d.value), size) + (d.unit ? textWidth(` ${d.unit}`, Math.max(20, Math.round(size * 0.32))) : 0), textWidth(d.label || '', labelSize)) * 1.08) + 44 + 8)); };
  return { render, zones, soloFigureWidth, tightFiguresWidth, tightWidth, heroFor };
}

async function layoutPage({ page, plan, theme, measurer, layout, pageNo, total, footer, header, mirror = false }) {
  const { render, soloFigureWidth, tightFiguresWidth, tightWidth: tightZoneWidth, heroFor } = pageWriter({ page, zones: plan.visualDecision.zones.map((z) => z.id), theme, measurer }), p = theme.palette;
  // Figures that hug their content and leave at least 480px of the line take the sentence next to them; a hand-written layout is kept as written.
  const sentenceRoom = 480, zoneIds = plan.visualDecision.zones.map((z) => z.id);
  // Figures that would take the sentence next to them stay tiles: the pair says more than a strip across the line.
  if (page.figureForm === 'strip' && !layout) {
    page.figureForm = 'tiles';
    const t = tightFiguresWidth(W), base = defaultLayout(page, zoneIds);
    if (JSON.stringify(pairSoloFigure(page, [...base], Boolean(t && W - GAP - t >= sentenceRoom))) === JSON.stringify(base)) page.figureForm = 'strip';
  }
  const tightWidth = layout ? null : tightFiguresWidth(W);
  const rows = pairSoloFigure(page, [...(layout || defaultLayout(page, zoneIds))], Boolean(tightWidth && W - GAP - tightWidth >= sentenceRoom)), placed = new Set(rows.flatMap((r) => (typeof r === 'string' ? [r] : Array.isArray(r) ? r : [...r.left.flat(), r.right, ...(r.above ? [r.above] : [])])));
  const missing = zoneIds.filter((z) => !placed.has(z));
  if (missing.length) throw new Error(`report-deck: ${page.id} layout leaves out ${missing.join(', ')}`);
  // Measure header first so overlong titles adapt cleanly to 2 lines and push pageTop down instead of failing.
  const rawKey = page.keyLine.text, colon = rawKey.indexOf('：'), hasPrefix = colon > 0 && colon <= 12 && !page.eyebrow, eyebrow = page.eyebrow || (hasPrefix ? rawKey.slice(0, colon) : ''), title = hasPrefix ? rawKey.slice(colon + 1) : rawKey;
  const useDisplayTitle = title.replace(/[\s，。：；、,.!?！？·\-—]/g, '').length <= 10 && theme.displayFamily;
  const titleFontExtra = useDisplayTitle ? { fontFamily: theme.displayFamily, fontWeight: 400, letterSpacing: 0.4, wordSpacing: '-0.18em' } : {};
  const firstClause = title.split('，')[0], focus = page.focus && title.includes(page.focus) ? page.focus : firstClause !== title ? firstClause : (title.match(/[\d.]+\s*[%％万元亿单个家张份人次]+/)?.[0] || title.slice(0, Math.min(8, Math.ceil(title.length / 2)))), focusAt = title.indexOf(focus), titleAccent = readableInk(p.accent, p.bg || '#FFFFFF'), runs = [title.slice(0, focusAt) && { text: title.slice(0, focusAt), style: { fontWeight: useDisplayTitle ? 400 : 700, color: p.ink } }, { text: focus, style: { fontWeight: useDisplayTitle ? 400 : 900, color: titleAccent } }, title.slice(focusAt + focus.length) && { text: title.slice(focusAt + focus.length), style: { fontWeight: useDisplayTitle ? 400 : 700, color: p.ink } }].filter(Boolean);
  const rHdr = colorRoles(p);
  const tagLabel = eyebrow || ROLE_TAG[page.role] || '', tagText = header === 'tag' && tagLabel ? `${tagLabel} · ${String(pageNo).padStart(2, '0')}` : '', tagStyle = theme.font(15, { fontWeight: 700, color: p.dark ? rHdr.primary : readableInk(rHdr.primary, rHdr.band), textAlign: 'left', lineHeight: 1.2 });
  const [tagSize] = tagText ? await measurer.texts([{ id: 'hdr', type: 'text', text: tagText, bounds: [0, 0, 1200, 32], style: tagStyle }]) : [{ naturalWidth: 0 }], tagW = tagText ? Math.ceil(tagSize.naturalWidth * 1.12) + 46 : 0, titleX = L, titleW = W;
  // Measured at the focus weight with 6% safety margin so single-line titles never accidentally wrap onto the divider rule.
  const [wide] = await measurer.texts([{ id: 'title', type: 'text', text: title, bounds: [0, 0, 3000, 56], style: theme.roleStyle('pageTitle', { fontWeight: useDisplayTitle ? 400 : 900, ...titleFontExtra }) }]);
  const safeWide = wide.naturalWidth * 1.06;
  const fitted = Math.floor(theme.roles.pageTitle.fontSize * titleW / Math.max(1, safeWide));
  let titleStyle, titleBoxH = 70, ruleY = 128, titleY = (tagText || eyebrow) ? 56 : 46, pageTop = TOP;
  if (fitted >= 28) {
    titleStyle = theme.roleStyle('pageTitle', { ...titleFontExtra, ...(safeWide > titleW ? { fontSize: fitted } : {}) });
  } else {
    let twoLineSz = Math.max(24, Math.min(32, Math.floor(theme.roles.pageTitle.fontSize * (titleW * 1.85) / Math.max(1, safeWide))));
    const probeTwo = (sz) => measurer.texts([{ id: 'title2', type: 'text', text: title, bounds: [0, 0, titleW, 140], style: theme.roleStyle('pageTitle', { ...titleFontExtra, fontSize: sz, lineHeight: 1.22 }) }]);
    let [m2] = await probeTwo(twoLineSz);
    while (twoLineSz > 22 && Math.ceil(m2.height) > Math.ceil(twoLineSz * 1.22 * 2) + 6) {
      twoLineSz -= 2;
      [m2] = await probeTwo(twoLineSz);
    }
    titleStyle = theme.roleStyle('pageTitle', { ...titleFontExtra, fontSize: twoLineSz, lineHeight: 1.22 });
    titleY = (tagText || eyebrow) ? 58 : 42;
    titleBoxH = Math.max(72, Math.min(96, Math.ceil(m2.height) + 4));
    ruleY = titleY + titleBoxH + 4;
    pageTop = ruleY + 18;
  }
  const baseGap = theme.compact ? 12 : GAP, minGap = theme.compact ? 6 : 8, minPhotoH = theme.compact ? 155 : 185;
  // Widths for a row of independent bands follow their sentences, so short text does not wrap beside a wide empty band.
  // Two different modules side by side are not equals: the one the title speaks about (its figures or its focus) is
  // primary and takes the wider column; with no such hint, the one with more to say does. Peers of one kind (two tables,
  // two flows) stay equal (HS-02). The split narrows only as far as the row stays about as low as an equal split.
  const rankedWidths = async (zones, width) => {
    const half = Math.floor(width / 2), equal = zones.map(() => half), kind = (z) => z.replace(/-\d+$/, '');
    if (kind(zones[0]) === kind(zones[1])) return equal;
    const at = async (ws) => inOrder(zones, (z, i) => render(z, { x: L, y: pageTop, w: ws[i] })), base = await at(equal), baseH = Math.max(...base.map((m) => m.height));
    const said = new Set(figuresIn(page.keyLine.text).map((f) => f.value)), focusWord = String(page.focus || '').replace(/\s/g, '');
    const score = (m) => { const text = m.elements.filter((e) => e.type === 'text').map((e) => String(e.text || '')).join('\n'), flat = text.replace(/\s/g, ''); return figuresIn(text).filter((f) => said.has(f.value)).length + (focusWord && flat.includes(focusWord) ? 2 : 0); };
    const scores = base.map(score), lead = scores[0] !== scores[1] ? (scores[0] > scores[1] ? 0 : 1) : base[0].height !== base[1].height ? (base[0].height > base[1].height ? 0 : 1) : -1;
    if (lead < 0) return equal;
    for (const share of PRIMARY_SHARES) {
      const main = Math.floor(width * share), ws = zones.map((_, i) => (i === lead ? main : width - main)), ms = await at(ws);
      // A split that leaves a one-line label wider than its box is no good, however low the row.
      const lines = ms.flatMap((m) => m.elements.filter((e) => e.type === 'text' && /-label-\d+$/.test(e.id) && e.text)), real = lines.length ? await measurer.texts(lines.map((e) => ({ ...e, bounds: [0, 0, 3000, e.bounds[3]] }))) : [];
      if (Math.max(...ms.map((m) => m.height)) <= baseH * 1.08 && lines.every((e, i) => real[i].naturalWidth <= e.bounds[2] + 1)) return ws;
    }
    return equal;
  };
  const bandWidths = async (zones, total = W) => {
    if (zones.includes('metrics') && zones.length === 2 && asList(page.data).length === 1) { const figure = soloFigureWidth(total - baseGap); return zones.map((z) => (z === 'metrics' ? figure : total - baseGap - figure)); }
    const texts = zones.map((z) => asList(page.statements).find((st, i) => (st.id || `statement-${i + 1}`) === z)), width = total - baseGap * (zones.length - 1);
    // Beside a sentence a row of figures keeps the width its content needs, and the sentence takes the rest.
    // A short phrase result (asMetric) takes the rest the same way, so the figures' slot never leaves a hole beside them.
    const figures = zones.includes('metrics') && zones.length === 2 && texts.some(Boolean) ? tightFiguresWidth(total) : null;
    if (figures && total - baseGap - figures >= sentenceRoom) return zones.map((z) => (z === 'metrics' ? figures : total - baseGap - figures));
    if (texts.some((t) => !t)) return zones.length === 2 ? rankedWidths(zones, width) : zones.map(() => Math.floor(width / zones.length));
    const m = await measurer.texts(texts.map((t, i) => ({ id: `n${i}`, type: 'text', text: t.text, bounds: [0, 0, 2000, 40], style: theme.roleStyle('body', { fontWeight: 500 }) }))), need = m.map((r) => Math.ceil(r.naturalWidth) + 64), sum = need.reduce((a, b) => a + b, 0);
    if (sum > width) return need.map((n) => Math.floor(n * width / sum));
    const extra = Math.floor((width - sum) / zones.length); return need.map((n) => n + extra);
  };
  // First pass: natural heights, photo rows excluded because they take what is left.
  const measureRow = async (row) => {
    if (row === 'photos') return { photo: true, across: true };
    if (typeof row === 'string') { const m = await render(row, { x: L, y: pageTop, w: W, hero: !layout && heroFor(row, W) }); return { h: m.height }; }
    if (Array.isArray(row)) { const ws = await bandWidths(row), ms = await inOrder(row, (z, i) => render(z, { x: L, y: pageTop, w: ws[i] })); return { h: Math.max(...ms.map((m) => m.height)), ws }; }
    return { photo: true };
  };
  // A short text stack beside big landscape photos leaves a tall empty column, so the photos go across the page instead (only when >=2 photos).
  const sideAt = rows.findIndex((r) => r.left);
  if (!layout && sideAt >= 0 && asList(page.photos).length >= 2) {
    let stack = baseGap * (rows[sideAt].left.length - 1), rest = 0;
    for (const z of rows[sideAt].left) stack += (await render(z, { x: L, y: pageTop, w: Math.round(W * 0.6) })).height;
    for (const [i, r] of rows.entries()) if (i !== sideAt) rest += ((await measureRow(r)).h || 0) + baseGap;
    const room = BOTTOM - pageTop - rest;
    if (stack < room * 0.42 && naturalPhotoWidth(singleColumns(page.photos), room - stack - baseGap) >= W * 0.85) rows.splice(sideAt, 1, ...rows[sideAt].left, 'photos');
  }
  const avail = BOTTOM - pageTop - baseGap * Math.max(0, rows.length - 1);
  const measuredRows = []; for (const row of rows) measuredRows.push(await measureRow(row));
  const sumOthers = () => measuredRows.reduce((a, r) => a + (r.photo ? 0 : r.h), 0);
  const splitFor = (H) => { const cols = photoColumns(page.photos), rightW = Math.round(Math.max(W * 0.3, Math.min(W * 0.52, naturalPhotoWidth(cols, H)))); return { leftW: W - rightW - 28, rightW }; };
  // A module beside the photos, or a pair of bands inside that column, is laid out by stackItem.
  const stackItem = async (z, box) => { if (!Array.isArray(z)) return render(z, page.evidenceWeight && z==='metrics' ? {...box,sharedWidth:true} : box); const ws = await bandWidths(z, box.w), natural = Math.max(...(await inOrder(z, (q, i) => render(q, { ...box, w: ws[i] }))).map((m) => m.height)); let cx = box.x; const parts = await inOrder(z, async (q, i) => { const m = await render(q, { ...box, x: cx, w: ws[i], h: natural }), part = { z: q, m, box: [cx, box.y, ws[i], m.height] }; cx += ws[i] + baseGap; return part; }); return { height: natural, module: 'metricTiles', parts }; };
  // A pair of bands on a text-and-photo page follows the page's column split, so the divider lines up all the way down.
  // The split is final before anything is placed: modules keep their own height beside photos and the photos narrow to
  // the column instead, and that narrowing is applied here once, not later in place(), where bands would miss it.
  const sideRow = measuredRows.findIndex((r) => r.photo && !r.across), split = sideRow >= 0 ? splitFor(Math.max(minPhotoH, avail - sumOthers())) : null;
  if (split && !rows[sideRow].above) {
    const left = rows[sideRow].left, cols = photoColumns(page.photos);
    let natural = baseGap * (left.length - 1); for (const z of left) natural += (await stackItem(z, { x: L, y: pageTop, w: split.leftW })).height;
    // Relax the usual photo minimum only if it would leave the stack floating.
    const floating = page.evidenceWeight && naturalPhotoHeight(cols, W * 0.3) - natural > 120;
    const captionW = floating ? textWidth(page.photos[0].caption || '', theme.roles.caption.fontSize) + 32 : 0;
    const minShare = floating ? Math.min(0.3, Math.max(0.19, captionW / W)) : 0.3;
    const narrowed = Math.round(Math.max(W * minShare, Math.min(W * 0.52, naturalPhotoWidth(cols, natural))));
    if (natural < Math.min(avail - sumOthers(), naturalPhotoHeight(cols, split.rightW)) && narrowed < split.rightW) { split.rightW = narrowed; split.leftW = W - narrowed - 28; }
  }
  if (split) for (const [i, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length !== 2 || !row.every((z) => asList(page.statements).some((st, n) => (st.id || `statement-${n + 1}`) === z))) continue;
    const ws = mirror ? [split.rightW, split.leftW] : [split.leftW, split.rightW], ms = await inOrder(row, (z, n) => render(z, { x: L, y: pageTop, w: ws[n] }));
    measuredRows[i] = { ...measuredRows[i], h: Math.max(...ms.map((m) => m.height)), ws, gap: 28 };
  }
  const others = sumOthers();
  const elements = [], design = {};
  const placeModule = (m, z, box) => { elements.push(...m.elements); design[z] = { m, box }; };
  const basePhotoRowH = avail - others, hasPhoto = measuredRows.some((r) => r.photo);
  // Allow shrinking inter-row gap down to minGap before rejecting vertical fit.
  const maxAvail = BOTTOM - pageTop - minGap * Math.max(0, rows.length - 1);
  if (!hasPhoto && others > maxAvail) throw new PageOverflow(`${page.id} 超出 ${others - maxAvail}px`);
  let initialGap = baseGap;
  let initialPhotoRowH = basePhotoRowH;
  if (hasPhoto && basePhotoRowH < minPhotoH) {
    const gapForPhoto = rows.length > 1 ? Math.floor((BOTTOM - pageTop - others - minPhotoH) / (rows.length - 1)) : -1;
    if (gapForPhoto < minGap) {
      throw new PageOverflow(`${page.id} 图片区只剩 ${BOTTOM - pageTop - minGap * Math.max(0, rows.length - 1) - others}px`);
    }
    initialGap = Math.max(minGap, Math.min(baseGap, gapForPhoto));
    initialPhotoRowH = BOTTOM - pageTop - initialGap * Math.max(0, rows.length - 1) - others;
  }
  let naturalUsed = 0;
  const centred = new Set();
  const isStatementZone = (z) => typeof z === 'string' && asList(page.statements).some((st, n) => (st.id || `statement-${n + 1}`) === z);
  const rowStretchCap = (row, naturalH = 200) => {
    if (!row || row === 'photos' || (typeof row === 'object' && !Array.isArray(row))) return 0;
    if (typeof row === 'string') {
      if (isStatementZone(row)) return 0;
      if (row === 'metrics' && !layout && heroFor(row, W)) return 0;
      if (row === 'metrics' && page.evidenceWeight) return 0;
      if (row === 'metrics') return Math.min(34, Math.round(naturalH * 0.18));
      if (row === 'items' || row === 'specCard' || row === 'quotes') return Math.min(58, Math.round(naturalH * 0.26));
      return Math.min(128, Math.round(naturalH * 0.36));
    }
    if (Array.isArray(row)) {
      if (row.every(isStatementZone)) return 0;
      return Math.min(84, Math.round(naturalH * 0.28));
    }
    return 0;
  };
  const place = async (startY, gap, curPhotoRowH = initialPhotoRowH, rowExtras = null) => {
    elements.length = 0; for (const k of Object.keys(design)) delete design[k];
    let y = startY; naturalUsed = initialGap * Math.max(0, rows.length - 1);
    for (const [ri, row] of rows.entries()) {
      const info = measuredRows[ri];
      const extraH = rowExtras?.[ri] || 0;
      if (row === 'photos') {
        if (curPhotoRowH < minPhotoH) throw new PageOverflow(`${page.id} 图片区只剩 ${curPhotoRowH}px`);
        const H = Math.min(curPhotoRowH, naturalPhotoHeight(singleColumns(page.photos, curPhotoRowH), W)), m = await render(row, { x: L, y, w: W, h: H, across: true });
        placeModule(m, row, [L, y, W, H]); y += H + gap; naturalUsed += H;
      } else if (typeof row === 'string') {
        // Keep an explicitly requested compact tile group centred in its row.
        const big = !layout && heroFor(row, W);
        const targetH = extraH > 0 ? info.h + extraH : undefined;
        const width = row === 'metrics' && page.figureStyle === 'tiles' && !big ? (tightFiguresWidth(W) || W) : W;
        const left = L + Math.round((W - width) / 2);
        const m = await render(row, { x: left, y, w: width, hero: big, ...(targetH ? { h: targetH, stretch: extraH } : {}) });
        placeModule(m, row, [left, y, m.width || width, m.height]); y += m.height + gap; naturalUsed += info.h;
      } else if (Array.isArray(row)) {
        const h = info.h + extraH; let x = L, tallest = h;
        for (const [i, z] of row.entries()) {
          // A module with much less to say than its neighbour (a one-sentence label beside a row of figures) keeps its own
          // height and sits in the middle of the row; one with nearly as much is drawn as tall as the row (user decision 2026-11-10).
          const own = await render(z, { x, y, w: info.ws[i] });
          const canBento = page.figureForm !== 'strip' && z === 'metrics' && asList(page.data).length >= 3 && asList(page.data).length <= 5 && h >= 340 && info.ws[i] <= 1180;
          const short = !(row.includes('metrics') && asList(page.data).length === 1) && !canBento && own.height < h * EQUAL_HEIGHT_SHARE;
          const m = short ? await render(z, { x, y: y + Math.round((h - own.height) / 2), w: info.ws[i] }) : await render(z, { x, y, w: info.ws[i], h, stretch: extraH, rowNatural: info.h, bento: canBento });
          placeModule(m, z, [x, short ? y + Math.round((h - own.height) / 2) : y, info.ws[i], m.height]); x += info.ws[i] + (info.gap || baseGap); tallest = Math.max(tallest, short ? h : m.height);
        }
        y += tallest + gap; naturalUsed += info.h;
      } else {
        if (curPhotoRowH < minPhotoH) throw new PageOverflow(`${page.id} 图文区只剩 ${curPhotoRowH}px`);
        const cols = photoColumns(page.photos), gaps = baseGap * (row.left.length - 1), stack = async (width) => { const out = []; for (const z of row.left) out.push(await stackItem(z, { x: L, y, w: width })); return out; }, heightOf = (ms) => ms.reduce((a, m) => a + m.height, 0) + gaps;
        if (row.above) {
          // Reserve the measured explanation first. Use the photograph's aspect
          // ratio to find the widest column that fits without clipping the caption.
          let rightW = Math.min(split.rightW, Math.max(Math.round(W * 0.30), imageSize(page.photos[0].src).width));
          const room = async w => curPhotoRowH - baseGap - (await render(row.above, {x:L,y,w})).height;
          for (let n = 0; n < 5; n++) {
            const limit = Math.floor(naturalPhotoWidth(cols, await room(rightW)));
            if (limit >= rightW) break;
            rightW = limit;
          }
          if (rightW < W * 0.24) throw new PageOverflow('说明与照片无法同栏');
          const leftW = W - rightW - 28;
          const textX = mirror ? L + rightW + 28 : L, photoX = mirror ? L : L + leftW + 28;
          const note = await render(row.above, {x:photoX,y,w:rightW});
          const photoY = y + note.height + baseGap;
          const photoH = Math.min(naturalPhotoHeight(cols,rightW),curPhotoRowH - (photoY-y));
          const usedH = photoY - y + photoH;
          const probe = await stack(leftW), extra = usedH - heightOf(probe);
          if (photoH < minPhotoH || extra < 0) throw new PageOverflow('双栏内容超出可用高度');
          let top = y;
          for (const [index,z] of row.left.entries()) {
            const h = index === row.left.length-1 ? y + usedH - top
              : probe[index].height + Math.floor(extra * probe[index].height / heightOf(probe));
            const m = await render(z,{x:textX,y:top,w:leftW,h,sharedWidth:true});
            placeModule(m,z,[textX,top,leftW,m.height]);
            top += m.height + baseGap;
          }
          placeModule(note,row.above,[photoX,y,rightW,note.height]);
          const photo = await render(row.right,{x:photoX,y:photoY,w:rightW,h:photoH});
          placeModule(photo,row.right,[photoX,photoY,rightW,photoH]);
          y += usedH + gap;
          naturalUsed += usedH;
          continue;
        }
        // The split was settled before placing (see settleSplit), so bands elsewhere on the page share its divider.
        const { leftW, rightW } = split, probe = await stack(leftW), natural = heightOf(probe);
        if (natural > curPhotoRowH) throw new PageOverflow(`${page.id} 左栏超出 ${natural - curPhotoRowH}px`);
        // A small gap is closed by a last module that can use it; figures in tiles cannot, so the photos stop level with them. A large gap centres the column.
        const photoH = Math.min(curPhotoRowH, Math.max(natural, naturalPhotoHeight(cols, rightW))), slack = photoH - natural, centred = slack > 120, closes = !centred && !['metricTiles', 'comparePair'].includes(probe.at(-1).module), usedH = centred || closes ? photoH : natural;
        // mirror puts the photos on the left and the words on the right; sizes stay the same.
        const textX = mirror ? L + rightW + 28 : L, photoX = mirror ? L : L + leftW + 28;
        let ly = y + (centred ? Math.round(slack / 2) : 0);
        for (const [i, z] of row.left.entries()) { const m = await stackItem(z, { x: textX, y: ly, w: leftW, ...(i === row.left.length - 1 && closes ? { h: y + usedH - ly } : {}) }); if (m.parts) m.parts.forEach((part) => placeModule(part.m, part.z, part.box)); else placeModule(m, z, [textX, ly, m.width || leftW, m.height]); ly += m.height + baseGap; }
        const ph = await render(row.right, { x: photoX, y, w: rightW, h: usedH });
        placeModule(ph, row.right, [photoX, y, rightW, usedH]); y += usedH + gap; naturalUsed += usedH;
      }
    }
    return y - gap;
  };
  let usedGap = initialGap, start = pageTop, end = await place(pageTop, usedGap, initialPhotoRowH);
  // Auto-fit mild vertical overflow by tightening inter-row gap down to minGap before falling back to compact tier.
  if (end > BOTTOM) {
    const neededGap = usedGap - Math.ceil((end - BOTTOM) / Math.max(1, rows.length - 1));
    if (neededGap >= minGap) {
      usedGap = neededGap;
      const tightPhotoH = BOTTOM - pageTop - usedGap * Math.max(0, rows.length - 1) - others;
      initialPhotoRowH = hasPhoto ? Math.max(initialPhotoRowH, tightPhotoH) : initialPhotoRowH;
      end = await place(pageTop, usedGap, initialPhotoRowH);
    }
  }
  if (end > BOTTOM) throw new PageOverflow(`${page.id} 超出 ${end - BOTTOM}px`);
  // Controlled vertical breathing & module stretch so sparse/compact cards do not leave an awkward empty lower half.
  let rowExtras = null;
  const rawLeftover = BOTTOM - end;
  if (rawLeftover >= 48) {
    const gapSlots = Math.max(0, rows.length - 1);
    const gapBoost = gapSlots > 0 ? Math.min(16, Math.floor((rawLeftover * 0.22) / gapSlots)) : 0;
    usedGap += gapBoost;
    const poolAfterGap = Math.max(0, rawLeftover - gapBoost * gapSlots - 36);
    const caps = rows.map((r, ri) => rowStretchCap(r, measuredRows[ri]?.h || 0));
    const capSum = caps.reduce((a, b) => a + b, 0);
    if (capSum > 0 && poolAfterGap >= 20) {
      const distribute = Math.min(capSum, Math.round(poolAfterGap * 0.78));
      rowExtras = caps.map((c) => (c > 0 ? Math.round((distribute * c) / capSum) : 0));
    }
    try {
      const stretchedEnd = await place(pageTop, usedGap, initialPhotoRowH, rowExtras);
      if (stretchedEnd <= BOTTOM) {
        end = stretchedEnd;
      } else {
        rowExtras = null;
        usedGap = initialGap;
        end = await place(pageTop, usedGap, initialPhotoRowH, null);
      }
    } catch (errStretch) {
      if (!cannotFit(errStretch)) throw errStretch;
      rowExtras = null;
      usedGap = initialGap;
      end = await place(pageTop, usedGap, initialPhotoRowH, null);
    }
  }
  const leftover = BOTTOM - end;
  if (leftover >= 16) {
    start = pageTop + Math.round(leftover * 0.42);
    end = await place(start, usedGap, initialPhotoRowH, rowExtras);
  }

  // Whatever the layout, modules stay inside the body and never overlap.
  const placedBoxes = Object.entries(design).map(([z, { box }]) => ({ z, box }));
  for (const [i, a] of placedBoxes.entries()) {
    if (a.box[1] < pageTop - 1 || a.box[1] + a.box[3] > BOTTOM + 1) throw new PageOverflow(`${page.id} 的 ${a.z} 超出正文区`);
    for (const b of placedBoxes.slice(i + 1)) if (a.box[0] < b.box[0] + b.box[2] && b.box[0] < a.box[0] + a.box[2] && a.box[1] < b.box[1] + b.box[3] && b.box[1] < a.box[1] + a.box[3]) throw new PageOverflow(`${page.id} 的 ${a.z} 和 ${b.z} 重叠`);
  }
  const intoFooter = elements.find((e) => Array.isArray(e.bounds) && e.bounds[1] + e.bounds[3] > BOTTOM + 2);
  if (intoFooter) throw new PageOverflow(`${page.id} 的 ${intoFooter.id} 伸进页脚`);

  // Header: compact eyebrow pill stacked neatly above the conclusion headline + optional top-right Segmented Section Tabs (PILL-02) + slim progress rule.
  const tone = p.dark ? p.primary : readableInk(p.accent, p.bg || '#FFFFFF');
  const progW = Math.round(W * pageNo / total), tipW = Math.min(48, Math.max(20, Math.round(progW * 0.12)));
  const navTabEls = [];
  if (page._navTabs && Array.isArray(page._navTabs.sections) && page._navTabs.sections.length >= 2) {
    const secs = page._navTabs.sections.slice(0, 5);
    const activeIdx = Math.max(0, Math.min(secs.length - 1, page._navTabs.activeIndex ?? 0));
    const maxNavW = Math.max(240, W - (tagText ? tagW : 320) - 36);
    const tabPad = 4;
    const rawWs = secs.map((s) => Math.max(76, Math.min(210, Math.ceil(textWidth(s, 13) * 1.15) + 22)));
    const rawSum = rawWs.reduce((a, b) => a + b, 0) + tabPad * 2 + (secs.length - 1) * 4;
    const scaleNav = rawSum > maxNavW ? maxNavW / rawSum : 1;
    const ws = rawWs.map((rw) => Math.floor(rw * scaleNav));
    const navW = ws.reduce((a, b) => a + b, 0) + tabPad * 2 + (secs.length - 1) * 4;
    const navX = L + W - navW;
    navTabEls.push({ id: 'hdr-nav-bg', type: 'shape', bounds: [navX, 24, navW, 30], style: { fill: rHdr.band, stroke: p.line || '#E2E6EE', strokeWidth: 1, radius: 15 } });
    let tx = navX + tabPad;
    secs.forEach((lbl, si) => {
      const tw = ws[si];
      const act = si === activeIdx;
      if (act) {
        navTabEls.push({ id: `hdr-nav-act-${si + 1}`, type: 'shape', bounds: [tx, 27, tw, 24], style: { fill: tone, radius: 12 } });
      }
      navTabEls.push({ id: `hdr-nav-tx-${si + 1}`, type: 'text', text: lbl, bounds: [tx + 4, 30, tw - 8, 18], style: theme.font(13, { fontWeight: act ? 700 : 400, color: act ? (rHdr.onPrimary || p.inverse || '#FFFFFF') : p.muted, textAlign: 'center', lineHeight: 1.2 }) });
      tx += tw + 4;
    });
  }
  const chrome = [
    ...(tagText ? [
      { id: 'hdr-tag', type: 'shape', bounds: [L, 24, tagW, 30], style: { fill: rHdr.band, stroke: p.line || '#E2E6EE', strokeWidth: 1.2, radius: 15 } },
      { id: 'hdr-dot', type: 'shape', bounds: [L + 12, 35, 8, 8], style: { fill: rHdr.pop, radius: 4 }, shape: 'ellipse' },
      { id: 'eyebrow', type: 'text', text: tagText, bounds: [L + 26, 29, tagW - 36, 22], style: tagStyle },
    ] : eyebrow ? [{ id: 'eyebrow', type: 'text', text: eyebrow, bounds: [L, 26, 1200, 24], style: theme.roleStyle('eyebrow', { color: p.muted }) }] : []),
    ...navTabEls,
    { id: 'title', type: 'text', text: title, bounds: [titleX, titleY, titleW, titleBoxH], style: titleStyle, runs },
    { id: 'hdr-rule', type: 'shape', bounds: [L, ruleY + 2, W, 2], style: { fill: p.line } },
    { id: 'hdr-progress', type: 'shape', bounds: [L, ruleY, progW, 5], style: { fill: tone, radius: 3 } },
    { id: 'hdr-progress-tip', type: 'shape', bounds: [L + progW - tipW, ruleY, tipW, 5], style: { fill: p.pop || p.secondary || tone, radius: 3 } },
    { id: 'ftr-rule', type: 'shape', bounds: [L, 1024, W, 1], style: { fill: p.line } },
    ...(footer ? [{ id: 'src', type: 'text', text: `来源：${footer}`, bounds: [L, 1034, 1200, 24], style: theme.roleStyle('caption', { fontSize: 14 }) }] : []),
    { id: 'no', type: 'text', text: `${String(pageNo).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, bounds: [W + L - 200, 1034, 200, 24], style: theme.roleStyle('caption', { fontSize: 14, textAlign: 'right', fontWeight: 700 }) }
  ];

  // Region contracts follow from what was placed.
  for (const [z, { m, box }] of Object.entries(design)) {
    plan.visualDecision.zones.find((v) => v.id === z).bounds = box;
    Object.assign(plan.regions.find((r) => r.zoneId === z), { ...(m.frame ? { frameElementId: m.frame } : { frameElementId: undefined, openGroup: true, padding: 0 }), typography: { title: Math.max(m.title || theme.roles.stepTitle.fontSize, theme.roles.body.fontSize), body: theme.roles.body.fontSize, ...(m.sizes ? { allowedSizes: m.sizes } : {}) }, module: { name: m.module, variant: m.variant }, designReference: { source: '原创', principle: m.reason }, representation: m.variant, reason: m.reason, bindings: m.bindings });
  }
  plan.typographyRoles = theme.roles;
  const basis = page.keyLine.from || `第 ${pageNo} 页标题`;
  if (page.keyLine.source === 'quoted') plan.keyLine.from = basis; else plan.keyLine.support = [basis];
  const firstStack = (rows.find((r) => r.left)?.left || rows.filter((r) => typeof r === 'string' && r !== 'photos' && !centred.has(r))).map((z) => (Array.isArray(z) ? z[0] : z));
  Object.assign(plan.visualDecision, { pattern: `free：${rows.map((r) => (typeof r === 'string' ? r : Array.isArray(r) ? r.join('+') : `[${r.left.join('>')}|${[r.above,r.right].filter(Boolean).join('>')}]`)).join(' / ')}`, focus: { elementId: 'title', text: focus }, layout: '模块按阅读顺序排列，同行等高，整体对齐页边' });
  plan.composition = firstStack.length > 1 ? { alignments: [{ edge: 'left', zones: firstStack }], gaps: firstStack.slice(1).map((to, i) => ({ axis: 'vertical', from: firstStack[i], to, min: 12 })) } : { alignments: [], gaps: [] };
  const images = elements.filter((e) => e.type === 'image'), photoArea = images.reduce((a, e) => a + e.bounds[2] * e.bounds[3], 0);
  // How far the most enlarged photo is blown up past its own pixels (1 = shown at its size or smaller).
  const maxUpscale = images.reduce((most, e) => { try { const s = imageSize(e.src), nw = (s.width ?? s.w ?? s[0]) * (Array.isArray(e.crop) ? e.crop[2] : 1); return nw > 0 ? Math.max(most, e.bounds[2] / nw) : most; } catch { return most; } }, 1);
  return { boxes: Object.fromEntries(placedBoxes.map(({z,box})=>[z,box])), rows: mirror ? rows.map((r) => (r && r.left ? { ...r, photosLeft: true } : r)) : rows, photoArea, maxUpscale, centred: centred.size, focusGuessed: !(page.focus && title.includes(page.focus)) && firstClause === title, fill: naturalUsed / (BOTTOM - pageTop), blank: 1 - (end - start) / (BOTTOM - pageTop), slide: { slideId: page.id, mode: 'composition', elements: [...chrome, ...elements] }, modules: Object.fromEntries(Object.entries(design).map(([z, { m }]) => [z, m.frame || m.bindings[0]?.elementIds[0]])) };
}

// The cover: the deck name, the one sentence that says how the period went and up to three figures, with an optional
// subtitle, a small note line and one photo. It carries no page number and it is only made when the outline has a page
// with role 'cover': a deck can open straight on a content page.
//
// The photo decides the composition, not a fixed skeleton (the earlier hand-made covers did the same: a wide timeline ran
// as a band across the foot of the page, an app screenshot sat large beside the words):
//   band    – a wide photo (2:1 or wider) runs across the page under the words, shown whole;
//   window  – a landscape photo or screenshot sits beside the words at its own shape, running off the right edge, shown whole;
//   column  – an upright or square photo fills a full-height column on the right, framed close to its own shape.
// photo.crop ([x, y, w, h] as shares of the image, the region worth showing) is applied first, so a screenshot can be
// trimmed to the part that matters instead of being cut wherever a fixed frame happens to fall; photo.focal places a
// column crop. page.coverLayout fixes the composition. The photo's caption is shown under it.
const COVER_BAND = 2, COVER_COLUMN = 1.15;
// Where the caption strip ends over a full-height column photo.
const COLUMN_ZONE = 940;
export function coverComposition(photo, override) {
  if (!photo) return 'plain';
  if (['band', 'window', 'column'].includes(override)) return override;
  const s = imageSize(photo.src), [, , cw, ch] = validImageCrop(photo.crop) ? photo.crop : [0, 0, 1, 1], r = (s.width * cw) / (s.height * ch);
  return r >= COVER_BAND ? 'band' : r >= COVER_COLUMN ? 'window' : 'column';
}

// High-craft dark-stage executive stat pods for Cover / Section / Closing (replaces jarring white sticky-note cards on deep hero canvases).
function renderExecutiveDarkPods({ id = 'm', x, y, width, columns, gap = 16, figureSize = 40, heroBg, theme, items, highlightIndex = 0 }) {
  const p = theme.palette, roles = colorRoles(p);
  const isLight = Boolean(p.lightHero);
  const n = items.length;
  const cols = Math.max(1, columns || n);
  const rowsCount = Math.ceil(n / cols);
  const cardW = Math.floor((width - gap * (cols - 1)) / cols);
  const padX = 24, padTop = 18, padBot = 18;
  const labelSz = 16, noteSz = 15;
  const unitSz = Math.max(16, Math.round(figureSize * 0.42));
  const valLineH = Math.ceil(figureSize * 1.18);
  const hasAnyNote = items.some((it) => Boolean(it.note));
  const cardH = padTop + 22 + 8 + valLineH + (hasAnyNote ? 8 + 22 : 0) + padBot;
  const totalH = rowsCount * cardH + (rowsCount - 1) * gap;
  const podFill = isLight ? '#FFFFFF' : (p.dark ? '#15233D' : lighten(heroBg, 0.11));
  const podHiFill = isLight ? (p.highlightBg || '#EFF6FF') : (p.dark ? '#1B2E4F' : lighten(heroBg, 0.16));
  const podStroke = isLight ? (p.line || '#E2E8F0') : (p.dark ? '#2B426B' : lighten(heroBg, 0.27));
  const pop = roles.pop || p.pop || '#FA6500';
  const secTone = isLight
    ? readableInk(roles.secondaryInk || roles.secondary, podFill, 3.8)
    : (readableInk(lighten(roles.secondary, 0.28), podFill) === podFill ? '#FDE68A' : lighten(roles.secondary, 0.28));
  const labelColor = isLight ? (p.body || '#334155') : (p.dark ? '#CBD5E1' : lighten(heroBg, 0.78));
  const noteColor = isLight ? (p.muted || '#64748B') : (p.dark ? '#94A3B8' : lighten(heroBg, 0.66));

  const elements = [];
  items.forEach((it, idx) => {
    const c = idx % cols, r = Math.floor(idx / cols);
    const cx = x + c * (cardW + gap), cy = y + r * (cardH + gap);
    const isHi = idx === highlightIndex;
    const capColor = isHi ? pop : secTone;
    const innerW = Math.max(48, cardW - padX * 2);
    elements.push(
      { id: `${id}-tile-${idx + 1}`, component: idx === 0 ? 'metricTiles' : undefined, type: 'shape', bounds: [cx, cy, cardW, cardH], style: { fill: isHi ? podHiFill : podFill, stroke: isHi ? capColor : podStroke, strokeWidth: isHi ? 1.8 : 1.4, radius: 16 } },
      { id: `${id}-cap-${idx + 1}`, type: 'shape', bounds: [cx + 20, cy, Math.max(24, cardW - 40), 4], style: { fill: capColor, radius: 2 } },
      { id: `${id}-label-${idx + 1}`, type: 'text', text: String(it.label || ''), bounds: [cx + padX, cy + padTop, innerW, 22], style: theme.font(labelSz, { fontWeight: 700, color: labelColor, lineHeight: 1.25 }) },
    );
    const valStr = String(it.value ?? '');
    const unitStr = it.unit ? ` ${it.unit}` : '';
    const valColor = isLight ? (isHi ? pop : (p.ink || '#0F172A')) : (isHi ? '#FFFFFF' : '#F8FAFC');
    const hiSubColor = isLight ? (p.body || '#334155') : readableInk(secTone, podHiFill, 3.8);
    const unitColor = isLight ? (isHi ? readableInk(pop, podHiFill, 3.8) : labelColor) : (isHi ? hiSubColor : labelColor);
    const runs = unitStr
      ? [
          { text: valStr, style: { fontSize: figureSize, fontWeight: 900, color: valColor } },
          { text: unitStr, style: { fontSize: unitSz, fontWeight: 700, color: unitColor } },
        ]
      : undefined;
    elements.push({
      id: `${id}-value-${idx + 1}`,
      type: 'text',
      text: valStr + unitStr,
      ...(runs ? { runs } : {}),
      bounds: [cx + padX, cy + padTop + 30, innerW, valLineH],
      style: theme.font(figureSize, { fontWeight: 900, color: valColor, lineHeight: 1.12 }),
    });
    if (it.note) {
      elements.push({
        id: `${id}-note-${idx + 1}`,
        type: 'text',
        text: String(it.note),
        bounds: [cx + padX, cy + padTop + 30 + valLineH + 6, innerW, 22],
        style: theme.font(noteSz, { fontWeight: 500, color: isHi ? hiSubColor : noteColor, lineHeight: 1.25 }),
      });
    }
  });
  return { elements, height: totalH, valueSize: figureSize };
}

async function layoutCover({ page, plan, theme, measurer, deckTitle }) {
  const p = theme.palette, roles = colorRoles(p), isLightHero = Boolean(p.lightHero);
  const fill = p.dark ? p.bg : isLightHero ? '#F8FAFC' : readableInk(roles.primary, '#FFFFFF');
  const coverInk = (p.dark || isLightHero) ? (p.ink || '#0F172A') : p.inverse;
  const photo = asList(page.photos)[0], status = page.keyLine.text, data = asList(page.data);
  if (data.length > 4) throw new Error(`report-deck: ${page.id} 封面最多放 4 个数字`);
  const mode = coverComposition(photo, page.coverLayout), crop = photo && validImageCrop(photo.crop) ? photo.crop : null;
  const size = photo ? imageSize(photo.src) : null, ratio = photo ? (size.width * (crop ? crop[2] : 1)) / (size.height * (crop ? crop[3] : 1)) : 1;
  const soft = (k) => (isLightHero ? (p.muted || '#64748B') : p.dark ? roles.primary : (readableInk(lighten(roles.secondary, k), fill) === fill ? '#FFFFFF' : lighten(roles.secondary, k)));
  const capStyle = theme.font(16, { fontWeight: 400, color: (p.dark || isLightHero) ? (p.muted || '#64748B') : soft(0.45), lineHeight: 1.4 }), capH = 26;
  const containCoverPhoto = Boolean(photo && isContainPhoto(photo));
  const columnW = mode === 'column' ? Math.max(560, Math.min(900, Math.round(1080 * ratio))) : 0;
  const x = 96, w = mode === 'window' ? 760 : mode === 'column' ? 1920 - columnW - 192 : 1728;
  const name = page.name || deckTitle || '', cap = mode === 'plain' ? 98 : 80;
  const coverNameStyle = (sz, extra = {}) => theme.roleStyle('coverTitle', { fontSize: sz, color: coverInk, ...extra });
  const [nameSize] = await measurer.texts([{ id: 'n', type: 'text', text: name, bounds: [0, 0, 3000, 110], style: coverNameStyle(78) }]);
  let nameFont = Math.min(cap, Math.floor(78 * w / Math.max(1, nameSize.naturalWidth))), nameLines = 1;
  if (nameFont < 62) { nameFont = 66; const [m] = await measurer.texts([{ id: 'n2', type: 'text', text: name, bounds: [0, 0, w, 200], style: coverNameStyle(66, { lineHeight: 1.2 }), lastLine: true }]); nameLines = Math.min(2, m.lines || 2); if ((m.lines || 1) > 2) nameFont = 52; }
  const statusStyle = theme.font(mode === 'plain' ? 40 : 34, { fontWeight: 700, color: coverInk, lineHeight: 1.42 }), [statusSize] = await measurer.texts([{ id: 's', type: 'text', text: status, bounds: [0, 0, w, 60], style: statusStyle }]);
  const subStyle = theme.font(mode === 'plain' ? 25 : 22, { fontWeight: 400, color: isLightHero ? (p.body || '#334155') : (p.dark ? p.body : soft(0.55)), lineHeight: 1.42 }), [subSize] = page.subtitle ? await measurer.texts([{ id: 'u', type: 'text', text: page.subtitle, bounds: [0, 0, w, 60], style: subStyle }]) : [null];
  const focus = page.focus && status.includes(page.focus) ? page.focus : null, at = focus ? status.indexOf(focus) : -1, pop = isLightHero ? (roles.pop || p.pop) : (p.dark ? roles.primary : soft(0.2));
  const runs = focus ? [status.slice(0, at) && { text: status.slice(0, at) }, { text: focus, style: { color: pop } }, status.slice(at + focus.length) && { text: status.slice(at + focus.length) }].filter(Boolean) : undefined;
  const hiIdx = Math.max(0, data.findIndex((d) => d.highlight));
  // Executive dark-stage stat pods keep status sentence among top two font sizes while looking sleek and integrated.
  const coverTiles = async (y, tight = false) => {
    const items = data.map(coverItem), n = items.length, use2x2 = n === 4 && w < 980, cols = use2x2 ? 2 : n;
    const gap = tight || use2x2 ? 14 : 18, ls = 16, unitOf = (s) => Math.max(16, Math.round(s * 0.42));
    const content = (s) => Math.max(...items.map((it) => Math.max(textWidth(it.label || '', ls), textWidth(it.note || '', 15), textWidth(String(it.value), s) + (it.unit ? textWidth(' ' + it.unit, unitOf(s)) : 0))));
    const widthAt = (s) => Math.min(w, Math.max(Math.min(w, cols * 250 + gap * (cols - 1)), cols * (Math.ceil(content(s)) + 56) + gap * (cols - 1)));
    const minFs = use2x2 ? 30 : 34;
    let fs = use2x2 ? Math.min(statusStyle.fontSize, 36) : statusStyle.fontSize;
    while (fs > minFs && cols * (Math.ceil(content(fs)) + 56) + gap * (cols - 1) > w) fs -= 2;
    for (; fs > minFs; fs -= 2) {
      const pod = renderExecutiveDarkPods({ id: 'm', x, y: 0, width: widthAt(fs), columns: cols, gap, figureSize: fs, heroBg: fill, theme, items, highlightIndex: hiIdx });
      const texts = pod.elements.filter((e) => e.type === 'text' && e.text);
      const real = await measurer.texts(texts.map((e) => ({ ...e, bounds: [0, 0, 3000, e.bounds[3]] })));
      if (texts.every((e, i) => real[i].naturalWidth <= e.bounds[2] + 2)) break;
    }
    return renderExecutiveDarkPods({ id: 'm', x, y, width: widthAt(fs), columns: cols, gap, figureSize: fs, heroBg: fill, theme, items, highlightIndex: hiIdx });
  };
  let eyebrowH = page.eyebrow ? 62 : 0, ruleBlockH = 26, subTopGap = 18, statusTopGap = 28, tilesTopGap = 44, tightCover = false;
  let tileH = data.length ? (await coverTiles(0, false)).height : 0;
  const nameH = Math.ceil(nameFont * (nameLines > 1 ? 1.2 : 1.28) * nameLines), statusH = Math.ceil(statusSize.height), noteH = page.note ? 48 : 0;
  let subH = subSize ? Math.ceil(subSize.height) + subTopGap : 0;
  let groupH = eyebrowH + nameH + ruleBlockH + subH + statusTopGap + statusH + (tileH ? tilesTopGap + tileH : 0);
  if ((mode === 'plain' ? Math.round((1080 - groupH - noteH) / 2) : Math.round((1080 - groupH) / 2)) < 72) {
    tightCover = true;
    eyebrowH = page.eyebrow ? 46 : 0; ruleBlockH = 18; subTopGap = 10; statusTopGap = 18; tilesTopGap = 24;
    tileH = data.length ? (await coverTiles(0, true)).height : 0;
    subH = subSize ? Math.ceil(subSize.height) + subTopGap : 0;
    groupH = eyebrowH + nameH + ruleBlockH + subH + statusTopGap + statusH + (tileH ? tilesTopGap + tileH : 0);
  }
  let frame = null, top;
  if (mode === 'band') {
    let bw = 1728, bh = Math.round(bw / ratio); const room = 1080 - 192 - groupH - 64 - capH - 8;
    if (bh > room) { bh = Math.max(0, room); bw = Math.round(bh * ratio); }
    // If vertical room squeezes a non-panoramic cover photo (< 3:1) narrower than 1180px, switch to bold side-window hero!
    if (bh < 220 || (bw < 1180 && ratio < 3.0)) return layoutCover({ page: { ...page, coverLayout: 'window' }, plan, theme, measurer, deckTitle });
    const together = groupH + 64 + bh + capH + 8; top = Math.max(88, Math.round((1080 - together) / 2));
    frame = [x + Math.round((1728 - bw) / 2), top + groupH + 64, bw, bh];
  } else if (mode === 'window') {
    const fx = x + w + 72, fw = 1920 - fx; let fh = Math.round(fw / ratio);
    const tallest = page.note ? 1880 - 1080 - capH : 1080 - 192 - capH; if (fh > tallest) fh = tallest;
    frame = [fx, Math.round((1080 - fh - capH) / 2), fw, fh];
    top = Math.round((1080 - groupH) / 2);
  } else if (mode === 'column') {
    frame = [1920 - columnW, 0, columnW, 1080];
    top = Math.round((1080 - groupH) / 2);
  } else top = Math.round((1080 - groupH - noteH) / 2);
  if (top < 64) throw new PageOverflow(`${page.id} 封面文字太多`);
  const panelW = mode === 'column' && !containCoverPhoto ? 1920 - columnW : 1920;
  // Keep cover decoration inside the panel and out of the photo column.
  const orbOuter = isLightHero ? '#EEF2F7' : (p.dark ? '#122038' : lighten(fill, 0.055));
  const orbInner = isLightHero ? '#E2E8F0' : (p.dark ? '#192B4B' : lighten(fill, 0.105));
  const elements = [
    { id: 'cover-panel', type: 'shape', bounds: [0, 0, panelW, 1080], style: { fill } },
    { id: 'cover-edge-bar', type: 'shape', bounds: [0, 0, 12, 1080], style: { fill: roles.pop || pop } },
    ...(!frame ? [
      { id: 'cover-orb-outer', type: 'shape', shape: 'ellipse', bounds: [panelW-540, 28, 500, 500], style: { fill: orbOuter, radius: 250 } },
      { id: 'cover-orb-inner', type: 'shape', shape: 'ellipse', bounds: [panelW-430, 118, 300, 300], style: { fill: orbInner, radius: 150 } },
      { id: 'cover-orb-foot', type: 'shape', shape: 'ellipse', bounds: [36, 750, 290, 290], style: { fill: orbOuter, radius: 145 } },
    ] : []),
  ];
  let y = top;
  if (page.eyebrow) {
    const eyW = Math.min(w, Math.ceil(textWidth(page.eyebrow, 16) * 1.18) + 56);
    elements.push(
      { id: 'cover-eyebrow-bg', type: 'shape', bounds: [x, y, eyW, 36], style: { fill: isLightHero ? '#FFFFFF' : (p.dark ? '#1B2A44' : lighten(fill, 0.12)), stroke: isLightHero ? (p.line || '#E2E8F0') : (p.dark ? p.line : lighten(fill, 0.28)), strokeWidth: 1.5, radius: 18 } },
      { id: 'cover-eyebrow-dot', type: 'shape', bounds: [x + 15, y + 13, 10, 10], style: { fill: roles.pop, radius: 5 }, shape: 'ellipse' },
      { id: 'cover-eyebrow', type: 'text', text: page.eyebrow, bounds: [x + 34, y + 7, eyW - 44, 24], style: theme.font(16, { fontWeight: 700, color: (p.dark || isLightHero) ? roles.primary : '#FFFFFF', lineHeight: 1.25 }) }
    );
  }
  y += eyebrowH;
  elements.push({ id: 'cover-name', type: 'text', text: name, bounds: [x, y, w, nameH], style: coverNameStyle(nameFont, { lineHeight: nameLines > 1 ? 1.2 : 1.25 }) });
  y += nameH;
  // Architectural dual-tone signature rule under the cover display title
  const ruleY = y + Math.round(ruleBlockH * 0.55);
  elements.push(
    { id: 'cover-title-bar', type: 'shape', bounds: [x, ruleY, 96, 6], style: { fill: roles.pop, radius: 3 } },
    { id: 'cover-title-rule', type: 'shape', bounds: [x + 110, ruleY + 2, Math.min(320, Math.max(120, w - 140)), 2], style: { fill: isLightHero ? (p.line || '#CBD5E1') : (p.dark ? '#2B426B' : lighten(fill, 0.28)) } },
  );
  y += ruleBlockH;
  if (subSize) { elements.push({ id: 'cover-subtitle', type: 'text', text: page.subtitle, bounds: [x, y + subTopGap, w, Math.ceil(subSize.height)], style: subStyle }); y += subH; }
  y += statusTopGap;
  elements.push({ id: 'title', type: 'text', text: status, ...(runs ? { runs } : {}), bounds: [x, y, w, statusH], style: statusStyle });
  y += statusH;
  const design = { cover: { m: { frame: null, module: 'coverPanel', variant: 'status', title: statusStyle.fontSize, reason: '封面先说清这一期的整体状态', bindings: [{ ref: `${page.id}:status`, elementIds: ['title'] }] }, box: [x, top, w, y - top] } };
  if (data.length) {
    const placed = await coverTiles(y + tilesTopGap, tightCover), tilesW = Math.max(...placed.elements.filter((e) => e.type === 'shape').map((e) => e.bounds[0] + e.bounds[2])) - x;
    elements.push(...placed.elements);
    design.metrics = { m: { frame: null, module: 'metricTiles', variant: `${data.length}-results`, title: placed.valueSize, sizes: [...new Set(placed.elements.filter((e) => /^m-value-\d+$/.test(e.id)).flatMap((e) => [e.style?.fontSize, ...(e.runs || []).map((r) => r.style?.fontSize)]).filter(Number.isFinite))], reason: '封面只放最关键的数字', bindings: data.map((d, i) => ({ ref: `${page.id}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`, ...(d.target != null ? [`m-note-${i + 1}`] : [])] })) }, box: [x, y + tilesTopGap, tilesW, placed.height] };
  }
  if (page.note) {
    if (mode !== 'band') {
      elements.push({ id: 'cover-note-rule', type: 'shape', bounds: [x, 1080 - 96 - 42, Math.min(w, 420), 1], style: { fill: isLightHero ? (p.line || '#CBD5E1') : (p.dark ? '#283C5C' : lighten(fill, 0.24)) } });
    }
    elements.push({ id: 'cover-note', type: 'text', text: page.note, bounds: mode === 'band' ? [x + 868, frame[1] + frame[3] + 8, 860, capH] : [x, 1080 - 96 - 28, w, 32], style: mode === 'band' ? { ...capStyle, textAlign: 'right' } : capStyle });
  }
  if (photo) {
    const [fx, fy, fw, fh] = frame, radius = theme.radius ?? 0;
    if (containCoverPhoto) {
      const box = mode === 'column'
        ? [fx + 32, 72, fw - 96, 1080 - 144 - (photo.caption ? capH + 14 : 0)]
        : mode === 'window'
          ? [fx, fy, Math.max(300, fw - 64), fh]
          : [fx, fy, fw, fh];
      const darkMatFill = isLightHero ? '#FFFFFF' : (p.dark ? '#15233D' : lighten(fill, 0.10));
      const framed = framedContainPhoto({ id: 'ph1', ph: photo, bounds: box, theme: { ...theme, palette: { ...p, line: isLightHero ? (p.line || '#E2E8F0') : (p.dark ? '#2B426B' : lighten(fill, 0.26)) } }, surfaceFill: darkMatFill });
      elements.push(...framed.elements);
      if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [framed.cardBounds[0], framed.cardBounds[1] + framed.cardBounds[3] + 8, Math.min(framed.cardBounds[2], 860), capH], style: capStyle });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: `cover-${mode}-contain`, title: theme.roles.caption.fontSize, reason: '封面截图或海报在精致深色画框内按原比例完整展示', bindings: [{ ref: `${page.id}:photo-1`, elementIds: [framed.imageId] }] }, box: [framed.cardBounds[0], framed.cardBounds[1], framed.cardBounds[2], Math.min(1080 - framed.cardBounds[1], framed.cardBounds[3] + (photo.caption ? capH + 8 : 0))] };
    } else {
      elements.push(imageElement({ id: 'ph1-img-1', src: photo.src, bounds: frame, fit: 'cover', ...(crop || mode !== 'column' ? { crop: fitCrop(crop, size, fw / fh, photo.focal) } : { focal: photo.focal || '50% 40%' }), naturalSize: [size.width, size.height], alt: photo.caption || '', ...(mode !== 'column' ? { style: { radius: Math.max(18, radius) } } : {}) }));
      if (photo.caption && mode === 'column') { const cw = Math.min(fw - 64, Math.ceil(textWidth(photo.caption, 20)) + 32); elements.push({ id: 'ph1-caption-bg', type: 'shape', bounds: [fx + 32, COLUMN_ZONE - 24 - capH - 8, cw, capH + 8], style: { fill: 'rgba(0, 0, 0, 0.5)', radius: 4 } }, { id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [fx + 48, COLUMN_ZONE - 24 - capH - 4, cw - 32, capH], style: { ...capStyle, color: '#FFFFFF' } }); }
      else if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [fx, fy + fh + 8, Math.min(fw, 860), capH], style: capStyle });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: `cover-${mode}`, title: theme.roles.caption.fontSize, reason: { band: '宽图横跨页面下部，完整展示', window: '横图按原比例放在文字旁，出血到右边', column: '竖图占满右侧整列' }[mode], bindings: [{ ref: `${page.id}:photo-1`, elementIds: ['ph1-img-1'] }] }, box: [fx, fy, fw, Math.min(1080 - fy, mode === 'column' ? fh : fh + (photo.caption ? capH + 8 : 0))] };
    }
  }
  if (mode === 'column' && page.note) { const last = design.metrics || design.cover, bottom = 1080 - 96 - 28 + 32; last.box = [x, last.box[1], w, bottom - last.box[1]]; }
  for (const [z, { m, box }] of Object.entries(design)) { plan.visualDecision.zones.find((v) => v.id === z).bounds = box; Object.assign(plan.regions.find((r) => r.zoneId === z), { ...(m.frame ? { frameElementId: m.frame } : { frameElementId: undefined, openGroup: true, padding: 0 }), typography: { title: Math.max(m.title, theme.roles.body.fontSize), body: theme.roles.body.fontSize, ...(m.sizes ? { allowedSizes: m.sizes } : {}) }, module: { name: m.module, variant: m.variant }, designReference: { source: '原创', principle: m.reason }, representation: m.variant, reason: m.reason, bindings: m.bindings }); }
  plan.typographyRoles = theme.roles;
  const basis = page.keyLine.from || '封面状态句'; if (page.keyLine.source === 'quoted') plan.keyLine.from = basis; else plan.keyLine.support = [basis];
  Object.assign(plan.visualDecision, { pattern: '封面', focus: { elementId: 'title', ...(focus ? { text: focus } : {}) }, layout: [{ plain: '整页高定主色，名称、状态句和暗色流光指标舱上下居中', band: '名称和状态句在上，宽图横跨页面下部', window: '文字一组在左上下居中，横图按原比例出血到右边', column: '主色块放文字，竖图占满右侧整列' }[mode], data.length && '数字紧跟状态句'].filter(Boolean).join('，') });
  plan.composition = { alignments: [], gaps: [] };
  return { slide: { slideId: page.id, mode: 'composition', elements }, modules: Object.fromEntries(Object.entries(design).map(([z, { m }]) => [z, m.frame || m.bindings[0]?.elementIds[0]])) };
}

async function layoutSection({ page, plan, theme, measurer, sectionNo, pageNo, total, footer }) {
  const p = theme.palette, roles = colorRoles(p), isLightHero = Boolean(p.lightHero);
  const heroFill = p.dark ? (p.surface || '#131D31') : isLightHero ? '#F1F5F9' : readableInk(roles.primary, '#FFFFFF');
  const canvasBg = p.bg || (p.dark ? '#0B1324' : isLightHero ? '#FFFFFF' : '#F4F7FB');
  const surf = p.surface || (p.dark ? '#16243D' : '#FFFFFF');
  const mainInk = isLightHero ? (p.ink || '#0F172A') : '#FFFFFF';
  const pop = roles.pop || p.pop || '#FA6500';
  const softOnHero = (k) => (isLightHero
    ? (k <= 0.3 ? pop : k <= 0.5 ? (p.body || '#334155') : (p.muted || '#64748B'))
    : (readableInk(lighten(roles.secondary, k), heroFill) === heroFill ? '#E2E8F0' : lighten(roles.secondary, k)));
  const secNum = String(sectionNo).padStart(2, '0');
  const eyebrow = page.part || page.eyebrow || `PART ${secNum}`;
  const data = asList(page.data).slice(0, 4);
  const items = asList(page.items).slice(0, 5);
  const photo = asList(page.photos)[0];
  const keyText = page.keyLine.text;
  const rawName = page.name || page.title || '';
  const secTitle = rawName || keyText;
  const titleIsMain = secTitle === keyText;
  const secLead = !titleIsMain ? keyText : (page.subtitle || '');
  const subExtra = !titleIsMain && page.subtitle && page.subtitle !== keyText ? page.subtitle : '';

  const stageTop = 82;
  const stageH = 896;
  const hasRight = items.length > 0 || Boolean(photo);
  const gapCol = hasRight ? 32 : 0;
  const heroW = hasRight ? 852 : W;
  const rx = L + heroW + gapCol;
  const rightW = hasRight ? W - heroW - gapCol : 0;
  const padX = hasRight ? 58 : 88;
  const innerHeroW = heroW - padX * 2;

  const isShortDisplay = secTitle.replace(/[\s，。：；、,.!?！？·\-—]/g, '').length <= 14 && theme.displayFamily;
  const titleFontStyle = (sz, extra = {}) => theme.roleStyle('coverTitle', {
    ...(isShortDisplay ? { fontFamily: theme.displayFamily, fontWeight: 400 } : { fontWeight: 900 }),
    fontSize: sz,
    color: mainInk,
    lineHeight: 1.2,
    ...extra,
  });
  let titleFont = hasRight ? 64 : 76;
  let titleWrapW = innerHeroW;
  let [m1] = await measurer.texts([{ id: 'st1', type: 'text', text: secTitle, bounds: [0, 0, titleWrapW, 240], style: titleFontStyle(titleFont), lastLine: true }]);
  let titleLines = m1.lines || 1;
  if (titleLines > 2) {
    titleFont = hasRight ? 50 : 60;
    [m1] = await measurer.texts([{ id: 'st2', type: 'text', text: secTitle, bounds: [0, 0, titleWrapW, 240], style: titleFontStyle(titleFont), lastLine: true }]);
    titleLines = Math.min(3, m1.lines || 2);
  }
  if (titleLines === 2 && (m1.lastLineChars || 99) <= 3) {
    let fitOne = false;
    for (let f = titleFont - 2; f >= (hasRight ? 46 : 54); f -= 2) {
      const [mp] = await measurer.texts([{ id: 'st1p', type: 'text', text: secTitle, bounds: [0, 0, innerHeroW, 240], style: titleFontStyle(f), lastLine: true }]);
      if ((mp.lines || 1) === 1) {
        titleFont = f;
        titleLines = 1;
        fitOne = true;
        break;
      }
    }
    if (!fitOne) {
      for (let wTry = innerHeroW - 36; wTry >= Math.round(innerHeroW * 0.68); wTry -= 28) {
        const [mp] = await measurer.texts([{ id: 'st2p', type: 'text', text: secTitle, bounds: [0, 0, wTry, 240], style: titleFontStyle(titleFont), lastLine: true }]);
        if ((mp.lines || 1) === 2 && (mp.lastLineChars || 0) >= 4) {
          titleWrapW = wTry;
          break;
        }
      }
    }
  }
  const titleH = Math.ceil(titleFont * 1.2 * titleLines) + 6;
  const focusWord = page.focus && secTitle.includes(page.focus) ? page.focus : null;
  const fAt = focusWord ? secTitle.indexOf(focusWord) : -1;
  const titleRuns = focusWord ? [
    secTitle.slice(0, fAt) && { text: secTitle.slice(0, fAt), style: { color: mainInk } },
    { text: focusWord, style: { color: p.dark ? roles.primary : softOnHero(0.25) } },
    secTitle.slice(fAt + focusWord.length) && { text: secTitle.slice(fAt + focusWord.length), style: { color: mainInk } },
  ].filter(Boolean) : undefined;

  const leadStyle = theme.font(hasRight ? 24 : 28, { fontWeight: 500, color: softOnHero(0.45), lineHeight: 1.48 });
  const subStyle = theme.font(20, { fontWeight: 400, color: softOnHero(0.6), lineHeight: 1.42 });
  const leadMeasure = secLead ? (await measurer.texts([{ id: 'sl', type: 'text', text: secLead, bounds: [0, 0, innerHeroW, 180], style: leadStyle }]))[0] : null;
  const subMeasure = subExtra ? (await measurer.texts([{ id: 'sx', type: 'text', text: subExtra, bounds: [0, 0, innerHeroW, 120], style: subStyle }]))[0] : null;
  const leadH = leadMeasure ? Math.ceil(leadMeasure.height) : 0;
  const subH = subMeasure ? Math.ceil(subMeasure.height) : 0;

  const secTiles = async (ty) => {
    const tItems = data.map(coverItem);
    const cols = tItems.length === 4 && innerHeroW < 980 ? 2 : tItems.length;
    const g = 14;
    let fs = innerHeroW < 980 ? 34 : 40;
    for (; fs > 24; fs -= 2) {
      const pod = renderExecutiveDarkPods({ id: 'm', x: L + padX, y: 0, width: innerHeroW, columns: cols, gap: g, figureSize: fs, heroBg: heroFill, theme, items: tItems, highlightIndex: 0 });
      const txts = pod.elements.filter((e) => e.type === 'text' && e.text);
      const real = await measurer.texts(txts.map((e) => ({ ...e, bounds: [0, 0, 3000, e.bounds[3]] })));
      if (txts.every((e, k) => real[k].naturalWidth <= e.bounds[2] + 2)) break;
    }
    return renderExecutiveDarkPods({ id: 'm', x: L + padX, y: ty, width: innerHeroW, columns: cols, gap: g, figureSize: fs, heroBg: heroFill, theme, items: tItems, highlightIndex: 0 });
  };
  const tileProbeH = data.length ? (await secTiles(0)).height : 0;
  const blockH = 40 + 26 + titleH + 22 + 6 + (leadH ? 24 + leadH : 0) + (subH ? 14 + subH : 0) + (tileProbeH ? 28 + tileProbeH : 0);
  const contentStart = Math.max(stageTop + 68, stageTop + Math.round((stageH - 80 - blockH) / 2));

  const wmColor = isLightHero ? '#DDE4EE' : lighten(heroFill, 0.14);
  const elements = [
    { id: 'sec-bg', type: 'shape', bounds: [0, 0, 1920, 1080], style: { fill: canvasBg } },
    { id: 'sec-panel', type: 'shape', bounds: [L, stageTop, heroW, stageH], style: { fill: heroFill, ...(isLightHero ? { stroke: p.line || '#E2E8F0', strokeWidth: 1.5 } : {}), radius: 28 } },
    { id: 'sec-pillar', type: 'shape', bounds: [L, stageTop + 56, 8, stageH - 112], style: { fill: pop, radius: 4 } },
    { id: 'sec-orb-outer', type: 'shape', shape: 'ellipse', bounds: [L + heroW - 340, stageTop + 16, 310, 310], style: { fill: isLightHero ? '#E7EDF5' : lighten(heroFill, 0.055), radius: 155 } },
    { id: 'sec-orb', type: 'shape', shape: 'ellipse', bounds: [L + heroW - 260, stageTop + 46, 210, 210], style: { fill: isLightHero ? '#DDE5F0' : lighten(heroFill, 0.095), radius: 105 } },
    { id: 'sec-watermark', type: 'text', text: secNum, bounds: [L + heroW - 320, stageTop + 36, 266, 184], style: theme.font(176, { fontWeight: 900, color: wmColor, textAlign: 'right', lineHeight: 1.0 }) },
  ];

  let cy = contentStart;
  const eyW = Math.max(132, Math.min(innerHeroW, Math.ceil(textWidth(eyebrow, 16) * 1.15) + 56));
  elements.push(
    { id: 'sec-ey-bg', type: 'shape', bounds: [L + padX, cy, eyW, 38], style: { fill: isLightHero ? '#FFFFFF' : lighten(heroFill, 0.12), stroke: isLightHero ? (p.line || '#E2E8F0') : lighten(heroFill, 0.28), strokeWidth: 1.5, radius: 19 } },
    { id: 'sec-ey-dot', type: 'shape', bounds: [L + padX + 16, cy + 14, 10, 10], style: { fill: pop, radius: 5 }, shape: 'ellipse' },
    { id: 'sec-ey-tx', type: 'text', text: eyebrow, bounds: [L + padX + 34, cy + 7, eyW - 44, 24], style: theme.font(16, { fontWeight: 700, color: (isLightHero || p.dark) ? roles.primary : '#FFFFFF', lineHeight: 1.25 }) },
  );
  cy += 64;

  elements.push({
    id: titleIsMain ? 'title' : 'sec-name',
    type: 'text',
    text: secTitle,
    ...(titleRuns ? { runs: titleRuns } : {}),
    bounds: [L + padX, cy, titleWrapW, titleH],
    style: titleFontStyle(titleFont),
  });
  cy += titleH + 22;
  elements.push(
    { id: 'sec-accent-bar', type: 'shape', bounds: [L + padX, cy, 96, 6], style: { fill: pop, radius: 3 } },
    { id: 'sec-accent-rule', type: 'shape', bounds: [L + padX + 108, cy + 2, Math.min(220, innerHeroW - 120), 2], style: { fill: isLightHero ? (p.line || '#CBD5E1') : lighten(heroFill, 0.28) } },
  );
  cy += 6;

  if (secLead) {
    cy += 24;
    elements.push({ id: titleIsMain ? 'sec-lead' : 'title', type: 'text', text: secLead, bounds: [L + padX, cy, innerHeroW, leadH], style: leadStyle });
    cy += leadH;
  }
  if (subExtra) {
    cy += 14;
    elements.push({ id: 'sec-sub', type: 'text', text: subExtra, bounds: [L + padX, cy, innerHeroW, subH], style: subStyle });
    cy += subH;
  }

  const footBarY = stageTop + stageH - 68;
  elements.push(
    { id: 'sec-hero-div', type: 'shape', bounds: [L + padX, footBarY, innerHeroW, 1], style: { fill: isLightHero ? (p.line || '#CBD5E1') : lighten(heroFill, 0.22) } },
    { id: 'sec-hero-tag', type: 'text', text: items.length ? `CHAPTER ${secNum} · 本章聚焦 ${items.length} 项核心议题` : `CHAPTER ${secNum}`, bounds: [L + padX, footBarY + 18, innerHeroW, 24], style: theme.font(16, { fontWeight: 500, color: softOnHero(0.55), lineHeight: 1.25 }) },
  );

  const design = {
    section: {
      m: { frame: 'sec-panel', module: 'sectionPanel', variant: 'chapter-bento', title: titleFont, reason: '左舱主色聚焦章节核心命题，右侧清晰展开本章议题脉络', bindings: [{ ref: `${page.id}:status`, elementIds: ['title'] }] },
      box: [L, stageTop, heroW, stageH],
    },
  };

  if (data.length) {
    const placedTiles = await secTiles(cy + 28);
    elements.push(...placedTiles.elements);
    design.metrics = {
      m: {
        frame: null,
        module: 'metricTiles',
        variant: `${data.length}-section`,
        title: placedTiles.valueSize,
        sizes: [...new Set(placedTiles.elements.filter((e) => /^m-value-\d+$/.test(e.id)).flatMap((e) => [e.style?.fontSize, ...(e.runs || []).map((r) => r.style?.fontSize)]).filter(Number.isFinite))],
        reason: '章节页概览核心指标',
        bindings: data.map((d, i) => ({ ref: `${page.id}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`] })),
      },
      box: [L + padX, cy + 28, innerHeroW, placedTiles.height],
    };
  }

  let itemsBottom = stageTop;
  if (items.length) {
    const availRightH = photo ? Math.round(stageH * 0.54) : stageH;
    const cardGap = items.length >= 4 ? 16 : 20;
    const cardFill = surf;
    const cardStroke = p.line || (p.dark ? '#283C5C' : '#DCE4F0');
    const iTitleStyle = theme.font(items.length >= 4 ? 24 : 26, { fontWeight: 700, color: p.ink || '#0F172A', lineHeight: 1.3 });
    const iDetailStyle = theme.font(items.length >= 4 ? 19 : 21, { fontWeight: 400, color: p.body || '#475569', lineHeight: 1.42 });
    const badgeSize = items.length >= 4 ? 46 : 52;
    const textXOff = 28 + badgeSize + 20;
    const textW = rightW - textXOff - 54;
    const tProbes = items.map((it, k) => ({ id: `sit-${k}`, type: 'text', text: it.title || '', bounds: [0, 0, textW, 60], style: iTitleStyle }));
    const dProbes = items.map((it, k) => (it.detail ? { id: `sid-${k}`, type: 'text', text: it.detail, bounds: [0, 0, textW, 80], style: iDetailStyle } : null));
    const allM = await measurer.texts([...tProbes, ...dProbes.filter(Boolean)]);
    const mMap = new Map(allM.map((m) => [m.id, Math.ceil(m.height)]));
    const maxContentH = Math.max(...items.map((it, k) => mMap.get(`sit-${k}`) + (it.detail ? 8 + mMap.get(`sid-${k}`) : 0)));
    const rawEvenH = Math.floor((availRightH - cardGap * (items.length - 1)) / items.length);
    // Cap individual agenda card height so 1-3 items never balloon into giant 438px empty white boxes!
    const maxCardCap = photo ? 172 : (items.length <= 2 ? 176 : items.length === 3 ? 186 : 200);
    const cardH = Math.min(rawEvenH, Math.max(112, Math.max(maxContentH + 50, Math.min(maxCardCap, rawEvenH))));
    const stackH = cardH * items.length + cardGap * (items.length - 1);
    const showAgendaHead = !photo && availRightH - stackH >= 64;
    const headBlockH = showAgendaHead ? 42 : 0;
    const itemsTop = photo ? stageTop : stageTop + Math.max(0, Math.round((availRightH - (stackH + headBlockH)) / 2)) + headBlockH;
    if (showAgendaHead) {
      const hy = itemsTop - headBlockH;
      elements.push(
        { id: 'sec-agenda-dot', type: 'shape', shape: 'ellipse', bounds: [rx + 4, hy + 9, 8, 8], style: { fill: pop, radius: 4 } },
        { id: 'sec-agenda-lbl', type: 'text', text: `SECTION ${secNum} · 本章导览`, bounds: [rx + 20, hy + 2, 320, 24], style: theme.font(15, { fontWeight: 700, color: p.muted || '#64748B', letterSpacing: 0.8, lineHeight: 1.25 }) },
        { id: 'sec-agenda-line', type: 'shape', bounds: [rx + 230, hy + 13, Math.max(80, rightW - 230), 1], style: { fill: cardStroke } },
      );
    }
    let iy = itemsTop;
    const itemBindings = [];
    items.forEach((it, k) => {
      const ch = cardH;
      const tH = mMap.get(`sit-${k}`), dH = it.detail ? mMap.get(`sid-${k}`) : 0;
      const contentH = tH + (dH ? 8 + dH : 0);
      const tTop = iy + Math.max(12, Math.round((ch - contentH) / 2));
      const isFirst = k === 0;
      const barColor = isFirst ? pop : (k % 2 ? roles.secondary : heroFill);
      const badgeBg = isFirst ? pop : (roles.band || '#EEF2FF');
      const badgeInk = isFirst ? roles.onPop : readableInk(heroFill, badgeBg);
      elements.push(
        { id: `sec-card-${k + 1}`, type: 'shape', bounds: [rx, iy, rightW, ch], style: { fill: cardFill, stroke: isFirst ? pop : cardStroke, strokeWidth: isFirst ? 2 : 1.5, radius: 20 } },
        { id: `sec-bar-${k + 1}`, type: 'shape', bounds: [rx, iy + 20, 6, Math.max(24, ch - 40)], style: { fill: barColor, radius: 3 } },
        { id: `sec-num-bg-${k + 1}`, type: 'shape', bounds: [rx + 28, iy + Math.round((ch - badgeSize) / 2), badgeSize, badgeSize], style: { fill: badgeBg, radius: 14 } },
        { id: `sec-num-${k + 1}`, type: 'text', text: String(k + 1).padStart(2, '0'), bounds: [rx + 28, iy + Math.round((ch - badgeSize) / 2) + Math.round((badgeSize - 22) / 2), badgeSize, 22], style: theme.font(17, { fontWeight: 900, color: badgeInk, textAlign: 'center', lineHeight: 1.2 }) },
        { id: `sec-item-title-${k + 1}`, type: 'text', text: it.title || '', bounds: [rx + textXOff, tTop, textW, tH], style: iTitleStyle },
        { id: `sec-chev-${k + 1}`, type: 'vector', bounds: [rx + rightW - 38, iy + Math.round(ch / 2) - 12, 16, 24], viewBox: [0, 0, 20, 32], path: 'M5,4 L16,16 L5,28', style: { fill: 'none', stroke: isFirst ? pop : (p.muted || '#94A3B8'), strokeWidth: 3 } },
      );
      const eIds = [`sec-item-title-${k + 1}`];
      if (it.detail) {
        elements.push({ id: `sec-item-detail-${k + 1}`, type: 'text', text: it.detail, bounds: [rx + textXOff, tTop + tH + 8, textW, dH], style: iDetailStyle });
        eIds.push(`sec-item-detail-${k + 1}`);
      }
      itemBindings.push({ ref: `${page.id}:item-${k + 1}`, elementIds: eIds });
      iy += ch + cardGap;
    });
    itemsBottom = iy - cardGap;
    design.items = {
      m: { frame: null, module: 'numberedList', variant: `${items.length}-agenda-cards`, title: iTitleStyle.fontSize, reason: '右侧紧凑黄金比例议题卡清晰呈现本章节结构脉络', bindings: itemBindings },
      box: [rx, itemsTop, rightW, itemsBottom - itemsTop],
    };
  }

  if (photo) {
    const py = items.length ? itemsBottom + 20 : stageTop;
    const phH = stageTop + stageH - py;
    const capH = photo.caption ? 32 : 0;
    const imgH = phH - capH;
    if (isContainPhoto(photo)) {
      const framed = framedContainPhoto({ id: 'ph1', ph: photo, bounds: [rx, py, rightW, imgH], theme, surfaceFill: p.dark ? '#162238' : (p.pale || '#EFF4FA') });
      elements.push(...framed.elements);
      if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [framed.cardBounds[0], py + imgH + 6, framed.cardBounds[2], 24], style: theme.font(15, { color: p.muted || '#64748B', lineHeight: 1.25 }) });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: 'section-contain', title: 15, reason: '章节配图完整装框展示', bindings: [{ ref: `${page.id}:photo-1`, elementIds: [framed.imageId] }] }, box: [framed.cardBounds[0], py, framed.cardBounds[2], phH] };
    } else {
      const sz = imageSize(photo.src), cr = fitCrop(photo.crop, sz, rightW / imgH, photo.focal || '50% 35%');
      elements.push(imageElement({ id: 'ph1-img-1', src: photo.src, bounds: [rx, py, rightW, imgH], fit: 'cover', crop: cr, naturalSize: [sz.width, sz.height], style: { radius: 22 }, alt: photo.caption || '' }));
      if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [rx, py + imgH + 6, rightW, 24], style: theme.font(15, { color: p.muted || '#64748B', lineHeight: 1.25 }) });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: 'section-photo', title: 15, reason: '章节配图营造场景氛围', bindings: [{ ref: `${page.id}:photo-1`, elementIds: ['ph1-img-1'] }] }, box: [rx, py, rightW, phH] };
    }
  }

  elements.push({ id: 'ftr-rule', type: 'shape', bounds: [L, 1018, W, 1], style: { fill: p.line || '#E2E8F0' } });
  if (footer) elements.push({ id: 'src', type: 'text', text: footer, bounds: [L, 1028, 1200, 26], style: theme.font(14, { color: p.muted || '#64748B', lineHeight: 1.3 }) });
  elements.push({ id: 'num', type: 'text', text: `${String(pageNo).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, bounds: [L + W - 160, 1028, 160, 26], style: theme.font(14, { fontWeight: 700, color: p.muted || '#64748B', textAlign: 'right', lineHeight: 1.3 }) });

  for (const [z, { m, box }] of Object.entries(design)) {
    const vz = plan.visualDecision.zones.find((v) => v.id === z);
    const rg = plan.regions.find((r) => r.zoneId === z);
    if (vz) vz.bounds = box;
    if (rg) Object.assign(rg, { frameElementId: undefined, openGroup: true, padding: 0, typography: { title: Math.max(m.title, theme.roles.body.fontSize), body: theme.roles.body.fontSize, ...(m.sizes ? { allowedSizes: m.sizes } : {}) }, module: { name: m.module, variant: m.variant }, designReference: { source: '原创', principle: m.reason }, representation: m.variant, reason: m.reason, bindings: m.bindings });
  }
  plan.typographyRoles = theme.roles;
  Object.assign(plan.visualDecision, { pattern: '章节页', focus: { elementId: 'title', ...(focusWord ? { text: focusWord } : {}) }, layout: hasRight ? '左舱主色标题导语，右侧紧凑黄金比例议题卡片导览' : '旗舰圆角主舱居中呈现章节标题与导引句' });
  plan.composition = { alignments: [], gaps: [] };
  return { slide: { slideId: page.id, mode: 'composition', elements }, modules: Object.fromEntries(Object.entries(design).map(([z, { m }]) => [z, m.bindings[0]?.elementIds[0]])) };
}

async function layoutClosing({ page, plan, theme, measurer, deckTitle, pageNo, total, footer }) {
  const p = theme.palette, roles = colorRoles(p), isLightHero = Boolean(p.lightHero);
  const fill = p.dark ? p.bg : isLightHero ? '#F8FAFC' : readableInk(roles.primary, '#FFFFFF');
  const mainInk = (p.dark || isLightHero) ? (p.ink || '#0F172A') : p.inverse, pop = roles.pop || p.pop || '#FA6500';
  const soft = (k) => (isLightHero ? (k <= 0.35 ? (p.body || '#334155') : (p.muted || '#64748B')) : p.dark ? p.body : (readableInk(lighten(roles.secondary, k), fill) === fill ? '#E2E8F0' : lighten(roles.secondary, k)));
  const eyebrow = page.eyebrow || '总结展望 · 致谢';
  const data = asList(page.data).slice(0, 4);
  const items = asList(page.items).slice(0, 4);
  const photo = asList(page.photos)[0];
  const keyText = page.keyLine.text;
  const rawName = page.name || page.title || '';
  const clTitle = rawName || keyText;
  const titleIsMain = clTitle === keyText;
  const clSub = !titleIsMain ? keyText : (page.subtitle || '');
  const subExtra = !titleIsMain && page.subtitle && page.subtitle !== keyText ? page.subtitle : '';

  const mainW = photo ? 1120 : W;
  const rx = L + mainW + 48;
  const rw = photo ? W - mainW - 48 : 0;

  const isShortDisplay = clTitle.replace(/[\s，。：；、,.!?！？·\-—]/g, '').length <= 14 && theme.displayFamily;
  const titleStyle = (sz) => theme.roleStyle('coverTitle', {
    ...(isShortDisplay ? { fontFamily: theme.displayFamily, fontWeight: 400 } : { fontWeight: 900 }),
    fontSize: sz,
    color: mainInk,
    lineHeight: 1.2,
  });
  let titleFont = photo ? 58 : 68;
  const [m1] = await measurer.texts([{ id: 'cl1', type: 'text', text: clTitle, bounds: [0, 0, mainW, 240], style: titleStyle(titleFont), lastLine: true }]);
  let titleLines = m1.lines || 1;
  if (titleLines > 2) {
    titleFont = 48;
    const [m2] = await measurer.texts([{ id: 'cl2', type: 'text', text: clTitle, bounds: [0, 0, mainW, 240], style: titleStyle(titleFont), lastLine: true }]);
    titleLines = Math.min(3, m2.lines || 2);
  }
  const titleH = Math.ceil(titleFont * 1.2 * titleLines) + 6;
  const focusWord = page.focus && clTitle.includes(page.focus) ? page.focus : null;
  const fAt = focusWord ? clTitle.indexOf(focusWord) : -1;
  const titleRuns = focusWord ? [
    clTitle.slice(0, fAt) && { text: clTitle.slice(0, fAt), style: { color: mainInk } },
    { text: focusWord, style: { color: isLightHero ? pop : p.dark ? roles.primary : soft(0.25) } },
    clTitle.slice(fAt + focusWord.length) && { text: clTitle.slice(fAt + focusWord.length), style: { color: mainInk } },
  ].filter(Boolean) : undefined;

  const subStyle = theme.font(26, { fontWeight: 700, color: isLightHero ? (p.body || '#334155') : (p.dark ? p.body : soft(0.3)), lineHeight: 1.4 });
  const extraStyle = theme.font(20, { fontWeight: 400, color: isLightHero ? (p.muted || '#64748B') : (p.dark ? p.muted : soft(0.55)), lineHeight: 1.4 });
  const subM = clSub ? (await measurer.texts([{ id: 'cs1', type: 'text', text: clSub, bounds: [0, 0, mainW, 140], style: subStyle }]))[0] : null;
  const extM = subExtra ? (await measurer.texts([{ id: 'cs2', type: 'text', text: subExtra, bounds: [0, 0, mainW, 120], style: extraStyle }]))[0] : null;
  const subH = subM ? Math.ceil(subM.height) : 0;
  const extH = extM ? Math.ceil(extM.height) : 0;

  const hiIdx = Math.max(0, data.findIndex((d) => d.highlight));
  const clTiles = async (ty) => {
    const tItems = data.map(coverItem);
    const cols = tItems.length === 4 && mainW < 1180 ? 2 : tItems.length;
    const g = 16;
    const podRowW = Math.min(mainW, cols * 480 + g * Math.max(0, cols - 1));
    let fs = items.length ? 36 : 42;
    for (; fs > 26; fs -= 2) {
      const pod = renderExecutiveDarkPods({ id: 'm', x: L, y: 0, width: podRowW, columns: cols, gap: g, figureSize: fs, heroBg: fill, theme, items: tItems, highlightIndex: hiIdx });
      const txts = pod.elements.filter((e) => e.type === 'text' && e.text);
      const real = await measurer.texts(txts.map((e) => ({ ...e, bounds: [0, 0, 3000, e.bounds[3]] })));
      if (txts.every((e, k) => real[k].naturalWidth <= e.bounds[2] + 2)) break;
    }
    return { ...renderExecutiveDarkPods({ id: 'm', x: L, y: ty, width: podRowW, columns: cols, gap: g, figureSize: fs, heroBg: fill, theme, items: tItems, highlightIndex: hiIdx }), rowW: podRowW };
  };
  const tileH = data.length ? (await clTiles(0)).height : 0;

  let itemsH = 0, itemMeta = null;
  if (items.length) {
    const gap = 16, n = items.length;
    const itemsRowW = Math.min(mainW, n * 580 + gap * Math.max(0, n - 1));
    const cw = Math.floor((itemsRowW - gap * (n - 1)) / n), pad = 22, tw = cw - pad * 2;
    const itTitleStyle = theme.font(24, { fontWeight: 700, color: isLightHero ? (p.ink || '#0F172A') : '#FFFFFF', lineHeight: 1.3 });
    const itDetailStyle = theme.font(20, { fontWeight: 400, color: isLightHero ? (p.body || '#334155') : (p.dark ? '#CBD5E1' : lighten(fill, 0.78)), lineHeight: 1.42 });
    const probes = items.flatMap((it, k) => [{ id: `ct-${k}`, type: 'text', text: it.title || '', bounds: [0, 0, tw, 80], style: itTitleStyle }, ...(it.detail ? [{ id: `cd-${k}`, type: 'text', text: it.detail, bounds: [0, 0, tw, 120], style: itDetailStyle }] : [])]);
    const res = new Map((await measurer.texts(probes)).map((m) => [m.id, Math.ceil(m.height)]));
    const tHMax = Math.max(...items.map((_, k) => res.get(`ct-${k}`)));
    const dHMax = Math.max(0, ...items.map((it, k) => (it.detail ? res.get(`cd-${k}`) : 0)));
    itemsH = 6 + pad + 28 + 12 + tHMax + (dHMax ? 8 + dHMax : 0) + pad;
    itemMeta = { gap, cw, pad, tw, tHMax, dHMax, res, itTitleStyle, itDetailStyle, itemsRowW };
  }

  const noteText = page.note || '';
  const noteH = noteText ? 48 : 0;
  const headGroupH = 44 + 20 + titleH + 18 + 6 + (subH ? 22 + subH : 0) + (extH ? 12 + extH : 0);
  const fullGroupH = headGroupH + (tileH ? 28 + tileH : 0) + (itemsH ? 24 + itemsH : 0);
  const top = Math.max(84, Math.round((980 - noteH - fullGroupH) / 2));

  const elements = [
    { id: 'cl-panel', type: 'shape', bounds: [0, 0, 1920, 1080], style: { fill } },
    { id: 'cl-edge-bar', type: 'shape', bounds: [0, 0, 12, 1080], style: { fill: pop } },
    { id: 'cl-orb-outer', type: 'shape', shape: 'ellipse', bounds: [1380, -240, 740, 740], style: { fill: isLightHero ? '#EEF2F7' : (p.dark ? '#13213A' : lighten(fill, 0.055)), radius: 370 } },
    { id: 'cl-orb', type: 'shape', shape: 'ellipse', bounds: [1540, -110, 460, 460], style: { fill: isLightHero ? '#E2E8F0' : (p.dark ? '#1A2D4E' : lighten(fill, 0.105)), radius: 230 } },
  ];

  let cy = top;
  const eyW = Math.max(120, Math.min(mainW, Math.ceil(textWidth(eyebrow, 16) * 1.15) + 52));
  elements.push(
    { id: 'cl-ey-bg', type: 'shape', bounds: [L, cy, eyW, 36], style: { fill: isLightHero ? '#FFFFFF' : (p.dark ? '#1B2A44' : lighten(fill, 0.12)), stroke: isLightHero ? (p.line || '#E2E8F0') : (p.dark ? p.line : lighten(fill, 0.28)), strokeWidth: 1.5, radius: 18 } },
    { id: 'cl-ey-dot', type: 'shape', bounds: [L + 15, cy + 13, 10, 10], style: { fill: pop, radius: 5 }, shape: 'ellipse' },
    { id: 'cl-ey-tx', type: 'text', text: eyebrow, bounds: [L + 34, cy + 6, eyW - 44, 24], style: theme.font(16, { fontWeight: 700, color: (isLightHero || p.dark) ? roles.primary : '#FFFFFF', lineHeight: 1.25 }) },
  );
  cy += 56;
  elements.push({ id: titleIsMain ? 'title' : 'cl-name', type: 'text', text: clTitle, ...(titleRuns ? { runs: titleRuns } : {}), bounds: [L, cy, mainW, titleH], style: titleStyle(titleFont) });
  cy += titleH + 18;
  elements.push(
    { id: 'cl-accent-bar', type: 'shape', bounds: [L, cy, 96, 6], style: { fill: pop, radius: 3 } },
    { id: 'cl-accent-rule', type: 'shape', bounds: [L + 110, cy + 2, Math.min(280, mainW - 140), 2], style: { fill: isLightHero ? (p.line || '#CBD5E1') : (p.dark ? '#2B426B' : lighten(fill, 0.28)) } },
  );
  cy += 6;
  if (clSub) {
    cy += 22;
    elements.push({ id: titleIsMain ? 'cl-sub' : 'title', type: 'text', text: clSub, bounds: [L, cy, mainW, subH], style: subStyle });
    cy += subH;
  }
  if (subExtra) {
    cy += 12;
    elements.push({ id: 'cl-extra', type: 'text', text: subExtra, bounds: [L, cy, mainW, extH], style: extraStyle });
    cy += extH;
  }

  const design = {
    closing: {
      m: { frame: null, module: 'closingPanel', variant: 'bookend', title: titleFont, reason: '收尾总结页与封面首尾呼应，收束全稿结论与致谢', bindings: [{ ref: `${page.id}:status`, elementIds: ['title'] }] },
      box: [L, top, mainW, cy - top],
    },
  };

  if (data.length) {
    cy += 28;
    const placed = await clTiles(cy);
    elements.push(...placed.elements);
    design.metrics = {
      m: {
        frame: null,
        module: 'metricTiles',
        variant: `${data.length}-closing`,
        title: placed.valueSize,
        sizes: [...new Set(placed.elements.filter((e) => /^m-value-\d+$/.test(e.id)).flatMap((e) => [e.style?.fontSize, ...(e.runs || []).map((r) => r.style?.fontSize)]).filter(Number.isFinite))],
        reason: '收官页汇总关键收口数字',
        bindings: data.map((d, i) => ({ ref: `${page.id}:data-${i + 1}`, elementIds: [`m-value-${i + 1}`] })),
      },
      box: [L, cy, mainW, placed.height],
    };
    cy += placed.height;
  }

  if (items.length && itemMeta) {
    cy += 24;
    const { gap, cw, pad, tw, tHMax, res, itTitleStyle, itDetailStyle } = itemMeta;
    const podFill = isLightHero ? '#FFFFFF' : (p.dark ? '#15233D' : lighten(fill, 0.105));
    const podHiFill = isLightHero ? (p.highlightBg || '#EFF6FF') : (p.dark ? '#1B2E4F' : lighten(fill, 0.15));
    const podStroke = isLightHero ? (p.line || '#E2E8F0') : (p.dark ? '#2B426B' : lighten(fill, 0.26));
    const secCap = isLightHero ? readableInk(roles.secondaryInk || roles.secondary, podFill, 3.8) : soft(0.28);
    const cardBindings = [];
    items.forEach((it, k) => {
      const cx = L + k * (cw + gap);
      const isFirst = k === 0;
      const capFill = isFirst ? pop : secCap;
      elements.push(
        { id: `cl-card-${k + 1}`, type: 'shape', bounds: [cx, cy, cw, itemsH], style: { fill: isFirst ? podHiFill : podFill, stroke: isFirst ? pop : podStroke, strokeWidth: isFirst ? 1.8 : 1.4, radius: 16 } },
        { id: `cl-cap-${k + 1}`, type: 'shape', bounds: [cx + 18, cy, cw - 36, 4], style: { fill: capFill, radius: 2 } },
        { id: `cl-pill-${k + 1}`, type: 'shape', bounds: [cx + pad, cy + 6 + pad, 46, 26], style: { fill: isFirst ? pop : (isLightHero ? (roles.band || '#F1F5F9') : (p.dark ? '#23385E' : lighten(fill, 0.22))), radius: 13 } },
        { id: `cl-num-${k + 1}`, type: 'text', text: String(k + 1).padStart(2, '0'), bounds: [cx + pad, cy + 6 + pad + 4, 46, 18], style: theme.font(14, { fontWeight: 800, color: isFirst ? roles.onPop : (isLightHero ? roles.primary : '#FFFFFF'), textAlign: 'center', lineHeight: 1.2 }) },
        { id: `cl-it-title-${k + 1}`, type: 'text', text: it.title || '', bounds: [cx + pad, cy + 6 + pad + 26 + 12, tw, tHMax], style: itTitleStyle },
      );
      const eIds = [`cl-it-title-${k + 1}`];
      if (it.detail) {
        const dh = res.get(`cd-${k}`);
        elements.push({ id: `cl-it-detail-${k + 1}`, type: 'text', text: it.detail, bounds: [cx + pad, cy + 6 + pad + 26 + 12 + tHMax + 8, tw, dh], style: itDetailStyle });
        eIds.push(`cl-it-detail-${k + 1}`);
      }
      cardBindings.push({ ref: `${page.id}:item-${k + 1}`, elementIds: eIds });
    });
    design.items = {
      m: { frame: null, module: 'actionCards', variant: `${items.length}-commitments`, title: itTitleStyle.fontSize, reason: '收尾承诺与下一步抓手高定深色流光舱', bindings: cardBindings },
      box: [L, cy, mainW, itemsH],
    };
  }

  if (photo) {
    const py = 140, capH = photo.caption ? 34 : 0, phH = 800 - capH;
    if (isContainPhoto(photo)) {
      const darkMatFill = isLightHero ? '#FFFFFF' : (p.dark ? '#15233D' : lighten(fill, 0.10));
      const framed = framedContainPhoto({ id: 'ph1', ph: photo, bounds: [rx, py, rw, phH], theme: { ...theme, palette: { ...p, line: isLightHero ? (p.line || '#E2E8F0') : (p.dark ? '#2B426B' : lighten(fill, 0.26)) } }, surfaceFill: darkMatFill });
      elements.push(...framed.elements);
      if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [framed.cardBounds[0], py + phH + 6, framed.cardBounds[2], 26], style: theme.font(16, { color: soft(0.45), lineHeight: 1.25 }) });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: 'closing-contain', title: 16, reason: '收尾配图按原比例完整展示', bindings: [{ ref: `${page.id}:photo-1`, elementIds: [framed.imageId] }] }, box: [framed.cardBounds[0], py, framed.cardBounds[2], phH + capH] };
    } else {
      const sz = imageSize(photo.src), cr = fitCrop(photo.crop, sz, rw / phH, photo.focal || '50% 35%');
      elements.push(imageElement({ id: 'ph1-img-1', src: photo.src, bounds: [rx, py, rw, phH], fit: 'cover', crop: cr, naturalSize: [sz.width, sz.height], style: { radius: 18 }, alt: photo.caption || '' }));
      if (photo.caption) elements.push({ id: 'ph1-caption-1', type: 'text', text: photo.caption, bounds: [rx, py + phH + 6, rw, 26], style: theme.font(16, { color: soft(0.45), lineHeight: 1.25 }) });
      design.photos = { m: { frame: null, module: 'photoGroup', variant: 'closing-photo', title: 16, reason: '收尾配图强化记忆点', bindings: [{ ref: `${page.id}:photo-1`, elementIds: ['ph1-img-1'] }] }, box: [rx, py, rw, phH + capH] };
    }
  }

  if (noteText) {
    elements.push({ id: 'cl-note', type: 'text', text: noteText, bounds: [L, 948, mainW, 32], style: theme.font(20, { fontWeight: 400, color: soft(0.45), lineHeight: 1.3 }) });
  }
  elements.push({ id: 'ftr-rule', type: 'shape', bounds: [L, 1006, W, 1], style: { fill: isLightHero ? (p.line || '#CBD5E1') : (p.dark ? p.line : lighten(fill, 0.22)) } });
  if (footer) elements.push({ id: 'src', type: 'text', text: footer, bounds: [L, 1020, 1200, 26], style: theme.font(15, { color: soft(0.55), lineHeight: 1.3 }) });
  elements.push({ id: 'num', type: 'text', text: `${String(pageNo).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, bounds: [L + W - 160, 1020, 160, 26], style: theme.font(15, { fontWeight: 700, color: soft(0.55), textAlign: 'right', lineHeight: 1.3 }) });

  for (const [z, { m, box }] of Object.entries(design)) {
    const vz = plan.visualDecision.zones.find((v) => v.id === z);
    const rg = plan.regions.find((r) => r.zoneId === z);
    if (vz) vz.bounds = box;
    if (rg) Object.assign(rg, { frameElementId: undefined, openGroup: true, padding: 0, typography: { title: Math.max(m.title, theme.roles.body.fontSize), body: theme.roles.body.fontSize, ...(m.sizes ? { allowedSizes: m.sizes } : {}) }, module: { name: m.module, variant: m.variant }, designReference: { source: '原创', principle: m.reason }, representation: m.variant, reason: m.reason, bindings: m.bindings });
  }
  plan.typographyRoles = theme.roles;
  Object.assign(plan.visualDecision, { pattern: '收尾页', focus: { elementId: 'title', ...(focusWord ? { text: focusWord } : {}) }, layout: '与封面首尾呼应，汇总全场关键数字、行动承诺与汇报署名' });
  plan.composition = { alignments: [], gaps: [] };
  return { slide: { slideId: page.id, mode: 'composition', elements }, modules: Object.fromEntries(Object.entries(design).map(([z, { m }]) => [z, m.bindings[0]?.elementIds[0]])) };
}

// Fills deck.slides and the contract fields of deck.contentPlan from the outline. palette: a report palette id or a palette object.
// Most pages use the dense scale; a page with little on it moves up to the roomy or hero one, because
// hierarchy ratios stay the same while size flexes with the amount of content.
// Returns { theme, scales, anchors, sparse }: anchors[pageId] gives an element id per zone for ruleChecklist evidence, and
// sparse lists pages still under 45% full, which should be merged or given more content rather than delivered as they are.
// loose lists pages whose placed content still leaves more than a quarter of the body empty above and below.
// narrow lists full-width item lists whose lines use little of the panel width.
// focusGuessed lists pages whose title has no comma, so the accent was only a guess: set page.focus on them.
// header: 'tag' (solid tag beside the title, the default) or 'eyebrow' (small label above the title). Words like 定稿 are working labels, so the footer drops them.
// Which form a page's figure group takes (user decision 2026-11-11: pages must not all carry the same row of tiles).
// Three to five figures with no targets can be tiles or an anchored strip. The data picks first: a figure the outline
// marks, or the title names, has an answer to anchor, so the strip suits it; otherwise tiles. Then the deck: a page
// never repeats the form of the figure page before it. Targets keep their own target → actual forms.
export function figureForm(page, previous) {
  const data = asList(page.data);
  // The outline can fix the form (figureStyle: 'tiles' | 'strip'); a strip still needs a group it can carry.
  if (page.figureStyle === 'tiles') return 'tiles';
  if (data.length < 3 || data.length > 5 || data.some((d) => d.target != null || d.delta != null || (Array.isArray(d.trend) && d.trend.length >= 2))) return 'tiles';
  const title = String(page.keyLine?.text || '').replace(/\s/g, '');
  const anchored = data.some((d) => d.highlight) || data.some((d) => title.includes(`${d.value}${d.unit || ''}`.replace(/\s/g, '')));
  const preferred = anchored ? 'strip' : 'tiles';
  if (page.figureStyle === 'strip') return 'strip';
  return preferred === previous ? (preferred === 'strip' ? 'tiles' : 'strip') : preferred;
}

// Which form a page's item list takes. Three to five items can be a list or equal-width cards. The data picks first:
// items of about the same length are peers and read well side by side as cards; uneven or long items keep the list.
// Then the deck: a page never repeats the form of the item page before it. itemStyle in the outline fixes the form.
export function itemForm(page, previous) {
  const items = asList(page.items);
  // A card holds a number, a title and a sentence; items with no sentence would leave the cards mostly empty.
  if (page.itemStyle === 'list' || items.length < 3 || items.length > 5 || asList(page.photos).length || items.some((it) => !String(it.detail || '').trim())) return 'list';
  if (page.itemStyle === 'cards') return 'cards';
  const lengths = items.map((it) => String(it.title || '').length + String(it.detail || '').length);
  if (Math.max(...lengths) > 70) return 'list';
  const preferred = Math.max(...lengths) <= Math.min(...lengths) * 2.5 ? 'cards' : 'list';
  return preferred === previous ? (preferred === 'cards' ? 'list' : 'cards') : preferred;
}

// Line breaks the user ruled out (2026-11-11): a last line of four characters or fewer ("客户。", "上去。"), and a
// word cut across two lines ("转介/绍率"). The text box is narrowed a character at a time, up to a quarter of its width
// (half for a box up to 600px wide),
// until the break moves to a better place without adding a line; otherwise it stays as it was. Narrowing works the same
// in the HTML and in an exported PPTX, which wraps the text again by its own box width.
const wordCut = (() => {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  // The segmenter leaves a metric suffix on its own (转|介绍|率); in a report it belongs to the word before it (转介绍率).
  const SUFFIX = /^[率量额度数费价比值]$/, CJK = /^[\u4e00-\u9fff]+$/;
  const words = (text) => {
    const out = [];
    for (const w of segmenter.segment(text)) {
      const prev = out[out.length - 1];
      if (prev && SUFFIX.test(w.segment) && CJK.test(prev.segment)) prev.segment += w.segment;
      else out.push({ index: w.index, segment: w.segment, word: w.isWordLike });
    }
    return out;
  };
  return (text, breaks) => !!segmenter && asList(breaks).length > 0 && words(text).some((w) => w.word && CJK.test(w.segment) && w.segment.length >= 2 && breaks.some((b) => w.index < b && b < w.index + w.segment.length));
})();
const plainText = (e) => (e.runs?.length ? e.runs.map((r) => r.text ?? '').join('') : String(e.text ?? ''));
const SHORT_LAST_LINE = 4;
const badBreak = (m, text) => m.lines > 1 && (m.lastLineChars <= (text.length <= 16 ? 3 : SHORT_LAST_LINE) || wordCut(text, m.breaks));
// A line that ends on a pause (、，；：) reads best; among acceptable widths the first such one wins.
const atPause = (m, text) => asList(m.breaks).every((b) => /[，、；：。,;:]/.test(text.slice(0, b).trimEnd().slice(-1)));
export async function balanceLineBreaks(slides, measurer) {
  const texts = slides.flatMap((s) => asList(s.elements)).filter((e) => e.type === 'text' && Array.isArray(e.bounds) && plainText(e).length >= 8 && !plainText(e).includes('\n'));
  if (!texts.length || !measurer?.texts) return [];
  const first = await measurer.texts(texts.map((e) => ({ ...e, lastLine: true }))), fixed = [];
  for (const [i, e] of texts.entries()) {
    const text = plainText(e);
    if (!badBreak(first[i], text)) continue;
    const step = e.style?.fontSize || e.runs?.[0]?.style?.fontSize || 24, w0 = e.bounds[2], align = e.style?.textAlign;
    let pick = null;
    // A narrow box (a card, a cell) may halve: its right edge is ragged anyway. A wide band narrows by a quarter at most.
    for (let w = w0 - step, floor = w0 * (w0 <= 600 ? 0.5 : 0.75); w >= floor; w -= step) {
      const [m] = await measurer.texts([{ ...e, bounds: [e.bounds[0], e.bounds[1], w, e.bounds[3]], lastLine: true }]);
      if (m.lines !== first[i].lines) break;
      if (badBreak(m, text)) continue;
      if (!pick) pick = w;
      if (atPause(m, text)) { pick = w; break; }
    }
    if (pick == null) {
      if (!e.runs?.length && first[i].lines === 2 && first[i].lastLineChars <= 2 && step >= 17) {
        const [m2] = await measurer.texts([{ ...e, style: { ...e.style, fontSize: step - 1 }, lastLine: true }]);
        if (m2.lines === 1 || !badBreak(m2, text)) {
          e.style = { ...e.style, fontSize: step - 1 };
          fixed.push(e.id);
        }
      }
      continue;
    }
    e.bounds[0] += align === 'center' ? Math.round((w0 - pick) / 2) : align === 'right' ? w0 - pick : 0;
    e.bounds[2] = pick; fixed.push(e.id);
  }
  return fixed;
}

export async function composeReportDeck({ designPages = [], outline, deck, palette = 'blue-gold', measurer, footer: rawFooter, layouts = {}, header = 'tag', baseDir = '', fontFamily, displayFamily, withVariants = true, deckContext = null }) {
  const effectiveBaseDir = baseDir || (typeof process !== 'undefined' && typeof process.cwd === 'function' ? process.cwd() : '');
  const footer = rawFooter && String(rawFooter).replace(/(定稿|终稿|初稿|修订)版?/g, '').replace(/\s*·\s*[^·]*规范\s*$/, '').replace(/[_\s]+/g, ' ').replace(/^[\s·\-]+|[\s·\-]+$/g, '').trim();
  const resolved = typeof palette === 'string' ? reportPalette(palette) : palette, plans = deck.contentPlan.slides;
  const fontOpts = { ...(fontFamily ? { fontFamily } : {}), ...(displayFamily ? { displayFamily } : {}) };
  const compact = { ...createTheme({ palette: resolved, roles: REPORT_ROLES_COMPACT, ...fontOpts }), compact: true }, dense = createTheme({ palette: resolved, roles: REPORT_ROLES, ...fontOpts }), comfy = createTheme({ palette: resolved, roles: REPORT_ROLES_COMFY, ...fontOpts }), roomy = createTheme({ palette: resolved, roles: REPORT_ROLES_ROOMY, ...fontOpts }), large = createTheme({ palette: resolved, roles: REPORT_ROLES_LARGE, ...fontOpts }), hero = createTheme({ palette: resolved, roles: REPORT_ROLES_HERO, ...fontOpts }), themes = { compact, dense, comfy, roomy, large, hero };
  const compositions = [], slides = [], anchors = {}, scales = {}, sparse = [], loose = [], narrow = [], focusGuessed = [], rearranged = [], variantMeta = [];
  let lastForm = null, lastItems = null, lastShape = null; const forms = [], varied = [];
  const absolute = (raw) => (raw.photos ? { ...raw, photos: raw.photos.map((ph) => ({ ...ph, src: resolvePhotoSrc(effectiveBaseDir, ph.src) })) } : raw);
  // Pages are numbered by their place in the deck, as the editor, the PDF and the user's own outline count them
  // ("第 2 页"): a cover is page 1 and only hides its number.
  const numbered = deckContext?.total || outline.pages.length;
  // Auto-derive top Segmented Section Tabs (PILL-02) when >=2 section slides exist or outline.sections is set.
  const rawSections = Array.isArray(deckContext?.sections) && deckContext.sections.length >= 2
    ? deckContext.sections
    : (Array.isArray(outline.sections) && outline.sections.length >= 2 ? outline.sections : null);
  const derivedSections = rawSections
    ? rawSections.map((s) => {
        const str = String(s).trim();
        return /^\d{2}\s+/.test(str) ? str.slice(0, 12) : str.slice(0, 8);
      })
    : outline.pages
        .filter((p) => p.role === 'section')
        .map((p, idx) => {
          const rawName = String(p.name || p.keyLine?.text || p.keyLine || `章节${idx + 1}`).replace(/^[0-9０-９一二三四五六七八九十]+[、.．\s]+/, '');
          return `${String(idx + 1).padStart(2, '0')} ${rawName.slice(0, 8)}`;
        });
  const enableNavTabs = outline.navTabs !== false && derivedSections.length >= 2;
  let sectionCount = 0;
  for (const [i, rawPage] of outline.pages.entries()) {
    const raw = absolute(rawPage), plan = plans.find((s) => s.slideId === (raw.id || `p${i + 1}`)), page = { ...raw, id: plan.slideId };
    if (!['cover', 'section', 'closing'].includes(raw.role)) {
      page.figureForm = figureForm(page, lastForm); page.itemForm = itemForm(page, lastItems);
      if (enableNavTabs) {
        const activeIndex = raw.sectionIndex != null ? Number(raw.sectionIndex) : (deckContext?.sectionIndex != null ? Number(deckContext.sectionIndex) : Math.max(0, sectionCount - 1));
        page._navTabs = { sections: derivedSections, activeIndex };
      }
    }
    const thisPage = deckContext?.pageNo || (i + 1);
    if (page.role === 'cover') { const made = await layoutCover({ page, plan, theme: dense, measurer, deckTitle: outline.title }); slides.push(made.slide); anchors[plan.slideId] = made.modules; scales[plan.slideId] = 'cover'; continue; }
    if (page.role === 'section') { const curSecNo = deckContext?.sectionNo || (sectionCount + 1); sectionCount++; const made = await layoutSection({ page, plan, theme: dense, measurer, sectionNo: curSecNo, pageNo: thisPage, total: numbered, footer }); slides.push(made.slide); anchors[plan.slideId] = made.modules; scales[plan.slideId] = 'section'; continue; }
    if (page.role === 'closing') { const made = await layoutClosing({ page, plan, theme: dense, measurer, deckTitle: outline.title, pageNo: thisPage, total: numbered, footer }); slides.push(made.slide); anchors[plan.slideId] = made.modules; scales[plan.slideId] = 'closing'; continue; }
    const evidence = layouts[plan.slideId] ? undefined : evidenceRows(page, plan.visualDecision.zones.map(z => z.id));
    const zones = plan.visualDecision.zones.map(z=>z.id);
    const source = designPages[i];
    const requestedLayout = layouts[plan.slideId] ?? evidence;
    // Only the validated brief below can change automatic emphasis.
    delete page.evidenceWeight;
    const brief = !requestedLayout && source && (source.id || 'p'+(i+1))===plan.slideId &&
      designBrief(source,outline,zones);
    let automatic;
    const projection = (brief || evidence) && createTheme({palette:resolved,roles:{...REPORT_ROLES_HERO,
      tableHeader:{fontSize:20,fontWeight:600},caption:{fontSize:20,fontWeight:400}},...fontOpts});
    if (source?.visualIntent?.composition && !brief)
      compositions.push({page:plan.slideId,status:'manual',reason:'显式设置、锁定或设计引用不完整'});
    if (brief) {
      const {tops,bottoms,core,flows,has} = pageParts(page,zones);
      const options = [defaultLayout(page,zones), ...layoutCandidates(page,zones,10)];
      // Preserve closing qualifications. Rotate the primary group through the body.
      if (!flows.length && core.length && core.length <= 4) {
        const body = [...core].sort((a,b)=>Number(b===brief.primary)-Number(a===brief.primary));
        if (!has('photos')) {
          options.push([...tops,...body,...bottoms], [...body,...tops,...bottoms]);
          if (body.length===2) options.push([...tops,body,...bottoms]);
        } else if (page.photos.length===1 && page.photos[0].caption && tops.length===1) {
          options.push([{left:body,right:'photos',above:tops[0]},...bottoms],
            [body[0],{left:[...tops,...body.slice(1)],right:'photos'},...bottoms]);
        }
      }
      const trials = [], seen = new Set();
      for (const rows of options) {
        const key = JSON.stringify(rows);
        if (seen.has(key)) continue;
        seen.add(key);
        for (const [scale,theme] of [['projection',projection],['dense',dense]]) {
          try {
            const result = await layoutPage({page:{...page,figureForm:'tiles',evidenceWeight:brief.metrics},plan:structuredClone(plan),
              theme,measurer,layout:rows,pageNo:thisPage,total:numbered,footer,header});
            const measured = measureEvidence(result,brief);
            trials.push({rows,scale,measured});
            break;
          } catch (error) {
            if (!cannotFit(error)) throw error;
            trials.push({rows,scale,rejected:error.message});
          }
        }
      }
      automatic = trials.filter(t=>t.measured).sort((a,b)=>compareEvidence(a.measured,b.measured,brief))[0];
      compositions.push({page:plan.slideId,brief,trials,winner:trials.indexOf(automatic),status:automatic?'selected':'manual'});
      if (automatic) Object.assign(page,{figureForm:'tiles',evidenceWeight:brief.metrics});
    }
    const requested = requestedLayout ?? automatic?.rows;
    if (evidence && page.evidenceLayout.lead === 'column' && !page.figureStyle) page.figureForm = 'tiles';
    let chosen = requested;
    let mirror = false;
    const attempt = (theme) => layoutPage({ page, plan, theme, measurer, layout: chosen, pageNo: thisPage, total: numbered, footer, header, mirror });
    let out, initialScale = 'dense';
    // A photo can occupy the spare space even when the text is small. Try the
    // projection sizes before the ordinary fill-based selection for this pair.
    if (automatic) {
      initialScale = automatic.scale;
      out = await attempt(initialScale === 'projection' ? projection : dense);
    } else if (evidence) {
      try {
        out = await attempt(projection);
        initialScale = 'projection';
      } catch (error) { if (!cannotFit(error)) throw error; }
    }
    try { out ??= await attempt(dense); } catch (error) {
      if (!cannotFit(error)) throw error;
      const zoneIds = plan.visualDecision.zones.map((z) => z.id), options = chosen ? [] : layoutCandidates(page, zoneIds);
      let last = error;
      for (const option of options) { chosen = option; try { out = await attempt(dense); break; } catch (e) { if (!cannotFit(e)) throw e; last = e; out = undefined; } }
      // A strip or cards can be taller than the tiles or list they replace; when no arrangement fits, the page goes back.
      if (!out && ((page.figureForm === 'strip' && !page.figureStyle) || (page.itemForm === 'cards' && !page.itemStyle))) {
        if (!page.figureStyle) page.figureForm = 'tiles'; if (!page.itemStyle) page.itemForm = 'list'; chosen = requested;
        for (const option of [chosen, ...options]) { chosen = option; try { out = await attempt(dense); break; } catch (e) { if (!cannotFit(e)) throw e; last = e; out = undefined; } }
      }
      // Fallback compact tier absorbs mild-to-moderate high-density pages without dropping content or splitting slides.
      if (!out) {
        if (!page.figureStyle) page.figureForm = 'tiles';
        if (!page.itemStyle) page.itemForm = 'list';
        chosen = requested;
        for (const option of [chosen, ...options]) {
          chosen = option;
          try { out = await attempt(compact); initialScale = 'compact'; break; } catch (e) { if (!cannotFit(e)) throw e; last = e; out = undefined; }
        }
      }
      if (!out) throw new Error(`report-deck: 内容放不下（${last.message}${options.length ? `，已试 ${options.length + 1} 种排法` : '，手写的 layouts 排不下：去掉它让组版器自动排，或换一种排法'}），拆页或减少模块`);
      if (chosen !== requested) rearranged.push({ page: plan.slideId, layout: chosen, ...(initialScale === 'compact' ? { reason: 'compact' } : {}) });
    }
    // The page takes the largest type size its content fits, one step at a time; compact fallback pages stay compact.
    const scaleUp = async (first, startScale = 'dense') => {
      if (startScale !== 'dense') return { out: first, scale: startScale };
      let current = first, scale = 'dense';
      for (const [name, below] of [['comfy', SCALE_UP_BELOW], ['roomy', SCALE_UP_BELOW], ['large', SCALE_UP_BELOW], ['hero', 0.62]]) {
        if (current.fill >= below) break;
        let next;
        try { next = await attempt(themes[name]); } catch (error) { if (!cannotFit(error)) throw error; }
        if (!next || next.fill > MAX_FILL) { current = await attempt(themes[scale]); break; }
        current = next; scale = name;
      }
      return { out: current, scale };
    };
    let best = { ...(automatic ? {out,scale:initialScale} : await scaleUp(out, initialScale)), layout: chosen };
    // Fitting is not enough: a page that fits with room to spare tries the nearest other arrangements and stops at the
    // first that fills the body. Natural height is compared, so stretched blocks do not count as content.
    if (!requested && best.scale !== 'compact' && best.out.fill < FILL_TARGET) {
      const zoneIds = plan.visualDecision.zones.map((z) => z.id), base = chosen;
      for (const option of layoutCandidates(page, zoneIds, MAX_ALTERNATIVES)) {
        chosen = option;
        try {
          const tried = await scaleUp(await attempt(dense));
          if (tried.out.fill >= best.out.fill + MIN_FILL_GAIN) best = { ...tried, layout: option };
        } catch (error) { if (!cannotFit(error)) throw error; }
        if (best.out.fill >= FILL_TARGET) break;
      }
      chosen = best.layout;
      if (chosen !== base) rearranged.push({ page: plan.slideId, layout: chosen, reason: 'fill' });
      // layoutPage writes its result into the plan, so the winner runs last.
      best.out = await attempt(themes[best.scale]);
    }
    // A page whose structure repeats the page before it tries the other arrangements and takes the first that changes
    // the structure without leaving the page noticeably emptier (within VARY_FILL_LOSS) or loose.
    if (!requested && best.scale !== 'compact' && lastShape && layoutSignature(best.out.rows) === lastShape) {
      const zoneIds = plan.visualDecision.zones.map((z) => z.id), base = best;
      // Mirroring a text-and-photo page (photos on the left) changes the structure and keeps every size; it is tried first.
      const tries = [...(best.out.rows.some((r) => r && r.left) ? [{ layout: base.layout, mirror: true }] : []), ...layoutCandidates(page, zoneIds, MAX_ALTERNATIVES).map((option) => ({ layout: option, mirror: false }))];
      for (const { layout: option, mirror: flip } of tries) {
        chosen = option; mirror = flip;
        try {
          const tried = await scaleUp(await attempt(dense));
          // Variety never costs the page its evidence or its fill: photos keep most of their area without being blown up
          // past their own pixels, and no module ends up floating alone in the middle of a row.
          const ok = tried.out.fill >= base.out.fill - VARY_FILL_LOSS && tried.out.blank <= LOOSE_BLANK && tried.out.photoArea >= base.out.photoArea * 0.8 && tried.out.centred <= base.out.centred && tried.out.maxUpscale <= Math.max(base.out.maxUpscale, MAX_PHOTO_UPSCALE);
          if (layoutSignature(tried.out.rows) !== lastShape && ok) { best = { ...tried, layout: option, mirror: flip }; break; }
        } catch (error) { if (!cannotFit(error)) throw error; }
      }
      chosen = best.layout; mirror = Boolean(best.mirror);
      if (best !== base) varied.push({ page: plan.slideId, from: lastShape, to: layoutSignature(best.out.rows) });
      best.out = await attempt(themes[best.scale]);
    }
    const { out: finished, scale } = best;
    lastShape = layoutSignature(finished.rows);
    slides.push(finished.slide); anchors[plan.slideId] = finished.modules; scales[plan.slideId] = scale;
    variantMeta.push({ slide: finished.slide, page: { ...page }, plan: structuredClone(plan), layout: best.layout, mirror: Boolean(best.mirror), rows: finished.rows, pageNo: thisPage });
    if (finished.focusGuessed) focusGuessed.push(plan.slideId);
    // What this page drew for its figures decides the next figure page's form; a page without a figure group changes nothing.
    const drew = finished.slide.elements.some((e) => e.id === 'm-anchor') ? 'strip' : finished.slide.elements.some((e) => /^m-tile-\d+$/.test(e.id)) ? 'tiles' : null;
    if (drew) { lastForm = drew; if (page.figureForm === 'strip' || drew === 'strip') forms.push({ page: plan.slideId, form: drew }); }
    const listed = finished.slide.elements.some((e) => e.id === 'acts-card-1') ? 'cards' : finished.slide.elements.some((e) => e.id === 'acts-badge-1') ? 'list' : null;
    if (listed) { lastItems = listed; if (page.itemForm === 'cards' || listed === 'cards') forms.push({ page: plan.slideId, items: listed }); }
    // A list whose every line is short leaves most of a full-width panel empty on the right (user review 2026-11-11):
    // report it, so the maker drops a forced itemStyle:'list' and lets the items become cards, or adds to them.
    const details = finished.slide.elements.filter((e) => e.type === 'text' && /^acts-detail-\d+$/.test(e.id));
    if (details.length >= 2 && details[0].bounds[2] > W * 0.6) {
      const used = Math.max(...details.map((e) => textWidth(plainText(e), e.style?.fontSize || 24) / e.bounds[2]));
      if (used < 0.55) narrow.push({ page: plan.slideId, zone: 'items', used: Math.round(used * 100) / 100, hint: page.itemStyle === 'list' ? '去掉 itemStyle:\'list\'，让事项排成等宽卡片' : '事项都很短，可改成卡片或补充内容' });
    }
    if (finished.fill < 0.45) sparse.push({ page: plan.slideId, fill: Math.round(finished.fill * 100) / 100 });
    if (finished.blank > LOOSE_BLANK) loose.push({ page: plan.slideId, blank: Math.round(finished.blank * 100) / 100 });
  }
  deck.slides = slides;
  const rewrapped = await balanceLineBreaks(slides, measurer);

  // Build 4-5 genuinely distinct, 100% zero-content-loss, zero-overflow layout variants per content slide
  // directly through layoutPage + scaleUp so the right-hand "当前页版式 · 一键切换" panel works on EVERY slide,
  // including a Dark Executive Spotlight stage variant to break whole-deck white-background monotony.
  if (withVariants) {
    const rBase = colorRoles(resolved);
    const darkBg = resolved.dark ? (resolved.bg || '#0B1120') : '#0C1526';
    const darkSurf = resolved.dark ? (resolved.surface || '#131D31') : '#15233D';
    const brightPrimary = resolved.dark
      ? rBase.primary
      : (readableInk(lighten(rBase.primary, 0.42), darkBg) === darkBg ? '#60A5FA' : lighten(rBase.primary, 0.42));
    const brightSec = resolved.dark
      ? rBase.secondary
      : (readableInk(lighten(rBase.secondary, 0.25), darkBg) === darkBg ? '#FBBF24' : lighten(rBase.secondary, 0.25));
    const darkStagePalette = {
      ...resolved,
      dark: true,
      lightHero: false,
      bg: darkBg,
      surface: darkSurf,
      pale: resolved.dark ? (resolved.pale || '#18243A') : '#111D33',
      band: resolved.dark ? (resolved.band || '#1A2740') : '#1B2E4E',
      highlightBg: resolved.dark ? (resolved.highlightBg || '#282524') : '#1E293B',
      ink: resolved.dark ? (resolved.ink || '#F8FAFC') : '#F8FAFC',
      body: resolved.dark ? (resolved.body || '#CBD5E1') : '#CBD5E1',
      muted: resolved.dark ? (resolved.muted || '#94A3B8') : '#94A3B8',
      line: resolved.dark ? (resolved.line || '#283E66') : '#283E66',
      inverse: resolved.dark ? (resolved.inverse || resolved.onSolid || '#0B1120') : '#FFFFFF',
      onSolid: resolved.dark ? (resolved.onSolid || resolved.inverse || '#0B1120') : '#FFFFFF',
      primary: brightPrimary,
      accent: brightPrimary,
      secondary: brightSec,
      pop: rBase.pop || resolved.pop || '#FA6500',
    };
    const darkCompact = { ...createTheme({ palette: darkStagePalette, roles: REPORT_ROLES_COMPACT, ...fontOpts }), compact: true };
    const darkDense = createTheme({ palette: darkStagePalette, roles: REPORT_ROLES, ...fontOpts });
    const darkThemes = {
      compact: darkCompact,
      dense: darkDense,
      comfy: createTheme({ palette: darkStagePalette, roles: REPORT_ROLES_COMFY, ...fontOpts }),
      roomy: createTheme({ palette: darkStagePalette, roles: REPORT_ROLES_ROOMY, ...fontOpts }),
      large: createTheme({ palette: darkStagePalette, roles: REPORT_ROLES_LARGE, ...fontOpts }),
      hero: createTheme({ palette: darkStagePalette, roles: REPORT_ROLES_HERO, ...fontOpts }),
    };

    const fingerprintOf = (els) => els
      .filter((e) => (e.type === 'shape' || e.type === 'vector' || e.type === 'line') && !/^(hdr-rule|hdr-progress|ftr-)/.test(e.id || '') && Array.isArray(e.bounds))
      .map((e) => `${e.type}:${e.id}:${e.bounds.map((v) => Math.round(v / 24)).join(',')}:${e.style?.fill || ''}:${e.style?.strokeDash || ''}`)
      .sort()
      .join('|');
    const tryVariant = async ({ meta, id, name, tag, preview, pagePatch = {}, layoutOverride = meta.layout, mirrorOverride = meta.mirror, headerOverride = header, darkStage = false }) => {
      const candPage = { ...meta.page, ...pagePatch };
      const candPlan = structuredClone(meta.plan);
      const tPool = darkStage ? darkThemes : themes;
      const run = (th) => layoutPage({ page: candPage, plan: candPlan, theme: th, measurer, layout: layoutOverride, pageNo: meta.pageNo, total: numbered, footer, header: headerOverride, mirror: mirrorOverride });
      try {
        let cur, sc = 'dense';
        try {
          cur = await run(tPool.dense);
        } catch (err1) {
          if (!cannotFit(err1)) throw err1;
          cur = await run(tPool.compact);
          sc = 'compact';
        }
        if (sc === 'dense') {
          for (const [tName, below] of [['comfy', SCALE_UP_BELOW], ['roomy', SCALE_UP_BELOW], ['large', SCALE_UP_BELOW], ['hero', 0.62]]) {
            if (cur.fill >= below) break;
            let nxt;
            try { nxt = await run(tPool[tName]); } catch (err) { if (!cannotFit(err)) throw err; }
            if (!nxt || nxt.fill > MAX_FILL) { cur = await run(tPool[sc]); break; }
            cur = nxt; sc = tName;
          }
        }
        await balanceLineBreaks([cur.slide], measurer);
        const els = darkStage && !resolved.dark
          ? [{ id: 'dark-stage-bg', type: 'shape', bounds: [0, 0, 1920, 1080], style: { fill: darkBg } }, ...cur.slide.elements]
          : cur.slide.elements;
        return { id, name, tag, preview, elements: els };
      } catch (err) {
        if (!cannotFit(err)) throw err;
        return null;
      }
    };

    for (const meta of variantMeta) {
      const { slide, page, plan } = meta;
      const zoneIds = plan.visualDecision.zones.map((z) => z.id);
      const { has, tops, bottoms, core, flows } = pageParts(page, zoneIds);
      const closing = bottoms.length ? [bottoms.length > 1 ? bottoms : bottoms[0]] : [];
      const primary = { id: 'classic', name: '精修主版', tag: '推荐', preview: 'classic', elements: structuredClone(slide.elements) };
      const variants = [primary];
      const seen = new Set([fingerprintOf(primary.elements)]);
      const queue = [];

      // Component-aware style & structural variants
      if (has('breakdown')) {
        queue.push({ id: 'bd-bars', name: '横条排行', tag: '占比', preview: 'bars', pagePatch: { breakdownStyle: 'bars' } });
        queue.push({ id: 'bd-tiles', name: '主次网格', tag: 'Bento', preview: 'bento', pagePatch: { breakdownStyle: 'tiles' } });
        if (has('metrics')) {
          queue.push({ id: 'bd-split', name: '双栏分屏', tag: '对照', preview: 'split', layoutOverride: [...tops, ['metrics', 'breakdown'], ...core.filter((z) => !['metrics', 'breakdown'].includes(z)), ...flows, ...(has('photos') ? ['photos'] : []), ...closing], pagePatch: { breakdownStyle: 'bars' } });
        }
        queue.push({ id: 'bd-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { breakdownStyle: 'tiles' }, headerOverride: 'eyebrow' });
      }
      if (has('funnel')) {
        queue.push({ id: 'fn-cards', name: '横向漏斗', tag: '步骤', preview: 'cards', pagePatch: { funnelStyle: 'cards' } });
        queue.push({ id: 'fn-bars', name: '阶梯进度', tag: '排行', preview: 'bars', pagePatch: { funnelStyle: 'bars' } });
        queue.push({ id: 'fn-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { funnelStyle: 'cards' }, headerOverride: 'eyebrow' });
      }
      if (has('hub')) {
        queue.push({ id: 'hb-layered', name: '分层架构', tag: '流水', preview: 'layered', pagePatch: { hubStyle: 'layered' } });
        queue.push({ id: 'hb-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { hubStyle: 'horizontal' }, headerOverride: 'eyebrow' });
        queue.push({ id: 'hb-layered-exec', name: '分层高管', tag: '紧凑', preview: 'bento', pagePatch: { hubStyle: 'layered' }, headerOverride: 'eyebrow' });
      }
      if (has('matrix')) {
        queue.push({ id: 'mx-cards', name: '四格Bento', tag: '网格', preview: 'bento', pagePatch: { matrixStyle: 'cards' } });
        queue.push({ id: 'mx-split', name: '焦点放大', tag: '主次', preview: 'split', pagePatch: { matrixStyle: 'split' } });
        queue.push({ id: 'mx-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { matrixStyle: 'cards' }, headerOverride: 'eyebrow' });
      }
      if (has('diagnosis')) {
        queue.push({ id: 'dg-spot', name: '解法聚光灯', tag: '焦点', preview: 'cards', pagePatch: { diagnosisStyle: 'spotlight' } });
        queue.push({ id: 'dg-stack', name: '条带递进', tag: '复盘', preview: 'bars', pagePatch: { diagnosisStyle: 'stacked' } });
        queue.push({ id: 'dg-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { diagnosisStyle: 'spotlight' }, headerOverride: 'eyebrow' });
        queue.push({ id: 'dg-trio-exec', name: '轻盈诊断', tag: '留白', preview: 'modern', pagePatch: { diagnosisStyle: 'trio' }, headerOverride: 'eyebrow' });
      }
      if (has('tracker')) {
        queue.push({ id: 'tr-bars', name: '柱状追踪', tag: '趋势', preview: 'bars', pagePatch: { trackerStyle: 'bars' } });
        queue.push({ id: 'tr-compact', name: '网格矩阵', tag: '明细', preview: 'bento', pagePatch: { trackerStyle: 'compact' } });
        queue.push({ id: 'tr-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { trackerStyle: 'bars' }, headerOverride: 'eyebrow' });
      }
      if (has('featureMatrix')) {
        queue.push({ id: 'fm-cards', name: '方案分栏卡', tag: '选型', preview: 'cards', pagePatch: { featureMatrixStyle: 'cards' } });
        queue.push({ id: 'fm-compact', name: '紧凑对比表', tag: '高密', preview: 'bars', pagePatch: { featureMatrixStyle: 'compact' } });
        queue.push({ id: 'fm-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { featureMatrixStyle: 'cards' }, headerOverride: 'eyebrow' });
      }
      if (has('gauges')) {
        queue.push({ id: 'gg-radial', name: '刻度仪表盘', tag: '极客', preview: 'bento', pagePatch: { gaugesStyle: 'radial' } });
        queue.push({ id: 'gg-row', name: '左环右数', tag: '横排', preview: 'bars', pagePatch: { gaugesStyle: 'row' } });
        queue.push({ id: 'gg-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { gaugesStyle: 'radial' }, headerOverride: 'eyebrow' });
      }
      if (has('pyramid')) {
        queue.push({ id: 'py-stack', name: '等宽分层栈', tag: '架构', preview: 'layered', pagePatch: { pyramidStyle: 'stack' } });
        queue.push({ id: 'py-cards', name: '阶梯卡片', tag: '递进', preview: 'cards', pagePatch: { pyramidStyle: 'cards' } });
        queue.push({ id: 'py-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { pyramidStyle: 'stack' }, headerOverride: 'eyebrow' });
      }
      if (has('gantt')) {
        queue.push({ id: 'gn-kanban', name: '阶段看板列', tag: 'Kanban', preview: 'cards', pagePatch: { ganttStyle: 'kanban' } });
        queue.push({ id: 'gn-compact', name: '紧凑甘特表', tag: '高密', preview: 'bars', pagePatch: { ganttStyle: 'compact' } });
        queue.push({ id: 'gn-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { ganttStyle: 'kanban' }, headerOverride: 'eyebrow' });
      }
      if (has('quotes')) {
        queue.push({ id: 'qt-spot', name: '金句聚光灯', tag: '焦点', preview: 'bento', pagePatch: { quotesStyle: 'spotlight' } });
        queue.push({ id: 'qt-rows', name: '人物条带', tag: '分工', preview: 'bars', pagePatch: { quotesStyle: 'rows' } });
        queue.push({ id: 'qt-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { quotesStyle: 'spotlight' }, headerOverride: 'eyebrow' });
      }
      if (has('barChart')) {
        queue.push({ id: 'bc-stack', name: '堆叠柱图', tag: '总量', preview: 'bars', pagePatch: { barChartStyle: 'stacked' } });
        queue.push({ id: 'bc-horiz', name: '横向条形', tag: '排行', preview: 'split', pagePatch: { barChartStyle: 'horizontal' } });
        queue.push({ id: 'bc-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { barChartStyle: 'grouped' }, headerOverride: 'eyebrow' });
      }
      if (has('lineChart')) {
        queue.push({ id: 'lc-area', name: '柔光面积图', tag: '趋势', preview: 'modern', pagePatch: { lineChartStyle: 'area' } });
        queue.push({ id: 'lc-bars', name: '柱折结合', tag: '对比', preview: 'bars', pagePatch: { lineChartStyle: 'bars' } });
        queue.push({ id: 'lc-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { lineChartStyle: 'area' }, headerOverride: 'eyebrow' });
      }
      if (has('rankList')) {
        queue.push({ id: 'rl-podium', name: 'TOP3领奖台', tag: '榜首', preview: 'bento', pagePatch: { rankListStyle: 'podium' } });
        queue.push({ id: 'rl-tiles', name: '双栏排行卡', tag: '网格', preview: 'cards', pagePatch: { rankListStyle: 'tiles' } });
        queue.push({ id: 'rl-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { rankListStyle: 'podium' }, headerOverride: 'eyebrow' });
      }
      if (has('execBrief')) {
        queue.push({ id: 'eb-top', name: '通栏主视觉', tag: '大气', preview: 'modern', pagePatch: { execBriefStyle: 'topHero' } });
        queue.push({ id: 'eb-light', name: '极简白底版', tag: '素雅', preview: 'bento', pagePatch: { execBriefStyle: 'light' } });
        queue.push({ id: 'eb-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { execBriefStyle: 'topHero' }, headerOverride: 'eyebrow' });
      }
      if (has('orbit')) {
        queue.push({ id: 'ob-cycle', name: '闭环卡片流', tag: '循环', preview: 'cards', pagePatch: { orbitStyle: 'cycle' } });
        queue.push({ id: 'ob-grid', name: '中枢Bento', tag: '网格', preview: 'bento', pagePatch: { orbitStyle: 'grid' } });
        queue.push({ id: 'ob-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { orbitStyle: 'cycle' }, headerOverride: 'eyebrow' });
      }
      if (has('iceberg')) {
        queue.push({ id: 'ic-dark', name: '深海强对比', tag: '聚焦', preview: 'modern', pagePatch: { icebergStyle: 'darkDeep' } });
        queue.push({ id: 'ic-split', name: '左右显隐对照', tag: '分栏', preview: 'split', pagePatch: { icebergStyle: 'split' } });
        queue.push({ id: 'ic-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { icebergStyle: 'darkDeep' }, headerOverride: 'eyebrow' });
      }
      if (has('radar')) {
        queue.push({ id: 'rd-bars', name: '能力评测条', tag: '排行', preview: 'bars', pagePatch: { radarStyle: 'bars' } });
        queue.push({ id: 'rd-cards', name: '多维得分卡', tag: '网格', preview: 'bento', pagePatch: { radarStyle: 'cards' } });
        queue.push({ id: 'rd-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { radarStyle: 'bars' }, headerOverride: 'eyebrow' });
      }
      if (has('specCard')) {
        queue.push({ id: 'sp-hi', name: '焦点档案卡', tag: '突出', preview: 'bento', pagePatch: { specCardStyle: 'highlight' } });
        queue.push({ id: 'sp-rows', name: '双列属性表', tag: '紧凑', preview: 'bars', pagePatch: { specCardStyle: 'rows' } });
        queue.push({ id: 'sp-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { specCardStyle: 'highlight' }, headerOverride: 'eyebrow' });
      }
      if (has('okr')) {
        queue.push({ id: 'ok-top', name: '顶栏目标树', tag: '纵展', preview: 'cards', pagePatch: { okrStyle: 'top' } });
        queue.push({ id: 'ok-cmp', name: '紧凑OKR', tag: '高密', preview: 'bars', pagePatch: { okrStyle: 'compact' } });
        queue.push({ id: 'ok-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { okrStyle: 'top' }, headerOverride: 'eyebrow' });
      }
      if (has('risks')) {
        queue.push({ id: 'rk-cards', name: '风险卡片组', tag: '并列', preview: 'cards', pagePatch: { risksStyle: 'cards' } });
        queue.push({ id: 'rk-cmp', name: '紧凑预案表', tag: '高密', preview: 'bars', pagePatch: { risksStyle: 'compact' } });
        queue.push({ id: 'rk-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { risksStyle: 'cards' }, headerOverride: 'eyebrow' });
      }
      if (has('dualTrack')) {
        queue.push({ id: 'dt-pair', name: '阶段咬合列', tag: '对齐', preview: 'cards', pagePatch: { dualTrackStyle: 'paired' } });
        queue.push({ id: 'dt-cmp', name: '紧凑双轨', tag: '高密', preview: 'bars', pagePatch: { dualTrackStyle: 'compact' } });
        queue.push({ id: 'dt-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { dualTrackStyle: 'paired' }, headerOverride: 'eyebrow' });
      }
      if (has('compare') && !changeItems(page.compare)) {
        queue.push({ id: 'cmp-solid', name: '双顶栏对比', tag: '醒目', preview: 'split', pagePatch: { compareStyle: 'solid' } });
        queue.push({ id: 'cmp-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { compareStyle: 'solid' }, headerOverride: 'eyebrow' });
        queue.push({ id: 'cmp-saas-eyebrow', name: '轻盈顶眉', tag: '留白', preview: 'modern', pagePatch: { compareStyle: 'saas' }, headerOverride: 'eyebrow' });
      }
      if (has('periods')) {
        queue.push({ id: 'pd-vertical', name: '纵向时间轴', tag: '里程碑', preview: 'vertical', pagePatch: { periodsStyle: 'vertical' } });
        queue.push({ id: 'pd-band', name: '实色色带', tag: '阶段', preview: 'modern', pagePatch: { periodsStyle: 'band' } });
        queue.push({ id: 'pd-exec', name: '极简顶眉', tag: '高管', preview: 'exec', pagePatch: { periodsStyle: 'vertical' }, headerOverride: 'eyebrow' });
      }
      if (has('items') && has('metrics') && !has('photos') && !has('table')) {
        const restCore = core.filter((z) => !['items', 'metrics'].includes(z));
        queue.push({ id: 'bento-right', name: '左文右数', tag: 'Bento', preview: 'bento', layoutOverride: [...tops, ['items', 'metrics'], ...restCore, ...flows, ...closing] });
        queue.push({ id: 'bento-swap', name: '左数右文', tag: 'Bento', preview: 'bento', layoutOverride: [...tops, ['metrics', 'items'], ...restCore, ...flows, ...closing] });
        queue.push({ id: 'stack-cards', name: '通栏卡片', tag: '现代', preview: 'modern', layoutOverride: [...tops, 'metrics', 'items', ...restCore, ...flows, ...closing], pagePatch: { itemForm: 'cards', itemStyle: 'cards', figureForm: 'tiles', figureStyle: 'tiles' } });
        queue.push({ id: 'stack-list-exec', name: '焦点通栏', tag: '高管', preview: 'exec', layoutOverride: [...tops, 'metrics', 'items', ...restCore, ...flows, ...closing], pagePatch: { itemForm: 'list', itemStyle: 'list', figureForm: 'strip', figureStyle: 'strip' }, headerOverride: 'eyebrow' });
      }
      if (has('photos')) {
        const isSide = meta.rows.some((r) => r && r.left);
        if (isSide) {
          queue.push({ id: 'photo-mirror', name: '左右镜像', tag: '分栏', preview: 'split', mirrorOverride: !meta.mirror });
          const bandCand = layoutCandidates(page, zoneIds, 16).find((r) => r.includes('photos'));
          if (bandCand) queue.push({ id: 'photo-band', name: '通栏图带', tag: '视觉', preview: 'modern', layoutOverride: bandCand, mirrorOverride: false });
        } else {
          const sideCand = layoutCandidates(page, zoneIds, 16).find((r) => r.some((x) => x && x.left));
          if (sideCand) {
            queue.push({ id: 'photo-split-r', name: '左文右图', tag: '分栏', preview: 'split', layoutOverride: sideCand, mirrorOverride: false });
            queue.push({ id: 'photo-split-l', name: '左图右文', tag: '镜像', preview: 'bento', layoutOverride: sideCand, mirrorOverride: true });
          }
        }
      }
      if (flows.length > 0) {
        queue.push({ id: 'flow-compact', name: '精简节点', tag: '紧凑', preview: 'modern', pagePatch: { flowStyle: 'compact' } });
      }
      if (has('items') && !has('metrics')) {
        const flipItems = page.itemForm === 'cards' ? 'list' : 'cards';
        queue.push({ id: `items-${flipItems}`, name: flipItems === 'cards' ? '并列卡片' : '条理列表', tag: '卡片', preview: flipItems === 'cards' ? 'cards' : 'modern', pagePatch: { itemForm: flipItems, itemStyle: flipItems } });
      }
      if (has('metrics') && !has('items')) {
        const flipFig = page.figureForm === 'strip' ? 'tiles' : 'strip';
        queue.push({ id: `fig-${flipFig}`, name: flipFig === 'strip' ? '焦点横带' : '指标卡片', tag: '数据', preview: 'modern', pagePatch: { figureForm: flipFig, figureStyle: flipFig } });
      }
      // Structural candidates with distinct layout signatures (e.g., side-by-side table + flow)
      const baseSig = layoutSignature(meta.rows);
      const altCands = layoutCandidates(page, zoneIds, 10).filter((c) => layoutSignature(c) !== baseSig).slice(0, 2);
      altCands.forEach((cand, idx) => {
        const isPair = cand.some((r) => Array.isArray(r));
        queue.push({ id: `struct-alt-${idx + 1}`, name: isPair ? '双栏并排' : '通栏堆叠', tag: isPair ? '分栏' : '通栏', preview: isPair ? 'split' : 'modern', layoutOverride: cand });
      });
      // Always have a clean minimal eyebrow header fallback
      queue.push({ id: 'eyebrow-clean', name: '极简顶眉', tag: '高管', preview: 'exec', headerOverride: header === 'tag' ? 'eyebrow' : 'tag' });

      for (const spec of queue) {
        if (variants.length >= 4) break;
        const built = await tryVariant({ meta, ...spec });
        if (!built) continue;
        const fp = fingerprintOf(built.elements);
        if (seen.has(fp)) continue;
        seen.add(fp);
        variants.push(built);
      }
      slide.activeLayoutId = 'classic';
      slide.layoutVariants = variants;
    }
  }

  return { theme: dense, compositions, scales, anchors, sparse, loose, narrow, focusGuessed, rearranged, rewrapped, forms, varied };
}

// Fills the deck-level statements a report needs, from what was actually placed: the through-line and a management-report
// rule checklist whose evidence points at real elements. It is a first draft: read each how against the finished pages.
export function draftDeckClaims({ deck, outline, palette = 'blue-gold', projectId }) {
  if (projectId) deck.requirements.projectId = projectId;
  const resolved = typeof palette === 'string' ? reportPalette(palette) : palette, named = resolved?.name || palette, colours = resolved?.palette || resolved || {}, slides = deck.slides;
  const find = (re) => { for (const s of slides) { const e = s.elements.find((x) => re.test(x.id || '')); if (e) return { slideId: s.slideId, elementIds: [e.id] }; } return null; };
  const parts = [[/-loop-up$/, '回流线表达循环'], [/-link-/, '箭头流程表达先后'], [/^pd-seg-1$/, '色带表达时间推进'], [/^cmp-side-1$/, '左右对照表达成对关系'], [/^cmp-tile-1$/, '前后数值成对表达变化'], [/^m-cp-after$/, '目标对实际成对比较'], [/-badge-1$/, '编号面板表达条目顺序'], [/-header-rule$/, '表格表达逐项对应']].map(([re, how]) => ({ hit: find(re), how })).filter((x) => x.hit);
  const modules = [[/^st-.*-bar$/, '色条标签模块'], [/-badge-1$/, '编号动作面板'], [/^(?:flow|chain)-\d+-panel$/, '流程面板'], [/^periods-panel$/, '时期色带面板'], [/-tile-1$/, '数字色块'], [/^m-cp-after$/, '目标对实际']].map(([re, how]) => ({ hit: find(re), how })).filter((x) => x.hit);
  // Each sentence below says only what this deck really has: a checklist that describes a comparison or a hero photo the deck lacks is a false claim.
  const has = (re) => Boolean(find(re)), hasSource = has(/^src$/), hasFigures = outline.pages.some((p) => asList(p.data).length || p.table?.rows?.length || asList(p.tables).length), parallel = has(/-tile-2$/) || has(/^pd-seg-2$/) || has(/^cmp-side-1$/);
  const secondaryUses = [has(/^cmp-side-1$/) && '对照的另一侧', has(/^pd-seg-2$/) && '时期色带的交替段', has(/^m-cp-before$/) && '目标一侧'].filter(Boolean), judged = outline.pages.some((p) => asList(p.statements).some((st) => st.tone === 'judgment' || (!st.tone && !st.asMetric && VERDICT.test(st.label || ''))));
  const scaleCount = new Set(deck.contentPlan.slides.map((s) => s.typographyRoles?.sectionTitle?.fontSize).filter(Boolean)).size;
  const first = slides[0], last = slides[slides.length - 1], titles = [{ slideId: first.slideId, elementIds: ['title'] }, ...(last === first ? [] : [{ slideId: last.slideId, elementIds: ['title'] }])], key = outline.pages[0].keyLine, basis = key.from || '第 1 页标题';
  deck.contentPlan.throughLine = { placements: [{ slideId: first.slideId, elementId: 'title' }], source: key.source, ...(key.source === 'quoted' ? { from: basis } : { support: [basis] }) };
  const ok = (how, evidence) => ({ status: 'applied', how, evidence });
  // The checklist answers the chapters of whichever rules are active: the bundled report rules by default,
  // the original rules (with the house-style exception ids) when DAWANG_PPT_RULES_PROVIDER=original.
  const original = {
    'general#Requirements': ok('每页写明读者任务；只用用户材料，未补造事实' + (hasSource ? '；页脚标明来源' : ''), [{ slideId: first.slideId, elementIds: ['title', ...(first.elements.some((e) => e.id === 'src') ? ['src'] : [])] }]),
    'scenario#Clear and direct content; no empty talk': ok('每页标题陈述状态或结论' + (hasFigures ? '，数字沿用材料原值' : ''), titles),
    'scenario#Visualize information with structural diagrams': ok(parts.map((x) => x.how).join('，') || '按内容关系分区排列', parts.map((x) => x.hit).concat(parts.length ? [] : [titles[0]])),
    'scenario#Key Requirements': ok((modules.map((x) => x.how).join('、') || '模块') + '按 HS-01；' + (parallel ? '并列项等宽按 HS-02；' : '') + '其余层级靠字号、字重和细线', modules.map((x) => x.hit).concat(modules.length ? [] : [titles[0]])),
    'scenario#Visual References': ok((scaleCount > 1 ? '字阶随内容量取档且比例不变' : '全稿同一字阶') + '；结论固定在标题位' + (hasSource ? '，来源放页脚' : '') + '；圆角统一按 HS-03；' + (has(/^hdr-tag$/) ? '页头标签与进度线' : '页头进度线') + '作全稿母题', [{ slideId: first.slideId, elementIds: ['title'] }, find(/^hdr-progress$/)].filter(Boolean)),
    'scenario#Color Palette Reference': ok('用九组汇报配色的' + named + '：主色 ' + colours.primary + ' 承担页头、结构和重点，辅色 ' + colours.secondary + (secondaryUses.length ? ' 用于' + secondaryUses.join('、') : ' 本稿只作点缀') + (judged ? '，跳色 ' + colours.pop + ' 只给判断类结论' : '，跳色本稿未用') + '，按 HS-04', [find(/^hdr-progress$/) || { slideId: first.slideId, elementIds: ['title'] }])
  };
  const photo = (() => { for (const s of slides) { const e = s.elements.find((x) => x.type === 'image'); if (e) return { slideId: s.slideId, elementIds: [e.id] }; } return null; })();
  const motif = find(/^hdr-progress$/) || find(/^hdr-tag$/), figure = find(/-tile-1$/) || find(/^m-cp-after$/) || find(/^kpi/);
  const skip = (reason) => ({ status: 'not-applicable', reason });
  const bundled = {
    'general#内容真实': original['general#Requirements'],
    'general#读者与主线': ok('每页写明读者任务，标题陈述本页结论，连起来是全稿主线', titles),
    'general#版面底线': ok('模块按内容取高，内容不足时整组居中；文字、形状、表格均可编辑，溢出与叠压由 make 程序检查', titles),
    'general#严禁': ok('正文不放进普通卡片，无阴影、3D 和渐变文字' + (hasSource ? '，页脚只放来源与页码' : ''), [{ slideId: first.slideId, elementIds: ['title', ...(first.elements.some((e) => e.id === 'src') ? ['src'] : [])] }]),
    'scenario#结论先行': original['scenario#Clear and direct content; no empty talk'],
    'scenario#关系画出来': original['scenario#Visualize information with structural diagrams'],
    'scenario#数据呈现': hasFigures && figure ? ok((has(/^m-cp-after$/) ? '目标与实际成对比较，' : '') + '数值、单位、名称成组，并列指标同一层级', [figure]) : skip('本稿没有可成组的数据'),
    'scenario#版式与模块': ok((modules.map((x) => x.how).join('、') || '模块') + '承担主视觉' + (parallel ? '，并列项等宽' : '') + '，正文层级靠字号、字重和细线', modules.map((x) => x.hit).concat(modules.length ? [] : [titles[0]])),
    'scenario#全稿统一': ok((scaleCount > 1 ? '字阶随内容量取档且比例不变' : '全稿同一字阶') + '；结论固定在标题位' + (hasSource ? '，来源放页脚' : '') + '；色块与照片共用一种圆角', [{ slideId: first.slideId, elementIds: ['title'] }, motif].filter(Boolean)),
    'scenario#配色': ok('用九组汇报配色的' + named + '：主色 ' + colours.primary + ' 承担页头、结构和重点，辅色 ' + colours.secondary + (secondaryUses.length ? ' 用于' + secondaryUses.join('、') : ' 本稿只作点缀') + (judged ? '，跳色 ' + colours.pop + ' 只给判断类结论' : '，跳色本稿未用'), [motif || titles[0]]),
    'scenario#图片': photo ? ok('照片按版面画框后裁切填满，说明紧靠对应照片', [photo]) : skip('材料没有照片'),
    'scenario#加分做法': motif ? ok((has(/^hdr-tag$/) ? '页头标签与进度线' : '页头进度线') + '作全稿母题', [motif]) : skip('本稿没有全稿母题'),
  };
  deck.contentPlan.ruleChecklist = { scenario: 'management-report', items: activeRulesProvider() === 'original' ? original : bundled };
  return deck.contentPlan.ruleChecklist;
}
