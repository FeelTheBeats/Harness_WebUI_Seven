// Favorite / common models: keys (`providerID/modelID`) pinned to the top
// of the composer model picker. Local-only persistence in localStorage,
// shared across panes/windows via the storage event.

import { useSyncExternalStore } from 'react';

import { onStorageKey } from '../lib/storageSync';

const STORAGE_KEY = 'seven.favoriteModels.v1';
const EMPTY: string[] = [];

type Listener = () => void;

function loadKeys(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const keys: string[] = [];
    for (const value of parsed) {
      if (typeof value === 'string' && value && !seen.has(value)) {
        seen.add(value);
        keys.push(value);
      }
    }
    return keys;
  } catch {
    return [];
  }
}

class FavoriteModelsStore {
  private keys: string[] = loadKeys();
  private listeners = new Set<Listener>();

  constructor() {
    onStorageKey(STORAGE_KEY, () => {
      this.keys = loadKeys();
      this.emit();
    });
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.keys));
    } catch {
      // storage unavailable — favorites live for this tab only
    }
  }

  /** Stable array snapshot; a new reference only when the list changes. */
  getKeys(): string[] {
    return this.keys;
  }

  isFavorite(key: string): boolean {
    return this.keys.includes(key);
  }

  toggle(key: string): boolean {
    if (!key) return false;
    const exists = this.keys.includes(key);
    this.keys = exists ? this.keys.filter((k) => k !== key) : [...this.keys, key];
    this.persist();
    this.emit();
    return !exists;
  }
}

export const favoriteModelsStore = new FavoriteModelsStore();

export function useFavoriteModelKeys(): string[] {
  return useSyncExternalStore(
    favoriteModelsStore.subscribe,
    () => favoriteModelsStore.getKeys(),
    () => EMPTY,
  );
}
