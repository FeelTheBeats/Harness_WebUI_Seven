// Left quick-open bar: Live tab = recently launched/live sessions —
// running now, currently open in a pane (stays while open, even when
// idle), or active within the last 24h. History tab = all root sessions
// across pane + project directories, newest first. Clicking a card
// activates the session in the focused pane via enterSession.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { SessionInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { getActiveSessions, getSession, listAllSessionsFlat } from '../api/sessions';
import {
  claudeAgentToSessionInfo,
  claudeStatusInfo,
  isClaudeAgentRunning,
  type UnifiedSessionInfo,
} from '../lib/claudeAdapter';
import { directoryBaseName } from '../lib/cdPath';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';
import { useIsSessionUnread } from '../lib/readState';
import { subscribeResync } from '../lib/resync';
import { formatRelativeTime, sessionTimestamp } from '../lib/relativeTime';
import { isClaudeSessionId, shortSessionRef } from '../lib/sessionRef';
import { LongPressCloseButton } from './LongPressCloseButton';
import {
  ALL_AGENTS,
  agentFilterLabel,
  collectAgentKeys,
  matchesAgentFilter,
  readStoredAgentFilter,
  storeAgentFilter,
} from '../lib/sessionFilter';
import { isForkTitle, openStandaloneWindow, readSecondaryIds } from './chat/ChatPane';
import { useClaudeSnapshot } from '../store/claudeStore';
import { sessionBookmarks, useFavoriteSessionIds, useSessionBookmark } from '../store/sessionBookmarks';
import { useBusySessionIds, useSessionMeta } from '../store/sessionStore';

export interface SessionSidebarProps {
  cfg: ServerConfig;
  /** Pane directories (always included in the history aggregation). */
  additionalDirectories?: string[];
  /** Recent project directories. */
  projectDirectories?: string[];
  /** Sessions currently bound in a pane (shown with an "Open" badge). */
  openSessionIds?: ReadonlySet<string>;
  /** Explicitly closed sessions: out of Live (unless running), in History. */
  closedSessionIds?: ReadonlySet<string>;
  /** Session bound in the focused pane — the base for Alt+↑/↓ cycling. */
  currentSessionId?: string | null;
  /** Visual collapse only — the component stays mounted so the imperative
   * handle (Alt+↑/↓ cycling) keeps working while collapsed. */
  collapsed?: boolean;
  onOpenSession: (session: SessionInfo) => void;
  onCloseSession: (session: SessionInfo) => void;
  onCollapse?: () => void;
}

export interface SessionSidebarHandle {
  /** Open the next/previous Live session (wraps around) in the focused pane. */
  cycleLive: (delta: 1 | -1) => boolean;
}

type Tab = 'live' | 'history';

const ACTIVE_POLL_MS = 5_000;
/** "Recently launched" window for the Live tab (in addition to running/open). */
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

function SidebarCard({
  session,
  isRunning,
  isOpen,
  highlighted = false,
  onOpen,
  onClose,
}: {
  session: SessionInfo;
  isRunning: boolean;
  isOpen: boolean;
  highlighted?: boolean;
  onOpen: (session: SessionInfo) => void;
  onClose: (session: SessionInfo) => void;
}) {
  const { t, language } = useLanguage();
  const meta = useSessionMeta(session.id);
  const bookmark = useSessionBookmark(session.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (highlighted) rootRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  const title = session.title?.trim() ? session.title : shortSessionRef(String(session.id));
  const directory = session.location?.directory ?? '';
  const updated = sessionTimestamp(session) || undefined;
  const isClaude = isClaudeSessionId(session.id);
  const claudeInfo = isClaude ? claudeStatusInfo((session as UnifiedSessionInfo).claude) : null;
  const agentModel = [session.agent, session.model?.id].filter(Boolean).join(' · ');
  const unread = useIsSessionUnread(session.id);
  const dotClass = isClaude && claudeInfo
    ? claudeInfo.dotClass
    : isRunning
      ? 'bg-emerald-400 animate-pulse'
      : meta?.status.type === 'busy' || meta?.status.type === 'retry'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-neutral-600';
  const status = isClaude && claudeInfo
    ? { label: t(claudeInfo.labelKey), className: claudeInfo.running ? 'text-emerald-400' : 'text-neutral-500' }
    : isRunning || meta?.status.type === 'busy'
      ? { label: t('sidebar.statusRunning'), className: 'text-emerald-400' }
      : meta?.status.type === 'retry'
        ? { label: t('sidebar.statusRetry'), className: 'text-amber-400' }
        : { label: t('sidebar.statusIdle'), className: 'text-neutral-500' };
  const metaSegments: Array<{ text: string; className?: string }> = [];
  if (updated) metaSegments.push({ text: formatRelativeTime(updated, language) });
  if (agentModel) metaSegments.push({ text: agentModel });
  metaSegments.push({ text: status.label, className: status.className });

  function startEditNote() {
    setDraft(bookmark.note ?? '');
    setEditing(true);
  }
  function saveNote() {
    sessionBookmarks.setNote(session.id, draft);
    setEditing(false);
  }

  return (
    <div
      ref={rootRef}
      data-testid="sidebar-card"
      className={`relative rounded-lg border bg-neutral-900/40 transition-colors hover:border-neutral-600 hover:bg-neutral-800/70 ${
        highlighted ? 'border-emerald-600/70 ring-1 ring-emerald-500/50' : 'border-neutral-800'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(session)}
        className="block w-full px-2.5 py-2 pr-24 text-left"
      >
        <span className="flex items-start gap-1.5">
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
          <span className="min-w-0 flex-1 text-xs font-medium leading-snug text-neutral-100 line-clamp-2" title={title}>
            {title}
          </span>
          {unread && (
            <span
              data-testid="sidebar-unread"
              className="shrink-0 rounded-full bg-emerald-500 px-1.5 text-[9px] font-semibold leading-4 text-neutral-950"
            >
              {t('sidebar.unread')}
            </span>
          )}
          <span
            className={`shrink-0 rounded border px-1 text-[9px] leading-tight ${
              isClaude
                ? 'border-orange-800 text-orange-300'
                : 'border-neutral-700 text-neutral-500'
            }`}
          >
            {isClaude ? t('session.badgeClaude') : t('session.badgeOpenCode')}
          </span>
          {isOpen && (
            <span className="shrink-0 rounded border border-emerald-700 px-1 text-[10px] leading-tight text-emerald-300">
              {t('sidebar.openBadge')}
            </span>
          )}
        </span>
        {directory && (
          <span className="mt-0.5 block truncate pl-3.5 text-[11px] text-neutral-500" title={directory}>
            {directoryBaseName(directory)}
          </span>
        )}
        <span className="mt-0.5 block pl-3.5 text-[11px] leading-relaxed text-neutral-500">
          {metaSegments.map((seg, i) => (
            <span key={i} className={seg.className}>
              {i > 0 ? ' · ' : ''}
              {seg.text}
            </span>
          ))}
        </span>
        {bookmark.note && !editing && (
          <span className="mt-0.5 block truncate pl-3.5 text-[11px] italic text-amber-300/90" title={bookmark.note}>
            {t('board.notePrefix', { note: bookmark.note })}
          </span>
        )}
      </button>

      {!editing && (
        <div className="absolute bottom-2 right-2 flex items-center gap-0.5">
          <button
            type="button"
            data-testid="sidebar-fav-btn"
            aria-label={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
            title={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
            onClick={() => sessionBookmarks.toggleFavorite(session.id)}
            className={`rounded px-1 text-xs leading-none ${
              bookmark.favorite ? 'text-amber-400' : 'text-neutral-500 hover:text-amber-300'
            }`}
          >
            {bookmark.favorite ? '★' : '☆'}
          </button>
          <button
            type="button"
            data-testid="sidebar-open-external"
            aria-label={t('pane.openExternal')}
            title={t('pane.openExternalTitle')}
            onClick={() => openStandaloneWindow(session.id, directory)}
            className="rounded px-1 text-xs leading-none text-neutral-500 hover:text-emerald-300"
          >
            ↗
          </button>
          <LongPressCloseButton
            testId="sidebar-close-session"
            title={t('pane.closeSessionLongPress')}
            onLongPress={() => onClose(session)}
            className="rounded px-1 text-xs leading-none text-neutral-500 hover:text-red-300"
          />
          <button
            type="button"
            data-testid="sidebar-note-btn"
            aria-label={t('browser.editNote')}
            title={t('browser.editNote')}
            onClick={startEditNote}
            className="rounded px-1 text-xs leading-none text-neutral-500 hover:text-amber-300"
          >
            ✎
          </button>
        </div>
      )}

      {editing && (
        <div className="flex items-center gap-1.5 border-t border-neutral-800 p-2">
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              const native = e.nativeEvent;
              if (native.isComposing || e.keyCode === 229 || native.keyCode === 229) return;
              if (e.key === 'Enter') saveNote();
              else if (e.key === 'Escape') setEditing(false);
            }}
            placeholder={t('board.notePlaceholder')}
            aria-label={t('browser.noteAria')}
            data-testid="sidebar-note-input"
            className="min-w-0 flex-1 truncate rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100 focus:border-amber-600 focus:outline-none"
          />
          <button
            type="button"
            data-testid="sidebar-note-save"
            onClick={saveNote}
            className="shrink-0 rounded bg-neutral-100 px-2 py-1 text-[11px] font-medium text-neutral-900 hover:bg-neutral-50"
          >
            {t('common.save')}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="shrink-0 rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-900"
          >
            {t('common.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

export const SessionSidebar = forwardRef<SessionSidebarHandle, SessionSidebarProps>(function SessionSidebar(
  {
    cfg,
    additionalDirectories = [],
    projectDirectories = [],
    openSessionIds,
    closedSessionIds,
    currentSessionId,
    collapsed = false,
    onOpenSession,
    onCloseSession,
    onCollapse,
  }: SessionSidebarProps,
  ref,
) {
  const { t } = useLanguage();
  // Only manual tab clicks change the selected tab (persisted locally);
  // background polls/activity must never switch it on their own.
  const [tab, setTab] = useState<Tab>(() => {
    try {
      return localStorage.getItem('seven.sidebar.tab.v1') === 'live' ? 'live' : 'history';
    } catch {
      return 'history';
    }
  });
  const [query, setQuery] = useState('');
  const [agentFilter, setAgentFilter] = useState(() => readStoredAgentFilter());
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [extraSessions, setExtraSessions] = useState<Record<string, SessionInfo>>({});
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DisplayError | null>(null);
  const claudeSnap = useClaudeSnapshot();
  const claudeSessions = useMemo(
    () => claudeSnap.all.map(claudeAgentToSessionInfo),
    [claudeSnap],
  );
  const combinedSessions = useMemo(() => {
    const known = new Set(sessions.map((s) => s.id));
    return [...sessions, ...claudeSessions.filter((s) => !known.has(s.id))].sort(
      (a, b) => sessionTimestamp(b) - sessionTimestamp(a),
    );
  }, [sessions, claudeSessions]);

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

  useEffect(
    () =>
      subscribeResync(() => {
        void loadHistory();
      }),
    [loadHistory],
  );

  // Resolve a session not in the aggregated history list (newly created
  // in a pane, or running from a directory outside the list) by id.
  const ensureExtraSession = useCallback(
    async (id: string) => {
      if (isClaudeSessionId(id)) return;
      if (extraTriedRef.current.has(id)) return;
      if (sessionsRef.current.some((s) => s.id === id)) return;
      extraTriedRef.current.add(id);
      try {
        const info = await getSession(cfg, id);
        if (!info.parentID) {
          setExtraSessions((prev) => ({ ...prev, [id]: info }));
        }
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

  const agentOptions = useMemo(
    () => collectAgentKeys([...combinedSessions, ...Object.values(extraSessions)]),
    [combinedSessions, extraSessions],
  );

  const favoriteIds = useFavoriteSessionIds();
  const historyList = useMemo(() => {
    const favSet = new Set(favoriteIds);
    return combinedSessions
      .filter((session) => matchesAgentFilter(session, agentFilter) && matchesQuery(session))
      .sort(
        (a, b) =>
          Number(favSet.has(b.id)) - Number(favSet.has(a.id)) ||
          sessionTimestamp(b) - sessionTimestamp(a),
      );
  }, [combinedSessions, matchesQuery, agentFilter, favoriteIds]);

  // Live membership: running now, open in a pane (kept while open, even
  // when idle), or launched/active within the recent window.
  // Child sessions never appear in Live (extras can leak them in via a
  // running/bound child, so filter on parentID here too).
  const liveAll = useMemo(() => {
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    const isLive = (s: SessionInfo) =>
      !s.parentID &&
      (isClaudeSessionId(s.id) && isClaudeAgentRunning((s as UnifiedSessionInfo).claude)
        ? true
        : activeSet.has(s.id) ||
          (((openSessionIds?.has(s.id) ?? false) || sessionTimestamp(s) >= cutoff) &&
            !(closedSessionIds?.has(s.id) ?? false)));
    // Side-chat forks are attached to their main session — clutter, not
    // standalone live entries (they remain reachable in History).
    const secondaryIds = new Set(readSecondaryIds());
    const isSideFork = (s: SessionInfo) => secondaryIds.has(s.id) || isForkTitle(s.title);
    const fromHistory = combinedSessions.filter(isLive).filter((s) => !isSideFork(s));
    const known = new Set(fromHistory.map((s) => s.id));
    const extras = Object.values(extraSessions).filter(
      (s) => isLive(s) && !known.has(s.id) && !isSideFork(s),
    );
    return [...fromHistory, ...extras].sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a));
  }, [combinedSessions, extraSessions, activeSet, openSessionIds, closedSessionIds]);

  const liveList = useMemo(
    () =>
      liveAll.filter(
        (session) => matchesAgentFilter(session, agentFilter) && matchesQuery(session),
      ),
    [liveAll, matchesQuery, agentFilter],
  );

  // Alt+↑/↓ quick cycling through the Live list, based on the session
  // currently bound in the focused pane (falls back to the last cycled
  // highlight when the current session is not in the live list).
  const [liveHighlight, setLiveHighlight] = useState(-1);
  const liveListRef = useRef(liveList);
  const liveHighlightRef = useRef(liveHighlight);
  const currentSessionIdRef = useRef(currentSessionId);
  useEffect(() => {
    liveListRef.current = liveList;
    if (liveHighlight >= liveList.length) {
      liveHighlightRef.current = -1;
      setLiveHighlight(-1);
    }
  }, [liveList, liveHighlight]);
  useEffect(() => {
    currentSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);
  useImperativeHandle(ref, () => ({
    cycleLive(delta: 1 | -1) {
      const list = liveListRef.current;
      if (list.length === 0) return false;
      const currentIdx = list.findIndex((s) => s.id === currentSessionIdRef.current);
      const base =
        currentIdx >= 0
          ? currentIdx
          : liveHighlightRef.current >= 0 && liveHighlightRef.current < list.length
            ? liveHighlightRef.current
            : delta > 0
              ? -1
              : 0;
      const next = (base + delta + list.length) % list.length;
      liveHighlightRef.current = next;
      setLiveHighlight(next);
      onOpenSession(list[next]);
      return true;
    },
  }));

  // Pane-bound sessions from directories outside the aggregated list
  // still belong in Live — pull their info like running ones.
  useEffect(() => {
    if (!openSessionIds) return;
    for (const id of openSessionIds) void ensureExtraSession(id);
  }, [openSessionIds, ensureExtraSession]);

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
        setTab(value);
        try {
          localStorage.setItem('seven.sidebar.tab.v1', value);
        } catch {
          // storage unavailable — tab choice just won't persist
        }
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
      aria-hidden={collapsed || undefined}
      inert={collapsed || undefined}
      style={collapsed ? { display: 'none' } : undefined}
      className="flex min-h-0 w-[300px] shrink-0 flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950/60 shadow-2xl max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-40"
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
        <select
          data-testid="sidebar-agent-filter"
          aria-label={t('board.agentFilter')}
          title={t('board.agentFilter')}
          value={agentFilter}
          onChange={(e) => {
            const next = e.target.value;
            setAgentFilter(next);
            storeAgentFilter(next);
          }}
          className="mt-1.5 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 focus:border-emerald-600 focus:outline-none"
        >
          <option value={ALL_AGENTS}>{t('board.allAgents')}</option>
          {agentOptions.map((key) => (
            <option key={key} value={key}>
              {agentFilterLabel(key)}
            </option>
          ))}
        </select>
      </div>

      <div className="px-3 pt-2">
        <div
          role="tablist"
          aria-label={t('sidebar.title')}
          className="flex rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner"
        >
          {tabButton('live', liveAll.length > 0 ? `${t('sidebar.tabLive')} (${liveAll.length})` : t('sidebar.tabLive'))}
          {tabButton('history', t('sidebar.tabHistory'))}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2">
        {error && (
          <div role="alert" className="rounded border border-red-900 bg-red-950/30 p-2 text-xs text-red-300">
            <p>{error.title}</p>
            {error.hint && <p className="mt-0.5 text-[11px] text-red-400/80">{error.hint}</p>}
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="mt-1.5 rounded border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-neutral-900"
            >
              {t('common.retry')}
            </button>
          </div>
        )}
        {loading && sessions.length === 0 ? (
          <p className="text-xs text-neutral-500">{t('browser.loadingSessions')}</p>
        ) : visible.length === 0 ? (
          <p className="text-xs text-neutral-500">{emptyText}</p>
        ) : (
          visible.map((session, i) => (
            <SidebarCard
              key={session.id}
              session={session}
              isRunning={activeSet.has(session.id)}
              // Live sessions are open in a pane by definition — the badge
              // only earns its place on the History tab.
              isOpen={tab === 'history' && (openSessionIds?.has(session.id) ?? false)}
              highlighted={tab === 'live' && i === liveHighlight}
              onOpen={(s) => {
                if (tab === 'live') {
                  liveHighlightRef.current = i;
                  setLiveHighlight(i);
                }
                onOpenSession(s);
              }}
              onClose={onCloseSession}
            />
          ))
        )}
      </div>
    </aside>
  );
});
