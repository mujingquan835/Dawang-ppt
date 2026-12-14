// Only an explicit positive target in the same unit defines a denominator.
export function metricProgress(d, width) {
  const target = String(d.target ?? '').trim();
  const raw = d.unit && target.endsWith(d.unit) ? target.slice(0,-d.unit.length).trim() : target;
  if (![d.value,raw].every(v=>/^\d+(?:\.\d+)?$/.test(String(v))) || !(Number(raw)>0)) return null;
  const ratio=Number(d.value)/Number(raw);
  if (!Number.isFinite(ratio*1000)) return null;
  const scale=(width-4)/Math.max(1,ratio);
  return {text:'实际/目标 '+Number((ratio*100).toFixed(1))+'%', width:Math.round(ratio*scale), pin:Math.round(scale)};
}
