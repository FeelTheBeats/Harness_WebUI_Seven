// Theme state hook: multi-theme presets, persistence, cross-window sync,
// system-preference following (until the user explicitly picks), Alt+L
// toggles between the last used dark / light theme.

import { useCallback, useEffect, useRef, useState } from 'react';

import { onStorageKey } from '../lib/storageSync';
import {
  applyTheme,
  defaultThemeForMode,
  getThemePreset,
  hasStoredThemePreference,
  lastThemeForMode,
  resolveInitialTheme,
  saveThemePreference,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from '../lib/theme';

const THEME_IDS = new Set(THEME_PRESETS.map((preset) => preset.id));

function defaultForMode(mode: ThemeMode): string {
  return defaultThemeForMode(mode);
}

export function useTheme() {
  const [themeId, setThemeId] = useState<string>(() => resolveInitialTheme());
  const themeIdRef = useRef(themeId);

  useEffect(() => {
    themeIdRef.current = themeId;
    applyTheme(themeId);
  }, [themeId]);

  // Sync theme changes made in other windows.
  useEffect(() => {
    return onStorageKey(THEME_STORAGE_KEY, (_key, newValue) => {
      if (newValue && THEME_IDS.has(newValue)) {
        setThemeId(newValue);
      } else if (newValue === 'light' || newValue === 'dark') {
        setThemeId(defaultForMode(newValue));
      } else if (newValue === null) {
        const media =
          typeof window !== 'undefined' && window.matchMedia
            ? window.matchMedia('(prefers-color-scheme: light)')
            : null;
        setThemeId(defaultForMode(media?.matches ? 'light' : 'dark'));
      }
    });
  }, []);

  // Follow OS light/dark changes until the user makes an explicit choice.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (event: MediaQueryListEvent) => {
      if (!hasStoredThemePreference()) {
        setThemeId(defaultForMode(event.matches ? 'light' : 'dark'));
      }
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const setTheme = useCallback((id: string) => {
    if (!THEME_IDS.has(id)) return;
    saveThemePreference(id);
    themeIdRef.current = id;
    setThemeId(id);
  }, []);

  const toggle = useCallback(() => {
    const current = getThemePreset(themeIdRef.current);
    const targetMode: ThemeMode = current.mode === 'dark' ? 'light' : 'dark';
    const next = lastThemeForMode(targetMode) ?? defaultForMode(targetMode);
    setTheme(next);
  }, [setTheme]);

  // Alt+L toggles between the last used light/dark theme from anywhere.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey && event.code === 'KeyL' && !event.repeat) {
        event.preventDefault();
        toggle();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  const preset = getThemePreset(themeId);
  return {
    themeId: preset.id,
    preset,
    themes: THEME_PRESETS,
    mode: preset.mode,
    isDark: preset.mode === 'dark',
    setTheme,
    toggle,
  };
}
