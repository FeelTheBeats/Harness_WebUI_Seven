// React wiring for the server connection: draft form state <-> persisted
// config <-> SDK client lifecycle. Components stay presentational; all
// storage/client side effects live here or in src/api + src/lib.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ServerInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { configFingerprint, invalidateClient } from '../api/client';
import { testConnection } from '../api/server';
import {
  clearServerConfig,
  loadServerConfig,
  saveServerConfig,
  type ServerConfig,
} from '../lib/connection';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

// Module-level dedupe: StrictMode double-mount must share one request.
let devAuthPromise: Promise<Partial<ServerConfig> | null> | null = null;
function fetchDevServiceAuth(): Promise<Partial<ServerConfig> | null> {
  devAuthPromise ??= (async () => {
    try {
      const response = await fetch('/__seven__/service-auth');
      if (!response.ok) return null;
      return (await response.json()) as Partial<ServerConfig>;
    } catch {
      return null; // Dev endpoint unavailable (e.g. preview) — manual entry remains.
    }
  })();
  return devAuthPromise;
}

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
  autofillNote: string | null;
  connect: (cfg?: ServerConfig) => Promise<void>;
  disconnect: () => void;
}

export function useServerConnection(): ServerConnection {
  const [draft, setDraft] = useState<ServerConfig>(() => loadServerConfig());
  const [activeConfig, setActiveConfig] = useState<ServerConfig | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const autoConnectKeyRef = useRef<string | null>(null);
  const [autofillNote, setAutofillNote] = useState<string | null>(null);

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
    try {
      sessionStorage.setItem('seven.autofill.dismissed', '1');
    } catch {
      // ignore unavailable storage
    }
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

  // Auto-connect: persisted password wins; in dev mode the Vite plugin can
  // supply local service credentials (autofill). Guarded by config
  // fingerprint (not a boolean): StrictMode double-mount and HMR-preserved
  // refs must not permanently block the attempt, and identical configs must
  // not auto-connect twice. No cancellation flag (see git history).
  useEffect(() => {
    const tryAutoConnect = (cfg: ServerConfig) => {
      const key = configFingerprint(cfg);
      if (autoConnectKeyRef.current === key) return;
      autoConnectKeyRef.current = key;
      void connect(cfg);
    };

    const loaded = loadServerConfig();
    if (loaded.password) {
      tryAutoConnect(loaded);
      return;
    }
    if (!import.meta.env.DEV) return;
    try {
      if (sessionStorage.getItem('seven.autofill.dismissed') === '1') {
        setAutofillNote('Auto-fill dismissed for this tab (Disconnect was clicked).');
        return;
      }
    } catch {
      // sessionStorage unavailable — autofill proceeds.
    }
    void fetchDevServiceAuth().then((discovered) => {
      if (discovered?.password && discovered.baseUrl) {
        const cfg: ServerConfig = {
          baseUrl: discovered.baseUrl,
          username: discovered.username || 'opencode',
          password: discovered.password,
        };
        setAutofillNote('Auto-filled from the local dev server.');
        setDraft(cfg);
        tryAutoConnect(cfg);
      } else {
        setAutofillNote('Local auto-fill unavailable — enter URL and password manually.');
      }
    });
  }, [connect]);

  return {
    draft,
    setDraft,
    updateDraft,
    activeConfig,
    status,
    serverInfo,
    error,
    autofillNote,
    connect,
    disconnect,
  };
}
