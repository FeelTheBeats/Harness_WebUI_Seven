// Board mode: a passive wall of session cards grouped by directory,
// toggled between LIVE sessions (running, open in a pane, or active
// within 24h) and full history. The board itself has no conversation
// pane (and the sidebar is hidden) — opening a session is an explicit
// per-card action (Open in the geek view, or ↗ standalone window).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project, SessionInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { getActiveSessions, listSessions } from '../api/sessions';
import { listProjects } from '../api/server';
import {
  claudeAgentToSessionInfo,
  claudeStatusInfo,
  isClaudeAgentRunning,
  type UnifiedSessionInfo,
} from '../lib/claudeAdapter';
import { LongPressCloseButton } from './LongPressCloseButton';
import { directoryBaseName } from '../lib/cdPath';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';
import { subscribeResync } from '../lib/resync';
import {
  ALL_AGENTS,
  agentFilterLabel,
  collectAgentKeys,
  matchesAgentFilter,
  readStoredAgentFilter,
  storeAgentFilter,
} from '../lib/sessionFilter';
import { useIsSessionUnread } from '../lib/readState';
import { formatRelativeTime, sessionTimestamp } from '../lib/relativeTime';
import { isClaudeSessionId, shortSessionRef } from '../lib/sessionRef';
import { useClaudeSnapshot } from '../store/claudeStore';
import { sessionBookmarks, useFavoriteSessionIds, useSessionBookmark } from '../store/sessionBookmarks';
import { useBusySessionIds, useSessionMeta } from '../store/sessionStore';
import { isForkTitle, openStandaloneWindow, readSecondaryIds } from './chat/ChatPane';

export interface BoardModeProps {
  cfg: ServerConfig;
  additionalDirectories?: string[]; // pane directories to include even if not recent projects
  /** Sessions currently bound in a pane (part of the Live definition). */
  openSessionIds?: ReadonlySet<string>;
  /** Explicitly closed sessions: History-only unless running. */
  closedSessionIds?: ReadonlySet<string>;
  onOpenSession: (session: SessionInfo) => void;
  onCloseSession: (session: SessionInfo) => void;
}

const ACTIVE_POLL_MS = 5_000;
/** "Live" window identical to the sidebar's: recent activity counts. */
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

interface DirectoryGroup {
  directory: string;
  sessions: SessionInfo[];
}

function sessionsFromResult(
  result: PromiseSettledResult<Awaited<ReturnType<typeof listSessions>>>,
): SessionInfo[] {
  if (result.status !== 'fulfilled') return [];
  const value: unknown = result.value;
  if (Array.isArray(value)) return value as SessionInfo[];
  return (value as { data?: SessionInfo[] } | null)?.data ?? [];
}

function SessionCard({
  session,
  directory,
  showOpenBadge = false,
  onOpenSession,
  onCloseSession,
}: {
  session: SessionInfo;
  directory: string;
  showOpenBadge?: boolean;
  onOpenSession: (session: SessionInfo) => void;
  onCloseSession: (session: SessionInfo) => void;
}) {
  const { t, language } = useLanguage();
  const meta = useSessionMeta(session.id);
  const bookmark = useSessionBookmark(session.id);
  const unread = useIsSessionUnread(session.id);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const isClaude = isClaudeSessionId(session.id);
  const claudeInfo = isClaude ? claudeStatusInfo((session as UnifiedSessionInfo).claude) : null;
  const isBusy = isClaude && claudeInfo
    ? claudeInfo.running
    : meta?.status.type === 'busy' || meta?.status.type === 'retry';

  const title = session.title?.trim() ? session.title : shortSessionRef(String(session.id));
  const sessionDirectory = session.location?.directory ?? directory;
  const agentModel = [session.agent, session.model?.id].filter(Boolean).join(' · ');
  const updated = sessionTimestamp(session) || undefined;
  const metaRow = [agentModel, updated ? formatRelativeTime(updated, language) : '']
    .filter(Boolean)
    .join(' · ');

  function startEditNote() {
    setNoteDraft(bookmark.note ?? '');
    setEditingNote(true);
  }
  function saveNote() {
    sessionBookmarks.setNote(session.id, noteDraft);
    setEditingNote(false);
  }

  return (
    <div
      className={`relative min-w-0 overflow-hidden rounded-2xl border bg-gradient-to-b from-neutral-900 to-neutral-950 shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl ${
        bookmark.favorite ? 'border-amber-700/60' : 'border-neutral-700'
      }`}
    >
      <div data-testid="session-card" className="block w-full p-3 pr-12">
        <span className="flex items-start gap-2">
          <span
            className="min-w-0 flex-1 truncate font-medium tracking-tight text-neutral-100"
            title={title}
          >
            {title}
          </span>
          {unread && (
            <span
              data-testid="session-unread"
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
          {isBusy && (
            <span
              data-testid="session-busy-dot"
              role="status"
              title={t('sidebar.statusRunning')}
              aria-label={t('sidebar.statusRunning')}
              className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400"
            />
          )}
          {session.parentID && (
            <span className="shrink-0 rounded border border-neutral-700 px-1 text-[10px] leading-tight text-neutral-400">
              {t('browser.child')}
            </span>
          )}
          {showOpenBadge && (
            <span className="shrink-0 rounded border border-emerald-700 px-1 text-[10px] leading-tight text-emerald-300">
              {t('sidebar.openBadge')}
            </span>
          )}
        </span>
        <span
          className="mt-1 block truncate font-mono text-[11px] text-neutral-500"
          title={sessionDirectory}
        >
          {sessionDirectory}
        </span>
        {metaRow && (
          <span className="mt-1 block text-xs leading-relaxed text-neutral-500" title={metaRow}>
            {metaRow}
          </span>
        )}
        {bookmark.note && (
          <span className="mt-1 block truncate text-xs italic text-amber-300/90" title={bookmark.note}>
            {t('board.notePrefix', { note: bookmark.note })}
          </span>
        )}
        <span className="mt-2.5 flex items-center gap-1.5">
          <button
            type="button"
            data-testid="session-open"
            onClick={() => onOpenSession(session)}
            className="shrink-0 rounded-full border border-emerald-700 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            {t('board.open')}
          </button>
          <button
            type="button"
            data-testid="session-open-external"
            aria-label={t('pane.openExternal')}
            title={t('pane.openExternalTitle')}
            onClick={() => openStandaloneWindow(session.id, sessionDirectory)}
            className="shrink-0 rounded-full border border-neutral-700 px-2 py-1 text-[11px] leading-none text-neutral-400 hover:bg-neutral-800 hover:text-emerald-300"
          >
            ↗
          </button>
          <LongPressCloseButton
            testId="session-close"
            title={t('pane.closeSessionLongPress')}
            onLongPress={() => onCloseSession(session)}
            className="shrink-0 rounded-full border border-red-900/70 px-2 py-1 text-[11px] leading-none text-red-400 hover:bg-red-950/50 hover:text-red-200"
          />
        </span>
      </div>

      <button
        type="button"
        data-testid="session-fav"
        aria-label={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
        title={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
        onClick={() => sessionBookmarks.toggleFavorite(session.id)}
        className={`absolute right-2 top-2 rounded px-1 text-base leading-none ${
          bookmark.favorite
            ? 'scale-110 text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.65)]'
            : 'text-neutral-500 hover:text-amber-300'
        }`}
      >
        {bookmark.favorite ? '★' : '☆'}
      </button>

      {!editingNote && (
        <button
          type="button"
          data-testid="session-note-btn"
          aria-label={t('browser.editNote')}
          title={t('browser.editNote')}
          onClick={startEditNote}
          className="absolute bottom-2 right-2 rounded px-1 text-xs leading-none text-neutral-500 hover:text-neutral-200"
        >
          ✎
        </button>
      )}

      {editingNote && (
        <div className="flex items-center gap-1.5 border-t border-neutral-800 p-2">
          <input
            autoFocus
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              const native = e.nativeEvent;
              if (native.isComposing || e.keyCode === 229 || native.keyCode === 229) return;
              if (e.key === 'Enter') saveNote();
              else if (e.key === 'Escape') setEditingNote(false);
            }}
            placeholder={t('board.notePlaceholder')}
            aria-label={t('browser.noteAria')}
            data-testid="session-note-input"
            className="min-w-0 flex-1 truncate rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100 focus:border-amber-600 focus:outline-none"
          />
          <button
            type="button"
            data-testid="session-note-save"
            onClick={saveNote}
            className="shrink-0 rounded bg-neutral-100 px-2 py-1 text-[11px] font-medium text-neutral-900 hover:bg-white"
          >
            {t('common.save')}
          </button>
          <button
            type="button"
            onClick={() => setEditingNote(false)}
            className="shrink-0 rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-900"
          >
            {t('common.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

export function BoardMode({ cfg, additionalDirectories, openSessionIds, closedSessionIds, onOpenSession, onCloseSession }: BoardModeProps) {
  const { t } = useLanguage();
  const [groups, setGroups] = useState<DirectoryGroup[]>([]);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DisplayError | null>(null);
  const [search, setSearch] = useState('');
  const [agentFilter, setAgentFilter] = useState(() => readStoredAgentFilter());
  const [favOnly, setFavOnly] = useState(false);
  const [showChildren, setShowChildren] = useState(false);
  const [scope, setScope] = useState<'live' | 'history'>(() => {
    try {
      return localStorage.getItem('seven.board.scope.v1') === 'history' ? 'history' : 'live';
    } catch {
      return 'live';
    }
  });
  const [retryNonce, setRetryNonce] = useState(0);
  const favoriteIds = useFavoriteSessionIds();
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const trackedBusyIds = useBusySessionIds();
  const claudeSnap = useClaudeSnapshot();
  const claudeSessions = useMemo(
    () => claudeSnap.all.map(claudeAgentToSessionInfo),
    [claudeSnap],
  );
  const agentOptions = useMemo(
    () =>
      collectAgentKeys([
        ...groups.flatMap((group) => group.sessions),
        ...claudeSessions,
      ]),
    [groups, claudeSessions],
  );

  // Live tick: server-reported running executions, polled like the
  // sidebar so running dots / membership stay current while browsing.
  useEffect(() => {
    let cancelled = false;
    async function fetchActive() {
      try {
        const active = await getActiveSessions(cfg);
        if (!cancelled) setActiveIds(Object.keys(active));
      } catch {
        // Keep the last snapshot; the next poll retries.
      }
    }
    void fetchActive();
    const timer = setInterval(() => void fetchActive(), ACTIVE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [cfg]);

  const activeSet = useMemo(
    () => new Set([...activeIds, ...trackedBusyIds]),
    [activeIds, trackedBusyIds],
  );

  useEffect(
    () =>
      subscribeResync(() => {
        setRetryNonce((nonce) => nonce + 1);
      }),
    [],
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const additionalDirectoriesKey = (additionalDirectories ?? []).join('\n');

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      let projects: Project[];
      try {
        const result: unknown = await listProjects(cfg);
        projects = Array.isArray(result)
          ? (result as Project[])
          : ((result as { data?: Project[] } | null)?.data ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(describeError(err));
          setGroups([]);
          setLoading(false);
        }
        return;
      }
      if (cancelled) return;

      const additional = additionalDirectoriesKey
        ? additionalDirectoriesKey.split('\n').filter(Boolean)
        : [];
      const allDirectories = [
        ...new Set([...additional, ...projects.map((p) => p.canonical)]),
      ];
      setDirectoryTotal(allDirectories.length);
      const directories = allDirectories.slice(0, 12);

      const results = await Promise.allSettled(
        directories.map((directory) =>
          listSessions(cfg, {
            directory,
            limit: 30,
            archived: false,
            order: 'desc',
            parentID: showChildren ? undefined : null,
          }),
        ),
      );
      if (cancelled) return;

      if (directories.length > 0 && results.every((result) => result.status === 'rejected')) {
        setError(describeError((results[0] as PromiseRejectedResult).reason));
        setGroups([]);
        setLoading(false);
        return;
      }
      setGroups(
        directories.map((directory, index) => ({
          directory,
          sessions: sessionsFromResult(results[index] as PromiseSettledResult<Awaited<ReturnType<typeof listSessions>>>),
        })),
      );
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [cfg, additionalDirectoriesKey, retryNonce, showChildren]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const favSet = new Set(favoriteIds);
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    const secondaryIds = new Set(readSecondaryIds());
    const isLive = (s: SessionInfo) =>
      !secondaryIds.has(s.id) &&
      !isForkTitle(s.title) &&
      (isClaudeSessionId(s.id) && isClaudeAgentRunning((s as UnifiedSessionInfo).claude)
        ? true
        : activeSet.has(s.id) ||
          (((openSessionIds?.has(s.id) ?? false) || sessionTimestamp(s) >= cutoff) &&
            !(closedSessionIds?.has(s.id) ?? false)));
    // Merge OpenCode directory groups with Claude Code agents grouped by cwd.
    const merged = new Map<string, SessionInfo[]>();
    for (const group of groups) merged.set(group.directory, [...group.sessions]);
    for (const claudeSession of claudeSessions) {
      const dir = claudeSession.location?.directory || '';
      const list = merged.get(dir) ?? [];
      list.push(claudeSession);
      merged.set(dir, list);
    }
    const showPinned = scope === 'history' && !favOnly && !query;
    return [...merged.entries()]
      .map(([directory, allSessions]) => {
        let sessions = scope === 'live' ? allSessions.filter(isLive) : allSessions;
        sessions = sessions.filter((s) => matchesAgentFilter(s, agentFilter));
        if (favOnly) sessions = sessions.filter((s) => favSet.has(s.id));
        if (showPinned) sessions = sessions.filter((s) => !favSet.has(s.id));
        if (query) {
          sessions = sessions.filter((session) => {
            const haystack = [
              session.title,
              session.id,
              session.location?.directory,
              directory,
              session.agent,
              session.model?.id,
              session.model?.providerID,
              sessionBookmarks.get(session.id).note,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return haystack.includes(query);
          });
        }
        // Favorites first within each group (stable for equal rank).
        sessions = [...sessions].sort(
          (a, b) =>
            Number(favSet.has(b.id)) - Number(favSet.has(a.id)) ||
            sessionTimestamp(b) - sessionTimestamp(a),
        );
        return { directory, sessions };
      })
      .filter((group) => group.sessions.length > 0);
  }, [
    groups,
    claudeSessions,
    search,
    favOnly,
    favoriteIds,
    activeSet,
    openSessionIds,
    closedSessionIds,
    scope,
    agentFilter,
  ]);

  // History scope: favorited sessions pin to a dedicated section above
  // the directory groups (and are removed from their groups below).
  const pinnedFavorites = useMemo(() => {
    if (scope !== 'history' || favOnly || search.trim()) return [];
    const favSet = new Set(favoriteIds);
    if (favSet.size === 0) return [];
    const merged = new Map<string, SessionInfo[]>();
    for (const group of groups) merged.set(group.directory, [...group.sessions]);
    for (const claudeSession of claudeSessions) {
      const dir = claudeSession.location?.directory || '';
      const list = merged.get(dir) ?? [];
      list.push(claudeSession);
      merged.set(dir, list);
    }
    const seen = new Set<string>();
    const out: Array<{ session: SessionInfo; directory: string }> = [];
    for (const [directory, list] of merged) {
      for (const session of list) {
        if (!favSet.has(session.id) || seen.has(session.id)) continue;
        if (!matchesAgentFilter(session, agentFilter)) continue;
        seen.add(session.id);
        out.push({ session, directory });
      }
    }
    out.sort((a, b) => sessionTimestamp(b.session) - sessionTimestamp(a.session));
    return out;
  }, [scope, favOnly, search, favoriteIds, groups, claudeSessions, agentFilter]);

  const hasVisibleSessions = filteredGroups.length > 0 || pinnedFavorites.length > 0;

  return (
    <section data-testid="board-mode" className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          ref={searchRef}
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('board.searchPlaceholder')}
          aria-label={t('board.searchAria')}
          className="min-w-[180px] flex-1 basis-48 rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-200 shadow-sm placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
        />
        <select
          data-testid="board-agent-filter"
          aria-label={t('board.agentFilter')}
          title={t('board.agentFilter')}
          value={agentFilter}
          onChange={(event) => {
            const next = event.target.value;
            setAgentFilter(next);
            storeAgentFilter(next);
          }}
          className="shrink-0 rounded-xl border border-neutral-800 bg-neutral-950 px-2.5 py-2 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
        >
          <option value={ALL_AGENTS}>{t('board.allAgents')}</option>
          {agentOptions.map((key) => (
            <option key={key} value={key}>
              {agentFilterLabel(key)}
            </option>
          ))}
        </select>
        <div
          role="tablist"
          aria-label={t('sidebar.title')}
          className="flex shrink-0 gap-0.5 rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner"
        >
          {(
            [
              ['live', t('sidebar.tabLive')],
              ['history', t('sidebar.tabHistory')],
            ] as Array<['live' | 'history', string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={scope === value}
              data-testid={`board-scope-${value}`}
              onClick={() => {
                setScope(value);
                try {
                  localStorage.setItem('seven.board.scope.v1', value);
                } catch {
                  // storage unavailable — scope stays in-memory only
                }
              }}
              className={
                scope === value
                  ? 'rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-900 shadow'
                  : 'rounded-full px-3 py-1 text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'
              }
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-testid="board-fav-filter"
          aria-pressed={favOnly}
          onClick={() => setFavOnly((v) => !v)}
          title={t('board.favOnlyTitle')}
          className={
            favOnly
              ? 'shrink-0 rounded-full border border-amber-600 bg-amber-950/40 px-3 py-2 text-xs font-medium text-amber-300'
              : 'shrink-0 rounded-full border border-neutral-700 px-3 py-2 text-xs text-neutral-400 hover:bg-neutral-900'
          }
        >
          {t('board.favOnly')}
        </button>
        <button
          type="button"
          data-testid="board-children-toggle"
          aria-pressed={showChildren}
          onClick={() => setShowChildren((v) => !v)}
          title={t('browser.childrenTitle')}
          className={
            showChildren
              ? 'shrink-0 rounded-full border border-amber-600 bg-amber-950/40 px-3 py-2 text-xs font-medium text-amber-300'
              : 'shrink-0 rounded-full border border-neutral-700 px-3 py-2 text-xs text-neutral-400 hover:bg-neutral-900'
          }
        >
          {t('browser.includeChildren')}
        </button>
      </div>

      {loading && <p className="text-sm text-neutral-500">{t('browser.loadingSessions')}</p>}

      {!loading && !error && directoryTotal > 12 && (
        <p className="text-xs text-amber-400/90">
          {t('board.directoryLimit', { shown: 12, total: directoryTotal })}
        </p>
      )}

      {!loading && error && (
        <div
          className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-sm"
          role="alert"
        >
          <p className="text-red-300">{error.title}</p>
          {error.hint && <p className="mt-1 text-xs text-red-400/90">{error.hint}</p>}
          <button
            type="button"
            onClick={() => setRetryNonce((nonce) => nonce + 1)}
            className="mt-2 rounded border border-neutral-700 px-3 py-1 text-xs text-neutral-300 hover:bg-neutral-900"
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {!loading && !error && !hasVisibleSessions && (
        <p className="text-sm text-neutral-500">
          {favOnly ? t('board.noFavorites') : scope === 'live' ? t('board.noLive') : t('board.noSessions')}
        </p>
      )}

      {!loading && !error && pinnedFavorites.length > 0 && (
        <section className="space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-semibold tracking-tight text-amber-300">
              ★ {t('board.favorites')}
            </h3>
            <span className="shrink-0 rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] text-neutral-400">
              ({pinnedFavorites.length})
            </span>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pinnedFavorites.map(({ session, directory }) => (
              <SessionCard
                key={session.id}
                session={session}
                directory={directory}
                showOpenBadge={openSessionIds?.has(session.id) ?? false}
                onOpenSession={onOpenSession}
                onCloseSession={onCloseSession}
              />
            ))}
          </div>
        </section>
      )}

      {!loading &&
        !error &&
        filteredGroups.map((group) => (
          <section key={group.directory} className="space-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-sm font-semibold tracking-tight text-neutral-200">
                {directoryBaseName(group.directory)}
              </h3>
              <span
                className="min-w-0 truncate text-xs text-neutral-500"
                title={group.directory}
              >
                {group.directory}
              </span>
              <span className="shrink-0 rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] text-neutral-400">
                ({group.sessions.length})
              </span>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {group.sessions.map((session) => (
                <SessionCard
                  key={session.id}
                  session={session}
                  directory={group.directory}
                  showOpenBadge={scope === 'history' && (openSessionIds?.has(session.id) ?? false)}
                  onOpenSession={onOpenSession}
                  onCloseSession={onCloseSession}
                />
              ))}
            </div>
          </section>
        ))}
    </section>
  );
}
