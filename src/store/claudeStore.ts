// Claude Code agents state, polled from the agents-board-seven HTTP API.
// The board has no SSE stream — agents/history are refreshed on an interval
// while the dashboard is mounted; detailed message polling lives in
// useClaudeSession.

import { useEffect, useSyncExternalStore } from 'react';

import { listClaudeAgents, listClaudeHistory, type ClaudeAgent } from '../api/claudeBoard';
import { getClaudeConfig, isClaudeConfigured } from '../lib/claudeConfig';
import { boardKeyFromClaudeSessionId, isClaudeSessionId, makeClaudeSessionId } from '../lib/sessionRef';

export interface ClaudeSnapshot {
  agents: ClaudeAgent[];
  history: ClaudeAgent[];
  all: ClaudeAgent[];
  loaded: boolean;
  configured: boolean;
  error: string | null;
  updatedAt: number;
}

const EMPTY: ClaudeSnapshot = {
  agents: [],
  history: [],
  all: [],
  loaded: false,
  configured: false,
  error: null,
  updatedAt: 0,
};

class ClaudeStore {
  private snapshot: ClaudeSnapshot = EMPTY;
  private listeners = new Set<() => void>();
  private inFlight: Promise<void> | null = null;
  private inFlightKey = '';
  private lastJson = '';
  private lastConfigKey = '';
  private pollers = 0;
  private timer: number | undefined;
  private visibilityHandler: (() => void) | undefined;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ClaudeSnapshot => this.snapshot;

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }

  private setSnapshot(next: ClaudeSnapshot): void {
    this.snapshot = next;
    this.emit();
  }

  refresh = async (): Promise<void> => {
    const cfg = getClaudeConfig();
    if (!isClaudeConfigured(cfg)) {
      this.lastConfigKey = '';
      this.lastJson = '';
      this.inFlightKey = '';
      if (this.snapshot.configured || this.snapshot.all.length > 0 || !this.snapshot.loaded) {
        this.setSnapshot({ ...EMPTY, loaded: true, configured: false });
      }
      return;
    }
    const configKey = `${cfg.baseUrl}\n${cfg.token}\n${cfg.enabled}`;
    if (this.lastConfigKey !== configKey) {
      this.lastConfigKey = configKey;
      this.lastJson = '';
      if (this.snapshot.configured) {
        this.setSnapshot({ ...EMPTY, loaded: true, configured: true });
      }
    }
    if (this.inFlight && this.inFlightKey === configKey) return this.inFlight;
    this.inFlightKey = configKey;
    const flight = (async () => {
      try {
        const agents = await listClaudeAgents(cfg);
        let history: ClaudeAgent[] | null = null;
        let historyError: string | null = null;
        try {
          history = await listClaudeHistory(cfg);
        } catch (err) {
          historyError = err instanceof Error ? err.message : String(err);
        }
        if (this.lastConfigKey !== configKey) return;
        const effectiveHistory = history ?? this.snapshot.history;
        const seen = new Set<string>();
        const all: ClaudeAgent[] = [];
        for (const agent of [...agents, ...effectiveHistory]) {
          if (!agent?.key || seen.has(agent.key)) continue;
          seen.add(agent.key);
          all.push(agent);
        }
        const json = JSON.stringify([agents, effectiveHistory]);
        if (json === this.lastJson && this.snapshot.configured) {
          if (this.snapshot.error !== historyError) {
            this.setSnapshot({ ...this.snapshot, error: historyError, loaded: true });
          }
          return;
        }
        this.lastJson = json;
        this.setSnapshot({
          agents,
          history: effectiveHistory,
          all,
          loaded: true,
          configured: true,
          error: historyError,
          updatedAt: Date.now(),
        });
      } catch (err) {
        if (this.lastConfigKey !== configKey) return;
        const message = err instanceof Error ? err.message : String(err);
        if (message !== this.snapshot.error || !this.snapshot.loaded) {
          this.setSnapshot({
            ...this.snapshot,
            loaded: true,
            configured: true,
            error: message,
          });
        }
      }
    })().finally(() => {
      if (this.inFlight === flight) {
        this.inFlight = null;
        this.inFlightKey = '';
      }
    });
    this.inFlight = flight;
    return flight;
  };

  startPolling = (intervalMs = 3000): (() => void) => {
    this.pollers += 1;
    void this.refresh();
    if (this.timer === undefined) {
      this.timer = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        void this.refresh();
      }, intervalMs);
    }
    if (this.visibilityHandler === undefined && typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        if (!document.hidden) void this.refresh();
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    return () => {
      this.pollers = Math.max(0, this.pollers - 1);
      if (this.pollers === 0 && this.timer !== undefined) {
        window.clearInterval(this.timer);
        this.timer = undefined;
      }
      if (this.pollers === 0 && this.visibilityHandler !== undefined) {
        document.removeEventListener('visibilitychange', this.visibilityHandler);
        this.visibilityHandler = undefined;
      }
    };
  };

  findAgent(idOrKey: string | null | undefined): ClaudeAgent | undefined {
    if (!idOrKey) return undefined;
    const key = isClaudeSessionId(idOrKey) ? boardKeyFromClaudeSessionId(idOrKey) : idOrKey;
    return this.snapshot.all.find((agent) => agent.key === key);
  }

  sessionIdForAgent(agent: ClaudeAgent): string {
    return makeClaudeSessionId(agent.key);
  }
}

export const claudeStore = new ClaudeStore();

export function useClaudeSnapshot(): ClaudeSnapshot {
  return useSyncExternalStore(claudeStore.subscribe, claudeStore.getSnapshot, () => EMPTY);
}

export function useClaudeAgent(idOrKey: string | null | undefined): ClaudeAgent | undefined {
  return useSyncExternalStore(
    claudeStore.subscribe,
    () => claudeStore.findAgent(idOrKey),
    () => undefined,
  );
}

export function useClaudePolling(intervalMs = 3000): void {
  useEffect(() => {
    const stop = claudeStore.startPolling(intervalMs);
    return stop;
  }, [intervalMs]);
}
