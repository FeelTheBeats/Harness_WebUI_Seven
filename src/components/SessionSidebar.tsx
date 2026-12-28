// Left quick-open bar: Live tab = sessions with a running execution
// (session.active, polled; the server emits no session.status events),
// History tab = all root sessions across pane + project directories,
// newest first. Clicking a card activates the session in the focused
// pane (geek view) via the Dashboard's enterSession.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SessionInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { getActiveSessions, getSession, listAllSessionsFlat } from '../api/sessions';
import { directoryBaseName } from '../lib/cdPath';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';
import { formatRelativeTime, sessionTimestamp } from '../lib/relativeTime';
import { useBusySessionIds, useSessionMeta } from '../store/sessionStore';

export interface SessionSidebarProps {
  cfg: ServerConfig;
  /** Pane directories (always included in the history aggregation). */
  additionalDirectories?: string[];
  /** Recent project directories. */
  projectDirectories?: string[];
  /** Sessions currently bound in a pane (shown with an "Open" badge). */
  openSessionIds?: ReadonlySet<string>;
  onOpenSession: (session: SessionInfo) => void;
  onCollapse?: () => void;
}

type Tab = 'live' | 'history';

const ACTIVE_POLL_MS = 5_000;

function SidebarCard({
  session,
  isLive,
  isOpen,
  onOpen,
}: {
  session: SessionInfo;
  isLive: boolean;
  isOpen: boolean;
  onOpen: (session: SessionInfo) => void;
}) {
  const { t, language } = useLanguage();
  const meta = useSessionMeta(session.id);
  const title = session.title?.trim() ? session.title : String(session.id).slice(0, 18);
  const directory = session.location?.directory ?? '';
  const updated = sessionTimestamp(session) || undefined;
  const agentModel = [session.agent, session.model?.id].filter(Boolean).join(' · ');
  const metaRow = [directory ? directoryBaseName(directory) : '', updated ? formatRelativeTime(updated, language) : '', agentModel]
    .filter(Boolean)
    .join(' · ');
  const dotClass = isLive
    ? 'bg-emerald-400 animate-pulse'
    : meta?.status.type === 'busy' || meta?.status.type === 'retry'
      ? 'bg-amber-400 animate-pulse'
      : 'bg-neutral-600';

  return (
    <button
      type="button"
      data-testid="sidebar-card"
      onClick={() => onOpen(session)}
      className="w-full rounded-lg border border-neutral-800 bg-neutral-900/40 px-2.5 py-2 text-left transition-colors hover:border-neutral-600 hover:bg-neutral-800/70"
    >
      <span className="flex items-center gap-1.5">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-neutral-100" title={title}>
          {title}
        </span>
        {isOpen && (
          <span className="shrink-0 rounded border border-emerald-700 px-1 text-[10px] leading-tight text-emerald-300">
            {t('sidebar.openBadge')}
          </span>
        )}
      </span>
      {metaRow && (
        <span className="mt-0.5 block truncate pl-3.5 text-[11px] text-neutral-500" title={directory}>
          {metaRow}
        </span>
      )}
    </button>
  );
}

export function SessionSidebar({
  cfg,
  additionalDirectories = [],
  projectDirectories = [],
  openSessionIds,
  onOpenSession,
  onCollapse,
}: SessionSidebarProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>('history');
  const tabTouchedRef = useRef(false);
  const [query, setQuery] = useState('');
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [extraSessions, setExtraSessions] = useState<Record<string, SessionInfo>>({});
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DisplayError | null>(null);

  const directoriesKey = useMemo(
    () => [...new Set([...additionalDirectories, ...projectDirectories].filter(Boolean))].join('\n'),
    [additionalDirectories, projectDirectories],
  );
  const sessionsRef = useRef(sessions);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);
  const extraTriedRef = useRef(new Set<string>());

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const directories = directoriesKey ? directoriesKey.split('\n') : [];
      const list = await listAllSessionsFlat(cfg, directories);
      setSessions(list);
      setError(null);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [cfg, directoriesKey]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Resolve a session not in the aggregated history list (newly created
  // in a pane, or running from a directory outside the list) by id.
  const ensureExtraSession = useCallback(
    async (id: string) => {
      if (extraTriedRef.current.has(id)) return;
      if (sessionsRef.current.some((s) => s.id === id)) return;
      extraTriedRef.current.add(id);
      try {
        const info = await getSession(cfg, id);
        setExtraSessions((prev) => ({ ...prev, [id]: info }));
      } catch {
        extraTriedRef.current.delete(id);
      }
    },
    [cfg],
  );

  // Live poll: server-side running executions (covers other clients).
  useEffect(() => {
    let cancelled = false;
    async function fetchActive() {
      let active: Record<string, { type: string }>;
      try {
        active = await getActiveSessions(cfg);
      } catch {
        return;
      }
      if (cancelled) return;
      const ids = Object.keys(active);
      setActiveIds(ids);
      if (!tabTouchedRef.current) {
        setTab(ids.length > 0 ? 'live' : 'history');
      }
      for (const id of ids) void ensureExtraSession(id);
    }
    void fetchActive();
    const timer = setInterval(() => void fetchActive(), ACTIVE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [cfg, ensureExtraSession]);

  // Live = server-reported running UNION locally tracked busy sessions
  // (execution.started/local send), so short generations that fall
  // between server polls still surface immediately.
  const trackedBusyIds = useBusySessionIds();
  const activeSet = useMemo(
    () => new Set([...activeIds, ...trackedBusyIds]),
    [activeIds, trackedBusyIds],
  );

  // A tracked session turning busy (e.g. just sent from a pane) may not
  // be in the history list yet — pull its info so the Live tab shows it
  // immediately instead of waiting for the next server poll.
  useEffect(() => {
    for (const id of trackedBusyIds) void ensureExtraSession(id);
  }, [trackedBusyIds, ensureExtraSession]);

  const matchesQuery = useCallback(
    (session: SessionInfo) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        session.title,
        session.id,
        session.location?.directory,
        session.agent,
        session.model?.id,
        session.model?.providerID,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    },
    [query],
  );

  const historyList = useMemo(() => sessions.filter(matchesQuery), [sessions, matchesQuery]);

  const liveList = useMemo(() => {
    const fromHistory = sessions.filter((s) => activeSet.has(s.id));
    const known = new Set(fromHistory.map((s) => s.id));
    const extras = Object.values(extraSessions).filter((s) => activeSet.has(s.id) && !known.has(s.id));
    return [...fromHistory, ...extras]
      .sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a))
      .filter(matchesQuery);
  }, [sessions, extraSessions, activeSet, matchesQuery]);

  const visible = tab === 'live' ? liveList : historyList;
  const emptyText = query.trim()
    ? t('sidebar.noMatch')
    : tab === 'live'
      ? t('sidebar.noLive')
      : t('sidebar.noHistory');

  const tabButton = (value: Tab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === value}
      data-testid={`sidebar-tab-${value}`}
      onClick={() => {
        tabTouchedRef.current = true;
        setTab(value);
      }}
      className={
        tab === value
          ? 'flex-1 rounded-full bg-neutral-100 px-2 py-1 text-xs font-semibold text-neutral-900 shadow'
          : 'flex-1 rounded-full px-2 py-1 text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'
      }
    >
      {label}
    </button>
  );

  const iconButton =
    'shrink-0 rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] leading-tight text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100';

  return (
    <aside
      data-testid="session-sidebar"
      className="flex w-[300px] shrink-0 flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950/60 shadow-2xl"
    >
      <div className="flex items-center gap-1.5 border-b border-neutral-700 px-3 py-2">
        <h2 className="text-xs font-semibold tracking-tight text-neutral-200">{t('sidebar.title')}</h2>
        <span className="flex-1" />
        <button
          type="button"
          data-testid="sidebar-refresh"
          title={t('sidebar.refreshTitle')}
          aria-label={t('sidebar.refreshTitle')}
          onClick={() => void loadHistory()}
          className={iconButton}
        >
          ↻
        </button>
        {onCollapse && (
          <button
            type="button"
            data-testid="sidebar-collapse"
            title={t('sidebar.collapse')}
            aria-label={t('sidebar.collapse')}
            onClick={onCollapse}
            className={iconButton}
          >
            ‹
          </button>
        )}
      </div>

      <div className="px-3 pt-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('sidebar.searchPlaceholder')}
          aria-label={t('board.searchAria')}
          data-testid="sidebar-search"
          className="w-full min-w-0 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-100 shadow-inner placeholder:text-neutral-500 focus:border-emerald-600 focus:outline-none"
        />
      </div>

      <div className="px-3 pt-2">
        <div
          role="tablist"
          aria-label={t('sidebar.title')}
          className="flex rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner"
        >
          {tabButton('live', activeSet.size > 0 ? `${t('sidebar.tabLive')} (${activeSet.size})` : t('sidebar.tabLive'))}
          {tabButton('history', t('sidebar.tabHistory'))}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2">
        {error && (
          <p className="text-xs text-red-400" role="alert">
            {error.title}
          </p>
        )}
        {loading && sessions.length === 0 ? (
          <p className="text-xs text-neutral-500">{t('browser.loadingSessions')}</p>
        ) : visible.length === 0 ? (
          <p className="text-xs text-neutral-500">{emptyText}</p>
        ) : (
          visible.map((session) => (
            <SidebarCard
              key={session.id}
              session={session}
              isLive={activeSet.has(session.id)}
              isOpen={openSessionIds?.has(session.id) ?? false}
              onOpen={onOpenSession}
            />
          ))
        )}
      </div>
    </aside>
  );
}
