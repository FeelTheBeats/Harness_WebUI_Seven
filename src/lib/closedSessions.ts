// Sessions the user explicitly closed (card close button / long-press).
// They leave the Live lists (sidebar + board + Alt+↑/↓ cycle) and remain
// available in History until reopened, which clears the mark. Persisted
// locally and synchronized across tabs.
import { useSyncExternalStore } from 'react';

import { onStorageKey } from './storageSync';

const STORAGE_KEY = 'seven.closedSessions.v1';

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

export function readClosedSessionIds(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

let snapshot: ReadonlySet<string> = readClosedSessionIds();

onStorageKey(STORAGE_KEY, () => {
  snapshot = readClosedSessionIds();
  emit();
});

export function subscribeClosedSessions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function persistClosedSessionIds(ids: ReadonlySet<string>): void {
  snapshot = new Set(ids);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // storage unavailable — closed marks stay in-memory only
  }
  emit();
}

/** Read-modify-write against the latest storage state (avoids tab overwrite). */
export function updateClosedSession(id: string, closed: boolean): ReadonlySet<string> {
  const latest = readClosedSessionIds();
  const next = new Set(latest);
  if (closed) next.add(id);
  else next.delete(id);
  if (next.size === latest.size && [...next].every((item) => latest.has(item))) {
    snapshot = next;
    return snapshot;
  }
  persistClosedSessionIds(next);
  return snapshot;
}

export function useClosedSessionIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribeClosedSessions,
    () => snapshot,
    () => snapshot,
  );
}
