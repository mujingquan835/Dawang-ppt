// Isomorphic (Node + Browser) Semantic Component Transformer & Live Single-Slide Recomposer.
// Powers:
//   1. Pre-build semantic component upgrade recommendations in outline-normalizer.mjs
//   2. One-click Cross-Component Morphing ("跨组件变形") inside the browser editor
//   3. Structured Quick-Data Editor (add / remove / reorder / edit items & metrics -> instant auto-reflow)
import { createFastMeasurer } from '../planning/fast-measurer.mjs';
import { composeReportDeck } from './report-deck.mjs';
import { attachLayoutVariants } from './layout-variants.mjs';
import { reportPalette } from './report-palettes.mjs';
import { registerImageSize } from './layout-kit.mjs';
import { readImageBytesSize } from '../export/ir-collect.mjs';

const asList = (v) => (Array.isArray(v) ? v : []);

function parseNum(raw) {
  const s = String(raw ?? '').replace(/,/g, '');
  const m = s.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function splitValUnit(rawVal, rawUnit = '') {
  const vStr = String(rawVal ?? '').trim();
  if (rawUnit) return { value: vStr, unit: String(rawUnit).trim() };
  const m = vStr.match(/^([+\-]?\d[\d,.]*)\s*(%|[a-zA-Z\u4e00-\u9fff]+)?$/);
  if (m) return { value: m[1], unit: m[2] || '' };
  return { value: vStr || '0', unit: '' };
}

export const METRIC_COMPONENT_OPTIONS = [
  { kind: 'data', name: 'KPI 指标卡', tag: '卡片' },
  { kind: 'gauges', name: '环形仪表盘', tag: '达成' },
  { kind: 'rankList', name: 'TOP 排行榜', tag: '排行' },
  { kind: 'breakdown', name: '分段占比条', tag: '构成' },
  { kind: 'tracker', name: '达标追踪条', tag: '周期' },
];

export const NARRATIVE_COMPONENT_OPTIONS = [
  { kind: 'items', name: '要点卡片/列表', tag: '通用' },
  { kind: 'diagnosis', name: '三联诊断卡', tag: '复盘' },
  { kind: 'pyramid', name: '金字塔分层', tag: '架构' },
  { kind: 'flows', name: '步骤闭环流', tag: '链路' },
  { kind: 'matrix', name: '2×2 四象限', tag: '矩阵' },
  { kind: 'risks', name: '风险预案条', tag: '风控' },
  { kind: 'specCard', name: '档案键值卡', tag: '要素' },
  { kind: 'orbit', name: '增长飞轮图', tag: '循环' },
];

export const ROADMAP_COMPONENT_OPTIONS = [
  { kind: 'periods', name: '里程碑时间轴', tag: '阶段' },
  { kind: 'okr', name: 'OKR 目标树', tag: '目标' },
  { kind: 'gantt', name: '现代甘特图', tag: '排期' },
];

export function detectActiveMetricKind(page) {
  if (!page || ['cover', 'section', 'closing'].includes(page.role)) return null;
  for (const k of ['gauges', 'rankList', 'breakdown', 'tracker']) {
    if (page[k]) return k;
  }
  if (asList(page.data).length > 0) return 'data';
  return null;
}

export function detectActiveNarrativeKind(page) {
  if (!page || ['cover', 'section', 'closing'].includes(page.role)) return null;
  for (const k of ['diagnosis', 'pyramid', 'matrix', 'risks', 'specCard', 'orbit']) {
    if (page[k]) return k;
  }
  if (asList(page.flows).length > 0) return 'flows';
  if (asList(page.items).length > 0) return 'items';
  return null;
}

export function detectActiveRoadmapKind(page) {
  if (!page || ['cover', 'section', 'closing'].includes(page.role)) return null;
  if (page.okr) return 'okr';
  if (page.gantt) return 'gantt';
  if (asList(page.periods).length > 0) return 'periods';
  return null;
}

export function extractMetricRecords(page) {
  const kind = detectActiveMetricKind(page);
  if (!kind) return { kind: null, title: '', records: [] };
  if (kind === 'data') {
    return {
      kind,
      title: '',
      records: asList(page.data).map((d, i) => ({
        label: d.label || `指标 ${i + 1}`,
        value: String(d.value ?? '0'),
        unit: d.unit || '',
        target: d.target ?? '',
        delta: d.delta ?? '',
        highlight: Boolean(d.highlight || i === 0),
      })),
    };
  }
  if (kind === 'gauges') {
    const g = Array.isArray(page.gauges) ? { items: page.gauges } : (page.gauges || {});
    return {
      kind,
      title: g.title || '关键指标达成率',
      records: asList(g.items).map((it, i) => {
        const parsed = splitValUnit(it.value ?? `${it.pct ?? 85}%`);
        return {
          label: it.label || `指标 ${i + 1}`,
          value: parsed.value,
          unit: parsed.unit,
          pct: Number.isFinite(Number(it.pct)) ? Number(it.pct) : (parseNum(parsed.value) ?? 85),
          target: it.target || '',
          highlight: Boolean(it.highlight || i === 0),
        };
      }),
    };
  }
  if (kind === 'rankList') {
    const r = Array.isArray(page.rankList) ? { items: page.rankList } : (page.rankList || {});
    return {
      kind,
      title: r.title || '核心贡献排行',
      records: asList(r.items).map((it, i) => {
        const parsed = splitValUnit(it.value, r.unit || it.unit || '');
        return {
          label: it.label || `排行 ${i + 1}`,
          value: parsed.value,
          unit: parsed.unit,
          delta: it.delta || it.badge || '',
          highlight: i === 0,
        };
      }),
    };
  }
  if (kind === 'breakdown') {
    const b = page.breakdown || {};
    return {
      kind,
      title: b.title || '结构构成拆解',
      total: b.total || '',
      badge: b.badge || '',
      records: asList(b.items).map((it, i) => {
        const parsed = splitValUnit(it.value || `${it.pct ?? 0}%`);
        return {
          label: it.label || `分项 ${i + 1}`,
          value: parsed.value,
          unit: parsed.unit,
          pct: Number(it.pct) || 0,
          highlight: i === 0,
        };
      }),
    };
  }
  if (kind === 'tracker') {
    const tr = Array.isArray(page.tracker) ? { items: page.tracker } : (page.tracker || {});
    return {
      kind,
      title: tr.title || '周期达标追踪',
      records: asList(tr.items).map((it, i) => {
        const parsed = splitValUnit(it.value || '100%');
        return {
          label: it.label || `阶段 ${i + 1}`,
          value: parsed.value,
          unit: parsed.unit,
          status: it.status || 'ok',
          target: it.note || '',
          highlight: i === 0,
        };
      }),
    };
  }
  return { kind: null, title: '', records: [] };
}

export function extractNarrativeEntries(page) {
  const kind = detectActiveNarrativeKind(page);
  if (!kind) return { kind: null, heading: '', entries: [] };
  if (kind === 'items') {
    return {
      kind,
      heading: page.itemsHeading || '',
      entries: asList(page.items).map((it, i) => ({
        title: it.title || `要点 ${i + 1}`,
        detail: it.detail || '',
      })),
    };
  }
  if (kind === 'diagnosis') {
    const dg = Array.isArray(page.diagnosis) ? { items: page.diagnosis } : (page.diagnosis || {});
    return {
      kind,
      heading: dg.title || '问题诊断与闭环解法',
      entries: asList(dg.items).map((it, i) => ({
        title: it.title || `环节 ${i + 1}`,
        detail: it.detail || '',
        tag: it.tag || '',
        metric: it.metric || '',
      })),
    };
  }
  if (kind === 'pyramid') {
    const py = Array.isArray(page.pyramid) ? { layers: page.pyramid } : (page.pyramid || {});
    return {
      kind,
      heading: py.title || '核心分层架构',
      entries: asList(py.layers).map((ly, i) => ({
        title: ly.title || `层级 ${i + 1}`,
        detail: ly.detail || '',
        tag: ly.level || `L${i + 1}`,
        metric: ly.badge || '',
      })),
    };
  }
  if (kind === 'flows') {
    const fl = asList(page.flows)[0] || {};
    return {
      kind,
      heading: fl.title || '核心推进闭环',
      returnTo: fl.returnTo,
      entries: asList(fl.steps).map((st, i) => (typeof st === 'string'
        ? { title: st, detail: '' }
        : { title: st.title || `步骤 ${i + 1}`, detail: st.detail || '' })),
    };
  }
  if (kind === 'matrix') {
    const mx = page.matrix || {};
    return {
      kind,
      heading: mx.title || '优先级战略象限',
      entries: asList(mx.quadrants).map((q, i) => ({
        title: q.title || `象限 ${i + 1}`,
        detail: asList(q.items).join('；'),
        tag: q.tag || `P${i}`,
      })),
    };
  }
  if (kind === 'risks') {
    const rk = Array.isArray(page.risks) ? { items: page.risks } : (page.risks || {});
    return {
      kind,
      heading: rk.title || '关键风险与应对预案',
      entries: asList(rk.items).map((it, i) => ({
        title: it.risk || it.title || `风险项 ${i + 1}`,
        detail: it.mitigation || it.detail || '',
        tag: it.level || (i === 0 ? 'high' : i === 1 ? 'medium' : 'low'),
        metric: it.owner || '',
      })),
    };
  }
  if (kind === 'specCard') {
    const sp = Array.isArray(page.specCard) ? { items: page.specCard } : (page.specCard || {});
    return {
      kind,
      heading: sp.title || '核心要素档案',
      entries: asList(sp.items).map((it, i) => ({
        title: it.label || `要素 ${i + 1}`,
        detail: [it.value, it.note].filter(Boolean).join(' · '),
      })),
    };
  }
  if (kind === 'orbit') {
    const ob = page.orbit || {};
    return {
      kind,
      heading: ob.title || '增长飞轮闭环',
      centerTitle: ob.center?.title || '',
      entries: asList(ob.nodes).map((nd, i) => ({
        title: nd.title || `节点 ${i + 1}`,
        detail: nd.detail || '',
        metric: nd.metric || '',
      })),
    };
  }
  return { kind: null, heading: '', entries: [] };
}

export function extractRoadmapStages(page) {
  const kind = detectActiveRoadmapKind(page);
  if (!kind) return { kind: null, heading: '', stages: [] };
  if (kind === 'periods') {
    return {
      kind,
      heading: page.periodsHeading || '阶段推进路线图',
      stages: asList(page.periods).map((pd, i) => ({
        label: pd.label || `阶段 ${i + 1}`,
        title: pd.title || `里程碑 ${i + 1}`,
        detail: asList(pd.points).join('；'),
      })),
    };
  }
  if (kind === 'okr') {
    const ok = page.okr || {};
    return {
      kind,
      heading: ok.title || 'OKR 目标与关键结果',
      objectiveTitle: ok.objective?.title || '',
      stages: asList(ok.keyResults).map((kr, i) => ({
        label: kr.kr || `KR${i + 1}`,
        title: kr.title || `关键结果 ${i + 1}`,
        detail: kr.target || kr.metric || '',
        pct: kr.pct ?? 85,
      })),
    };
  }
  if (kind === 'gantt') {
    const gn = page.gantt || {};
    const cols = asList(gn.columns);
    return {
      kind,
      heading: gn.title || '跨阶段推进排期',
      columns: cols,
      stages: asList(gn.lanes).map((ln, i) => ({
        label: ln.name || `模块 ${i + 1}`,
        title: ln.task || `任务 ${i + 1}`,
        detail: ln.owner || '',
        status: ln.status || (i === 0 ? 'done' : 'active'),
      })),
    };
  }
  return { kind: null, heading: '', stages: [] };
}

export function switchMetricComponent(rawPage, targetKind, customRecords = null, customTitle = null) {
  const page = structuredClone(rawPage);
  const extracted = extractMetricRecords(page);
  const records = (customRecords || extracted.records).filter((r) => r && (r.label || r.value));
  const title = customTitle ?? (extracted.title || '核心数据概览');
  for (const k of ['data', 'gauges', 'rankList', 'breakdown', 'tracker']) delete page[k];
  if (!records.length) return page;

  const nums = records.map((r) => Math.max(0, parseNum(r.value) ?? 0));
  const sum = nums.reduce((a, b) => a + b, 0) || 1;

  if (targetKind === 'data') {
    page.data = records.map((r, i) => ({
      label: r.label || `指标 ${i + 1}`,
      value: String(r.value ?? '0'),
      ...(r.unit ? { unit: r.unit } : {}),
      ...(r.target ? { target: r.target } : {}),
      ...(r.delta ? { delta: r.delta } : {}),
      ...(r.highlight || i === 0 ? { highlight: true } : {}),
    }));
  } else if (targetKind === 'gauges') {
    page.gauges = {
      title,
      items: records.slice(0, 4).map((r, i) => {
        const rawN = parseNum(r.value) ?? 85;
        const pct = r.pct != null ? Number(r.pct) : (r.unit === '%' || (rawN > 0 && rawN <= 150) ? Math.round(rawN) : Math.round((nums[i] / Math.max(...nums, 1)) * 100));
        return {
          label: r.label || `指标 ${i + 1}`,
          pct: Math.max(5, Math.min(150, pct)),
          value: `${r.value}${r.unit || ''}`,
          ...(r.target ? { target: `目标 ${r.target}` } : {}),
          ...(i === 0 ? { highlight: true } : {}),
        };
      }),
    };
  } else if (targetKind === 'rankList') {
    page.rankList = {
      title,
      unit: records[0]?.unit || '',
      items: records.map((r, i) => ({
        label: r.label || `项 ${i + 1}`,
        value: parseNum(r.value) ?? r.value,
        ...(r.delta ? { delta: r.delta } : {}),
      })),
    };
  } else if (targetKind === 'breakdown') {
    let rem = 100;
    const pcts = nums.map((n, i) => {
      if (i === nums.length - 1) return Math.max(1, rem);
      const p = Math.max(1, Math.round((n / sum) * 100));
      rem -= p;
      return p;
    });
    const unit = records[0]?.unit || '';
    page.breakdown = {
      title,
      total: extracted.total || `${Math.round(sum * 10) / 10}${unit ? ' ' + unit : ''}`,
      items: records.map((r, i) => ({
        label: r.label || `分项 ${i + 1}`,
        value: `${r.value}${r.unit || ''}`,
        pct: r.pct || pcts[i],
      })),
    };
  } else if (targetKind === 'tracker') {
    page.tracker = {
      title,
      summary: `共 ${records.length} 项关键节点状态追踪`,
      items: records.map((r, i) => ({
        label: r.label || `节点 ${i + 1}`,
        value: `${r.value}${r.unit || ''}`,
        status: r.status || (String(r.delta || '').startsWith('-') ? 'warn' : 'ok'),
        ...(r.target ? { note: String(r.target) } : {}),
      })),
    };
  }
  if (Array.isArray(page.order)) {
    delete page.order;
  }
  return page;
}

export function switchNarrativeComponent(rawPage, targetKind, customEntries = null, customHeading = null) {
  const page = structuredClone(rawPage);
  const extracted = extractNarrativeEntries(page);
  const entries = (customEntries || extracted.entries).filter((e) => e && (e.title || e.detail));
  const heading = customHeading ?? (extracted.heading || '');
  for (const k of ['items', 'itemsHeading', 'diagnosis', 'pyramid', 'flows', 'matrix', 'risks', 'specCard', 'orbit']) {
    delete page[k];
  }
  if (!entries.length) return page;

  if (targetKind === 'items') {
    if (heading) page.itemsHeading = heading;
    page.items = entries.map((e, i) => ({
      title: e.title || `要点 ${i + 1}`,
      detail: e.detail || e.metric || '核心推进事项',
    }));
  } else if (targetKind === 'diagnosis') {
    const defaultTags = ['01 现状痛点', '02 根因定位', '03 核心解法', '04 落地保障'];
    const defaultTones = ['err', 'warn', 'primary', 'ok'];
    const list = entries.length >= 2 ? entries.slice(0, 4) : [...entries, { title: '优化动作', detail: '持续跟踪关键指标闭环' }];
    page.diagnosis = {
      title: heading || '问题诊断与闭环解法',
      items: list.map((e, i) => ({
        tag: e.tag || defaultTags[i] || `0${i + 1} 关键环节`,
        title: e.title || `环节 ${i + 1}`,
        detail: e.detail || '聚焦关键举措推进落地',
        ...(e.metric ? { metric: e.metric } : {}),
        tone: defaultTones[i] || 'primary',
      })),
    };
  } else if (targetKind === 'pyramid') {
    page.pyramid = {
      title: heading || '多层战略与支撑体系',
      layers: entries.slice(0, 5).map((e, i) => ({
        level: e.tag || `L${i + 1} 层`,
        title: e.title || `层级 ${i + 1}`,
        detail: e.detail || '',
        ...(e.metric ? { badge: e.metric } : i === 0 ? { badge: '核心顶层' } : {}),
      })),
    };
  } else if (targetKind === 'flows') {
    page.flows = [
      {
        title: heading || '标准化推进闭环链路',
        ...(entries.length >= 3 ? { returnTo: 1 } : {}),
        steps: entries.slice(0, 6).map((e, i) => ({
          title: e.title || `步骤 ${i + 1}`,
          detail: e.detail || '',
        })),
      },
    ];
  } else if (targetKind === 'matrix') {
    const padded = [...entries];
    while (padded.length < 4) {
      padded.push({ title: `象限补充 ${padded.length + 1}`, detail: '待补充对应策略动作' });
    }
    const tones = ['primary', 'pop', 'ok', 'muted'];
    const tags = ['P0 重点攻坚', 'P1 快速推进', 'P2 稳步运营', 'P3 持续观察'];
    page.matrix = {
      title: heading || '2×2 战略优先级矩阵',
      xLabel: '推进复杂度 →',
      yLabel: '业务影响力 ↑',
      quadrants: padded.slice(0, 4).map((e, i) => ({
        title: e.title || `象限 ${i + 1}`,
        tag: e.tag || tags[i],
        highlight: i === 0,
        tone: tones[i],
        items: String(e.detail || e.title || '核心事项').split(/[；;。\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, 3),
      })),
    };
  } else if (targetKind === 'risks') {
    const levels = ['high', 'medium', 'low', 'low'];
    page.risks = {
      title: heading || '重点风险识别与应对预案',
      items: entries.slice(0, 5).map((e, i) => ({
        level: ['high', 'medium', 'low'].includes(e.tag) ? e.tag : levels[i] || 'low',
        risk: e.title || `关键卡点 ${i + 1}`,
        mitigation: e.detail || '建立专项预案与双周复盘机制',
        ...(e.metric ? { owner: e.metric } : {}),
      })),
    };
  } else if (targetKind === 'specCard') {
    page.specCard = {
      title: heading || '项目核心要素档案',
      items: entries.slice(0, 6).map((e, i) => ({
        label: e.title || `要素 ${i + 1}`,
        value: e.detail || e.metric || '-',
      })),
    };
  } else if (targetKind === 'orbit') {
    page.orbit = {
      title: heading || '核心增长飞轮与正循环',
      center: {
        title: extracted.centerTitle || (page.focus || '核心引擎'),
        sub: '协同驱动闭环',
      },
      nodes: entries.slice(0, 6).map((e, i) => ({
        title: e.title || `环节 ${i + 1}`,
        detail: e.detail || '',
        ...(e.metric ? { metric: e.metric } : {}),
      })),
    };
  }
  if (Array.isArray(page.order)) {
    delete page.order;
  }
  return page;
}

export function switchRoadmapComponent(rawPage, targetKind, customStages = null, customHeading = null) {
  const page = structuredClone(rawPage);
  const extracted = extractRoadmapStages(page);
  const stages = (customStages || extracted.stages).filter((s) => s && (s.title || s.label));
  const heading = customHeading ?? (extracted.heading || '阶段推进规划');
  for (const k of ['periods', 'periodsHeading', 'okr', 'gantt']) delete page[k];
  if (!stages.length) return page;

  if (targetKind === 'periods') {
    page.periodsHeading = heading;
    page.periods = stages.map((s, i) => ({
      label: s.label || `阶段 ${i + 1}`,
      title: s.title || `里程碑 ${i + 1}`,
      points: String(s.detail || s.title || '推进关键节点落地').split(/[；;。\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 3),
    }));
  } else if (targetKind === 'okr') {
    const kl = typeof page.keyLine === 'string' ? page.keyLine : (page.keyLine?.text || heading);
    page.okr = {
      title: heading,
      objective: {
        badge: 'OBJECTIVE',
        title: extracted.objectiveTitle || kl.slice(0, 26),
        pct: 100,
      },
      keyResults: stages.slice(0, 5).map((s, i) => ({
        kr: s.label || `KR${i + 1}`,
        title: s.title || `关键结果 ${i + 1}`,
        target: s.detail || '按期高质量达成',
        pct: s.pct ?? Math.max(65, 100 - i * 10),
      })),
    };
  } else if (targetKind === 'gantt') {
    const cols = extracted.columns?.length >= 3
      ? extracted.columns
      : stages.map((s, i) => s.label || `阶段${i + 1}`);
    const colCount = Math.max(3, cols.length);
    const paddedCols = cols.length >= 3 ? cols : ['阶段一', '阶段二', '阶段三', '阶段四'].slice(0, colCount);
    page.gantt = {
      title: heading,
      columns: paddedCols,
      lanes: stages.slice(0, 6).map((s, i) => {
        const start = Math.min(paddedCols.length, i + 1);
        const end = Math.min(paddedCols.length, Math.max(start, start + 1));
        return {
          name: s.label || `主线 ${i + 1}`,
          task: s.title || `关键任务 ${i + 1}`,
          start,
          end,
          status: s.status || (i === 0 ? 'done' : i === 1 ? 'active' : 'plan'),
          owner: s.detail ? String(s.detail).slice(0, 18) : '',
        };
      }),
    };
  }
  if (Array.isArray(page.order)) {
    delete page.order;
  }
  return page;
}

/**
 * Inspect a raw/normalized outline page and recommend higher-expressiveness semantic components
 * when plain `items` or `data` carry clear structural signals.
 */
export function recommendSemanticUpgrades(page) {
  if (!page || ['cover', 'section', 'closing'].includes(page.role)) return [];
  const recs = [];
  const kl = typeof page.keyLine === 'string' ? page.keyLine : (page.keyLine?.text || '');
  const items = asList(page.items);
  const data = asList(page.data);

  if (items.length >= 2 && !page.diagnosis && !page.pyramid && !page.matrix && !page.risks && !page.orbit && !asList(page.flows).length) {
    const blob = [kl, page.itemsHeading || '', ...items.map((it) => `${it.title || ''} ${it.detail || ''}`)].join(' ');
    if (/风险|隐患|预警|预案|兜底|卡点/.test(blob)) {
      recs.push({ slot: 'narrative', from: 'items', to: 'risks', label: '风险预案条 (risks)', reason: '识别到风险/卡点与应对语境' });
    } else if (/问题|痛点|不足|差距|症结/.test(blob) && /原因|归因|根因|解法|对策|措施|改进|优化/.test(blob)) {
      recs.push({ slot: 'narrative', from: 'items', to: 'diagnosis', label: '三联诊断卡 (diagnosis)', reason: '识别到「问题→归因→解法」复盘闭环信号' });
    } else if (/飞轮|闭环|正循环|回流|生态循环/.test(blob) && items.length >= 3) {
      recs.push({ slot: 'narrative', from: 'items', to: 'orbit', label: '增长飞轮图 (orbit)', reason: '识别到循环飞轮与闭环增长关系' });
    } else if (/底座|中台|顶层|分层|架构|L1|L2|愿景/.test(blob) && items.length >= 3) {
      recs.push({ slot: 'narrative', from: 'items', to: 'pyramid', label: '金字塔分层栈 (pyramid)', reason: '识别到自顶向下或底座支撑层级关系' });
    } else if ((/象限|矩阵|P0|P1|优先级/.test(blob) || items.length === 4) && /重点|优先|策略|分类/.test(blob)) {
      recs.push({ slot: 'narrative', from: 'items', to: 'matrix', label: '2×2 四象限 (matrix)', reason: '识别到 4 维优先级或分类定位结构' });
    } else if (/步骤|链路|第一|首先|随后|最终|环节/.test(blob) && items.length >= 3) {
      recs.push({ slot: 'narrative', from: 'items', to: 'flows', label: '步骤闭环流 (flows)', reason: '识别到先后推进链路关系' });
    }
  }

  if (data.length >= 2 && !page.gauges && !page.rankList && !page.breakdown && !page.tracker) {
    const allPct = data.every((d) => String(d.unit || '').trim() === '%' || /%$/.test(String(d.value || '')));
    const blob = [kl, ...data.map((d) => d.label || '')].join(' ');
    if (allPct && /达成|完成率|覆盖率|渗透率|合格率|留存率/.test(blob)) {
      recs.push({ slot: 'metric', from: 'data', to: 'gauges', label: '环形达成率仪表 (gauges)', reason: '多项百分比达成率适合用圆弧仪表直观呈现' });
    } else if (data.length >= 3 && /占比|构成|份额|拆解|分布/.test(blob)) {
      recs.push({ slot: 'metric', from: 'data', to: 'breakdown', label: '分段占比条 (breakdown)', reason: '多项构成分布适合用分段占比卡呈现总量与份额' });
    } else if (data.length >= 3 && /排行|排名|TOP|梯队|各区|各部|渠道/.test(blob)) {
      recs.push({ slot: 'metric', from: 'data', to: 'rankList', label: 'TOP 排行榜 (rankList)', reason: '多部门/渠道横向对比适合用进度排行条' });
    }
  }

  return recs;
}

function buildSingleSlideScaffold(page, slideId, palette, deckTitle = '工作汇报') {
  const zones = [];
  const regions = [];
  const addZone = (id, role = 'evidence') => {
    if (zones.some((z) => z.id === id)) return;
    zones.push({ id, role, bounds: [96, 146, 1728, 864] });
    regions.push({ zoneId: id, role, bindings: [] });
  };
  const role = page.role || 'summary';
  const klObj = typeof page.keyLine === 'string'
    ? { text: page.keyLine, source: 'quoted', from: 'outline' }
    : (page.keyLine || { text: page.name || page.title || '核心结论', source: 'quoted', from: 'outline' });

  if (role === 'cover') {
    addZone('cover', 'focus');
    if (asList(page.data).length) addZone('metrics', 'data');
    if (asList(page.photos).length) addZone('photos', 'media');
  } else if (role === 'section' || role === 'closing') {
    addZone(role, 'focus');
    if (asList(page.data).length) addZone('metrics', 'data');
    if (asList(page.items).length) addZone('items', 'evidence');
    if (asList(page.photos).length) addZone('photos', 'media');
  } else {
    if (asList(page.data).length) addZone('metrics', 'data');
    if (asList(page.items).length) addZone('items', 'evidence');
    if (page.table) addZone('table', 'data');
    if (Array.isArray(page.tables)) page.tables.forEach((_, ti) => addZone(`table-${ti + 1}`, 'data'));
    if (page.compare) addZone('compare', 'evidence');
    if (page.breakdown) addZone('breakdown', 'data');
    if (page.funnel) addZone('funnel', 'data');
    if (page.hub) addZone('hub', 'flow');
    if (page.matrix) addZone('matrix', 'evidence');
    if (page.diagnosis) addZone('diagnosis', 'evidence');
    if (page.tracker) addZone('tracker', 'data');
    if (page.featureMatrix) addZone('featureMatrix', 'data');
    if (page.gauges) addZone('gauges', 'data');
    if (page.pyramid) addZone('pyramid', 'flow');
    if (page.gantt) addZone('gantt', 'flow');
    if (page.quotes) addZone('quotes', 'evidence');
    if (page.barChart) addZone('barChart', 'data');
    if (page.lineChart) addZone('lineChart', 'data');
    if (page.rankList) addZone('rankList', 'data');
    if (page.execBrief) addZone('execBrief', 'data');
    if (page.orbit) addZone('orbit', 'flow');
    if (page.iceberg) addZone('iceberg', 'evidence');
    if (page.radar) addZone('radar', 'data');
    if (page.specCard) addZone('specCard', 'evidence');
    if (page.okr) addZone('okr', 'flow');
    if (page.risks) addZone('risks', 'evidence');
    if (page.dualTrack) addZone('dualTrack', 'flow');
    if (asList(page.periods).length) addZone('periods', 'flow');
    if (Array.isArray(page.flows)) page.flows.forEach((_, fi) => addZone(`flow-${fi + 1}`, 'flow'));
    if (Array.isArray(page.chains)) page.chains.forEach((_, ci) => addZone(`chain-${ci + 1}`, 'flow'));
    if (Array.isArray(page.statements)) {
      page.statements.forEach((st, si) => addZone(st.id || `statement-${si + 1}`, 'note'));
    }
    if (asList(page.photos).length) addZone('photos', 'media');
  }

  const normalizedPage = { ...page, id: slideId, role, keyLine: klObj };
  const slidePlan = {
    slideId,
    role,
    readerTask: page.readerTask || `理解${klObj.text}`,
    keyLine: klObj,
    requiredRefs: [],
    visualDecision: {
      pattern: 'free',
      focus: { elementId: 'title', text: page.focus || klObj.text },
      layout: '确定性组版',
      zones,
    },
    regions,
  };

  return {
    normalizedPage,
    deck: {
      requirements: { projectId: 'live-recompose', title: deckTitle, audience: '管理层', goal: deckTitle, scope: 'full', scenario: 'management-report' },
      designChoice: { layoutEngine: 'dawang-authored-v1', styleId: 'authored/custom', appearance: { palette } },
      contentPlan: {
        scenario: 'management-report',
        audience: '管理层',
        purpose: deckTitle,
        nodes: { [`${slideId}:title`]: { text: klObj.text, kind: 'headline', importance: 'required' } },
        slides: [slidePlan],
        throughLine: deckTitle,
        ruleChecklist: { scenario: 'management-report', items: {} },
      },
      media: { entries: [] },
      sources: { entries: [{ sourceId: 'outline', kind: 'outline', label: deckTitle }] },
      slides: [],
    },
  };
}

function primeSlideImageSizes(page, slide, resolveAssetUrl) {
  for (const el of asList(slide?.elements)) {
    if (el?.type === 'image' && el.src && Array.isArray(el.naturalSize) && el.naturalSize[0] > 0 && el.naturalSize[1] > 0) {
      registerImageSize(el.src, { width: el.naturalSize[0], height: el.naturalSize[1] });
    }
  }
  for (const ph of asList(page?.photos)) {
    if (!ph?.src) continue;
    if (Array.isArray(ph.naturalSize) && ph.naturalSize[0] > 0) {
      registerImageSize(ph.src, { width: ph.naturalSize[0], height: ph.naturalSize[1] });
      continue;
    }
    const resolved = typeof resolveAssetUrl === 'function' ? resolveAssetUrl(ph.src) : ph.src;
    if (typeof resolved === 'string' && resolved.startsWith('data:image/')) {
      const m = /^data:image\/[a-zA-Z0-9.+-]+;base64,/.exec(resolved);
      if (m && typeof atob === 'function') {
        try {
          const b64 = resolved.slice(m[0].length, m[0].length + 90000).replace(/\s+/g, '');
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const sz = readImageBytesSize(bytes);
          if (sz?.width > 0 && sz?.height > 0) {
            registerImageSize(ph.src, sz);
          }
        } catch {
          // Fallback ratio handled by imageSize()
        }
      }
    }
  }
}

/**
 * Re-run the deterministic layout engine + multi-variant builder on a SINGLE slide in < 25ms!
 * Works identically in both Node and offline Browser!
 */
export async function recomposeSingleSlide({
  semanticPage,
  project,
  slideId,
  resolveAssetUrl = null,
}) {
  const rawSlides = asList(project?.slides);
  const byId = new Map(rawSlides.map((s) => [s.slideId, s]));
  const deleted = new Set(project?.editorState?.deletedSlides || []);
  const orderIds = project?.editorState?.slideOrder?.length
    ? [...new Set([...project.editorState.slideOrder, ...rawSlides.map((s) => s.slideId)])]
    : rawSlides.map((s) => s.slideId);
  const activeSlides = orderIds.filter((id) => byId.has(id) && !deleted.has(id)).map((id) => byId.get(id));
  const slides = activeSlides.length ? activeSlides : rawSlides;
  const idx = Math.max(0, slides.findIndex((s) => s.slideId === slideId));
  const currentSlide = slides[idx] || rawSlides.find((s) => s.slideId === slideId);
  const prevLayoutId = currentSlide?.activeLayoutId;
  primeSlideImageSizes(semanticPage, currentSlide, resolveAssetUrl);

  const rawPal = project?.designChoice?.appearance?.palette || project?.designChoice?.appearance?.paletteId || 'blue-gold';
  const resolvedPalette = typeof rawPal === 'string' ? reportPalette(rawPal) : rawPal;
  const deckTitle = project?.requirements?.title || '工作汇报';
  const existingFooterEl = currentSlide?.elements?.find((e) => e.id === 'src')
    || rawSlides.flatMap((s) => s.elements || []).find((e) => e.id === 'src');
  const footerText = existingFooterEl?.text ? String(existingFooterEl.text).replace(/^来源：/, '') : deckTitle;

  const cleanedSemantic = structuredClone(semanticPage);
  if (cleanedSemantic.role === 'cover' || cleanedSemantic.role === 'section') {
    delete cleanedSemantic.data;
  }

  // Derive full-deck navigation context (page numbers, section count, segmented nav tabs)
  const isSectionSlide = (sl, sem) =>
    (sem?.role ? sem.role === 'section' : Boolean(sl?.elements?.some((e) => e.id === 'sec-panel' || e.id === 'sec-watermark')));
  const derivedSections = [];
  let sectionNo = 0;
  let sectionBefore = 0;
  slides.forEach((sl, si) => {
    const sem = sl.slideId === slideId ? cleanedSemantic : sl.semanticPage;
    if (isSectionSlide(sl, sem)) {
      const secName = String(
        sem?.name
        || sem?.keyLine?.text
        || sem?.keyLine
        || sl.elements?.find((e) => e.id === 'sec-name' || e.id === 'title')?.text
        || `章节${derivedSections.length + 1}`
      ).replace(/^[0-9０-９一二三四五六七八九十]+[、.．\s]+/, '');
      derivedSections.push(`${String(derivedSections.length + 1).padStart(2, '0')} ${secName.slice(0, 8)}`);
      if (si <= idx) sectionBefore++;
      if (sl.slideId === slideId) sectionNo = sectionBefore;
    }
  });
  const totalCount = Math.max(1, slides.length);
  const deckContext = {
    pageNo: idx + 1,
    total: totalCount,
    ...(cleanedSemantic.role === 'section' ? { sectionNo: Math.max(1, sectionNo) } : {}),
    ...(derivedSections.length >= 2 ? { sections: derivedSections, sectionIndex: Math.max(0, sectionBefore - 1) } : {}),
  };

  const { normalizedPage, deck } = buildSingleSlideScaffold(cleanedSemantic, slideId, resolvedPalette, deckTitle);
  const singleOutline = {
    title: deckTitle,
    ...(derivedSections.length >= 2 ? { sections: derivedSections } : {}),
    pages: [normalizedPage],
  };

  const measurer = createFastMeasurer();
  try {
    await composeReportDeck({
      outline: singleOutline,
      deck,
      palette: resolvedPalette,
      measurer,
      footer: footerText,
      baseDir: '',
      deckContext,
    });
    attachLayoutVariants({
      deck,
      outline: singleOutline,
      palette: resolvedPalette,
      footer: footerText,
      baseDir: '',
      deckContext,
    });
  } finally {
    await measurer.close();
  }

  const builtSlide = deck.slides[0];
  const pageNumStr = `${String(idx + 1).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`;
  const patchPageNumbers = (els) =>
    asList(els).map((e) => {
      if (e.id === 'no' || e.id === 'num') return { ...e, text: pageNumStr };
      if (/^v-.*-ft-r$/.test(e.id || '')) return { ...e, text: `${idx + 1} / ${totalCount}` };
      if (/^v-split-spg$/.test(e.id || '')) return { ...e, text: `${idx + 1} / ${totalCount}` };
      if (e.id === 'eyebrow' && typeof e.text === 'string' && /·\s*01$/.test(e.text)) {
        return { ...e, text: e.text.replace(/·\s*01$/, `· ${String(idx + 1).padStart(2, '0')}`) };
      }
      return e;
    });

  const finalVariants = asList(builtSlide.layoutVariants).map((v) => ({
    ...v,
    elements: patchPageNumbers(v.elements),
  }));
  let finalActiveId = builtSlide.activeLayoutId || 'classic';
  let finalElements = patchPageNumbers(builtSlide.elements);
  if (cleanedSemantic.stage !== 'dark' && prevLayoutId && prevLayoutId !== finalActiveId) {
    const preservedVar = finalVariants.find((v) => v.id === prevLayoutId);
    if (preservedVar) {
      finalActiveId = preservedVar.id;
      finalElements = structuredClone(preservedVar.elements);
    }
  }

  return {
    elements: finalElements,
    layoutVariants: finalVariants,
    activeLayoutId: finalActiveId,
    semanticPage: structuredClone(normalizedPage),
    headlineText: normalizedPage.keyLine?.text || '',
  };
}
