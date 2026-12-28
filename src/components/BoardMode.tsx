// Board mode: all OpenCode sessions as clickable cards, grouped by directory.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project, SessionInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { listSessions } from '../api/sessions';
import { listProjects } from '../api/server';
import { directoryBaseName } from '../lib/cdPath';
import type { ServerConfig } from '../lib/connection';
import { translate, type Language } from '../lib/i18n';
import { useLanguage } from '../lib/LanguageContext';
import { sessionBookmarks, useFavoriteSessionIds, useSessionBookmark } from '../store/sessionBookmarks';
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

/** Localized relative time: just-now / minutes / hours / date. */
function formatRelativeTime(timestamp: number | undefined, language: Language): string {
  if (!timestamp) return '';
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return translate(language, 'time.justNow');
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return translate(language, 'time.minutes', { count: diffMinutes });
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return translate(language, 'time.hours', { count: diffHours });
  return new Date(timestamp).toLocaleDateString(language === 'cn' ? 'zh-CN' : 'en-US', {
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
  const { t, language } = useLanguage();
  const meta = useSessionMeta(session.id);
  const bookmark = useSessionBookmark(session.id);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const isBusy = meta?.status.type === 'busy' || meta?.status.type === 'retry';

  const title = session.title?.trim() ? session.title : String(session.id).slice(0, 18);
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
      className={`relative rounded-2xl border bg-gradient-to-b from-neutral-900 to-neutral-950 shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl ${
        bookmark.favorite ? 'border-amber-700/60' : 'border-neutral-700'
      }`}
    >
      <button
        type="button"
        data-testid="session-card"
        onClick={() => onOpenSession(session)}
        className="block w-full p-3 pr-12 text-left"
      >
        <span className="flex items-start gap-2">
          <span
            className="min-w-0 flex-1 truncate font-medium tracking-tight text-neutral-100"
            title={title}
          >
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
              {t('browser.child')}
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
        {bookmark.note && (
          <span className="mt-1 block truncate text-xs italic text-amber-300/90" title={bookmark.note}>
            {t('board.notePrefix', { note: bookmark.note })}
          </span>
        )}
      </button>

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

export function BoardMode({ cfg, additionalDirectories, onOpenSession }: BoardModeProps) {
  const { t } = useLanguage();
  const [groups, setGroups] = useState<DirectoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DisplayError | null>(null);
  const [search, setSearch] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [showChildren, setShowChildren] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const favoriteIds = useFavoriteSessionIds();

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
    return groups
      .map((group) => {
        let sessions = group.sessions;
        if (favOnly) sessions = sessions.filter((s) => favSet.has(s.id));
        if (query) {
          sessions = sessions.filter((session) => {
            const haystack = [
              session.title,
              session.id,
              session.location?.directory,
              group.directory,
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
          (a, b) => Number(favSet.has(b.id)) - Number(favSet.has(a.id)),
        );
        return { directory: group.directory, sessions };
      })
      .filter((group) => group.sessions.length > 0);
  }, [groups, search, favOnly, favoriteIds]);

  const hasVisibleSessions = filteredGroups.length > 0;

  return (
    <section data-testid="board-mode" className="space-y-4">
      <div className="flex gap-2">
        <input
          ref={searchRef}
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('board.searchPlaceholder')}
          aria-label={t('board.searchAria')}
          className="min-w-0 flex-1 rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-200 shadow-sm placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
        />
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
          {favOnly ? t('board.noFavorites') : t('board.noSessions')}
        </p>
      )}

      {!loading &&
        !error &&
        filteredGroups.map((group) => (
          <section key={group.directory} className="space-y-2">
            <div className="flex items-center gap-2">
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
