// Compact connection status bar. Normal view shows only status + server URL;
// the manual form lives in a collapsed section (dev auto-fill covers the
// common case; manual entry remains for other servers / production builds).

import type { ServerInfo } from '@opencode/client/promise';

import type { DisplayError } from '../api/errors';
import type { AutofillNote, ConnectionStatus } from '../hooks/useServerConnection';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';

interface ConnectionPanelProps {
  draft: ServerConfig;
  displayUrl?: string;
  onDraftChange: (patch: Partial<ServerConfig>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  status: ConnectionStatus;
  serverInfo: ServerInfo | null;
  error: DisplayError | null;
  autofillNote?: AutofillNote;
  themeMode?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export function ConnectionPanel({
  draft,
  displayUrl,
  onDraftChange,
  onConnect,
  onDisconnect,
  status,
  serverInfo,
  error,
  autofillNote,
  themeMode,
  onToggleTheme,
}: ConnectionPanelProps) {
  const { t } = useLanguage();
  const STATUS_LABEL: Record<ConnectionStatus, string> = {
    disconnected: t('connection.statusDisconnected'),
    connecting: t('connection.statusConnecting'),
    connected: t('connection.statusConnected'),
    error: t('connection.statusFailed'),
  };
  const inputClass =
    'w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none';
  const url = displayUrl ?? draft.baseUrl;
  const dotClass =
    status === 'connected'
      ? 'bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]'
      : status === 'error'
        ? 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]'
        : status === 'connecting'
          ? 'animate-pulse bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]'
          : 'bg-neutral-600';
  const showNote = autofillNote === 'unavailable';

  return (
    <section className="glass-panel rounded-2xl px-4 py-3 shadow-lg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <span className="text-sm font-medium text-neutral-200">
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
            title={t('connection.serverTitle', { url, username: draft.username || 'opencode' })}
            className="truncate font-mono text-xs text-neutral-400 underline-offset-2 hover:text-neutral-200 hover:underline"
          >
            {url}
          </a>
        )}
        <span className="flex-1" />
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={themeMode === 'dark' ? t('connection.switchToLightTitle') : t('connection.switchToDarkTitle')}
            aria-label={themeMode === 'dark' ? t('connection.switchToLight') : t('connection.switchToDark')}
            className="shrink-0 rounded-full border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-300 shadow-sm hover:bg-neutral-900"
          >
            {themeMode === 'dark' ? t('connection.themeLight') : t('connection.themeDark')}
          </button>
        )}
        {showNote && <span className="text-[11px] text-amber-400/90">{t('connection.autofillUnavailable')}</span>}
        {error && (
          <span className="w-full text-xs text-red-400" title={error.hint ?? undefined}>
            {error.title}
            {error.hint ? <span className="text-red-400/70"> — {error.hint}</span> : null}
          </span>
        )}
      </div>

      <details className="group mt-2">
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
