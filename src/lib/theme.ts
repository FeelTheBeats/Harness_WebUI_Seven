// Theme registry + preference persistence.
// Each preset is a self-contained palette (Tailwind v4 color variables are
// written inline on <html>, so every component re-themes without per-class
// changes). Style inspiration: GitHub Primer, Catppuccin, Tokyo Night,
// Gruvbox, Rosé Pine, Nord, Dracula, plus low-fatigue Graphite/Paper defaults.

export type ThemeMode = 'dark' | 'light';

export interface ThemePreview {
  bg: string;
  surface: string;
  border: string;
  accent: string;
  text: string;
  muted: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  family: string;
  mode: ThemeMode;
  preview: ThemePreview;
  vars: Record<string, string>;
}

export const THEME_STORAGE_KEY = 'seven.theme.v1';
const LAST_THEME_KEY = 'seven.theme.last.v1';

// ---------------------------------------------------------------------------
// Color helpers (hex in / hex out)
// ---------------------------------------------------------------------------

function parseHex(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = Number.parseInt(h, 16);
  if (!Number.isFinite(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[c(r), c(g), c(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Blend two colors: t = 0 -> a, t = 1 -> b. */
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function lighten(color: string, amount: number): string {
  return mix(color, '#ffffff', amount);
}

function darken(color: string, amount: number): string {
  return mix(color, '#000000', amount);
}

// ---------------------------------------------------------------------------
// Palette generation
// ---------------------------------------------------------------------------

const NEUTRAL_SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
const SEMANTIC_SHADES = ['100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;

interface ThemeSeed {
  id: string;
  name: string;
  family: string;
  mode: ThemeMode;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  warn: string;
  danger: string;
  info: string;
  claude: string;
}

// App convention: neutral-950 = page background, 900 = surface/cards,
// 100 = primary text, 500 = muted text; light themes use the same slots
// (dark text on light backgrounds) so all existing utilities keep working.
function buildNeutral(seed: ThemeSeed): Record<string, string> {
  const { bg, surface, text, muted, mode } = seed;
  if (mode === 'dark') {
    return {
      '50': mix(text, '#ffffff', 0.28),
      '100': text,
      '200': mix(text, muted, 0.22),
      '300': mix(text, muted, 0.46),
      '400': mix(text, muted, 0.72),
      '500': muted,
      '600': mix(muted, bg, 0.34),
      '700': mix(surface, text, 0.17),
      '800': mix(surface, text, 0.08),
      '900': surface,
      '950': bg,
    };
  }
  return {
    '50': darken(text, 0.18),
    '100': text,
    '200': mix(text, muted, 0.25),
    '300': mix(text, muted, 0.48),
    '400': mix(text, muted, 0.72),
    '500': muted,
    '600': mix(muted, bg, 0.15),
    '700': mix(bg, text, 0.22),
    '800': mix(bg, text, 0.09),
    '900': surface,
    '950': bg,
  };
}

function buildSemantic(color: string, bg: string, mode: ThemeMode): Record<string, string> {
  if (mode === 'dark') {
    return {
      '100': lighten(color, 0.56),
      '200': lighten(color, 0.38),
      '300': lighten(color, 0.22),
      '400': lighten(color, 0.1),
      '500': color,
      '600': mix(color, bg, 0.18),
      '700': mix(color, bg, 0.42),
      '800': mix(color, bg, 0.62),
      '900': mix(color, bg, 0.8),
      '950': mix(color, bg, 0.9),
    };
  }
  return {
    '100': darken(color, 0.55),
    '200': darken(color, 0.42),
    '300': darken(color, 0.28),
    '400': darken(color, 0.12),
    '500': color,
    '600': darken(color, 0.05),
    '700': mix(color, bg, 0.55),
    '800': mix(color, bg, 0.72),
    '900': mix(color, bg, 0.86),
    '950': mix(color, bg, 0.93),
  };
}

function buildPreset(seed: ThemeSeed): ThemePreset {
  const neutral = buildNeutral(seed);
  const vars: Record<string, string> = {};
  for (const shade of NEUTRAL_SHADES) {
    vars[`--color-neutral-${shade}`] = neutral[shade];
  }
  const families: Array<[string, string]> = [
    ['amber', seed.warn],
    ['red', seed.danger],
    ['emerald', seed.accent],
    ['sky', seed.info],
    ['orange', seed.claude],
  ];
  for (const [family, color] of families) {
    const scale = buildSemantic(color, seed.bg, seed.mode);
    for (const shade of SEMANTIC_SHADES) {
      vars[`--color-${family}-${shade}`] = scale[shade];
    }
  }
  return {
    id: seed.id,
    name: seed.name,
    family: seed.family,
    mode: seed.mode,
    vars,
    preview: {
      bg: neutral['950'],
      surface: neutral['900'],
      border: neutral['700'],
      accent: vars['--color-emerald-500'],
      text: neutral['100'],
      muted: neutral['500'],
    },
  };
}

const SEEDS: ThemeSeed[] = [
  // ---- dark themes --------------------------------------------------------
  {
    id: 'graphite',
    name: '石墨 Graphite',
    family: 'Seven',
    mode: 'dark',
    bg: '#141518',
    surface: '#1b1d21',
    text: '#d4d8de',
    muted: '#8f98a4',
    accent: '#7fb3a9',
    warn: '#c9a76c',
    danger: '#cf8a8a',
    info: '#86a9c7',
    claude: '#c49a7a',
  },
  {
    id: 'github-dimmed',
    name: 'GitHub Dimmed',
    family: 'GitHub Primer',
    mode: 'dark',
    bg: '#22272e',
    surface: '#2d333b',
    text: '#adbac7',
    muted: '#8b98a5',
    accent: '#57ab5a',
    warn: '#c69026',
    danger: '#e5534b',
    info: '#539bf5',
    claude: '#e0823d',
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    family: 'Catppuccin',
    mode: 'dark',
    bg: '#181825',
    surface: '#1e1e2e',
    text: '#cdd6f4',
    muted: '#7f849c',
    accent: '#a6e3a1',
    warn: '#f9e2af',
    danger: '#f38ba8',
    info: '#89b4fa',
    claude: '#fab387',
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    family: 'Tokyo Night',
    mode: 'dark',
    bg: '#16161e',
    surface: '#1a1b26',
    text: '#c0caf5',
    muted: '#7982a9',
    accent: '#9ece6a',
    warn: '#e0af68',
    danger: '#f7768e',
    info: '#7aa2f7',
    claude: '#ff9e64',
  },
  {
    id: 'gruvbox-dark',
    name: 'Gruvbox Dark',
    family: 'Gruvbox',
    mode: 'dark',
    bg: '#1d2021',
    surface: '#282828',
    text: '#ebdbb2',
    muted: '#a89984',
    accent: '#b8bb26',
    warn: '#fabd2f',
    danger: '#fb4934',
    info: '#83a598',
    claude: '#fe8019',
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    family: 'Rosé Pine',
    mode: 'dark',
    bg: '#191724',
    surface: '#1f1d2e',
    text: '#e0def4',
    muted: '#908caa',
    accent: '#9ccfd8',
    warn: '#f6c177',
    danger: '#eb6f92',
    info: '#c4a7e7',
    claude: '#ebbcba',
  },
  {
    id: 'nord',
    name: 'Nord',
    family: 'Nord',
    mode: 'dark',
    bg: '#2e3440',
    surface: '#3b4252',
    text: '#eceff4',
    muted: '#97a3b9',
    accent: '#88c0d0',
    warn: '#ebcb8b',
    danger: '#cf7a83',
    info: '#81a1c1',
    claude: '#d08770',
  },
  {
    id: 'dracula',
    name: 'Dracula',
    family: 'Dracula',
    mode: 'dark',
    bg: '#21222c',
    surface: '#282a36',
    text: '#f8f8f2',
    muted: '#8b93c4',
    accent: '#50fa7b',
    warn: '#f1fa8c',
    danger: '#ff5555',
    info: '#8be9fd',
    claude: '#ffb86c',
  },
  // ---- light themes -------------------------------------------------------
  {
    id: 'paper',
    name: '暖纸 Paper',
    family: 'Seven',
    mode: 'light',
    bg: '#ede9e1',
    surface: '#faf8f5',
    text: '#26231f',
    muted: '#6b675e',
    accent: '#2f7468',
    warn: '#d97706',
    danger: '#b93b3b',
    info: '#2f6184',
    claude: '#b55a24',
  },
  {
    id: 'catppuccin-latte',
    name: 'Catppuccin Latte',
    family: 'Catppuccin',
    mode: 'light',
    bg: '#e6e9ef',
    surface: '#eff1f5',
    text: '#4c4f69',
    muted: '#5f627a',
    accent: '#0f6b6e',
    warn: '#c67a10',
    danger: '#d20f39',
    info: '#1e66f5',
    claude: '#e66312',
  },
  {
    id: 'github-light',
    name: 'GitHub Light',
    family: 'GitHub Primer',
    mode: 'light',
    bg: '#f6f8fa',
    surface: '#ffffff',
    text: '#1f2328',
    muted: '#59636e',
    accent: '#1a7f37',
    warn: '#d18616',
    danger: '#cf222e',
    info: '#0969da',
    claude: '#bc4c00',
  },
  {
    id: 'gruvbox-light',
    name: 'Gruvbox Light',
    family: 'Gruvbox',
    mode: 'light',
    bg: '#f2e5bc',
    surface: '#fbf1c7',
    text: '#3c3836',
    muted: '#6b5f55',
    accent: '#625e0a',
    warn: '#b87d18',
    danger: '#cc241d',
    info: '#458588',
    claude: '#d65d0e',
  },
];

export const THEME_PRESETS: ThemePreset[] = SEEDS.map(buildPreset);

const PRESET_BY_ID = new Map(THEME_PRESETS.map((preset) => [preset.id, preset]));
const DEFAULT_DARK_THEME_ID = 'graphite';
const DEFAULT_LIGHT_THEME_ID = 'paper';

export function getThemePreset(themeId: string | null | undefined): ThemePreset {
  if (themeId && PRESET_BY_ID.has(themeId)) return PRESET_BY_ID.get(themeId)!;
  return PRESET_BY_ID.get(DEFAULT_DARK_THEME_ID)!;
}

export function defaultThemeForMode(mode: ThemeMode): string {
  return mode === 'light' ? DEFAULT_LIGHT_THEME_ID : DEFAULT_DARK_THEME_ID;
}

function systemPrefersLight(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
  );
}

/** Resolve the stored theme id, migrating the old 'dark'/'light' values. */
export function resolveInitialTheme(): string {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored && PRESET_BY_ID.has(stored)) return stored;
    if (stored === 'light' || stored === 'dark') {
      return defaultThemeForMode(stored);
    }
  } catch {
    // storage unavailable — fall through to system preference
  }
  return defaultThemeForMode(systemPrefersLight() ? 'light' : 'dark');
}

export function applyTheme(themeId: string): void {
  const preset = getThemePreset(themeId);
  const root = document.documentElement;
  root.dataset.theme = preset.mode;
  root.dataset.palette = preset.id;
  root.classList.toggle('dark', preset.mode === 'dark');
  root.style.colorScheme = preset.mode;
  for (const [name, value] of Object.entries(preset.vars)) {
    root.style.setProperty(name, value);
  }
}

export function saveThemePreference(themeId: string): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
    rememberThemeForMode(themeId);
  } catch {
    // storage unavailable — theme still applies for this session
  }
}

export function hasStoredThemePreference(): boolean {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function readLastThemes(): Partial<Record<ThemeMode, string>> {
  try {
    const raw = localStorage.getItem(LAST_THEME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<ThemeMode, string>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function rememberThemeForMode(themeId: string): void {
  const preset = PRESET_BY_ID.get(themeId);
  if (!preset) return;
  try {
    const last = readLastThemes();
    last[preset.mode] = preset.id;
    localStorage.setItem(LAST_THEME_KEY, JSON.stringify(last));
  } catch {
    // storage unavailable — last-mode memory is optional
  }
}

export function lastThemeForMode(mode: ThemeMode): string | null {
  const last = readLastThemes();
  const id = last[mode];
  return id && PRESET_BY_ID.get(id)?.mode === mode ? id : null;
}
