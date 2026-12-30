// Per-session bookmarks: favorite star + user note, keyed by sessionID.
// Local-only persistence (browser localStorage) — server session metadata
// is intentionally untouched. Stable per-id snapshots for useSyncExternalStore.

import { useSyncExternalStore } from 'react';

import { onStorageKey } from '../lib/storageSync';

export interface SessionBookmark {
  favorite?: boolean;
  note?: string;
}

const EMPTY: SessionBookmark = {};
const STORAGE_KEY = 'seven.session.bookmarks.v1';

type Listener = () => void;

class SessionBookmarksStore {
  private byId = new Map<string, SessionBookmark>();
  private listeners = new Set<Listener>();

  constructor() {
    this.reload();
    onStorageKey(STORAGE_KEY, () => {
      this.reload();
      this.emit();
    });
  }

  private reload(): void {
    const next = new Map<string, SessionBookmark>();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, SessionBookmark>;
        for (const [id, value] of Object.entries(parsed)) {
          if (value && typeof value === 'object') {
            next.set(id, {
              favorite: value.favorite === true ? true : undefined,
              note: typeof value.note === 'string' && value.note ? value.note : undefined,
            });
          }
        }
      }
    } catch {
      // Corrupt/unavailable storage — start empty.
    }
    this.byId = next;
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.byId)));
    } catch {
      // storage unavailable — bookmarks live for this tab only
    }
  }

  get(sessionID: string | null): SessionBookmark {
    if (!sessionID) return EMPTY;
    return this.byId.get(sessionID) ?? EMPTY;
  }

  isFavorite(sessionID: string): boolean {
    return this.byId.get(sessionID)?.favorite === true;
  }

  toggleFavorite(sessionID: string): boolean {
    const prev = this.byId.get(sessionID) ?? EMPTY;
    const next: SessionBookmark = { ...prev, favorite: !prev.favorite };
    if (!next.favorite) delete next.favorite;
    this.byId.set(sessionID, next);
    this.persist();
    this.emit();
    return next.favorite === true;
  }

  setNote(sessionID: string, note: string): void {
    const prev = this.byId.get(sessionID) ?? EMPTY;
    const trimmed = note.trim();
    const next: SessionBookmark = { ...prev };
    if (trimmed) next.note = trimmed;
    else delete next.note;
    this.byId.set(sessionID, next);
    this.persist();
    this.emit();
  }

  /** IDs of favorited sessions (fresh array — cache via hook below). */
  favoriteIds(): string[] {
    const ids: string[] = [];
    for (const [id, value] of this.byId) if (value.favorite) ids.push(id);
    return ids;
  }
}

export const sessionBookmarks = new SessionBookmarksStore();

export function useSessionBookmark(sessionID: string | null): SessionBookmark {
  return useSyncExternalStore(
    sessionBookmarks.subscribe,
    () => sessionBookmarks.get(sessionID),
    () => EMPTY,
  );
}

let lastFavSnapshot: string[] = [];
let lastFavKey = '';
function favoriteIdsSnapshot(): string[] {
  const ids = sessionBookmarks.favoriteIds().sort();
  const key = ids.join(',');
  if (key === lastFavKey) return lastFavSnapshot;
  lastFavKey = key;
  lastFavSnapshot = ids;
  return ids;
}

export function useFavoriteSessionIds(): string[] {
  return useSyncExternalStore(
    sessionBookmarks.subscribe,
    favoriteIdsSnapshot,
    favoriteIdsSnapshot,
  );
}
