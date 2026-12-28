// Connection UI, split in two: ConnectionStatusPill is the compact
// header pill (dot + status + version + URL); ConnectionPanel below it
// is a slim bar holding errors/notes and the manual form (collapsed by
// default; dev auto-fill covers the common case).

import type { ServerInfo } from '@opencode/client/promise';

import type { DisplayError } from '../api/errors';
import type { AutofillNote, ConnectionStatus } from '../hooks/useServerConnection';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';

interface ConnectionPanelProps {
  draft: ServerConfig;
  onDraftChange: (patch: Partial<ServerConfig>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  status: ConnectionStatus;
  error: DisplayError | null;
  autofillNote?: AutofillNote;
}

export function ConnectionStatusPill({
  status,
  serverInfo,
  url,
  username,
}: {
  status: ConnectionStatus;
  serverInfo: ServerInfo | null;
  url?: string;
  username?: string;
}) {
  const { t } = useLanguage();
  const STATUS_LABEL: Record<ConnectionStatus, string> = {
    disconnected: t('connection.statusDisconnected'),
    connecting: t('connection.statusConnecting'),
    connected: t('connection.statusConnected'),
    error: t('connection.statusFailed'),
  };
  const dotClass =
    status === 'connected'
      ? 'bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]'
      : status === 'error'
        ? 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]'
        : status === 'connecting'
          ? 'animate-pulse bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]'
          : 'bg-neutral-600';

  return (
    <div
      data-testid="connection-pill"
      title={url ? t('connection.serverTitle', { url, username: username || 'opencode' }) : undefined}
      className="flex min-w-0 items-center gap-2 rounded-full border border-neutral-700 bg-neutral-900/70 px-3 py-1.5 shadow-sm"
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
      <span className="truncate text-xs font-medium whitespace-nowrap text-neutral-200">
        {STATUS_LABEL[status]}
        {status === 'connected' && serverInfo ? (
          <span className="text-neutral-500"> · v{serverInfo.version}</span>
        ) : null}
      </span>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="hidden max-w-[170px] truncate font-mono text-[11px] text-neutral-400 underline-offset-2 hover:text-neutral-200 hover:underline xl:inline"
        >
          {url}
        </a>
      )}
    </div>
  );
}

export function ConnectionPanel({
  draft,
  onDraftChange,
  onConnect,
  onDisconnect,
  status,
  error,
  autofillNote,
}: ConnectionPanelProps) {
  const { t } = useLanguage();
  const inputClass =
    'w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none';
  const showNote = autofillNote === 'unavailable';

  return (
    <section className="rounded-xl border border-neutral-700 bg-neutral-950/60 px-3 py-1.5 shadow-sm">
      {(showNote || error) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-1">
          {showNote && <span className="text-[11px] text-amber-400/90">{t('connection.autofillUnavailable')}</span>}
          {error && (
            <span className="text-xs text-red-400" title={error.hint ?? undefined}>
              {error.title}
              {error.hint ? <span className="text-red-400/70"> — {error.hint}</span> : null}
            </span>
          )}
        </div>
      )}

      <details className="group">
        <summary className="cursor-pointer text-[11px] text-neutral-500 hover:text-neutral-300">
          {t('connection.manualSettings')}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs text-neutral-400">
              {t('connection.baseUrl')} <span className="text-neutral-600">{t('connection.baseUrlHint')}</span>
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
            <span className="mb-1 block text-xs text-neutral-400">{t('connection.username')}</span>
            <input
              className={inputClass}
              value={draft.username}
              onChange={(e) => onDraftChange({ username: e.target.value })}
              spellCheck={false}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-400">
              {t('connection.password')} <span className="text-neutral-600">{t('connection.passwordHint')}</span>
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

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onConnect}
            disabled={status === 'connecting'}
            className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-white disabled:opacity-50"
          >
            {status === 'connecting' ? t('connection.statusConnecting') : t('connection.saveTest')}
          </button>
          <button
            type="button"
            onClick={onDisconnect}
            className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900"
          >
            {t('connection.disconnectClear')}
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-neutral-500">
          {t('connection.helpA')} <code className="text-neutral-300">opencode serve --port 4096</code> {t('connection.helpB')}
          <code className="text-neutral-300">opencode service status</code>{t('connection.helpC')} <code className="text-neutral-300">--cors</code> {t('connection.helpD')}
        </p>
      </details>
    </section>
  );
}
