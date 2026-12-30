// Theme preference: persisted choice > system preference > dark.
// The actual color remapping lives in src/index.css (Tailwind v4 palette
// variables overridden under html[data-theme='light']).

export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'seven.theme.v1';
const STORAGE_KEY = THEME_STORAGE_KEY;

export function resolveInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // storage unavailable — fall through to system preference
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.classList.toggle('dark', mode === 'dark');
  root.style.colorScheme = mode;
}

export function saveThemePreference(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // storage unavailable — theme still applies for this session
  }
}

export function hasStoredThemePreference(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}
