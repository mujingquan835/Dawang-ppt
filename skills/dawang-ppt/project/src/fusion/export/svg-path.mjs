// Isomorphic (Node + Browser) SVG path sampler for Deck IR -> OOXML custGeom export.
// Supports M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z including compact arc flags,
// W3C SVG F.6.5 arc parameterization, and preserveAspectRatio="xMidYMid meet" viewBox->bounds mapping.

function isNumStart(ch) {
  return ch === '+' || ch === '-' || ch === '.' || (ch >= '0' && ch <= '9');
}

function skipWsAndCommas(str, idx) {
  while (idx < str.length) {
    const ch = str[idx];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') idx++;
    else break;
  }
  return idx;
}

function readNumber(str, idx) {
  idx = skipWsAndCommas(str, idx);
  const sub = str.slice(idx);
  const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(sub);
  if (!m) return null;
  return { val: Number(m[0]), next: idx + m[0].length };
}

function readFlag(str, idx) {
  idx = skipWsAndCommas(str, idx);
  const ch = str[idx];
  if (ch !== '0' && ch !== '1') return null;
  return { val: Number(ch), next: idx + 1 };
}

function vecAngle(ux, uy, vx, vy) {
  const dot = ux * vx + uy * vy;
  const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
  if (!len) return 0;
  const ratio = Math.max(-1, Math.min(1, dot / len));
  const ang = Math.acos(ratio);
  return ux * vy - uy * vx < 0 ? -ang : ang;
}

// W3C SVG 1.1 Appendix F.6.5 / F.6.6 elliptical arc conversion -> adaptive line segments
function sampleArc(x0, y0, rxIn, ryIn, xAxisRotationDeg, largeArcFlag, sweepFlag, x, y) {
  if (x0 === x && y0 === y) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [[x, y]];

  const phi = (xAxisRotationDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x0 - x) / 2;
  const dy2 = (y0 - y) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  // F.6.6.2 Ensure radii are large enough (guard floating-point overshoot lambda = 1.0000000000000002)
  const rxSq0 = rx * rx;
  const rySq0 = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const lambda = x1pSq / rxSq0 + y1pSq / rySq0;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const denom = rxSq * y1pSq + rySq * x1pSq;
  let sq = denom > 0 ? (rxSq * rySq - denom) / denom : 0;
  if (sq < 0) sq = 0;
  const coef = (largeArcFlag === sweepFlag ? -1 : 1) * Math.sqrt(sq);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x0 + x) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y0 + y) / 2;

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = vecAngle(1, 0, ux, uy);
  let dTheta = vecAngle(ux, uy, vx, vy);
  if (!sweepFlag && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweepFlag && dTheta < 0) dTheta += 2 * Math.PI;

  const degSpan = Math.abs((dTheta * 180) / Math.PI);
  const steps = Math.max(8, Math.min(96, Math.ceil(degSpan / 6)));
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = theta1 + (dTheta * i) / steps;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    const px = cosPhi * (rx * ct) - sinPhi * (ry * st) + cx;
    const py = sinPhi * (rx * ct) + cosPhi * (ry * st) + cy;
    pts.push([px, py]);
  }
  return pts;
}

function sampleCubic(x0, y0, x1, y1, x2, y2, x3, y3) {
  const polyLen = Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2);
  const steps = Math.max(10, Math.min(24, Math.ceil(polyLen / 4)));
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const px = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    const py = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    pts.push([px, py]);
  }
  return pts;
}

function sampleQuad(x0, y0, x1, y1, x2, y2) {
  const polyLen = Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(10, Math.min(24, Math.ceil(polyLen / 4)));
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const px = u * u * x0 + 2 * u * t * x1 + t * t * x2;
    const py = u * u * y0 + 2 * u * t * y1 + t * t * y2;
    pts.push([px, py]);
  }
  return pts;
}

/**
 * Sample an SVG path string into normalized local points inside `bounds` using
 * preserveAspectRatio="xMidYMid meet" from `viewBox`.
 * @param {string} pathStr
 * @param {number[]} [viewBox]
 * @param {number[]} [bounds]
 * @returns {{ points: Array<{x:number,y:number,move?:boolean,close?:boolean}>, hasClosedSubpath: boolean, scale: number }}
 */
export function sampleSvgPath(pathStr, viewBox = [0, 0, 24, 24], bounds = [0, 0, 24, 24]) {
  const d = String(pathStr || '').trim();
  const [, , bw, bh] = Array.isArray(bounds) && bounds.length === 4 ? bounds : [0, 0, 24, 24];
  const [vx, vy, vw, vh] = Array.isArray(viewBox) && viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0
    ? viewBox
    : [0, 0, Math.max(1, bw), Math.max(1, bh)];

  const scale = Math.min(bw / vw, bh / vh);
  const ox = (bw - vw * scale) / 2;
  const oy = (bh - vh * scale) / 2;
  const toLocal = (px, py) => ({
    x: Math.round((ox + (px - vx) * scale) * 100) / 100,
    y: Math.round((oy + (py - vy) * scale) * 100) / 100,
  });

  if (!d) return { points: [], hasClosedSubpath: false, scale };

  const points = [];
  let hasClosedSubpath = false;
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCpx = null;
  let prevCpy = null;
  let prevCmd = '';

  const pushPt = (px, py, move = false) => {
    const loc = toLocal(px, py);
    if (!Number.isFinite(loc.x) || !Number.isFinite(loc.y)) return;
    points.push(move ? { ...loc, move: true } : loc);
  };

  while (i < d.length) {
    i = skipWsAndCommas(d, i);
    if (i >= d.length) break;
    const ch = d[i];
    if (/[a-zA-Z]/.test(ch)) {
      cmd = ch;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        if (points.length > 0) {
          points[points.length - 1].close = true;
          hasClosedSubpath = true;
        }
        cx = sx;
        cy = sy;
        prevCpx = null;
        prevCpy = null;
        prevCmd = cmd;
        continue;
      }
    } else if (!cmd) {
      break;
    }

    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      const rx = readNumber(d, i);
      if (!rx) break;
      const ry = readNumber(d, rx.next);
      if (!ry) break;
      i = ry.next;
      cx = rel ? cx + rx.val : rx.val;
      cy = rel ? cy + ry.val : ry.val;
      sx = cx;
      sy = cy;
      pushPt(cx, cy, true);
      prevCpx = null;
      prevCpy = null;
      prevCmd = cmd;
      // Subsequent coordinate pairs after M/m are treated as implicit L/l per SVG spec
      cmd = rel ? 'l' : 'L';
    } else if (upper === 'L') {
      const rx = readNumber(d, i);
      if (!rx) break;
      const ry = readNumber(d, rx.next);
      if (!ry) break;
      i = ry.next;
      cx = rel ? cx + rx.val : rx.val;
      cy = rel ? cy + ry.val : ry.val;
      pushPt(cx, cy, false);
      prevCpx = null;
      prevCpy = null;
      prevCmd = cmd;
    } else if (upper === 'H') {
      const rx = readNumber(d, i);
      if (!rx) break;
      i = rx.next;
      cx = rel ? cx + rx.val : rx.val;
      pushPt(cx, cy, false);
      prevCpx = null;
      prevCpy = null;
      prevCmd = cmd;
    } else if (upper === 'V') {
      const ry = readNumber(d, i);
      if (!ry) break;
      i = ry.next;
      cy = rel ? cy + ry.val : ry.val;
      pushPt(cx, cy, false);
      prevCpx = null;
      prevCpy = null;
      prevCmd = cmd;
    } else if (upper === 'C') {
      const n1 = readNumber(d, i);
      const n2 = n1 && readNumber(d, n1.next);
      const n3 = n2 && readNumber(d, n2.next);
      const n4 = n3 && readNumber(d, n3.next);
      const n5 = n4 && readNumber(d, n4.next);
      const n6 = n5 && readNumber(d, n5.next);
      if (!n6) break;
      i = n6.next;
      const x1 = rel ? cx + n1.val : n1.val;
      const y1 = rel ? cy + n2.val : n2.val;
      const x2 = rel ? cx + n3.val : n3.val;
      const y2 = rel ? cy + n4.val : n4.val;
      const x3 = rel ? cx + n5.val : n5.val;
      const y3 = rel ? cy + n6.val : n6.val;
      for (const [px, py] of sampleCubic(cx, cy, x1, y1, x2, y2, x3, y3)) pushPt(px, py, false);
      prevCpx = x2;
      prevCpy = y2;
      cx = x3;
      cy = y3;
      prevCmd = cmd;
    } else if (upper === 'S') {
      const n3 = readNumber(d, i);
      const n4 = n3 && readNumber(d, n3.next);
      const n5 = n4 && readNumber(d, n4.next);
      const n6 = n5 && readNumber(d, n5.next);
      if (!n6) break;
      i = n6.next;
      const x1 = /[CcSs]/.test(prevCmd) && prevCpx != null ? 2 * cx - prevCpx : cx;
      const y1 = /[CcSs]/.test(prevCmd) && prevCpy != null ? 2 * cy - prevCpy : cy;
      const x2 = rel ? cx + n3.val : n3.val;
      const y2 = rel ? cy + n4.val : n4.val;
      const x3 = rel ? cx + n5.val : n5.val;
      const y3 = rel ? cy + n6.val : n6.val;
      for (const [px, py] of sampleCubic(cx, cy, x1, y1, x2, y2, x3, y3)) pushPt(px, py, false);
      prevCpx = x2;
      prevCpy = y2;
      cx = x3;
      cy = y3;
      prevCmd = cmd;
    } else if (upper === 'Q') {
      const n1 = readNumber(d, i);
      const n2 = n1 && readNumber(d, n1.next);
      const n3 = n2 && readNumber(d, n2.next);
      const n4 = n3 && readNumber(d, n3.next);
      if (!n4) break;
      i = n4.next;
      const x1 = rel ? cx + n1.val : n1.val;
      const y1 = rel ? cy + n2.val : n2.val;
      const x2 = rel ? cx + n3.val : n3.val;
      const y2 = rel ? cy + n4.val : n4.val;
      for (const [px, py] of sampleQuad(cx, cy, x1, y1, x2, y2)) pushPt(px, py, false);
      prevCpx = x1;
      prevCpy = y1;
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else if (upper === 'T') {
      const n3 = readNumber(d, i);
      const n4 = n3 && readNumber(d, n3.next);
      if (!n4) break;
      i = n4.next;
      const x1 = /[QqTt]/.test(prevCmd) && prevCpx != null ? 2 * cx - prevCpx : cx;
      const y1 = /[QqTt]/.test(prevCmd) && prevCpy != null ? 2 * cy - prevCpy : cy;
      const x2 = rel ? cx + n3.val : n3.val;
      const y2 = rel ? cy + n4.val : n4.val;
      for (const [px, py] of sampleQuad(cx, cy, x1, y1, x2, y2)) pushPt(px, py, false);
      prevCpx = x1;
      prevCpy = y1;
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else if (upper === 'A') {
      const rx = readNumber(d, i);
      const ry = rx && readNumber(d, rx.next);
      const rot = ry && readNumber(d, ry.next);
      const fLarge = rot && readFlag(d, rot.next);
      const fSweep = fLarge && readFlag(d, fLarge.next);
      const nx = fSweep && readNumber(d, fSweep.next);
      const ny = nx && readNumber(d, nx.next);
      if (!ny) break;
      i = ny.next;
      const x = rel ? cx + nx.val : nx.val;
      const y = rel ? cy + ny.val : ny.val;
      for (const [px, py] of sampleArc(cx, cy, rx.val, ry.val, rot.val, fLarge.val, fSweep.val, x, y)) {
        pushPt(px, py, false);
      }
      cx = x;
      cy = y;
      prevCpx = null;
      prevCpy = null;
      prevCmd = cmd;
    } else {
      // Unknown token guard so parser never loops forever
      if (isNumStart(ch)) i++;
      else break;
    }
  }

  return { points, hasClosedSubpath, scale };
}
