// Only a unique, named metric can opt into automatic emphasis.
const compact = s => String(s ?? '').replace(/\s/g,'');
const named = (items, name) => items.filter(item => compact(item.label) === compact(name));
const locked = item => ['locked-copy','layout-only'].includes(item?.copyMode?.trim());

function complete(page) {
  const {metric,point,support,limit,source} = page.visualIntent ?? {};
  const text = s => typeof s === 'string' && s.trim().length > 0;
  return text(page.readerTask) && text(page.evidenceReason) &&
    text(page.keyLine?.text ?? page.keyLine ?? page.title) && ['ai','user'].includes(source) &&
    !!metric !== !!point && text(metric || point) && Array.isArray(support) &&
    support.length > 0 && support.every(text) && text(limit);
}

export function applyIntent(page, deck, base) {
  const intent = page.visualIntent;
  const items = page.data;
  if (!intent?.metric || intent.point || !Array.isArray(items) ||
      !complete(page) ||
      [page,deck,base].some(locked) || base?.pages?.some(locked) ||
      items.some(item => Object.hasOwn(item,'highlight'))) return;
  const matches = named(items,intent.metric);
  if (matches.length === 1) matches[0].highlight = true;
}

export function inspectIntent(page, view) {
  const {visualIntent:intent, readerTask, evidenceReason, focus} = page;
  const cards = view?.cards ?? [];
  const actual = {cards:cards.filter(card=>card.solid), points:view?.hot ?? []};
  if (intent?.composition) {
    actual.observedCards = cards;
    // A unique contrasting surface with two or more visible cards. Never
    // infer emphasis from an authored element identifier.
    if (!actual.cards.length && cards.length >= 3) {
      const unique = cards.filter(c=>c.bg && cards.filter(x=>x.bg===c.bg).length===1);
      if (unique.length===1) actual.cards = unique;
    }
  }
  const record = {id:page.id,readerTask,evidenceReason,focus,
    conclusion:page.keyLine?.text ?? page.keyLine ?? page.title,intent,actual};
  if (!intent) return {...record,status:'unchecked'};
  const manual = {...record,status:'manual'};
  const {metric,point,support,limit} = intent;
  if (!complete(page)) return manual;
  let aligned;
  if (metric) {
    const matches = named(page.data ?? [],metric);
    if (matches.length !== 1 || actual.cards.length !== 1) return manual;
    const item = matches[0], card = actual.cards[0];
    aligned = compact(card.label) === compact(metric) &&
      compact(card.value) === compact(String(item.value)+(item.unit ?? ''));
  } else {
    // The preview measures first-series label sizes, with one-based indices.
    const categories = page.lineChart?.categories ?? [];
    if (categories.filter(c=>c===point).length !== 1 || actual.points.length !== 1) return manual;
    aligned = categories[actual.points[0]-1] === point;
  }
  if (!aligned) return {...record,status:'conflict'};
  const missing = [...support,limit].filter(ref=>!compact(ref) ||
    !view.texts.some(text=>compact(text).includes(compact(ref))));
  return missing.length ? {...manual,missing} : {...record,status:'matched'};
}
