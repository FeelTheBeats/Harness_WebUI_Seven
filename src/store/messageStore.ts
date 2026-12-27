// Per-session message store.
// Source of truth = REST snapshots (message.list). SSE durable content
// events only bump `needsSync`; the owning pane hook debounces and re-pulls.
// Ephemeral *.delta events feed a live overlay (text/reasoning buffers keyed
// by assistantMessageID+ordinal) rendered after the persisted messages.

import { useSyncExternalStore } from 'react';
import type { SessionMessageInfo } from '@opencode/client/promise';

type Listener = () => void;

export interface SessionMessagesView {
  messages: SessionMessageInfo[];
  liveText: string;
  liveReasoning: string;
  needsSync: number;
  loaded: boolean;
}

const EMPTY_VIEW: SessionMessagesView = {
  messages: [],
  liveText: '',
  liveReasoning: '',
  needsSync: 0,
  loaded: false,
};

interface MutableView extends SessionMessagesView {
  liveByKey: Map<string, string>;
}

class MessageStore {
  private views = new Map<string, MutableView>();
  private snapshots = new Map<string, SessionMessagesView>();
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private ensure(sessionID: string): MutableView {
    let view = this.views.get(sessionID);
    if (!view) {
      view = { ...EMPTY_VIEW, messages: [], liveByKey: new Map() };
      this.views.set(sessionID, view);
    }
    return view;
  }

  /** Publish a fresh snapshot object for one session (stable refs elsewhere). */
  private publish(sessionID: string): void {
    const view = this.ensure(sessionID);
    this.snapshots.set(sessionID, {
      messages: view.messages,
      liveText: view.liveText,
      liveReasoning: view.liveReasoning,
      needsSync: view.needsSync,
      loaded: view.loaded,
    });
    this.emit();
  }

  getView(sessionID: string | null): SessionMessagesView {
    if (!sessionID) return EMPTY_VIEW;
    return this.snapshots.get(sessionID) ?? EMPTY_VIEW;
  }

  trackedSessionIDs(): string[] {
    return [...this.views.keys()];
  }

  /** REST snapshot replaces persisted messages and clears the live overlay. */
  setMessages(sessionID: string, messages: SessionMessageInfo[]): void {
    const view = this.ensure(sessionID);
    view.messages = messages;
    view.loaded = true;
    view.liveByKey.clear();
    view.liveText = '';
    view.liveReasoning = '';
    this.publish(sessionID);
  }

  /** Mark dirty: owning hook will debounce + re-pull message.list. */
  requestSync(sessionID: string): void {
    const view = this.ensure(sessionID);
    view.needsSync += 1;
    this.publish(sessionID);
  }

  requestSyncForAllTracked(): void {
    for (const sessionID of this.views.keys()) this.requestSync(sessionID);
  }

  clearSession(sessionID: string): void {
    if (!this.views.delete(sessionID)) return;
    this.snapshots.delete(sessionID);
    this.emit();
  }

  appendLive(
    sessionID: string,
    assistantMessageID: string,
    ordinal: number,
    kind: 'text' | 'reasoning',
    delta: string,
  ): void {
    const view = this.ensure(sessionID);
    const key = `${assistantMessageID}:${ordinal}:${kind}`;
    view.liveByKey.set(key, (view.liveByKey.get(key) ?? '') + delta);
    this.rebuildLive(view);
    this.publish(sessionID);
  }

  clearLive(
    sessionID: string,
    assistantMessageID: string | null,
    kind: 'text' | 'reasoning' | null,
  ): void {
    const view = this.ensure(sessionID);
    if (assistantMessageID === null) {
      view.liveByKey.clear();
    } else {
      for (const key of [...view.liveByKey.keys()]) {
        if (key.startsWith(`${assistantMessageID}:`) && (kind === null || key.endsWith(`:${kind}`))) {
          view.liveByKey.delete(key);
        }
      }
    }
    this.rebuildLive(view);
    this.publish(sessionID);
  }

  private rebuildLive(view: MutableView): void {
    let text = '';
    let reasoning = '';
    const keys = [...view.liveByKey.keys()].sort();
    for (const key of keys) {
      const value = view.liveByKey.get(key) ?? '';
      if (key.endsWith(':text')) text += value;
      else if (key.endsWith(':reasoning')) reasoning += value;
    }
    view.liveText = text;
    view.liveReasoning = reasoning;
  }
}

export const messageStore = new MessageStore();

export function useSessionMessages(sessionID: string | null): SessionMessagesView {
  return useSyncExternalStore(
    messageStore.subscribe,
    () => messageStore.getView(sessionID),
    () => EMPTY_VIEW,
  );
}
