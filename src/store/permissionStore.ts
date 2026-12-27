// Permission pending-request store, sharded by sessionID.
// Single source of truth for both per-Pane permission bars and the global
// inbox. Updated from SSE permission.asked/replied events and from REST
// snapshots (permission.list per session). Snapshots are stable array refs
// per session so useSyncExternalStore subscribers only re-render when their
// own session's list actually changes.

import { useSyncExternalStore } from 'react';
import type { PermissionRequest } from '@opencode/client/promise';

type Listener = () => void;

class PermissionStore {
  private bySession = new Map<string, PermissionRequest[]>();
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  /** Replace a session's pending list from a REST snapshot. */
  setForSession(sessionID: string, requests: PermissionRequest[]): void {
    const existing = this.bySession.get(sessionID) ?? [];
    const same =
      existing.length === requests.length &&
      existing.every((req, i) => req.id === requests[i]?.id);
    if (same) return;
    this.bySession.set(sessionID, [...requests]);
    this.emit();
  }

  /** SSE permission.asked — insert if not already present (idempotent). */
  applyAsked(request: PermissionRequest): void {
    const existing = this.bySession.get(request.sessionID);
    if (!existing) {
      this.bySession.set(request.sessionID, [request]);
      this.emit();
      return;
    }
    if (existing.some((req) => req.id === request.id)) return;
    this.bySession.set(request.sessionID, [...existing, request]);
    this.emit();
  }

  /** SSE permission.replied (or local reply success) — remove by id. */
  applyReplied(sessionID: string, requestID: string): void {
    const existing = this.bySession.get(sessionID);
    if (!existing || !existing.some((req) => req.id === requestID)) return;
    this.bySession.set(
      sessionID,
      existing.filter((req) => req.id !== requestID),
    );
    this.emit();
  }

  clearSession(sessionID: string): void {
    if (!this.bySession.delete(sessionID)) return;
    this.emit();
  }

  getForSession(sessionID: string | null): PermissionRequest[] {
    if (!sessionID) return EMPTY;
    return this.bySession.get(sessionID) ?? EMPTY;
  }

  /** All pending across sessions (for the global inbox). Fresh array each call — use via hook below. */
  getAllPending(): PermissionRequest[] {
    const all: PermissionRequest[] = [];
    for (const list of this.bySession.values()) all.push(...list);
    return all;
  }
}

const EMPTY: PermissionRequest[] = [];

export const permissionStore = new PermissionStore();

export function usePendingPermissions(sessionID: string | null): PermissionRequest[] {
  return useSyncExternalStore(
    permissionStore.subscribe,
    () => permissionStore.getForSession(sessionID),
    () => EMPTY,
  );
}

export function useAllPendingPermissions(): PermissionRequest[] {
  // getAllPending() returns a new array per call, which useSyncExternalStore
  // would treat as changed every render. Cache by a version we bump through
  // a wrapper snapshot instead: subscribe + getSnapshot must be referentially
  // stable, so memoize on the underlying per-session lists identity.
  return useSyncExternalStore(
    permissionStore.subscribe,
    getAllPendingSnapshot,
    getAllPendingSnapshot,
  );
}

let lastAllSnapshot: PermissionRequest[] = EMPTY;
let lastAllKey = '';

function getAllPendingSnapshot(): PermissionRequest[] {
  const all = permissionStore.getAllPending();
  const key = all.map((req) => `${req.sessionID}:${req.id}`).join(',');
  if (key === lastAllKey) return lastAllSnapshot;
  lastAllKey = key;
  lastAllSnapshot = all;
  return all;
}
