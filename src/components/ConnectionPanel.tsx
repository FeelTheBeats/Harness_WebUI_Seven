// Presentational connection form. Owns no fetch/storage logic — the parent
// hook (useServerConnection) supplies state and callbacks.

import type { ServerInfo } from '@opencode/client/promise';

import type { DisplayError } from '../api/errors';
import type { ConnectionStatus } from '../hooks/useServerConnection';
import type { ServerConfig } from '../lib/connection';

interface ConnectionPanelProps {
  draft: ServerConfig;
  onDraftChange: (patch: Partial<ServerConfig>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  status: ConnectionStatus;
  serverInfo: ServerInfo | null;
  error: DisplayError | null;
  autofillNote?: string | null;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  disconnected: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Connected',
  error: 'Connection failed',
};

export function ConnectionPanel({
  draft,
  onDraftChange,
  onConnect,
  onDisconnect,
  status,
  serverInfo,
  error,
  autofillNote,
}: ConnectionPanelProps) {
  const inputClass =
    'w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none';

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-200">Server connection</h2>
        <span
          className={
            status === 'connected'
              ? 'text-xs text-emerald-400'
              : status === 'error'
                ? 'text-xs text-red-400'
                : 'text-xs text-neutral-500'
          }
        >
          {STATUS_LABEL[status]}
          {status === 'connected' && serverInfo ? ` · v${serverInfo.version}` : ''}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-xs text-neutral-400">
            Base URL <span className="text-neutral-600">(service mode port: `opencode service status`)</span>
          </span>
          <input
            className={inputClass}
            value={draft.baseUrl}
            onChange={(e) => onDraftChange({ baseUrl: e.target.value })}
            placeholder="http://127.0.0.1:19474"
            spellCheck={false}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-neutral-400">Username</span>
          <input
            className={inputClass}
            value={draft.username}
            onChange={(e) => onDraftChange({ username: e.target.value })}
            spellCheck={false}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-neutral-400">
            Password <span className="text-neutral-600">(stored only in this browser)</span>
          </span>
          <input
            className={inputClass}
            type="password"
            autoComplete="current-password"
            value={draft.password}
            onChange={(e) => onDraftChange({ password: e.target.value })}
            placeholder="OPENCODE_PASSWORD"
          />
        </label>
      </div>

      {autofillNote && <p className="mt-3 text-[11px] text-neutral-500">{autofillNote}</p>}
      {error && (
        <div className="mt-3 rounded border border-red-900 bg-red-950/40 px-3 py-2 text-sm">
          <p className="text-red-300">{error.title}</p>
          {error.hint && <p className="mt-1 text-xs text-red-400/90">{error.hint}</p>}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onConnect}
          disabled={status === 'connecting'}
          className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-white disabled:opacity-50"
        >
          {status === 'connecting' ? 'Connecting…' : 'Save & test connection'}
        </button>
        <button
          type="button"
          onClick={onDisconnect}
          className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900"
        >
          Disconnect & clear
        </button>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-neutral-500">
        Start a server with <code className="text-neutral-300">opencode serve --port 4096</code> or use
        the shared background service (<code className="text-neutral-300">opencode service status</code>).
        Localhost origins are allowed by default — no <code className="text-neutral-300">--cors</code> needed.
        In dev mode the local service URL + password are auto-filled on open.
      </p>
    </section>
  );
}
