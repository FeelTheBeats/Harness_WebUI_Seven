// Claude Code board connection (agents-board-seven HTTP API).
// Persisted to localStorage like the OpenCode server config; synced across
// windows via the storage event so standalone windows stay consistent.

import { useSyncExternalStore } from 'react';

export interface ClaudeBoardConfig {
  baseUrl: string;
  token: string;
  enabled: boolean;
}

export const DEFAULT_CLAUDE_CONFIG: ClaudeBoardConfig = {
  baseUrl: 'http://127.0.0.1:8787',
  token: '',
  enabled: true,
};

const STORAGE_KEY = 'seven.claude.v1';

function normalize(raw: unknown): ClaudeBoardConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CLAUDE_CONFIG };
  }
  const stored = raw as Record<string, unknown>;
  return {
    baseUrl:
      typeof stored.baseUrl === 'string' && stored.baseUrl.trim()
        ? stored.baseUrl.trim()
        : DEFAULT_CLAUDE_CONFIG.baseUrl,
    token: typeof stored.token === 'string' ? stored.token.trim() : '',
    enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_CLAUDE_CONFIG.enabled,
  };
}

function load(): ClaudeBoardConfig {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLAUDE_CONFIG };
    return normalize(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CLAUDE_CONFIG };
  }
}

let current: ClaudeBoardConfig = load();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

export function getClaudeConfig(): ClaudeBoardConfig {
  return current;
}

export function saveClaudeConfig(next: ClaudeBoardConfig): void {
  current = normalize(next);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // storage unavailable — config lives for this tab only
  }
  emit();
}

export function updateClaudeConfig(patch: Partial<ClaudeBoardConfig>): void {
  // Merge onto the latest persisted config so two tabs editing different
  // fields do not overwrite each other with a stale snapshot.
  const latest = load();
  saveClaudeConfig({ ...latest, ...patch });
}

export function useClaudeConfig(): ClaudeBoardConfig {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getClaudeConfig,
    () => DEFAULT_CLAUDE_CONFIG,
  );
}

/** True when the board API can actually be queried. */
export function isClaudeConfigured(cfg: ClaudeBoardConfig): boolean {
  return cfg.enabled && cfg.baseUrl.trim().length > 0 && cfg.token.trim().length > 0;
}

// Cross-window sync: another tab changed the config.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    current = load();
    emit();
  });
}
