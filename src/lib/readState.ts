// Per-session unread markers: sessionID -> latest unread trigger timestamp
// (absent = read). Persisted locally and synced across windows.

import { useSyncExternalStore } from 'react';

import { onStorageKey } from './storageSync';

const STORAGE_KEY = 'seven.unread.v1';

type UnreadMap = Record<string, number>;

function loadUnread(): UnreadMap {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const map: UnreadMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) map[id] = value;
    }
    return map;
  } catch {
    return {};
  }
}

let entries: UnreadMap = loadUnread();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function persist(): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // storage unavailable — unread markers live for this tab only
  }
}

onStorageKey(STORAGE_KEY, () => {
  entries = loadUnread();
  emit();
});

export function markSessionUnread(sessionId: string, ts?: number): void {
  if (!sessionId) return;
  const nextTs = ts ?? Date.now();
  const prev = entries[sessionId];
  if (prev !== undefined && prev >= nextTs) return;
  entries = { ...entries, [sessionId]: nextTs };
  persist();
  emit();
}

export function markSessionRead(sessionId: string): void {
  if (!(sessionId in entries)) return;
  const next: UnreadMap = { ...entries };
  delete next[sessionId];
  entries = next;
  persist();
  emit();
}

export function markAllSessionsRead(ids: Iterable<string>): void {
  let changed = false;
  const next: UnreadMap = { ...entries };
  for (const id of ids) {
    if (id in next) {
      delete next[id];
      changed = true;
    }
  }
  if (!changed) return;
  entries = next;
  persist();
  emit();
}

export function clearAllUnread(): void {
  if (Object.keys(entries).length === 0) return;
  entries = {};
  persist();
  emit();
}

let lastIdsKey = '';
let lastIdsSnapshot: string[] = [];

function unreadIdsSnapshot(): string[] {
  const ids = Object.keys(entries).sort();
  const key = JSON.stringify(ids);
  if (key === lastIdsKey) return lastIdsSnapshot;
  lastIdsKey = key;
  lastIdsSnapshot = ids;
  return ids;
}

export function getUnreadSessionIds(): string[] {
  return unreadIdsSnapshot();
}

export function subscribeUnread(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useIsSessionUnread(sessionId: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribeUnread,
    () => (sessionId ? sessionId in entries : false),
    () => false,
  );
}

export function useUnreadCount(): number {
  return useSyncExternalStore(
    subscribeUnread,
    () => unreadIdsSnapshot().length,
    () => 0,
  );
}
