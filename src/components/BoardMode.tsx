// Board mode: all OpenCode sessions as clickable cards, grouped by directory.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project, SessionInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { listSessions } from '../api/sessions';
import { listProjects } from '../api/server';
import { directoryBaseName } from '../lib/cdPath';
import type { ServerConfig } from '../lib/connection';
import { useSessionMeta } from '../store/sessionStore';

export interface BoardModeProps {
  cfg: ServerConfig;
  additionalDirectories?: string[]; // pane directories to include even if not recent projects
  onOpenSession: (session: SessionInfo) => void;
}

interface DirectoryGroup {
  directory: string;
  sessions: SessionInfo[];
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
  onOpenSession,
}: {
  session: SessionInfo;
  directory: string;
  onOpenSession: (session: SessionInfo) => void;
}) {
  const meta = useSessionMeta(session.id);
  const isBusy = meta?.status.type === 'busy' || meta?.status.type === 'retry';

  const title = session.title?.trim() ? session.title : String(session.id).slice(0, 18);
  const sessionDirectory = session.location?.directory ?? directory;
  const agentModel = [session.agent, session.model?.id].filter(Boolean).join(' · ');
  const updated = sessionTimestamp(session) || undefined;
  const metaRow = [agentModel, updated ? formatRelativeTime(updated) : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      data-testid="session-card"
      onClick={() => onOpenSession(session)}
      className="w-full rounded border border-neutral-800 bg-neutral-950 p-3 text-left hover:bg-neutral-900"
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 truncate font-medium text-neutral-100" title={title}>
          {title}
        </span>
        {isBusy && (
          <span
            data-testid="session-busy-dot"
            title={meta?.status.type}
            aria-label={meta?.status.type}
            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400"
          />
        )}
        {session.parentID && (
          <span className="shrink-0 rounded border border-neutral-700 px-1 text-[10px] leading-tight text-neutral-400">
            child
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
        <span className="mt-1 block truncate text-xs text-neutral-500" title={metaRow}>
          {metaRow}
        </span>
      )}
    </button>
  );
}

export function BoardMode({ cfg, additionalDirectories, onOpenSession }: BoardModeProps) {
  const [groups, setGroups] = useState<DirectoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DisplayError | null>(null);
  const [search, setSearch] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);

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
      const directories = [
        ...new Set([...additional, ...projects.map((p) => p.canonical)]),
      ].slice(0, 12);

      const results = await Promise.allSettled(
        directories.map((directory) =>
          listSessions(cfg, { directory, limit: 30, archived: false, order: 'desc' }),
        ),
      );
      if (cancelled) return;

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
  }, [cfg, additionalDirectoriesKey, retryNonce]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return groups
      .map((group) => ({
        directory: group.directory,
        sessions: query
          ? group.sessions.filter((session) => {
              const haystack = [
                session.title,
                session.id,
                session.location?.directory,
                group.directory,
                session.agent,
                session.model?.id,
                session.model?.providerID,
              ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              return haystack.includes(query);
            })
          : group.sessions,
      }))
      .filter((group) => group.sessions.length > 0);
  }, [groups, search]);

  const hasVisibleSessions = filteredGroups.length > 0;

  return (
    <section data-testid="board-mode" className="space-y-4">
      <input
        ref={searchRef}
        type="text"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="搜索会话（标题/目录/模型）…"
        aria-label="搜索会话"
        className="w-full rounded border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-200 placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
      />

      {loading && <p className="text-sm text-neutral-500">Loading sessions…</p>}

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
            Retry
          </button>
        </div>
      )}

      {!loading && !error && !hasVisibleSessions && (
        <p className="text-sm text-neutral-500">
          还没有会话 — 切到极客模式用 cd 选目录后输入消息创建
        </p>
      )}

      {!loading &&
        !error &&
        filteredGroups.map((group) => (
          <section key={group.directory} className="space-y-2">
            <div className="flex items-baseline gap-2">
              <h3 className="truncate text-sm font-semibold text-neutral-200">
                {directoryBaseName(group.directory)}
              </h3>
              <span
                className="min-w-0 truncate text-xs text-neutral-500"
                title={group.directory}
              >
                {group.directory}
              </span>
              <span className="shrink-0 text-xs text-neutral-500">
                ({group.sessions.length})
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {group.sessions.map((session) => (
                <SessionCard
                  key={session.id}
                  session={session}
                  directory={group.directory}
                  onOpenSession={onOpenSession}
                />
              ))}
            </div>
          </section>
        ))}
    </section>
  );
}
