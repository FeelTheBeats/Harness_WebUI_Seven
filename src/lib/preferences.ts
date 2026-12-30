// User preferences (Settings › General), persisted to localStorage.
// Defaults preserve the original behavior exactly.
import { useSyncExternalStore } from 'react';

import { onStorageKey } from './storageSync';

export type MessageColumnWidth = '3xl' | '4xl' | '5xl' | 'full';

export interface Preferences {
  messagePageSize: number;
  messageColumnWidth: MessageColumnWidth;
  enterToSend: boolean;
  followStreaming: boolean;
  expandReasoning: boolean;
  notifyOnComplete: boolean;
  notifyOnPermission: boolean;
  alertSound: boolean;
  autoShowChangelog: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  messagePageSize: 50,
  messageColumnWidth: '4xl',
  enterToSend: true,
  followStreaming: true,
  expandReasoning: false,
  notifyOnComplete: false,
  notifyOnPermission: true,
  alertSound: true,
  autoShowChangelog: true,
};

const STORAGE_KEY = 'seven.preferences.v1';

const COLUMN_WIDTHS: MessageColumnWidth[] = ['3xl', '4xl', '5xl', 'full'];
const PAGE_SIZES = [25, 50, 100, 200];

function loadPreferences(): Preferences {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      messagePageSize: PAGE_SIZES.includes(parsed.messagePageSize ?? -1)
        ? (parsed.messagePageSize as number)
        : DEFAULT_PREFERENCES.messagePageSize,
      messageColumnWidth: COLUMN_WIDTHS.includes(parsed.messageColumnWidth as MessageColumnWidth)
        ? (parsed.messageColumnWidth as MessageColumnWidth)
        : DEFAULT_PREFERENCES.messageColumnWidth,
      enterToSend: typeof parsed.enterToSend === 'boolean' ? parsed.enterToSend : DEFAULT_PREFERENCES.enterToSend,
      followStreaming:
        typeof parsed.followStreaming === 'boolean' ? parsed.followStreaming : DEFAULT_PREFERENCES.followStreaming,
      expandReasoning:
        typeof parsed.expandReasoning === 'boolean' ? parsed.expandReasoning : DEFAULT_PREFERENCES.expandReasoning,
      notifyOnComplete:
        typeof parsed.notifyOnComplete === 'boolean' ? parsed.notifyOnComplete : DEFAULT_PREFERENCES.notifyOnComplete,
      notifyOnPermission:
        typeof parsed.notifyOnPermission === 'boolean'
          ? parsed.notifyOnPermission
          : DEFAULT_PREFERENCES.notifyOnPermission,
      alertSound:
        typeof parsed.alertSound === 'boolean' ? parsed.alertSound : DEFAULT_PREFERENCES.alertSound,
      autoShowChangelog:
        typeof parsed.autoShowChangelog === 'boolean'
          ? parsed.autoShowChangelog
          : DEFAULT_PREFERENCES.autoShowChangelog,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

let current: Preferences = loadPreferences();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

onStorageKey(STORAGE_KEY, () => {
  current = loadPreferences();
  emit();
});

export function getPreferences(): Preferences {
  return current;
}

export function updatePreferences(patch: Partial<Preferences>): void {
  current = { ...current, ...patch };
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // storage unavailable — preferences live for this tab only
  }
  emit();
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getPreferences,
    () => DEFAULT_PREFERENCES,
  );
}
