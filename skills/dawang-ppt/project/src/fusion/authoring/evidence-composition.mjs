// Authoring AI supplies relations, never coordinates. Existing explicit choices win.
export function designBrief(page, deck, zones) {
  const intent = page?.visualIntent, b = intent?.composition;
  if (!b || !['ai','user'].includes(intent.source) || !page.readerTask?.trim?.() ||
      !page.evidenceReason?.trim?.() || !b.reason?.trim?.() ||
      [deck,page].some(x => ['layout-only','locked-copy'].includes(x.copyMode?.trim())) ||
      page.order || page.evidenceLayout || page.figureStyle || page.layout ||
      !Array.isArray(page.data) || page.data.some(d => Object.hasOwn(d,'highlight')) ||
      page.data.filter(d => d.label === intent.metric).length !== 1 ||
      !intent.metric || intent.point || !Array.isArray(intent.support) || !intent.support.length ||
      ![intent.limit,...intent.support,page.keyLine?.text ?? page.keyLine ?? page.title].every(s=>typeof s==='string' && s.trim()) ||
      page.photos?.length > 1 || page.data.some(d=>d.target!=null || d.delta!=null || d.trend?.length) ||
      !['context','compare','decisive'].includes(b.metrics) ||
      !zones.includes('metrics') || !zones.includes(b.primary) ||
      !Array.isArray(b.related) || !b.related.every(pair => Array.isArray(pair) &&
        pair.length === 2 && pair[0] !== pair[1] && pair.every(id => zones.includes(id)))) return;
  return b;
}

function separation([x,y,w,h],[a,b,c,d]) {
  return Math.hypot(Math.max(0,a-x-w,x-a-c),Math.max(0,b-y-h,y-b-d));
}

// Compare the entire neighbouring stack with the image including its caption.
function edgeMismatch({photos, ...rest}) {
  if (!photos) return 0;
  const [x,y,w,h] = photos;
  const side = Object.values(rest).filter(([a,b,c,d]) =>
    (a+c <= x || a >= x+w) && b < y+h && b+d > y);
  if (!side.length) return 0;
  return Math.max(Math.abs(y-Math.min(...side.map(r=>r[1]))),
    Math.abs(y+h-Math.max(...side.map(r=>r[1]+r[3]))));
}

export function measureEvidence(out, brief) {
  const {boxes,fill,blank,maxUpscale} = out;
  const area = r => r[2]*r[3];
  const main = boxes[brief.primary];
  const gap = Math.max(0,...brief.related.map(([a,b])=>separation(boxes[a],boxes[b])));
  const values = out.slide.elements.filter(e=>/^m-value-/.test(e.id));
  return {edgeMismatch:edgeMismatch(boxes),boxes,fill,blank,maxUpscale,gap,top:main[1],width:main[2],
    metricArea:area(boxes.metrics),valueSize:Math.max(0,...values.map(e=>e.style?.fontSize || 0)),
    photoCoverage:boxes.photos ? out.photoArea/area(boxes.photos) : 1,
    photoArea:out.photoArea || 0};
}

// Compare in reading order, not with an aggregate aesthetic score.
// One gutter or one line of variation is visually equivalent.
export function compareEvidence(a,b,brief) {
  const key = m => [
    // Avoid a narrow image stranded in a full-width slot.
    Number(m.photoCoverage < 0.4), Math.ceil(Math.max(0,m.maxUpscale-1)),
    ...(brief.primary !== 'metrics' ? [Math.floor(m.top/48),-m.width] : []),
    Math.floor(m.edgeMismatch/16),
    ...(brief.metrics === 'decisive' ? [Math.floor(m.top/48),-m.width] : []),
    Math.floor(m.gap/48),
    Math.floor(Math.max(0,m.blank)/.15),
    ...(brief.metrics === 'decisive' ? [] :
      brief.metrics === 'context' ? [m.metricArea] : [-m.valueSize]),
    -m.fill, m.photoArea
  ];
  const left=key(a), right=key(b);
  for(let i=0;i<left.length;i++) if(left[i]!==right[i]) return left[i]-right[i];
  return 0;
}
