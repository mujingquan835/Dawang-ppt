import { directionColor } from '../authoring/metric-fields.mjs';
import { chartPaletteStyles } from './chart-data.mjs';
// One-click whole-deck palette remapper for Dawang-PPT Studio editor (100% browser-pure, zero Node imports).
// Accurately remaps primary/secondary/pop roles, derived tints, surfaces, strokes,
// cover/section/closing hero pods, dark-spotlight stages, and light <-> dark polarities across every slide, element, and text run.

import { REPORT_PALETTES, PALETTE_ALIASES, resolvePaletteEntry, reportPalette } from '../authoring/report-palettes.mjs';

function hexToRgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function mixHex(a, b, t) {
  const ra = hexToRgb(a), rb = hexToRgb(b);
  if (!ra || !rb) return a;
  return rgbToHex([ra[0] + (rb[0] - ra[0]) * t, ra[1] + (rb[1] - ra[1]) * t, ra[2] + (rb[2] - ra[2]) * t]);
}

function lighten(hex, t) {
  return mixHex(hex, '#FFFFFF', t);
}

function relLum(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = relLum(a), lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function readableInk(color, bg, min = 3.1) {
  if (!hexToRgb(color) || !hexToRgb(bg)) return color;
  if (contrastRatio(color, bg) >= min) return color;
  const darkBg = relLum(bg) < 0.20;
  const target = darkBg ? '#FFFFFF' : '#0B1120';
  const bgRgb = hexToRgb(bg);
  if (bgRgb && saturation(bgRgb) > 0.45) return target;
  for (let t = 0.08; t <= 1.0; t += 0.06) {
    const c = mixHex(color, target, t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return target;
}

// 4 refined enterprise palettes & aliases are imported from ../authoring/report-palettes.mjs.

function rgbDist(a, b) {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

function saturation([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

function luminance([r, g, b]) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function normHex(v) {
  const s = String(v || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  return null;
}

function deriveDarkStagePalette(pal) {
  const p = pal || reportPalette('blue-gold');
  const basePri = p.primary || p.accent || '#23338B';
  const baseSec = p.secondary || '#E2B898';
  const basePop = p.pop || '#FA6500';
  if (p.dark) {
    const darkInverse = p.inverse || p.onSolid || '#0B1120';
    return {
      ...p,
      dark: true,
      lightHero: false,
      bg: p.bg || '#0B1120',
      surface: p.surface || '#131D31',
      pale: p.pale || '#18243A',
      band: p.band || '#1A2740',
      line: p.line || '#283C5C',
      ink: p.ink || '#F8FAFC',
      body: p.body || '#CBD5E1',
      muted: p.muted || '#94A3B8',
      inverse: darkInverse,
      onSolid: p.onSolid || darkInverse,
      primary: basePri,
      accent: basePri,
      secondary: baseSec,
      pop: basePop,
    };
  }
  const darkBg = mixHex('#0C1526', basePri, 0.08);
  const darkSurf = mixHex(darkBg, '#FFFFFF', 0.065);
  const darkPale = mixHex(darkBg, '#FFFFFF', 0.035);
  const darkBand = mixHex(darkBg, '#FFFFFF', 0.10);
  const darkLine = mixHex(darkBg, basePri, 0.28);
  const brightPri = readableInk(lighten(basePri, 0.42), darkBg, 4.5);
  const brightSec = readableInk(lighten(baseSec, 0.25), darkBg, 4.5);
  return {
    dark: true,
    lightHero: false,
    bg: darkBg,
    surface: darkSurf,
    pale: darkPale,
    band: darkBand,
    highlightBg: '#1E293B',
    ink: '#F8FAFC',
    body: '#CBD5E1',
    muted: '#94A3B8',
    line: darkLine,
    inverse: '#FFFFFF',
    onSolid: '#FFFFFF',
    primary: brightPri,
    accent: brightPri,
    secondary: brightSec,
    pop: basePop,
  };
}

function buildColorTable(oldPal, newPal) {
  const map = new Map();
  const reg = (from, to) => {
    const k = normHex(from), v = normHex(to);
    if (k && v && !map.has(k)) map.set(k, v);
  };

  const op = oldPal || reportPalette('blue-gold');
  const np = newPal;
  const oPri = op.primary || op.accent || '#23338B';
  const oSec = op.secondary || '#E2B898';
  const oPop = op.pop || '#FA6500';
  const nPri = np.primary || np.accent || '#23338B';
  const nSec = np.secondary || '#E2B898';
  const nPop = np.pop || '#FA6500';

  const oBg = op.bg || '#FFFFFF';
  const oSurf = op.surface || '#FFFFFF';
  const oPale = op.pale || lighten(oPri, 0.94);
  const oSoftSec = op.softSecondary || lighten(oSec, 0.82);
  const oHiBg = op.highlightBg || lighten(oSec, 0.86);

  const nBg = np.bg || '#FFFFFF';
  const nSurf = np.surface || '#FFFFFF';
  const nPale = np.pale || (np.dark ? '#192945' : lighten(nPri, 0.94));
  const nSoftSec = np.softSecondary || (np.dark ? '#1E2C47' : lighten(nSec, 0.82));
  const nHiBg = np.highlightBg || (np.dark ? '#24293D' : lighten(nSec, 0.86));

  // 0. Exact structural backgrounds first so dark surfaces never collide with primary perceptual match
  reg(oBg, nBg);
  reg(oSurf, nSurf);
  reg(oPale, nPale);
  reg(op.band || oPale, np.band || nPale);
  reg(oSoftSec, nSoftSec);
  reg(oHiBg, nHiBg);
  reg(op.line || '#E2E6EE', np.line || '#E2E6EE');
  reg(op.ink || '#1A202C', np.ink || '#1A202C');
  reg(op.body || '#3B4252', np.body || '#3B4252');
  reg(op.muted || '#64748B', np.muted || '#64748B');
  // Legacy hardcoded dark stage anchors (report-deck.mjs lines 2417-2438)
  if (op.dark && np.dark) {
    reg('#0C1526', nBg);
    reg('#15233D', nSurf);
    reg('#111D33', nPale);
    reg('#1B2E4E', np.band || nPale);
    reg('#283E66', np.line || '#283C5C');
    reg('#1E293B', nHiBg);
  }

  // 1. Direct exact role mappings (primary / secondary / pop + readableInk variants)
  reg(oPri, nPri);
  reg(readableInk(oPri, oBg), np.dark ? nPri : readableInk(nPri, nBg));
  reg(readableInk(oPri, oSurf), np.dark ? nPri : readableInk(nPri, nSurf));
  reg(readableInk(oPri, oPale), np.dark ? nPri : readableInk(nPri, nPale));
  reg(oSec, nSec);
  reg(readableInk(oSec, oBg), np.dark ? nSec : readableInk(nSec, nBg));
  reg(readableInk(oSec, oSurf), np.dark ? nSec : readableInk(nSec, nSurf));
  reg(oPop, nPop);
  reg(readableInk(oPop, oBg), np.dark ? nPop : readableInk(nPop, nBg));
  reg(readableInk(oPop, oSurf), np.dark ? nPop : readableInk(nPop, nSurf));

  // 2. Derived light/dark tints generated by layout-kit / report-deck / orbs / cards
  const steps = [0.94, 0.92, 0.90, 0.88, 0.86, 0.84, 0.82, 0.78, 0.72, 0.55, 0.45, 0.30, 0.28, 0.26, 0.25, 0.24, 0.22, 0.20, 0.18, 0.16, 0.15, 0.14, 0.13, 0.12, 0.105, 0.10, 0.095, 0.08, 0.065, 0.06, 0.055, 0.035];
  for (const t of steps) {
    const nTint = (role) => (np.dark ? mixHex(nSurf, role, Math.max(0.12, 1 - t)) : lighten(role, t));
    reg(lighten(oPri, t), nTint(nPri));
    reg(lighten(oSec, t), nTint(nSec));
    reg(lighten(oPop, t), nTint(nPop));
    reg(mixHex(oSurf, oPri, Math.max(0.12, 1 - t)), nTint(nPri));
    reg(mixHex(oSurf, oSec, Math.max(0.12, 1 - t)), nTint(nSec));
    reg(mixHex(oSurf, oPop, Math.max(0.12, 1 - t)), nTint(nPop));
  }

  // Palette anchors for perceptual nearest-match fallback on tinted fills/strokes
  const anchors = [
    { rgb: hexToRgb(oPri), target: nPri },
    { rgb: hexToRgb(oSec), target: nSec },
    { rgb: hexToRgb(oPop), target: nPop },
  ].filter((a) => a.rgb);

  return function mapColor(raw, { isText = false, isBg = false } = {}) {
    const h = normHex(raw);
    if (!h) return raw;

    // Surfaces / page background
    if (h === normHex(oBg) && isBg) return nBg;
    if (h === normHex(oSurf) && isBg) return nSurf;
    if (h === '#FFFFFF' && !isText && isBg) return nSurf;
    if (h === '#FFFFFF' && isText) return np.dark && !op.dark ? (np.onSolid || '#0D1526') : '#FFFFFF';
    if (h === normHex(op.inverse) && isText) return np.dark ? (np.onSolid || '#0D1526') : '#FFFFFF';

    if (map.has(h)) return map.get(h);

    const rgb = hexToRgb(h);
    if (!rgb) return raw;
    const sat = saturation(rgb);
    const lum = luminance(rgb);

    // Polarity flip for neutral grays when switching light <-> dark
    if (sat < 0.14) {
      if (Boolean(op.dark) !== Boolean(np.dark)) {
        if (isText) return lum < 0.45 ? np.ink : np.muted;
        if (lum > 0.85) return nPale;
        if (lum < 0.25) return nSurf;
      }
      return raw;
    }

    // Saturated color close to one of old palette's 3 roles -> preserve relative tint instead of flattening
    let best = null, bestD = Infinity;
    for (const a of anchors) {
      const d = rgbDist(rgb, a.rgb);
      if (d < bestD) { bestD = d; best = a; }
    }
    if (best && bestD < 82) {
      const aLum = luminance(best.rgb);
      if (!isText && lum < aLum * 0.72) {
        // Much darker than anchor (e.g. deep navy backdrop) -> never replace with vivid accent
        return np.dark ? nBg : mixHex('#0C1526', best.target, 0.16);
      }
      if (!isText && lum > aLum + 0.03) {
        const t = Math.min(0.85, (lum - aLum) / Math.max(0.12, 1 - aLum));
        return np.dark ? mixHex(nSurf, best.target, Math.max(0.15, 1 - t)) : lighten(best.target, t);
      }
      return isText && !np.dark ? readableInk(best.target, nSurf) : best.target;
    }
    return raw;
  };
}

function heroSurfaceOf(pal, isSection = false) {
  const pri = pal?.primary || pal?.accent || '#23338B';
  if (pal?.dark) return isSection ? (pal.surface || '#131D31') : (pal.bg || '#0B1120');
  if (pal?.lightHero) return isSection ? '#F1F5F9' : '#F8FAFC';
  return readableInk(pri, '#FFFFFF');
}

function buildHeroColorTable(oldPal, newPal, isSection = false) {
  const op = oldPal || reportPalette('blue-gold');
  const np = newPal;
  const oPri = op.primary || op.accent || '#23338B';
  const oSec = op.secondary || '#E2B898';
  const oPop = op.pop || '#FA6500';
  const nPri = np.primary || np.accent || '#23338B';
  const nSec = np.secondary || '#E2B898';
  const nPop = np.pop || '#FA6500';

  const oHero = heroSurfaceOf(op, isSection);
  const nHero = heroSurfaceOf(np, isSection);
  const nEyebrow = np.lightHero || np.dark ? nPri : '#FFFFFF';
  const nOnPop = relLum(nPop) > 0.20 ? '#0B1120' : '#FFFFFF';
  const nPodFill = np.lightHero ? '#FFFFFF' : np.dark ? '#15233D' : lighten(nHero, 0.11);
  const nPodHiFill = np.lightHero ? (np.highlightBg || '#EFF6FF') : np.dark ? '#1B2E4F' : lighten(nHero, 0.16);
  const nPodStroke = np.lightHero ? (np.line || '#E2E8F0') : np.dark ? '#2B426B' : lighten(nHero, 0.27);
  const nOrbOuter = np.lightHero ? (isSection ? '#E7EDF5' : '#EEF2F7') : np.dark ? '#122038' : lighten(nHero, 0.055);
  const nOrbInner = np.lightHero ? (isSection ? '#DDE5F0' : '#E2E8F0') : np.dark ? '#192B4B' : lighten(nHero, isSection ? 0.095 : 0.105);
  const nWatermark = np.lightHero ? '#DDE4EE' : lighten(nHero, 0.14);
  const nEyBg = np.lightHero ? '#FFFFFF' : np.dark ? '#1B2A44' : lighten(nHero, 0.12);
  const nEyStroke = np.lightHero ? (np.line || '#E2E8F0') : np.dark ? (np.line || '#283C5C') : lighten(nHero, 0.28);
  const nRule = np.lightHero ? (np.line || '#CBD5E1') : np.dark ? '#2B426B' : lighten(nHero, 0.28);

  const map = new Map();
  const reg = (from, to) => {
    const k = normHex(from), v = normHex(to);
    if (k && v && !map.has(k)) map.set(k, v);
  };

  reg(oHero, nHero);
  reg(oPop, nPop);

  // Polarity-aware structural shapes (cover / section / closing / bento / orbs / watermark / pods)
  if (op.lightHero) {
    reg('#F8FAFC', nHero);
    reg('#F1F5F9', nHero);
    reg('#EEF2F7', nOrbOuter);
    reg('#E7EDF5', nOrbOuter);
    reg('#E2E8F0', nOrbInner);
    reg('#DDE5F0', nOrbInner);
    reg('#DDE4EE', nWatermark);
    reg('#FFFFFF', nPodFill);
    reg(op.highlightBg || '#EFF6FF', nPodHiFill);
    reg(op.line || '#CBD5E1', nRule);
    reg(op.ink || '#0F172A', np.lightHero ? (np.ink || '#0F172A') : '#FFFFFF');
    reg(op.body || '#334155', np.lightHero ? (np.body || '#334155') : '#CBD5E1');
    reg(op.muted || '#64748B', np.lightHero ? (np.muted || '#64748B') : '#94A3B8');
  } else if (op.dark) {
    reg(op.bg || '#0B1120', nHero);
    reg(op.surface || '#131D31', nHero);
    reg('#13223B', nHero);
    reg('#122038', nOrbOuter);
    reg('#13213A', nOrbOuter);
    reg('#192B4B', nOrbInner);
    reg('#1A2D4E', nOrbInner);
    reg('#1B2A44', nEyBg);
    reg('#2B426B', nRule);
    reg('#283C5C', nPodStroke);
    reg('#15233D', nPodFill);
    reg('#1B2E4F', nPodHiFill);
    reg('#23385E', np.lightHero ? '#F1F5F9' : np.dark ? '#23385E' : lighten(nHero, 0.22));
    reg(lighten(oHero, 0.14), nWatermark);
    reg(lighten(oHero, 0.055), nOrbOuter);
    reg(lighten(oHero, 0.095), nOrbInner);
    reg(lighten(oHero, 0.12), nEyBg);
    reg(lighten(oHero, 0.22), nRule);
    reg(lighten(oHero, 0.28), nRule);
  } else {
    reg(lighten(oHero, 0.055), nOrbOuter);
    reg(lighten(oHero, 0.095), nOrbInner);
    reg(lighten(oHero, 0.105), nOrbInner);
    reg(lighten(oHero, 0.11), nPodFill);
    reg(lighten(oHero, 0.12), nEyBg);
    reg(lighten(oHero, 0.14), nWatermark);
    reg(lighten(oHero, 0.15), nPodHiFill);
    reg(lighten(oHero, 0.16), nPodHiFill);
    reg(lighten(oHero, 0.22), nRule);
    reg(lighten(oHero, 0.24), nRule);
    reg(lighten(oHero, 0.26), nPodStroke);
    reg(lighten(oHero, 0.27), nPodStroke);
    reg(lighten(oHero, 0.28), nEyStroke);
  }
  reg(oPri, nEyebrow);

  const steps = [0.055, 0.06, 0.08, 0.095, 0.10, 0.105, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.18, 0.20, 0.22, 0.24, 0.26, 0.28, 0.30, 0.35, 0.45, 0.55, 0.60, 0.78];
  for (const k of steps) {
    if (!op.lightHero && !np.lightHero) {
      reg(lighten(oHero, k), lighten(nHero, k));
      reg(mixHex(oHero, '#FFFFFF', k), mixHex(nHero, '#FFFFFF', k));
    }
    reg(lighten(oSec, k), np.lightHero ? (np.muted || '#64748B') : np.dark ? mixHex('#CBD5E1', nSec, 0.28) : lighten(nSec, k));
    reg(mixHex('#FFFFFF', oSec, k), np.lightHero ? (np.muted || '#64748B') : mixHex('#FFFFFF', nSec, k));
    if (op.inverse) reg(mixHex(op.inverse, oSec, k), np.lightHero ? (np.muted || '#64748B') : mixHex('#FFFFFF', nSec, k));
  }
  reg(readableInk(lighten(oSec, 0.25), oHero), np.lightHero ? nPop : np.dark ? nPri : readableInk(lighten(nSec, 0.25), nHero));
  reg(readableInk(lighten(oSec, 0.45), oHero), np.lightHero ? (np.body || '#334155') : np.dark ? '#CBD5E1' : readableInk(lighten(nSec, 0.45), nHero));
  reg(readableInk(lighten(oSec, 0.55), oHero), np.lightHero ? (np.muted || '#64748B') : np.dark ? '#94A3B8' : readableInk(lighten(nSec, 0.55), nHero));

  const oHeroRgb = hexToRgb(oHero);
  const oSecRgb = hexToRgb(oSec);
  const oPopRgb = hexToRgb(oPop);

  return function mapHeroColor(raw, { isText = false, isBg = false } = {}) {
    const h = normHex(raw);
    if (!h) return raw;
    if (!isText && isBg && h === '#FFFFFF' && op.lightHero) {
      return nPodFill;
    }
    if (isText) {
      if (np.lightHero) {
        if (h === '#FFFFFF' || h === normHex(op.inverse) || h === '#F8FAFC') return np.ink || '#0F172A';
        if (h === '#CBD5E1') return np.body || '#334155';
        if (h === '#94A3B8') return np.muted || '#64748B';
      } else {
        if (h === '#FFFFFF' || h === normHex(op.inverse)) return '#FFFFFF';
        if (op.lightHero) {
          if (h === normHex(op.ink || '#0F172A') || h === '#0F172A') return '#FFFFFF';
          if (h === normHex(op.body || '#334155') || h === '#334155') return '#CBD5E1';
          if (h === normHex(op.muted || '#64748B') || h === '#64748B') return '#94A3B8';
        }
      }
    }
    if (map.has(h)) return map.get(h);
    const rgb = hexToRgb(h);
    if (!rgb) return raw;
    if (oPopRgb && rgbDist(rgb, oPopRgb) < 42) return isText && np.lightHero ? nPop : isText && np.dark ? nOnPop : nPop;
    if (!op.lightHero && oHeroRgb && rgbDist(rgb, oHeroRgb) < 88) {
      if (np.lightHero) return nOrbOuter;
      const oLum = luminance(oHeroRgb);
      const cLum = luminance(rgb);
      const t = Math.max(0, Math.min(0.45, (cLum - oLum) / Math.max(0.15, 1 - oLum)));
      return t > 0.02 ? lighten(nHero, t) : nHero;
    }
    if (oSecRgb && rgbDist(rgb, oSecRgb) < 88) {
      return isText ? (np.lightHero ? (np.muted || '#64748B') : np.dark ? '#CBD5E1' : readableInk(lighten(nSec, 0.3), nHero)) : nSec;
    }
    if (isText && !isBg && saturation(rgb) < 0.18 && luminance(rgb) > 0.55) {
      return np.lightHero ? (np.body || '#334155') : h;
    }
    return raw;
  };
}

function enclosingShapeFill(el, shapes, fallbackBg) {
  if (!Array.isArray(el?.bounds) || el.bounds.length !== 4) return fallbackBg;
  const cx = el.bounds[0] + el.bounds[2] / 2;
  const cy = el.bounds[1] + el.bounds[3] / 2;
  let picked = fallbackBg;
  for (const s of shapes) {
    if (!Array.isArray(s.bounds) || s.bounds.length !== 4) continue;
    const [sx, sy, sw, sh] = s.bounds;
    if (sw < 24 || sh < 18) continue;
    if (cx >= sx && cx <= sx + sw && cy >= sy && cy <= sy + sh) {
      const f = normHex(s.style?.fill || s.style?.background);
      if (f) picked = f;
    }
  }
  return picked;
}

function ensureTextLegibility(elements, fallbackBg) {
  const shapes = (elements || []).filter((e) => e.type === 'shape');
  for (const el of elements || []) {
    if (el.type !== 'text') continue;
    if (el.id === 'sec-watermark' || /watermark/i.test(el.id || '')) continue;
    const bg = enclosingShapeFill(el, shapes, fallbackBg);
    if (el.metricSlot) el.metricSlot.dark=luminance(hexToRgb(bg))<0.52;
    if (el.metricFor && el.runs) {
      const dark=luminance(hexToRgb(bg))<0.52;
      for (const run of el.runs) {
        const match=/^(?:同比|环比)\s*([+−-]?[\d.]+)/.exec(run.text.trim());
        run.style.color=el.manualStyle?.color ?? directionColor(match?parseFloat(match[1].replace('−','-')):0,dark);
      }
      el.style.color=el.runs[0].style.color;
    }
    const fs = Number(el.style?.fontSize || 20);
    const fw = Number(el.style?.fontWeight || 400);
    const minC = fs >= 32 || (fs >= 24 && fw >= 700) ? 3.1 : 4.5;
    if (el.style?.color && normHex(el.style.color)) {
      el.style.color = readableInk(normHex(el.style.color), bg, minC);
    }
    if (Array.isArray(el.runs)) {
      for (const run of el.runs) {
        if (run.style?.color && normHex(run.style.color)) {
          const rfs = Number(run.style.fontSize || fs);
          const rfw = Number(run.style.fontWeight || fw);
          const rMin = rfs >= 32 || (rfs >= 24 && rfw >= 700) ? 3.1 : 4.5;
          run.style.color = readableInk(normHex(run.style.color), bg, rMin);
        }
      }
    }
  }
}

function remapElements(elements, oldPal, newPal) {
  const list = elements || [];
  const isDarkSpotlight = list.some((e) => e.id === 'dark-stage-bg' || /^(cv|sc|cl)-dark-bg$/.test(e.id || ''));
  if (isDarkSpotlight) {
    const oldDark = deriveDarkStagePalette(oldPal);
    const newDark = deriveDarkStagePalette(newPal);
    const mapDark = buildColorTable(oldDark, newDark);
    for (const el of list) {
      if (el.style) {
        if (el.style.fill) el.style.fill = mapDark(el.style.fill, { isBg: true });
        if (el.style.background) el.style.background = mapDark(el.style.background, { isBg: true });
        if (el.style.stroke) el.style.stroke = mapDark(el.style.stroke, { isBg: false });
        if (el.style.color) el.style.color = mapDark(el.style.color, { isText: true });
      }
      if (Array.isArray(el.runs)) {
        for (const run of el.runs) {
          if (run.style?.color) run.style.color = mapDark(run.style.color, { isText: true });
        }
      }
    }
    ensureTextLegibility(list, newDark.bg);
    return;
  }

  const hasCoverPanel = list.some((e) => e.id === 'cover-panel' || e.id === 'cv-bento-hero');
  const hasSectionPanel = list.some((e) => e.id === 'sec-panel' || e.id === 'sc-bento-hero');
  const hasClosingPanel = list.some((e) => e.id === 'cl-panel' || e.id === 'cl-bento-hero');
  const hasSplitPanel = list.some((e) => e.id === 'v-split-side');

  const mapStd = buildColorTable(oldPal, newPal);
  const mapHero = (hasCoverPanel || hasSectionPanel || hasClosingPanel)
    ? buildHeroColorTable(oldPal, newPal, hasSectionPanel)
    : null;
  const mapSplitDark = hasSplitPanel
    ? buildColorTable(deriveDarkStagePalette(oldPal), deriveDarkStagePalette(newPal))
    : null;

  const isHeroMember = (el) => {
    const id = el.id || '';
    if (hasCoverPanel) {
      if (id === 'cover-panel' || id === 'cv-bento-hero' || id === 'cv-bento-bg') return id !== 'cv-bento-bg';
      return /^(cover-|cv-bento-(?!bg$)|m-|title$|ph1-caption)/.test(id);
    }
    if (hasClosingPanel) {
      if (id === 'cl-bento-bg') return false;
      return /^(cl-|m-|title$|ftr-rule$|src$|num$|ph1-caption)/.test(id);
    }
    if (hasSectionPanel) {
      if (id === 'sec-bg' || id === 'sc-bento-bg' || id.startsWith('sec-card-') || id.startsWith('sec-bar-') || id.startsWith('sec-num') || id.startsWith('sec-item-') || id.startsWith('sec-chev-') || id.startsWith('sec-agenda-') || id === 'ftr-rule' || id === 'src' || id === 'num') {
        return false;
      }
      return /^(sec-|sc-bento-|m-|title$)/.test(id);
    }
    return false;
  };

  const isSplitDarkMember = (el) => {
    const id = el.id || '';
    return hasSplitPanel && /^v-split-(side|sbar|sey-|stitle|srule|stxt|skpi|skl|skv|skt|spg)/.test(id);
  };

  for (const el of list) {
    const mapper = isSplitDarkMember(el)
      ? mapSplitDark
      : (mapHero && isHeroMember(el) ? mapHero : mapStd);

    if (el.style) {
      if (el.style.fill) el.style.fill = mapper(el.style.fill, { isBg: true });
      if (el.style.background) el.style.background = mapper(el.style.background, { isBg: true });
      if (el.style.stroke) el.style.stroke = mapper(el.style.stroke, { isBg: false });
      if (el.style.color) el.style.color = mapper(el.style.color, { isText: true });
    }
    if (Array.isArray(el.runs)) {
      for (const run of el.runs) {
        if (run.style?.color) {
          run.style.color = mapper(run.style.color, { isText: true });
        }
      }
    }
  }
  ensureTextLegibility(list, newPal.bg || '#FFFFFF');
}

export function applyPaletteToProject(project, paletteId) {
  const entry = resolvePaletteEntry(paletteId);
  if (!entry) throw new Error('未知配色方案：' + paletteId);
  const before = project.designChoice?.appearance;
  const oldPal = project.designChoice?.appearance?.palette || reportPalette('blue-gold');
  const newPal = entry.palette;

  project.designChoice = project.designChoice || {};
  project.designChoice.appearance = { ...(project.designChoice.appearance || {}), palette: structuredClone(newPal), paletteId: entry.id };

  for (const slide of project.slides || []) {
    for (const view of [slide, ...(slide.layoutVariants || [])]) {
      if (!Array.isArray(view?.elements)) continue;
      const styles = chartPaletteStyles(project, slide, view.elements, view === slide ? slide.activeLayoutId : view.id,
        before, project.designChoice.appearance);
      remapElements(view.elements, oldPal, newPal);
      for (const el of view.elements) {
        if (styles?.has(el)) el.style = styles.get(el);
        if (el.manualStyle && el.style) Object.assign(el.style, el.manualStyle);
      }
    }
  }
  return { paletteId: entry.id, name: entry.name };
}

export { REPORT_PALETTES, PALETTE_ALIASES, resolvePaletteEntry };
