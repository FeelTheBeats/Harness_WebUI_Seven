// Per-pane terminal output lines (ls/pwd/help/clear + command echoes).
// Lives outside ChatPane so the Dashboard directory bar can render the
// focused pane's log in its focus-only popup; panes no longer carry a
// permanent terminal area.
import { useSyncExternalStore } from 'react';

export interface TerminalLine {
  id: number;
  kind: 'cmd' | 'out' | 'err';
  text: string;
}

const EMPTY: TerminalLine[] = [];
const MAX_LINES = 200;

type Listener = () => void;

class TerminalStore {
  private linesByPane = new Map<string, TerminalLine[]>();
  private listeners = new Set<Listener>();
  private nextId = 0;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  getLines(paneId: string): TerminalLine[] {
    return this.linesByPane.get(paneId) ?? EMPTY;
  }

  append(paneId: string, kind: TerminalLine['kind'], text: string): void {
    const id = ++this.nextId;
    const prev = this.linesByPane.get(paneId) ?? EMPTY;
    this.linesByPane.set(paneId, [...prev.slice(-(MAX_LINES - 1)), { id, kind, text }]);
    this.emit();
  }

  clear(paneId: string): void {
    if (!this.linesByPane.has(paneId)) return;
    this.linesByPane.set(paneId, EMPTY);
    this.emit();
  }
}

export const terminalStore = new TerminalStore();

export function useTerminalLines(paneId: string | null): TerminalLine[] {
  return useSyncExternalStore(
    terminalStore.subscribe,
    () => (paneId ? terminalStore.getLines(paneId) : EMPTY),
    () => EMPTY,
  );
}
