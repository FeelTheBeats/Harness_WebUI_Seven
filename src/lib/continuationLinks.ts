// Persisted map of context-limit continuation links (from -> to), synced across
// browser windows via the storage event.
import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'seven.continuationLinks.v1';
const MAX_LINKS = 200;

interface ContinuationLink {
  from: string;
  to: string;
}

export interface ContinuationRelations {
  next: string[];
  prev: string[];
}

const EMPTY: ContinuationRelations = { next: [], prev: [] };

function readLinks(): ContinuationLink[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ContinuationLink =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as ContinuationLink).from === 'string' &&
        typeof (item as ContinuationLink).to === 'string',
    );
  } catch {
    return [];
  }
}

let links: ContinuationLink[] = typeof window === 'undefined' ? [] : readLinks();
const listeners = new Set<() => void>();
const cache = new Map<string, ContinuationRelations>();

function emit(): void {
  cache.clear();
  for (const listener of listeners) listener();
}

function persist(): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(links));
  } catch {
    // storage unavailable — links live for this window only
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    links = readLinks();
    emit();
  });
}

function relationsFor(id: string | null | undefined): ContinuationRelations {
  if (!id) return EMPTY;
  const cached = cache.get(id);
  if (cached) return cached;
  const next: string[] = [];
  const prev: string[] = [];
  for (const link of links) {
    if (link.from === id) {
      if (!next.includes(link.to)) next.push(link.to);
    } else if (link.to === id) {
      if (!prev.includes(link.from)) prev.push(link.from);
    }
  }
  const relations = next.length === 0 && prev.length === 0 ? EMPTY : { next, prev };
  cache.set(id, relations);
  return relations;
}

export function addContinuationLink(from: string, to: string): void {
  if (!from || !to || from === to) return;
  if (links.some((link) => link.from === from && link.to === to)) return;
  links = [...links, { from, to }];
  if (links.length > MAX_LINKS) links = links.slice(links.length - MAX_LINKS);
  persist();
  emit();
}

export function getContinuationRelations(id: string): ContinuationRelations {
  return relationsFor(id);
}

export function useContinuationRelations(id: string | null | undefined): ContinuationRelations {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => relationsFor(id),
    () => relationsFor(id),
  );
}
