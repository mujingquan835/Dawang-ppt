// Isomorphic bidirectional sync between canvas element edits, slide.layoutVariants, and slide.semanticPage.
// Zero Node dependencies so it runs identically in Node tests and the offline browser editor.

const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const asList = (v) => (Array.isArray(v) ? v : []);

const HEADLINE_IDS = new Set([
  'title',
  'v-modern-title',
  'v-bento-title',
  'v-split-stitle',
  'v-exec-title',
]);

const COVER_NAME_IDS = new Set(['cover-name', 'cv-bento-nm', 'cv-min-nm', 'cv-dark-nm']);
const COVER_SUB_IDS = new Set(['cover-subtitle', 'cv-bento-sub', 'cv-min-sub', 'cv-dark-sub']);
const COVER_EY_IDS = new Set(['cover-eyebrow', 'cv-bento-ey', 'cv-min-ey-tx', 'cv-dark-ey-tx']);
const COVER_NOTE_IDS = new Set(['cover-note', 'cv-bento-nt', 'cv-min-nt', 'cv-dark-nt']);

const SEC_NAME_IDS = new Set(['sec-name', 'sc-light-title', 'sc-bento-title', 'sc-dark-title']);
const SEC_LEAD_IDS = new Set(['sec-lead', 'sc-light-lead', 'sc-bento-lead', 'sc-dark-lead']);
const SEC_EY_IDS = new Set(['sec-ey-tx', 'sc-light-ey-tx', 'sc-bento-ey', 'sc-dark-ey-tx']);

const CL_NAME_IDS = new Set(['cl-name', 'cl-min-title', 'cl-bento-title', 'cl-dark-title']);
const CL_SUB_IDS = new Set(['cl-sub', 'cl-min-sub', 'cl-bento-sub', 'cl-dark-sub']);
const CL_EY_IDS = new Set(['cl-ey-tx', 'cl-min-ey-tx', 'cl-bento-ey', 'cl-dark-ey-tx']);
const CL_NOTE_IDS = new Set(['cl-note', 'cl-min-nt', 'cl-bento-nt', 'cl-dark-nt']);

const SKIP_SEM_KEYS = new Set([
  'id', 'role', 'stage', 'tone', 'status', 'fit', 'src', 'source', 'from',
  'kind', 'type', 'shape', 'mode', 'figureStyle', 'itemStyle', 'figureForm',
  'itemForm', 'breakdownStyle', 'funnelStyle', 'hubStyle', 'matrixStyle',
  'diagnosisStyle', 'trackerStyle', 'featureMatrixStyle', 'gaugesStyle',
  'pyramidStyle', 'ganttStyle', 'quotesStyle', 'barChartStyle', 'lineChartStyle',
  'rankListStyle', 'execBriefStyle', 'orbitStyle', 'icebergStyle', 'radarStyle',
  'specCardStyle', 'okrStyle', 'risksStyle', 'dualTrackStyle', 'compareStyle',
  'periodsStyle', 'flowStyle', 'navTabs', 'palette', 'focal', 'crop', 'order',
]);

export function plainElementText(el) {
  if (!el) return '';
  if (Array.isArray(el.runs) && el.runs.length) {
    return el.runs.map((r) => String(r?.text ?? '')).join('');
  }
  return String(el.text ?? '');
}

function stripNumberPrefix(s) {
  return String(s || '').replace(/^\s*(?:0?\d{1,2})\s{1,3}/, '').trim();
}

function splitValUnitText(rawText) {
  const s = String(rawText ?? '').trim();
  const m = /^([+\-−]?\d[\d,.]*)\s*([%％a-zA-Z\u4e00-\u9fff]+)?$/.exec(s);
  if (m) return { value: m[1], unit: (m[2] || '').replace('％', '%') };
  return { value: s, unit: '' };
}

function setKeyLine(sem, nextText) {
  if (sem.keyLine && typeof sem.keyLine === 'object') {
    sem.keyLine = { ...sem.keyLine, text: nextText };
  } else {
    sem.keyLine = nextText;
  }
}

function updateElementTextKeepingFocus(targetEl, newText, focusWord = '') {
  const next = String(newText ?? '');
  targetEl.text = next;
  if (!Array.isArray(targetEl.runs) || !targetEl.runs.length) return;
  const f = String(focusWord || '').trim();
  if (f && next.includes(f)) {
    const baseStyle = targetEl.runs[0]?.style || {};
    const focusRun = targetEl.runs.find((r) => String(r?.text || '').trim() === f) || targetEl.runs[Math.min(1, targetEl.runs.length - 1)];
    const focusStyle = focusRun?.style || baseStyle;
    const idx = next.indexOf(f);
    const nextRuns = [];
    if (idx > 0) nextRuns.push({ text: next.slice(0, idx), style: { ...baseStyle } });
    nextRuns.push({ text: f, style: { ...focusStyle } });
    if (idx + f.length < next.length) nextRuns.push({ text: next.slice(idx + f.length), style: { ...baseStyle } });
    targetEl.runs = nextRuns;
  } else if (targetEl.runs.length === 1) {
    targetEl.runs = [{ ...targetEl.runs[0], text: next }];
  } else {
    delete targetEl.runs;
  }
}

function syncSpecialFieldAcrossVariants(variants, activeLayoutId, groupSet, newText, focusWord = '') {
  for (const v of variants) {
    if (!v || v.id === activeLayoutId || !Array.isArray(v.elements)) continue;
    for (const el of v.elements) {
      if (el?.type === 'text' && groupSet.has(el.id)) {
        updateElementTextKeepingFocus(el, newText, focusWord);
      }
    }
  }
}

// Older elements may lack a field binding. An ambiguous old string is not a key.
function replaceUniqueSemanticText(root, oldText, newText, protectGrid) {
  const matches = [];
  function visit(node) {
    for (const [key, value] of Object.entries(node)) {
      if (protectGrid && node===root && (key==='table' || key==='barChart')) continue;
      if (SKIP_SEM_KEYS.has(key) || ['readerTask', 'evidenceReason', 'selectionNote'].includes(key)) continue;
      if (value && typeof value === 'object') visit(value);
      else if ((typeof value === 'string' || typeof value === 'number') && String(value).trim() === oldText) {
        matches.push([node, key]);
      }
    }
  }
  visit(root);
  if (matches.length === 1) {
    const [node, key] = matches[0];
    const numeric = newText.replace(/,/g, '');
    node[key] = typeof node[key] === 'number' && /^-?\d+(?:\.\d+)?$/.test(numeric) ? Number(numeric) : newText;
  }
  return matches.length;
}

// Renderer IDs identify the same source metric even when a layout promotes or reorders it.
function metricField(id, elements, page) {
  const data = asList(page?.data);
  const lead = Math.max(0, data.findIndex(d => d.highlight));
  const target = data.findIndex(d => d.target != null);
  const ordinary = /^m-(value|label)-(\d+)$/.exec(id);
  if (ordinary) {
    let index = Number(ordinary[2]) - 1;
    if (target >= 0 && index >= target && elements.some(e => e.id === 'm-cp-after-value')) index++;
    return { index, field: ordinary[1] };
  }
  if (id === 'm-cp-after-value' || id === 'm-cp-after-label') {
    return { index: target, field: id.endsWith('value') ? 'value' : 'label' };
  }
  if (['v-bento-hval', 'v-bento-hlbl', 'v-split-skv', 'v-split-skl'].includes(id)) {
    return { index: lead, field: /hval$|skv$/.test(id) ? 'value' : 'label' };
  }
  const card = /^(v-modern-kpi|v-bento-rkpi|v-(?:split|exec)-pg|(?:cv|sc|cl)-[a-z]+-pills)-(lbl|val)-(\d+)$/.exec(id);
  if (!card) return null;
  let index = Number(card[3]);
  if (card[1] === 'v-bento-rkpi' && elements.some(e => e.id === 'v-bento-hval') && index >= lead) index++;
  return { index, field: card[2] === 'lbl' ? 'label' : 'value' };
}

export function syncTextEditAcrossSlide(slide, elementId, oldText, newText) {
  if (!slide) return;
  const oldTrim = String(oldText ?? '').trim();
  const newStr = String(newText ?? '');
  const newTrim = newStr.trim();
  const sem = slide.semanticPage;
  const role = sem?.role || 'summary';
  const focusWord = sem?.focus || '';
  const variants = Array.isArray(slide.layoutVariants) ? slide.layoutVariants : [];
  const activeId = slide.activeLayoutId || variants[0]?.id;

  const elements = slide.elements || [];
  const binding = metricField(elementId, elements, sem);
  if (binding && sem?.data?.[binding.index]) {
    const datum = sem.data[binding.index];
    if (binding.field === 'label') datum.label = newStr;
    else {
      const parsed = splitValUnitText(newStr);
      datum.value = parsed.value;
      if (parsed.unit) datum.unit = parsed.unit;
      else delete datum.unit;
    }
    for (const group of [elements, ...variants.filter(v => v.id !== activeId).map(v => v.elements || [])]) {
      for (const el of group) {
        if (el.type !== 'text' || (group === elements && el.id === elementId)) continue;
        const other = metricField(el.id, group, sem);
        if (other?.index === binding.index && other.field === binding.field) updateElementTextKeepingFocus(el, newStr, focusWord);
      }
    }
    const active = variants.find(v => v.id === activeId);
    if (active) active.elements = clone(elements);
    return;
  }

  // Keep current active variant snapshot up-to-date first
  const curVar = variants.find((v) => v.id === activeId);
  if (curVar && Array.isArray(slide.elements)) {
    curVar.elements = clone(slide.elements);
  }

  // 1. Update semanticPage
  if (sem) {
    if (role === 'cover') {
      if (COVER_NAME_IDS.has(elementId)) sem.name = newStr;
      else if (elementId === 'title') setKeyLine(sem, newStr);
      else if (COVER_SUB_IDS.has(elementId)) {
        if (sem.subtitle) sem.subtitle = newStr;
        else setKeyLine(sem, newStr);
      } else if (COVER_EY_IDS.has(elementId)) sem.eyebrow = newStr;
      else if (COVER_NOTE_IDS.has(elementId)) sem.note = newStr;
    } else if (role === 'section') {
      if (SEC_NAME_IDS.has(elementId) || (elementId === 'title' && !sem.name)) {
        if (sem.name != null) sem.name = newStr;
        else setKeyLine(sem, newStr);
      } else if (SEC_LEAD_IDS.has(elementId) || elementId === 'title') {
        setKeyLine(sem, newStr);
      } else if (SEC_EY_IDS.has(elementId)) {
        if (sem.part) sem.part = newStr;
        else sem.eyebrow = newStr;
      }
    } else if (role === 'closing') {
      if (CL_NAME_IDS.has(elementId) || (elementId === 'title' && !sem.name)) {
        if (sem.name != null) sem.name = newStr;
        else setKeyLine(sem, newStr);
      } else if (CL_SUB_IDS.has(elementId) || elementId === 'title') {
        setKeyLine(sem, newStr);
      } else if (CL_EY_IDS.has(elementId)) sem.eyebrow = newStr;
      else if (CL_NOTE_IDS.has(elementId)) sem.note = newStr;
    } else {
      // Content slide
      if (HEADLINE_IDS.has(elementId)) {
        if ((sem.table || sem.barChart) && sem.title === oldTrim) sem.title = newStr;
        setKeyLine(sem, newStr);
      } else if (elementId === 'eyebrow' || /^v-.*-ey-tx$/.test(elementId)) {
        sem.eyebrow = newStr;
      } else {
        let handled = false;
        const mLbl = /^(?:m-label-|v-.*-kpi.*-lbl-)(\d+)$/.exec(elementId);
        if (mLbl && Array.isArray(sem.data)) {
          const idx = Number(mLbl[1]) - 1;
          if (sem.data[idx]) { sem.data[idx].label = newStr; handled = true; }
        }
        const mVal = /^(?:m-value-|v-.*-kpi.*-val-)(\d+)$/.exec(elementId);
        if (!handled && mVal && Array.isArray(sem.data)) {
          const idx = Number(mVal[1]) - 1;
          if (sem.data[idx]) {
            const parsed = splitValUnitText(newStr);
            sem.data[idx].value = parsed.value;
            if (parsed.unit) sem.data[idx].unit = parsed.unit;
            else if (sem.data[idx].unit && !newStr.includes(sem.data[idx].unit)) delete sem.data[idx].unit;
            handled = true;
          }
        }
        const mItTitle = /^(?:acts|sec-item|cl-it)-title-(\d+)$/.exec(elementId);
        if (!handled && mItTitle && Array.isArray(sem.items)) {
          const idx = Number(mItTitle[1]) - 1;
          if (sem.items[idx]) { sem.items[idx].title = newStr; handled = true; }
        }
        const mItDet = /^(?:acts|sec-item|cl-it)-detail-(\d+)$/.exec(elementId);
        if (!handled && mItDet && Array.isArray(sem.items)) {
          const idx = Number(mItDet[1]) - 1;
          if (sem.items[idx]) { sem.items[idx].detail = newStr; handled = true; }
        }
        if (!handled && oldTrim) {
          // Never interpret an unrelated free text edit as a bound cell change.
          const protectGrid = elements.some(e=>e.tableGrid || e.barGrid);
          if (!replaceUniqueSemanticText(sem, oldTrim, newTrim, protectGrid)) {
            const strippedOld = stripNumberPrefix(oldTrim);
            if (strippedOld && strippedOld !== oldTrim) {
              replaceUniqueSemanticText(sem, strippedOld, stripNumberPrefix(newTrim) || newTrim, protectGrid);
            }
          }
        }
      }
    }
    // Special item lists on section/closing
    if (role === 'section' || role === 'closing') {
      const mItTitle = /^(?:sec-item|cl-it)-title-(\d+)$/.exec(elementId);
      if (mItTitle && Array.isArray(sem.items)) {
        const idx = Number(mItTitle[1]) - 1;
        if (sem.items[idx]) sem.items[idx].title = newStr;
      }
      const mItDet = /^(?:sec-item|cl-it)-detail-(\d+)$/.exec(elementId);
      if (mItDet && Array.isArray(sem.items)) {
        const idx = Number(mItDet[1]) - 1;
        if (sem.items[idx]) sem.items[idx].detail = newStr;
      }
      const mVal = /^m-value-(\d+)$/.exec(elementId);
      if (mVal && Array.isArray(sem.data)) {
        const idx = Number(mVal[1]) - 1;
        if (sem.data[idx]) {
          const parsed = splitValUnitText(newStr);
          sem.data[idx].value = parsed.value;
          if (parsed.unit) sem.data[idx].unit = parsed.unit;
        }
      }
      const mLbl = /^m-label-(\d+)$/.exec(elementId);
      if (mLbl && Array.isArray(sem.data)) {
        const idx = Number(mLbl[1]) - 1;
        if (sem.data[idx]) sem.data[idx].label = newStr;
      }
    }
  }

  // 2. Sync across sibling layoutVariants
  if (role === 'cover') {
    if (COVER_NAME_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, COVER_NAME_IDS, newStr, focusWord);
    else if (elementId === 'title' || COVER_SUB_IDS.has(elementId)) {
      syncSpecialFieldAcrossVariants(variants, activeId, new Set(['title', ...COVER_SUB_IDS]), newStr, focusWord);
    } else if (COVER_EY_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, COVER_EY_IDS, newStr);
    else if (COVER_NOTE_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, COVER_NOTE_IDS, newStr);
  } else if (role === 'section') {
    if (SEC_NAME_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, SEC_NAME_IDS, newStr, focusWord);
    else if (SEC_LEAD_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, SEC_LEAD_IDS, newStr);
    else if (SEC_EY_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, SEC_EY_IDS, newStr);
  } else if (role === 'closing') {
    if (CL_NAME_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, CL_NAME_IDS, newStr, focusWord);
    else if (CL_SUB_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, CL_SUB_IDS, newStr);
    else if (CL_EY_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, CL_EY_IDS, newStr);
    else if (CL_NOTE_IDS.has(elementId)) syncSpecialFieldAcrossVariants(variants, activeId, CL_NOTE_IDS, newStr);
  } else if (HEADLINE_IDS.has(elementId)) {
    syncSpecialFieldAcrossVariants(variants, activeId, HEADLINE_IDS, newStr, focusWord);
  }

  // Generic exact ID + exact oldText match across sibling variants
  const strippedOld = stripNumberPrefix(oldTrim);
  const strippedNew = stripNumberPrefix(newTrim);
  const ambiguousInSource = elements.some(el => el.type === 'text' && el.id !== elementId &&
    stripNumberPrefix(plainElementText(el)) === strippedOld);
  for (const v of variants) {
    if (!v || v.id === activeId || !Array.isArray(v.elements)) continue;
    const cells = new Set(v.elements.flatMap(e=>e.tableGrid?.cells?.flat() || e.barGrid?.members || []));
    const ambiguousInVariant = v.elements.filter(el => el.type === 'text' &&
      stripNumberPrefix(plainElementText(el)) === strippedOld).length > 1;
    for (const el of v.elements) {
      if (el?.type !== 'text') continue;
      if (el.id === elementId) {
        updateElementTextKeepingFocus(el, newStr, focusWord);
        continue;
      }
      if (cells.has(el.id) || !oldTrim || ambiguousInSource || ambiguousInVariant || metricField(el.id, v.elements, sem)) continue;
      const curTxt = plainElementText(el).trim();
      if (curTxt === oldTrim) {
        updateElementTextKeepingFocus(el, newStr, focusWord);
      } else if (strippedOld && strippedOld.length >= 2) {
        const prefM = /^(\s*0?\d{1,2}\s{1,3})(.+)$/.exec(plainElementText(el));
        if (prefM && prefM[2].trim() === strippedOld) {
          updateElementTextKeepingFocus(el, prefM[1] + (strippedNew || newTrim), focusWord);
        }
      }
    }
  }
}

export function syncImageEditAcrossSlide(slide, elementId, oldSrc, newPatch) {
  if (!slide) return;
  const variants = Array.isArray(slide.layoutVariants) ? slide.layoutVariants : [];
  const activeId = slide.activeLayoutId || variants[0]?.id;
  const curVar = variants.find((v) => v.id === activeId);
  if (curVar && Array.isArray(slide.elements)) {
    curVar.elements = clone(slide.elements);
  }

  const applyPhotoPatch = (el) => {
    if (newPatch.mediaRef) {
      el.mediaRef = newPatch.mediaRef;
      delete el.src;
    } else if (newPatch.src) {
      el.src = newPatch.src;
      delete el.mediaRef;
    }
    if ('crop' in newPatch) {
      if (newPatch.crop === null) delete el.crop;
      else el.crop = clone(newPatch.crop);
    }
    if (newPatch.fit) el.fit = newPatch.fit;
    if (newPatch.focal) el.focal = newPatch.focal;
  };

  for (const v of variants) {
    if (!v || v.id === activeId || !Array.isArray(v.elements)) continue;
    for (const el of v.elements) {
      if (el?.type !== 'image') continue;
      if (el.id === elementId || (oldSrc && (el.src === oldSrc || el.mediaRef === oldSrc))) {
        applyPhotoPatch(el);
      }
    }
  }

  if (slide.semanticPage && Array.isArray(slide.semanticPage.photos)) {
    const idxMatch = /ph(\d+)|-img-(\d+)/.exec(String(elementId || ''));
    const guessIdx = idxMatch ? Math.max(0, Number(idxMatch[1] || idxMatch[2]) - (idxMatch[1] ? 1 : 0)) : 0;
    const photos = slide.semanticPage.photos;
    const targetPh = photos.find((ph) => oldSrc && ph?.src === oldSrc) || photos[guessIdx] || photos[0];
    if (targetPh) {
      if (newPatch.src) targetPh.src = newPatch.src;
      if ('crop' in newPatch) {
        if (newPatch.crop === null) delete targetPh.crop;
        else targetPh.crop = clone(newPatch.crop);
      }
      if (newPatch.fit) targetPh.fit = newPatch.fit;
      if (newPatch.focal) targetPh.focal = newPatch.focal;
    }
  }
}

export function extractUserInsertedElements(elements) {
  return asList(elements).filter((el) => el && /^(user|ui)-/.test(el.id || ''));
}

export function stripUserInsertedElements(elements) {
  return asList(elements).filter((el) => !el || !/^(user|ui)-/.test(el.id || ''));
}
