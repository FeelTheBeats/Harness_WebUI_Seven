// React wiring for the server connection: draft form state <-> persisted
// config <-> SDK client lifecycle. Components stay presentational; all
// storage/client side effects live here or in src/api + src/lib.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ServerInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { invalidateClient } from '../api/client';
import { testConnection } from '../api/server';
import {
  clearServerConfig,
  loadServerConfig,
  saveServerConfig,
  type ServerConfig,
} from '../lib/connection';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ServerConnection {
  /** Editable form values. */
  draft: ServerConfig;
  setDraft: (next: ServerConfig) => void;
  updateDraft: (patch: Partial<ServerConfig>) => void;
  /** Config actually in use (= last saved). Null until first connect. */
  activeConfig: ServerConfig | null;
  status: ConnectionStatus;
  serverInfo: ServerInfo | null;
  error: DisplayError | null;
  connect: (cfg?: ServerConfig) => Promise<void>;
  disconnect: () => void;
}

export function useServerConnection(): ServerConnection {
  const [draft, setDraft] = useState<ServerConfig>(() => loadServerConfig());
  const [activeConfig, setActiveConfig] = useState<ServerConfig | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const autoTriedRef = useRef(false);

  const connect = useCallback(async (cfg?: ServerConfig) => {
    const target = cfg ?? draft;
    saveServerConfig(target);
    setActiveConfig(target);
    invalidateClient();
    setStatus('connecting');
    setError(null);
    try {
      const info = await testConnection(target);
      setServerInfo(info);
      setStatus('connected');
    } catch (err) {
      setServerInfo(null);
      setError(describeError(err));
      setStatus('error');
    }
  }, [draft]);

  const disconnect = useCallback(() => {
    clearServerConfig();
    invalidateClient();
    setActiveConfig(null);
    setServerInfo(null);
    setError(null);
    setStatus('disconnected');
  }, []);

  const updateDraft = useCallback((patch: Partial<ServerConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  // Auto-connect once on mount: persisted password wins; in dev mode the
  // Vite plugin can supply the local service credentials (autofill).
  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    const loaded = loadServerConfig();
    if (loaded.password) {
      void connect(loaded);
      return;
    }
    if (!import.meta.env.DEV) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/__seven__/service-auth');
        if (!response.ok || cancelled) return;
        const discovered = (await response.json()) as Partial<ServerConfig>;
        if (discovered.password && discovered.baseUrl) {
          const cfg: ServerConfig = {
            baseUrl: discovered.baseUrl,
            username: discovered.username || 'opencode',
            password: discovered.password,
          };
          if (!cancelled) {
            setDraft(cfg);
            void connect(cfg);
          }
        }
      } catch {
        // Dev endpoint unavailable (e.g. preview) — manual entry remains.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connect]);

  return {
    draft,
    setDraft,
    updateDraft,
    activeConfig,
    status,
    serverInfo,
    error,
    connect,
    disconnect,
  };
}
