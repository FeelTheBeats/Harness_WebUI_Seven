// Header connection status pill. The manual connection form lives in
// SettingsDialog (gear button in the header); this pill is the compact
// always-visible status summary.
import type { ServerInfo } from '@opencode/client/promise';

import type { ConnectionStatus } from '../hooks/useServerConnection';
import { useLanguage } from '../lib/LanguageContext';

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
      ? 'bg-emerald-400 shadow-[0_0_10px_var(--status-glow-ok)]'
      : status === 'error'
        ? 'bg-red-500 shadow-[0_0_10px_var(--status-glow-danger)]'
        : status === 'connecting'
          ? 'animate-pulse bg-amber-400 shadow-[0_0_10px_var(--status-glow-warn)]'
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
