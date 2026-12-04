import { lighten } from './layout-kit.mjs';

// Four curated, restrained enterprise report palettes (<= 3 hues per slide):
//   1. blue-gold     (default benchmark): Royal Blue + warm Champagne Gold + crisp Orange focal
//   2. carbon-blue   (IBM Carbon Blue + Cool Gray + muted Amber Orange focal)
//   3. minimal-white (Radix Slate + Apple Keynote white-hero minimal + Klein Blue focal <= 3%)
//   4. midnight-gold (Deep Navy Obsidian dark flagship + Silver Slate + Amber Gold focal)

const LIGHT_BASE = {
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  ink: '#1A202C',
  body: '#3B4252',
  muted: '#64748B',
  line: '#E2E8F0',
  inverse: '#FFFFFF',
  dark: false,
  lightHero: false,
};

const makeLight = (id, name, primary, secondary, pop, fit, extra = {}) => ({
  id,
  name,
  fit,
  ...(extra.limits ? { limits: extra.limits } : {}),
  palette: {
    ...LIGHT_BASE,
    bg: extra.bg || '#FFFFFF',
    surface: extra.surface || '#FFFFFF',
    tile: extra.tile || '#FFFFFF',
    ink: extra.ink || LIGHT_BASE.ink,
    body: extra.body || LIGHT_BASE.body,
    muted: extra.muted || LIGHT_BASE.muted,
    line: extra.line || LIGHT_BASE.line,
    accent: primary,
    primary,
    secondary,
    pop,
    pale: extra.pale || lighten(primary, 0.94),
    band: extra.band || lighten(primary, 0.94),
    softSecondary: extra.softSecondary || lighten(secondary, 0.82),
    highlightBg: extra.highlightBg || lighten(secondary, 0.86),
    ...(extra.lightHero ? { lightHero: true } : {}),
  },
});

const makeDark = (id, name, primary, secondary, pop, fit, extra = {}) => ({
  id,
  name,
  fit,
  ...(extra.limits ? { limits: extra.limits } : {}),
  palette: {
    bg: extra.bg || '#0B1120',
    surface: extra.surface || '#131D31',
    tile: extra.surface || '#131D31',
    ink: '#F8FAFC',
    body: '#CBD5E1',
    muted: '#94A3B8',
    line: extra.line || '#253552',
    inverse: extra.onPrimary || '#0B1120',
    accent: primary,
    primary,
    secondary,
    pop,
    pale: extra.pale || '#19263E',
    band: extra.band || '#162238',
    softSecondary: extra.softSecondary || '#1B2840',
    highlightBg: extra.highlightBg || '#232738',
    dark: true,
    onSolid: extra.onPrimary || '#0B1120',
  },
});

export const REPORT_PALETTES = [
  makeLight(
    'blue-gold',
    '蓝金色',
    '#23338B',
    '#E2B898',
    '#FA6500',
    '默认首选：皇家宝蓝与低饱和香槟暖金交替，活力橙微点睛，稳重高级且极富层次',
    {
      ink: '#141C2E',
      body: '#334155',
      muted: '#64748B',
      line: '#E2E8F0',
      pale: '#F3F6FC',
      band: '#F4F6FB',
      softSecondary: '#FAF4EE',
      highlightBg: '#FDF6F0',
    }
  ),
  makeLight(
    'carbon-blue',
    '碳素商务蓝',
    '#002D9C',
    '#3B7BF6',
    '#EA580C',
    'IBM Carbon 企业级商务：深海碳素蓝配同源亮蓝阶梯，Cool Gray 底盘与克制琥珀橙点睛',
    {
      ink: '#121619',
      body: '#343A3F',
      muted: '#697077',
      line: '#DDE1E6',
      pale: '#EDF5FF',
      band: '#F2F4F8',
      softSecondary: '#E8F1FF',
      highlightBg: '#FFF7ED',
    }
  ),
  makeLight(
    'minimal-white',
    '极简素白',
    '#1E293B',
    '#64748B',
    '#2563EB',
    '全白底留白风（含封面/章节/尾页均采用通透浅灰白底）：岩炭灰主色配雾银灰，仅用 <=3% 信号蓝点睛',
    {
      ink: '#0F172A',
      body: '#334155',
      muted: '#64748B',
      line: '#E2E8F0',
      pale: '#F8FAFC',
      band: '#F1F5F9',
      softSecondary: '#F1F5F9',
      highlightBg: '#EFF6FF',
      lightHero: true,
      limits: '全白底极简封面，高对比视觉聚焦场合建议改用「蓝金色」或「碳素商务蓝」',
    }
  ),
];

// Backward-compatible mapping for all retired palette IDs & Chinese short names
export const PALETTE_ALIASES = {
  '蓝金': 'blue-gold',
  '碳素蓝': 'carbon-blue',
  '商务蓝': 'carbon-blue',
  '极简白': 'minimal-white',
  '素白': 'minimal-white',
  '极简素白': 'minimal-white',
  'midnight-gold': 'blue-gold',
  '星夜曜金': 'blue-gold',
  '星夜金': 'blue-gold',
  '暗金': 'blue-gold',
  'blue-cyan': 'carbon-blue',
  'primary-colors': 'carbon-blue',
  'coral-rose': 'carbon-blue',
  'purple-gold-orange': 'carbon-blue',
  'green-red-gold': 'carbon-blue',
  'electric-blue': 'blue-gold',
  'red-gold': 'blue-gold',
  'warm-coral': 'blue-gold',
  'crimson-gold': 'blue-gold',
  'stone-gold': 'minimal-white',
  'amber-gold': 'minimal-white',
  'business-gold': 'minimal-white',
  'jade-gold': 'minimal-white',
  'emerald-sun': 'minimal-white',
  'cyber-cyan': 'carbon-blue',
};

export function resolvePaletteEntry(id) {
  const raw = String(id || '').trim();
  const key = PALETTE_ALIASES[raw] || raw;
  return REPORT_PALETTES.find(
    (x) => x.id === key || x.name === key || x.name.replace(/色$/, '') === key
  ) || null;
}

export const reportPalette = (id) => {
  const hit = resolvePaletteEntry(id);
  if (!hit) {
    throw new Error(`unknown report palette: ${id} (choose ${REPORT_PALETTES.map((x) => x.id).join(' / ')})`);
  }
  return hit.palette;
};
