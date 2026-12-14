// Authoring review only. Never create a second saved deck or rewrite speaker copy.
const filled = x => typeof x === 'string' && x.trim().length > 0;
const positive = x => Number.isFinite(x) && x > 0;
const canonical = s => String(s ?? '').replace(/[\s，。！？、,.!?]/gu, '');
const spoken = new Set(['必讲', '略讲']);

// Match literal excerpts, never a suffix of 168, 1,068 or 0.68.
function matchesEvidence(body, evidence) {
  const excerpts = Array.isArray(evidence) ? evidence : [evidence];
  return excerpts.length > 0 && excerpts.every(raw => {
    if (!filled(raw)) return false;
    const part = raw.trim();
    for (let i = body.indexOf(part); i >= 0; i = body.indexOf(part, i + 1)) {
      if (/^\d/.test(part) && /(?:\d[.,]?|[-+])$/.test(body.slice(0, i))) continue;
      if (/\d$/.test(part) && /^(?:[.,]?\d|[%％])/.test(body.slice(i + part.length))) continue;
      return true;
    }
    return false;
  });
}

export function reviewReportPlan(outline, pages, bodyText, warnings) {
  const plan = outline.reportPlan;
  if (plan === undefined) return;
  let blocked = false;
  function flag(code, message, page = 'deck', stop = false) {
    blocked ||= stop;
    warnings.push({ page, code: 'plan-' + code, message });
  }
  for (const key of ['audience', 'goal', 'throughLine', 'openingLine']) {
    if (!filled(outline[key])) flag('context', '请补充 ' + key);
  }
  const required = new Set(Array.isArray(plan?.required) ? plan.required : []);
  const materials = Array.isArray(plan?.materials) ? plan.materials : [];
  if (!Array.isArray(plan?.required) || !materials.length || !pages.length) {
    flag('material', '需要材料清单、必讲 ID 数组和正文页', 'deck', true);
  }
  const byPage = new Map(pages.map((p,i) => [p.id, bodyText(outline.pages[i])]));
  if (byPage.size !== pages.length) flag('destination', '页 ID 重复，无法定位材料', 'deck', true);
  const seen = new Set(), covered = new Set(), cited = new Set();
  for (const m of materials) {
    if (!filled(m?.id) || seen.has(m.id) || !['必讲','略讲','备查','舍弃'].includes(m.use)) {
      flag('material', '材料 ID 缺失、重复或去向无效：' + (m?.id ?? '未命名'), 'deck', true);
      continue;
    }
    seen.add(m.id);
    if (!filled(m.reason) || !filled(m.source)) flag('material', m.id + ' 缺来源或取舍理由');
    if (!spoken.has(m.use)) {
      if (m.page || m.evidence) flag('destination', m.id + ' 标为' + m.use + '，却仍指向正文');
      continue;
    }
    const must = m.use === '必讲';
    if (!byPage.has(m.page)) {
      flag('destination', m.id + ' 未指向有效页', 'deck', must);
      continue;
    }
    if (!matchesEvidence(byPage.get(m.page), m.evidence)) {
      flag('evidence', m.id + ' 正文未匹配证据片段：' + (m.evidence ?? '未填'), m.page, must);
      continue;
    }
    cited.add(m.page);
    if (must) covered.add(m.id);
  }
  for (const id of required) {
    if (!covered.has(id)) flag('required', '必讲未落实：' + id, 'deck', true);
  }

  const titles = new Map(), claims = new Map();
  let total = 0, timed = true;
  const sequence = pages.map((p,i) => {
    const talk = outline.pages[i].talk ?? {};
    const last = i === pages.length - 1;
    const transition = last ? 'action' : 'bridge';
    if (!['cover','section','closing'].includes(p.role) && !cited.has(p.id)) {
      flag('orphan', '未关联有效的正文证据', p.id);
    }
    for (const [key,value] of Object.entries({ title:p.keyLine, readerTask:p.readerTask,
      evidenceReason:p.evidenceReason, chapter:talk.chapter, claim:talk.claim })) {
      if (!filled(value)) flag('context', '请补充 ' + key, p.id);
    }
    if (!filled(talk[transition])) flag(transition, last ? '缺少结尾行动' : '缺少到下一页的口播', p.id);
    for (const [map,key] of [[titles,canonical(p.keyLine)], [claims,talk.claim]]) {
      if (!key) continue;
      if (map.has(key)) flag('repeat', '与 ' + map.get(key) + ' 重复，检查是否增加了新的判断', p.id);
      else map.set(key,p.id);
    }
    const copy = [i === 0 && outline.openingLine, p.keyLine, byPage.get(p.id), talk[transition]].join(' ');
    if (/导致|造成|带动|得益于|归因于|因此|从而|正是因为/.test(copy)) {
      flag('cause', '复核因果词，检查机制与对照证据，必要时改为待验证假设', p.id);
    }
    if (positive(talk.seconds)) total += talk.seconds;
    else {
      timed = false;
      flag('timing', '逐页时间应为正秒数', p.id);
    }
    return { page:p.id, chapter:talk.chapter, title:p.keyLine, seconds:talk.seconds,
      endSeconds:timed ? total : null, [transition]:talk[transition] };
  });
  const budget = plan?.budgetSeconds;
  const remaining = timed && positive(budget) ? budget - total : null;
  if (budget !== undefined && !positive(budget)) flag('budget', '时长应为正秒数');
  if (remaining !== null && remaining < 0) flag('budget', '超时 ' + -remaining + ' 秒，先压缩略讲，保留决策与行动');
  return { blocked, required:[...required], covered:[...covered], materials, sequence,
    budgetSeconds:budget, totalSeconds:timed ? total : null, remainingSeconds:remaining };
}

export function planMarkdown(outline, plan) {
  if (!plan) return [];
  const lines = ['## 标题顺读与时间安排', '', '主线 · ' + (outline.throughLine ?? '待补'),
    '','开场 · ' + (outline.openingLine ?? '待补'), '',
    '计划 ' + (plan.totalSeconds ?? '待补') + ' 秒，预算 ' + (plan.budgetSeconds ?? '未指定') +
    '，余量 ' + (plan.remainingSeconds ?? '未计算') + '。未实测口播。', ''];
  for (const [i,p] of plan.sequence.entries()) {
    lines.push(`${i+1}. **${p.chapter ?? '待补'} · ${p.title}**（${p.page}，${p.seconds ?? '?'} 秒，累计 ${p.endSeconds ?? '?'} 秒）`,
      '   - ' + (i === plan.sequence.length-1 ? '行动' : '衔接') + ' · ' + (p.action ?? p.bridge ?? '待补'));
  }
  lines.push('', '## 材料去向', '', plan.blocked ? '**暂停构建，见预检提示**' : '请人工复核证据含义与前后关系。', '',
    '|材料|来源|去向|页|正文片段|理由|','|---|---|---|---|---|---|');
  for (const m of plan.materials) {
    lines.push('|' + [m?.id,m?.source,m?.use,m?.page,m?.evidence,m?.reason]
      .map(x => String(x ?? '—').replaceAll('|','｜').replace(/\s+/g,' ')).join('|') + '|');
  }
  return [...lines,''];
}
