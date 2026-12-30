// Theme state hook: initial resolution, persistence, system-preference
// following (until the user explicitly picks), and Alt+L shortcut.

import { useCallback, useEffect, useState } from 'react';

import { onStorageKey } from '../lib/storageSync';
import {
  applyTheme,
  hasStoredThemePreference,
  resolveInitialTheme,
  saveThemePreference,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from '../lib/theme';

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => resolveInitialTheme());

  useEffect(() => {
    applyTheme(mode);
  }, [mode]);

  // Sync theme changes made in other windows.
  useEffect(() => {
    return onStorageKey(THEME_STORAGE_KEY, (_key, newValue) => {
      if (newValue === 'light' || newValue === 'dark') {
        setMode(newValue);
      } else if (newValue === null) {
        const media =
          typeof window !== 'undefined' && window.matchMedia
            ? window.matchMedia('(prefers-color-scheme: light)')
            : null;
        setMode(media?.matches ? 'light' : 'dark');
      }
    });
  }, []);

  // Follow OS light/dark changes until the user makes an explicit choice.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (event: MediaQueryListEvent) => {
      if (!hasStoredThemePreference()) {
        setMode(event.matches ? 'light' : 'dark');
      }
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const toggle = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      saveThemePreference(next);
      return next;
    });
  }, []);

  // Alt+L toggles the theme from anywhere in the dashboard.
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

  return { mode, toggle, isDark: mode === 'dark' };
}
