// Terminal-like session picker for an empty pane: lists sessions in the
// current directory (newest first) plus subdirectories containing sessions.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { SessionInfo } from '@opencode/client/promise';

import { describeError } from '../../api/errors';
import { listSubdirectoryNames } from '../../api/fs';
import { listSessions } from '../../api/sessions';
import { claudeStatusInfo } from '../../lib/claudeAdapter';
import { directoryBaseName, normalizeAbsolutePath } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import { useLanguage } from '../../lib/LanguageContext';
import { formatRelativeTime, sessionTimestamp } from '../../lib/relativeTime';
import { makeClaudeSessionId } from '../../lib/sessionRef';
import { useClaudeSnapshot } from '../../store/claudeStore';
import {
  sessionBookmarks,
  useFavoriteSessionIds,
  useSessionBookmark,
} from '../../store/sessionBookmarks';

export interface SessionBrowserProps {
  cfg: ServerConfig;
  directory: string;
  onOpen: (sessionId: string) => void;
  onCd: (directory: string) => void;
  onStartNew: () => void;
  onFocusDirectory?: () => void;
}

/** Imperative keyboard surface used by the pane's directory field. */
export interface SessionBrowserHandle {
  /** Move the session highlight; false when there is nothing to move over. */
  move: (delta: 1 | -1) => boolean;
  /** Open the highlighted session if the user navigated here by keyboard. */
  openHighlighted: () => boolean;
  /** Open the n-th session (1-based, terminal `open <n>` command). */
  openByIndex: (index1Based: number) => boolean;
  /** Toggle favorite on the n-th visible session; returns a log message or null. */
  toggleFavoriteByIndex: (index1Based: number) => string | null;
  /** Set/clear the note on the n-th visible session; returns a log message or null. */
  setNoteByIndex: (index1Based: number, note: string) => string | null;
  focus: () => void;
}

interface SubdirRow {
  name: string;
  count: number;
}

const PAGE_SIZE = 10;

/** Join a child name onto a directory, safe for the root '/' directory. */
function joinDirectory(directory: string, name: string): string {
  const base = directory === '/' ? '' : directory.replace(/\/+$/, '');
  return normalizeAbsolutePath(`${base}/${name}`);
}

function sessionTitle(session: SessionInfo): string {
  return session.title?.trim() ? session.title : session.id.slice(0, 18);
}

function SessionRow({
  session,
  index,
  highlighted,
  onOpen,
  onHighlight,
}: {
  session: SessionInfo;
  index: number;
  highlighted: boolean;
  onOpen: (sessionId: string) => void;
  onHighlight: (index: number) => void;
}) {
  const { t, language } = useLanguage();
  const bookmark = useSessionBookmark(session.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const title = sessionTitle(session);
  const updated = sessionTimestamp(session) || undefined;
  const meta = [session.agent, session.model?.id].filter(Boolean).join(' · ');

  function saveNote() {
    sessionBookmarks.setNote(session.id, draft);
    setEditing(false);
  }

  return (
    <div
      className={`rounded-lg border border-l-2 ${
        highlighted
          ? 'border-emerald-500 bg-neutral-800 shadow-sm'
          : 'border-neutral-800 hover:bg-neutral-900'
      }`}
    >
      <div className="flex w-full items-center gap-1">
        <button
          type="button"
          data-testid="session-browser-row"
          aria-label={t('browser.openSessionAria', { title })}
          onClick={() => onOpen(session.id)}
          onMouseEnter={() => onHighlight(index)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left text-xs"
        >
          <span className="shrink-0 font-mono text-[10px] text-neutral-600">{index + 1}.</span>
          <span className="min-w-0 flex-1 truncate text-neutral-200" title={title}>
            {title}
          </span>
          {session.parentID && (
            <span className="shrink-0 rounded border border-neutral-700 px-1 text-[10px] leading-tight text-neutral-400">
              {t('browser.child')}
            </span>
          )}
          {bookmark.note && (
            <span
              className="max-w-40 shrink-0 truncate italic text-amber-300/80"
              title={bookmark.note}
            >
              {bookmark.note}
            </span>
          )}
          {meta && (
            <span className="max-w-40 shrink-0 truncate text-[11px] text-neutral-500" title={meta}>
              {meta}
            </span>
          )}
          {updated && (
            <span
              className="shrink-0 text-[11px] text-neutral-500"
              title={new Date(updated).toLocaleString(language === 'cn' ? 'zh-CN' : 'en-US')}
            >
              {formatRelativeTime(updated, language)}
            </span>
          )}
        </button>
        <button
          type="button"
          data-testid="session-browser-fav"
          aria-label={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
          title={bookmark.favorite ? t('browser.unfavorite') : t('browser.favorite')}
          onClick={() => sessionBookmarks.toggleFavorite(session.id)}
          className={`shrink-0 rounded px-1.5 text-sm leading-none ${
            bookmark.favorite ? 'text-amber-400' : 'text-neutral-600 hover:text-amber-300'
          }`}
        >
          {bookmark.favorite ? '★' : '☆'}
        </button>
        <button
          type="button"
          data-testid="session-browser-note-btn"
          aria-label={t('browser.editNote')}
          title={t('browser.editNote')}
          onClick={() => {
            setDraft(bookmark.note ?? '');
            setEditing(true);
          }}
          className="shrink-0 rounded px-1.5 text-xs leading-none text-neutral-500 hover:text-neutral-200"
        >
          ✎
        </button>
      </div>
      {editing && (
        <div className="flex items-center gap-1.5 px-2 pb-2">
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveNote();
              else if (e.key === 'Escape') setEditing(false);
            }}
            placeholder={t('browser.notePlaceholder')}
            aria-label={t('browser.noteAria')}
            data-testid="session-browser-note-input"
            className="min-w-0 flex-1 truncate rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100 focus:border-amber-600 focus:outline-none"
          />
          <button
            type="button"
            data-testid="session-browser-note-save"
            onClick={saveNote}
            className="shrink-0 rounded bg-neutral-100 px-2 py-1 text-[11px] font-medium text-neutral-900 hover:bg-neutral-50"
          >
            {t('common.save')}
          </button>
        </div>
      )}
    </div>
  );
}

export const SessionBrowser = forwardRef<SessionBrowserHandle, SessionBrowserProps>(
  function SessionBrowser({ cfg, directory, onOpen, onCd, onStartNew, onFocusDirectory }, ref) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const navActiveRef = useRef(false);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [subdirs, setSubdirs] = useState<SubdirRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [favOnly, setFavOnly] = useState(false);
  const favoriteIds = useFavoriteSessionIds();
  const visibleSessions = favOnly
    ? sessions.filter((s) => favoriteIds.includes(s.id))
    : sessions;
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  // Pagination: stack of server cursors (stack[i] fetches page i+2). Reset
  // whenever the directory changes (render-phase adjustment).
  const [cursorState, setCursorState] = useState<{
    directory: string;
    stack: Array<string | undefined>;
  }>({ directory, stack: [] });
  if (cursorState.directory !== directory) {
    setCursorState({ directory, stack: [] });
  }
  const cursorStack = cursorState.directory === directory ? cursorState.stack : [];
  const currentCursor = cursorStack[cursorStack.length - 1];
  const pageIndex = cursorStack.length;

  const [pageInput, setPageInput] = useState('1');
  const jumpingRef = useRef(false);
  useEffect(() => {
    setPageInput(String(pageIndex + 1));
  }, [pageIndex]);

  const [showChildren, setShowChildren] = useState(false);
  const claudeSnap = useClaudeSnapshot();
  const claudeHere = useMemo(() => {
    const normalized = directory.replace(/\/+$/, '') || '/';
    return claudeSnap.all.filter((agent) => {
      const cwd = (agent.cwd || '').replace(/\/+$/, '') || '/';
      return cwd === normalized;
    });
  }, [claudeSnap, directory]);

  const fetchSessionsPage = useCallback(
    async (cursor?: string) =>
      listSessions(cfg, {
        directory,
        limit: PAGE_SIZE,
        order: 'desc',
        archived: false,
        // Server-side: parentID=null returns root sessions only.
        parentID: showChildren ? undefined : null,
        cursor,
      }),
    [cfg, directory, showChildren],
  );

  /** Jump to a 1-based page number (forward jumps walk server cursors). */
  const jumpToPage = useCallback(
    async (page1Based: number) => {
      const target = Math.floor(page1Based) - 1;
      if (!Number.isFinite(target) || target < 0 || target === pageIndex || jumpingRef.current) return;
      navActiveRef.current = false;
      if (target < pageIndex) {
        setCursorState({ directory, stack: cursorStack.slice(0, target) });
        return;
      }
      jumpingRef.current = true;
      try {
        const stack = [...cursorStack];
        let next: string | null = nextCursor;
        let guard = 0;
        while (stack.length < target && next && guard++ < 50) {
          const token: string = next;
          const out = await fetchSessionsPage(token);
          if (out.data.length === 0) break; // ran past the end
          stack.push(token);
          next = out.cursor.next ?? null;
        }
        setCursorState({ directory, stack });
      } catch {
        // The effect fetch for the settled page will surface any error.
      } finally {
        jumpingRef.current = false;
      }
    },
    [cursorStack, directory, fetchSessionsPage, nextCursor, pageIndex],
  );

  const goNextPage = () => {
    if (!nextCursor || sessions.length < PAGE_SIZE || loading) return;
    navActiveRef.current = false;
    setCursorState((prev) =>
      prev.directory === directory
        ? { directory, stack: [...prev.stack, nextCursor] }
        : { directory, stack: [nextCursor] },
    );
  };
  const goPrevPage = () => {
    if (pageIndex === 0 || loading) return;
    navActiveRef.current = false;
    setCursorState((prev) =>
      prev.directory === directory
        ? { directory, stack: prev.stack.slice(0, -1) }
        : { directory, stack: [] },
    );
  };

  // Sessions page fetch (cursor-driven).
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    navActiveRef.current = false;
    (async () => {
      try {
        const output = await fetchSessionsPage(currentCursor);
        if (cancelled) return;
        const sorted = [...output.data].sort(
          (a, b) => sessionTimestamp(b) - sessionTimestamp(a),
        );
        setSessions(sorted);
        setNextCursor(output.cursor.next ?? null);
        setHighlight(0);
      } catch (err) {
        if (!cancelled) {
          setSessions([]);
          setNextCursor(null);
          setError(describeError(err).title);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchSessionsPage, currentCursor]);

  // Subdirectory session counts (independent of pagination).
  useEffect(() => {
    let cancelled = false;
    setSubdirs([]);

    (async () => {

      // Best-effort: subdirectories of this directory that contain sessions.
      try {
        const names = (await listSubdirectoryNames(cfg, directory)).slice(0, 8);
        const withCounts = await Promise.all(
          names.map(async (name): Promise<SubdirRow> => {
            try {
              const output = await listSessions(cfg, {
                directory: joinDirectory(directory, name),
                limit: 30,
                archived: false,
                parentID: showChildren ? undefined : null,
              });
              return { name, count: output.data.length };
            } catch {
              return { name, count: 0 };
            }
          }),
        );
        if (!cancelled) setSubdirs(withCounts.filter((row) => row.count > 0));
      } catch {
        if (!cancelled) setSubdirs([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cfg, directory, showChildren]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Keys typed into embedded inputs (page number, note editor) belong to
    // those controls — never interpret them as list navigation/open.
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    if (event.key === 'PageDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      goNextPage();
      return;
    }
    if (event.key === 'PageUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrevPage();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onFocusDirectory?.();
      return;
    }
    if (visibleSessions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      navActiveRef.current = true;
      setHighlight((prev) => (prev + 1) % visibleSessions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      navActiveRef.current = true;
      setHighlight((prev) => (prev - 1 + visibleSessions.length) % visibleSessions.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const session = visibleSessions[highlight];
      if (session) onOpen(session.id);
    }
  }

  useImperativeHandle(ref, () => ({
    move: (delta) => {
      if (visibleSessions.length === 0) return false;
      navActiveRef.current = true;
      setHighlight((prev) =>
        delta === 1
          ? (prev + 1) % visibleSessions.length
          : (prev - 1 + visibleSessions.length) % visibleSessions.length,
      );
      return true;
    },
    openHighlighted: () => {
      if (!navActiveRef.current) return false;
      const session = visibleSessions[highlight];
      if (!session) return false;
      navActiveRef.current = false;
      onOpen(session.id);
      return true;
    },
    openByIndex: (index1Based) => {
      const session = visibleSessions[index1Based - 1];
      if (!session) return false;
      navActiveRef.current = false;
      onOpen(session.id);
      return true;
    },
    toggleFavoriteByIndex: (index1Based) => {
      const session = visibleSessions[index1Based - 1];
      if (!session) return null;
      const nowFav = sessionBookmarks.toggleFavorite(session.id);
      return `${nowFav ? '★' : '☆'} ${t(nowFav ? 'browser.favorited' : 'browser.unfavorited')} #${index1Based} ${sessionTitle(session)}`;
    },
    setNoteByIndex: (index1Based, note) => {
      const session = visibleSessions[index1Based - 1];
      if (!session) return null;
      sessionBookmarks.setNote(session.id, note);
      return note.trim()
        ? t('browser.noteSet', { n: index1Based, note: note.trim() })
        : t('browser.noteCleared', { n: index1Based });
    },
    focus: () => containerRef.current?.focus(),
  }));

  const basename = directoryBaseName(directory);

  return (
    <div
      ref={containerRef}
      data-testid="session-browser"
      tabIndex={0}
      role="region"
      aria-label={t('browser.sessionsInAria', { directory })}
      onKeyDown={handleKeyDown}
      className="max-h-[46%] space-y-1 overflow-y-auto bg-neutral-950 px-3 py-2 text-neutral-200 outline-none focus:ring-1 focus:ring-inset focus:ring-neutral-700"
    >
      <div className="flex items-center gap-2 px-1 pb-1">
        <span className="min-w-0 flex-1 truncate text-xs font-medium" title={directory}>
          {t('browser.sessionsIn', { name: basename })}
        </span>
        {!loading && <span className="shrink-0 text-[11px] text-neutral-500">({sessions.length})</span>}
        <button
          type="button"
          data-testid="session-browser-favfilter"
          aria-pressed={favOnly}
          title={t('browser.favOnlyTitle')}
          onClick={() => {
            setFavOnly((v) => !v);
            setHighlight(0);
            navActiveRef.current = false;
          }}
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-tight ${
            favOnly
              ? 'border-amber-600 text-amber-300'
              : 'border-neutral-700 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          {favOnly ? '★' : '☆'} {t('browser.favorites')}
        </button>
        <button
          type="button"
          data-testid="session-browser-children-toggle"
          aria-pressed={showChildren}
          title={t('browser.childrenTitle')}
          onClick={() => {
            setShowChildren((v) => !v);
            setCursorState({ directory, stack: [] });
            setHighlight(0);
            navActiveRef.current = false;
          }}
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-tight ${
            showChildren
              ? 'border-amber-600 text-amber-300'
              : 'border-neutral-700 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          {t('browser.includeChildren')}
        </button>
        {/* Pager lives in the header so its position never moves between pages. */}
        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="session-browser-prev"
            aria-label={t('browser.prevPage')}
            disabled={pageIndex === 0 || loading}
            onClick={goPrevPage}
            className="rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] leading-tight text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            ‹
          </button>
          <input
            value={pageInput}
            data-testid="session-browser-page"
            inputMode="numeric"
            aria-label={t('browser.pageNumberAria')}
            title={t('browser.pageTitle')}
            onChange={(e) => setPageInput(e.target.value.replace(/^\D+/g, '').slice(0, 4))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void jumpToPage(Number(pageInput));
            }}
            onBlur={() => setPageInput(String(pageIndex + 1))}
            className="w-10 rounded border border-neutral-700 bg-neutral-900 px-1 py-0.5 text-center text-[11px] text-neutral-200 focus:border-neutral-500 focus:outline-none"
          />
          <button
            type="button"
            data-testid="session-browser-next"
            aria-label={t('browser.nextPage')}
            disabled={!nextCursor || sessions.length < PAGE_SIZE || loading}
            onClick={goNextPage}
            className="rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] leading-tight text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            ›
          </button>
        </span>
      </div>

      <button
        type="button"
        data-testid="session-browser-new"
        aria-label={t('browser.newHereAria')}
        onClick={onStartNew}
        className="w-full rounded bg-neutral-800 px-3 py-2 text-left text-sm font-medium text-neutral-100 hover:bg-neutral-700"
      >
        {t('browser.newHere')}
      </button>

      {claudeHere.length > 0 && (
        <div data-testid="session-browser-claude" className="space-y-0.5">
          {claudeHere.map((agent) => {
            const info = claudeStatusInfo(agent);
            return (
              <button
                key={agent.key}
                type="button"
                data-testid="session-browser-claude-row"
                onClick={() => onOpen(makeClaudeSessionId(agent.key))}
                className="flex w-full items-center gap-2 rounded-lg border border-orange-900/50 px-2 py-1.5 text-left text-xs hover:bg-neutral-900"
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${info.dotClass}`} />
                <span className="min-w-0 flex-1 truncate text-neutral-200">
                  {agent.name || agent.taskTitle || agent.key}
                </span>
                <span className="shrink-0 rounded border border-orange-800 px-1 text-[9px] leading-tight text-orange-300">
                  {t('session.badgeClaude')}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {loading && <p className="px-1 py-1 text-xs text-neutral-500">{t('browser.loadingSessions')}</p>}

      {error && (
        <p className="px-1 py-1 text-xs text-red-400" role="alert">
          {error}
        </p>
      )}

      {!loading &&
        !error &&
        sessions.length === 0 && (
          <p className="px-1 py-1 text-xs text-neutral-500">{t('browser.noSessions')}</p>
        )}

      {!loading && !error && favOnly && sessions.length > 0 && visibleSessions.length === 0 && (
        <p className="px-1 py-1 text-xs text-neutral-500">
          {t('browser.noFavoritesOnPage')}
        </p>
      )}

      {/* Reserve a full page of height so last-page rows disappearing never
          shifts the layout below (pager itself is in the fixed header). */}
      <div className="min-h-[300px] space-y-0.5">
        {visibleSessions.map((session, index) => (
          <SessionRow
            key={session.id}
            session={session}
            index={index}
            highlighted={index === highlight}
            onOpen={onOpen}
            onHighlight={(i) => {
              navActiveRef.current = true;
              setHighlight(i);
            }}
          />
        ))}
      </div>

      {subdirs.length > 0 && (
        <div className="space-y-0.5 border-t border-neutral-700 pt-1">
          {subdirs.map((row) => {
            const label = t(row.count === 1 ? 'browser.subdirOne' : 'browser.subdirMany', { count: row.count });
            return (
              <button
                key={row.name}
                type="button"
                data-testid="session-browser-subdir"
                aria-label={t('browser.changeDirAria', { name: row.name })}
                onClick={() => onCd(joinDirectory(directory, row.name))}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-neutral-300 hover:bg-neutral-900"
              >
                <span className="min-w-0 flex-1 truncate font-mono">cd {row.name}/</span>
                <span className="shrink-0 rounded border border-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  },
);
