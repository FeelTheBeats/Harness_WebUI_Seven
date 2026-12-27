// Terminal-like session picker for an empty pane: lists sessions in the
// current directory (newest first) plus subdirectories containing sessions.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { SessionInfo } from '@opencode/client/promise';

import { describeError } from '../../api/errors';
import { listSubdirectoryNames } from '../../api/fs';
import { listSessions } from '../../api/sessions';
import { directoryBaseName, normalizeAbsolutePath } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';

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

/** 'just now' / '5m' / '3h' / date for older timestamps. */
function formatRelativeTime(timestamp: number | undefined): string {
  if (!timestamp) return '';
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return 'just now';
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function sessionTimestamp(session: SessionInfo): number {
  return session.time?.updated ?? session.time?.created ?? 0;
}

export const SessionBrowser = forwardRef<SessionBrowserHandle, SessionBrowserProps>(
  function SessionBrowser({ cfg, directory, onOpen, onCd, onStartNew, onFocusDirectory }, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navActiveRef = useRef(false);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [subdirs, setSubdirs] = useState<SubdirRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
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

  const goNextPage = () => {
    if (!nextCursor || loading) return;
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
        const output = await listSessions(cfg, {
          directory,
          limit: PAGE_SIZE,
          order: 'desc',
          archived: false,
          cursor: currentCursor,
        });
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
  }, [cfg, directory, currentCursor]);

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
  }, [cfg, directory]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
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
    if (sessions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      navActiveRef.current = true;
      setHighlight((prev) => (prev + 1) % sessions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      navActiveRef.current = true;
      setHighlight((prev) => (prev - 1 + sessions.length) % sessions.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const session = sessions[highlight];
      if (session) onOpen(session.id);
    }
  }

  useImperativeHandle(ref, () => ({
    move: (delta) => {
      if (sessions.length === 0) return false;
      navActiveRef.current = true;
      setHighlight((prev) =>
        delta === 1
          ? (prev + 1) % sessions.length
          : (prev - 1 + sessions.length) % sessions.length,
      );
      return true;
    },
    openHighlighted: () => {
      if (!navActiveRef.current) return false;
      const session = sessions[highlight];
      if (!session) return false;
      navActiveRef.current = false;
      onOpen(session.id);
      return true;
    },
    openByIndex: (index1Based) => {
      const session = sessions[index1Based - 1];
      if (!session) return false;
      navActiveRef.current = false;
      onOpen(session.id);
      return true;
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
      aria-label={`Sessions in ${directory}`}
      onKeyDown={handleKeyDown}
      className="space-y-1 bg-neutral-950 px-3 py-2 text-neutral-200 outline-none focus:ring-1 focus:ring-inset focus:ring-neutral-700"
    >
      <div className="flex items-center gap-2 px-1 pb-1">
        <span className="min-w-0 flex-1 truncate text-xs font-medium" title={directory}>
          Sessions in {basename}
        </span>
        {!loading && <span className="shrink-0 text-[11px] text-neutral-500">({sessions.length})</span>}
      </div>

      <button
        type="button"
        data-testid="session-browser-new"
        aria-label="New session here"
        onClick={onStartNew}
        className="w-full rounded bg-neutral-800 px-3 py-2 text-left text-sm font-medium text-neutral-100 hover:bg-neutral-700"
      >
        ＋ New session here
      </button>

      {loading && <p className="px-1 py-1 text-xs text-neutral-500">Loading sessions…</p>}

      {error && (
        <p className="px-1 py-1 text-xs text-red-400" role="alert">
          {error}
        </p>
      )}

      {!loading &&
        !error &&
        sessions.length === 0 && (
          <p className="px-1 py-1 text-xs text-neutral-500">No sessions in this directory yet.</p>
        )}

      <div className="space-y-0.5">
        {sessions.map((session, index) => {
          const title = session.title?.trim() ? session.title : session.id.slice(0, 18);
          const updated = sessionTimestamp(session) || undefined;
          const meta = [session.agent, session.model?.id].filter(Boolean).join(' · ');
          return (
            <button
              key={session.id}
              type="button"
              data-testid="session-browser-row"
              aria-label={`Open session ${title}`}
              onClick={() => onOpen(session.id)}
              onMouseEnter={() => {
                navActiveRef.current = true;
                setHighlight(index);
              }}
              className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs ${
                index === highlight ? 'bg-neutral-800' : 'hover:bg-neutral-900'
              }`}
            >
              <span className="shrink-0 font-mono text-[10px] text-neutral-600">{index + 1}.</span>
              <span className="min-w-0 flex-1 truncate text-neutral-200" title={title}>
                {title}
              </span>
              {session.parentID && (
                <span className="shrink-0 rounded border border-neutral-700 px-1 text-[10px] leading-tight text-neutral-400">
                  child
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
                  title={new Date(updated).toLocaleString()}
                >
                  {formatRelativeTime(updated)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!loading && !error && sessions.length > 0 && (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            data-testid="session-browser-prev"
            aria-label="Previous page"
            disabled={pageIndex === 0}
            onClick={goPrevPage}
            className="rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            ‹ Prev
          </button>
          <span data-testid="session-browser-page" className="text-[11px] text-neutral-500">
            Page {pageIndex + 1}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            data-testid="session-browser-next"
            aria-label="Next page"
            disabled={!nextCursor || sessions.length < PAGE_SIZE}
            onClick={goNextPage}
            className="rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            Next ›
          </button>
        </div>
      )}

      {subdirs.length > 0 && (
        <div className="space-y-0.5 border-t border-neutral-900 pt-1">
          {subdirs.map((row) => {
            const label = `${row.count} ${row.count === 1 ? 'session' : 'sessions'}`;
            return (
              <button
                key={row.name}
                type="button"
                data-testid="session-browser-subdir"
                aria-label={`Change directory to ${row.name}`}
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
