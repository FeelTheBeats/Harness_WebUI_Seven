// Pending session-form store, sharded by sessionID (mirrors
// permissionStore). Fed by SSE form.created/replied/cancelled events and
// REST snapshots (session.form.list per session). Snapshots are stable
// array refs per session so useSyncExternalStore subscribers only
// re-render when their own session's forms actually change.

import { useSyncExternalStore } from 'react';
import type { FormInfo } from '@opencode/client/promise';

type Listener = () => void;

class FormStore {
  private bySession = new Map<string, FormInfo[]>();
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  /** Replace a session's pending list from a REST snapshot. */
  setForSession(sessionID: string, forms: FormInfo[]): void {
    const existing = this.bySession.get(sessionID) ?? [];
    const same =
      existing.length === forms.length &&
      existing.every((form, i) => form.id === forms[i]?.id);
    if (same) return;
    this.bySession.set(sessionID, [...forms]);
    this.emit();
  }

  /** SSE form.created — insert if not already present (idempotent). */
  applyCreated(form: FormInfo): void {
    const existing = this.bySession.get(form.sessionID);
    if (!existing) {
      this.bySession.set(form.sessionID, [form]);
      this.emit();
      return;
    }
    if (existing.some((f) => f.id === form.id)) return;
    this.bySession.set(form.sessionID, [...existing, form]);
    this.emit();
  }

  /** SSE form.replied / form.cancelled (or local settle) — remove by id. */
  applySettled(sessionID: string, formID: string): void {
    const existing = this.bySession.get(sessionID);
    if (!existing || !existing.some((f) => f.id === formID)) return;
    this.bySession.set(
      sessionID,
      existing.filter((f) => f.id !== formID),
    );
    this.emit();
  }

  clearSession(sessionID: string): void {
    if (!this.bySession.delete(sessionID)) return;
    this.emit();
  }

  getForSession(sessionID: string | null): FormInfo[] {
    if (!sessionID) return EMPTY;
    return this.bySession.get(sessionID) ?? EMPTY;
  }
}

const EMPTY: FormInfo[] = [];

export const formStore = new FormStore();

export function useSessionForms(sessionID: string | null): FormInfo[] {
  return useSyncExternalStore(
    formStore.subscribe,
    () => formStore.getForSession(sessionID),
    () => EMPTY,
  );
}
