// Session metadata + run status, sharded by sessionID.
// Fed by REST (get/list/create) and granular SSE lifecycle events
// (created/renamed/moved/agent|model.selected/status/idle/deleted...).
// There is no session.updated event in v2 — these merges are the update path.

import { useMemo, useSyncExternalStore } from 'react';
import type { ModelRef, SessionInfo } from '@opencode/client/promise';

type Listener = () => void;

export type SessionRunStatus =
  | { type: 'idle' }
  | { type: 'busy' }
  | { type: 'retry'; message: string }
  | { type: 'unknown' };

export type SessionPhaseKind =
  | 'waiting'
  | 'thinking'
  | 'tool'
  | 'generating'
  | 'permission'
  | 'retry';

export interface SessionPhase {
  kind: SessionPhaseKind;
  tool?: string;
}

export interface SessionMeta {
  sessionID: string;
  title?: string;
  agent?: string;
  model?: ModelRef;
  directory?: string;
  parentID?: string;
  status: SessionRunStatus;
  phase?: SessionPhase | null;
  busySince?: number;
  deleted: boolean;
}

const UNKNOWN_META = (sessionID: string): SessionMeta => ({
  sessionID,
  status: { type: 'unknown' },
  deleted: false,
});

class SessionStore {
  private meta = new Map<string, SessionMeta>();
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private ensure(sessionID: string): SessionMeta {
    let entry = this.meta.get(sessionID);
    if (!entry) {
      entry = UNKNOWN_META(sessionID);
      this.meta.set(sessionID, entry);
    }
    return entry;
  }

  private replace(sessionID: string, next: SessionMeta): void {
    this.meta.set(sessionID, next);
    this.emit();
  }

  /** Full REST info (get/create/list) overwrites known fields. */
  setInfo(info: SessionInfo): void {
    const prev = this.ensure(info.id);
    this.replace(info.id, {
      ...prev,
      title: info.title ?? prev.title,
      agent: info.agent ?? prev.agent,
      model: info.model ?? prev.model,
      directory: info.location?.directory ?? prev.directory,
      parentID: info.parentID ?? prev.parentID,
      deleted: false,
    });
  }

  setTitle(sessionID: string, title: string): void {
    const prev = this.ensure(sessionID);
    this.replace(sessionID, { ...prev, title });
  }

  setDirectory(sessionID: string, directory: string): void {
    const prev = this.ensure(sessionID);
    this.replace(sessionID, { ...prev, directory });
  }

  setAgent(sessionID: string, agent: string): void {
    const prev = this.ensure(sessionID);
    this.replace(sessionID, { ...prev, agent });
  }

  setModel(sessionID: string, model: ModelRef): void {
    const prev = this.ensure(sessionID);
    this.replace(sessionID, { ...prev, model });
  }

  setStatus(sessionID: string, status: SessionRunStatus): void {
    const prev = this.ensure(sessionID);
    if (prev.status.type === status.type && prev.status.type !== 'retry') return;
    const running = status.type === 'busy' || status.type === 'retry';
    const wasRunning = prev.status.type === 'busy' || prev.status.type === 'retry';
    this.replace(sessionID, {
      ...prev,
      status,
      busySince: running ? (wasRunning && prev.busySince ? prev.busySince : Date.now()) : undefined,
      phase: running ? (prev.phase ?? { kind: status.type === 'retry' ? 'retry' : 'waiting' }) : null,
    });
  }

  setPhase(sessionID: string, phase: SessionPhase | null): void {
    const prev = this.ensure(sessionID);
    const same =
      (prev.phase?.kind ?? null) === (phase?.kind ?? null) &&
      (prev.phase?.tool ?? null) === (phase?.tool ?? null);
    if (same) return;
    this.replace(sessionID, { ...prev, phase });
  }

  markDeleted(sessionID: string): void {
    const prev = this.ensure(sessionID);
    this.replace(sessionID, { ...prev, deleted: true, status: { type: 'idle' } });
  }

  /** Newline-joined ids of tracked sessions currently busy/retry. */
  busySessionIdsSnapshot(): string {
    return Array.from(this.meta.entries())
      .filter(([, meta]) => meta.status.type === 'busy' || meta.status.type === 'retry')
      .map(([id]) => id)
      .join('\n');
  }

  getMeta(sessionID: string | null): SessionMeta | null {
    if (!sessionID) return null;
    return this.meta.get(sessionID) ?? null;
  }
}

export const sessionStore = new SessionStore();

export function useSessionMeta(sessionID: string | null): SessionMeta | null {
  return useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.getMeta(sessionID),
    () => null,
  );
}

export function useBusySessionIds(): string[] {
  const snapshot = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.busySessionIdsSnapshot(),
    () => '',
  );
  return useMemo(() => (snapshot ? snapshot.split('\n') : []), [snapshot]);
}

export function useIsSessionBusy(sessionID: string | null): boolean {
  const meta = useSessionMeta(sessionID);
  return meta?.status.type === 'busy' || meta?.status.type === 'retry';
}
