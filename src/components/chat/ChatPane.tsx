// One independent pane = one (directory, session) binding rendered through
// useChatSession. All cross-pane state lives in the stores, so panes never
// share composer/permission/model state.

import { useCallback, useEffect, useRef, useState } from 'react';

import { describeError } from '../../api/errors';
import { deleteSession, forkSession } from '../../api/sessions';
import { listDirectoryEntries, listSubdirectoryNames } from '../../api/fs';
import { parseCdCommand, parentDirectory, resolveDirectoryInput } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import type { PaneLeaf } from '../../store/paneLayoutStore';
import { sessionStore } from '../../store/sessionStore';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import { PermissionBar } from './PermissionBar';
import { SessionBrowser, type SessionBrowserHandle } from './SessionBrowser';
import { SessionDiffPanel } from './SessionDiffPanel';
import { terminalStore, type TerminalLine } from '../../store/terminalStore';
import { useChatSession } from '../../features/chat/useChatSession';
import { translateStored } from '../../lib/i18n';
import { useLanguage } from '../../lib/LanguageContext';

interface ChatPaneProps {
  cfg: ServerConfig;
  pane: PaneLeaf;
  /** False at the 6-pane cap — split buttons disabled. */
  canSplit?: boolean;
  /** Focus the Dashboard-level directory bar input (path selection lives there, not in the pane). */
  onFocusDirectoryBar?: () => void;
  isFocused: boolean;
  isFullscreen: boolean;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
  onDirectoryChange: (paneId: string, directory: string) => void;
  onSplit: (paneId: string, direction: 'horizontal' | 'vertical') => void;
  /** Open (or focus) the side-chat session in its own pane beside this one. */
  onOpenSecondaryPane?: (fromPaneId: string, secondarySessionId: string | null) => void;
  onClosePane: (paneId: string) => void;
  onToggleFullscreen: (paneId: string | null) => void;
  registerActions?: (paneId: string, actions: PaneActions | null) => void;
}

/**
 * Actions the Dashboard-level directory bar dispatches to the focused
 * pane: terminal commands still execute/log inside the pane, only the
 * path input itself lives outside it. Keyboard shortcuts use the first two.
 */
export interface PaneActions {
  focusTerminal: () => void;
  focusComposer: () => void;
  createSessionHere: () => void;
  runTerminalCommand: (raw: string) => boolean;
  logCommand: (raw: string) => void;
  logCommandError: (message: string) => void;
  navigateSessions: (delta: 1 | -1) => boolean;
  openHighlightedSession: () => boolean;
  openSessionByIndex: (index1Based: number) => boolean;
  newSessionCommand: () => boolean;
  moveFocusToSessions: () => void;
}

const headerButtonClass =
  'rounded border border-neutral-800 px-2 py-1 text-[11px] text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200';

/** `ls`-style column layout: fill down columns first, pad to a fixed width. */
function formatLsColumns(names: string[]): string[] {
  const MAX_SHOWN = 200;
  const shown = names.slice(0, MAX_SHOWN);
  const colWidth = Math.max(...shown.map((n) => n.length)) + 2;
  const cols = Math.max(1, Math.min(shown.length, Math.floor(120 / colWidth)));
  const rows = Math.ceil(shown.length / cols);
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const parts: string[] = [];
    for (let c = 0; c < cols; c++) {
      const idx = r + c * rows;
      if (idx < shown.length) parts.push(shown[idx].padEnd(colWidth));
    }
    lines.push(parts.join('').trimEnd());
  }
  if (names.length > MAX_SHOWN) lines.push(translateStored('pane.moreLines', { count: names.length - MAX_SHOWN }));
  return lines;
}

/** Open a session in a standalone browser window (single-pane view via
 * the `?session=&directory=` params handled in App/StandaloneView). */
export function openStandaloneWindow(sessionId: string, directory: string): void {
  const params = new URLSearchParams({ session: sessionId, directory });
  window.open(`${window.location.pathname}?${params.toString()}`, '_blank', 'popup,width=1100,height=800');
}

/** Session ids that are side-chat forks (their panes hide the Side chat button). */
function readSecondaryIds(): string[] {
  try {
    const raw = localStorage.getItem('seven.secondaryIds.v1');
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function rememberSecondaryId(id: string): void {
  try {
    const ids = readSecondaryIds();
    if (!ids.includes(id)) {
      ids.push(id);
      localStorage.setItem('seven.secondaryIds.v1', JSON.stringify(ids));
    }
  } catch {
    // storage unavailable — the pane simply will not be marked
  }
}

export function ChatPane({
  cfg,
  pane,
  canSplit = true,
  onFocusDirectoryBar,
  isFocused,
  isFullscreen,
  onSessionChange,
  onDirectoryChange,
  onSplit,
  onOpenSecondaryPane,
  onClosePane,
  onToggleFullscreen,
  registerActions,
}: ChatPaneProps) {
  const { t } = useLanguage();
  const chat = useChatSession({
    cfg,
    paneId: pane.id,
    directory: pane.directory,
    sessionId: pane.sessionId,
    onSessionChange,
  });
  const [showDiff, setShowDiff] = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const [forking, setForking] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionBrowserRef = useRef<SessionBrowserHandle | null>(null);
  // Latest executeTerminalCommand for the directory-bar delegation
  // (registration happens once; the ref always points at the freshest
  // closure over pane.directory / prevDir).
  const executeCommandRef = useRef<((raw: string) => boolean) | null>(null);

  // Previous directory for `cd -` (render-phase adjustment pattern).
  const [prevDir, setPrevDir] = useState<string | null>(null);
  const [lastDir, setLastDir] = useState(pane.directory);
  if (pane.directory !== lastDir) {
    setPrevDir(lastDir);
    setLastDir(pane.directory);
  }

  useEffect(() => {
    setErrorDismissed(false);
  }, [chat.actionError]);

  // ---- Terminal output log: stored per pane, rendered only in the
  // directory bar's focus popup (no permanent terminal area in the pane).
  const appendTerm = (kind: TerminalLine['kind'], text: string) => {
    terminalStore.append(pane.id, kind, text);
  };

  // ---- Secondary side conversation: an independent session (a fork of
  // the main conversation) opened in its own pane beside this one, so
  // quick questions can be asked while the main session is still running.
  // Keyed by main session id so each conversation keeps its own secondary.
  const [secondarySessionId, setSecondarySessionId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`seven.secondary.${pane.id}.${pane.sessionId ?? 'new'}`);
    } catch {
      return null;
    }
  });
  const secondaryCreatingRef = useRef(false);
  const setSecondaryPersisted = useCallback(
    (id: string | null, mainId: string | null) => {
      setSecondarySessionId(id);
      try {
        const key = `seven.secondary.${pane.id}.${mainId ?? 'new'}`;
        if (id) localStorage.setItem(key, id);
        else localStorage.removeItem(key);
      } catch {
        // storage unavailable — secondary stays in-memory only
      }
    },
    [pane.id],
  );

  // Load (or migrate from the unbound slot) the secondary belonging to
  // the currently bound main session whenever it changes.
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(`seven.secondary.${pane.id}.${pane.sessionId ?? 'new'}`);
      if (!stored && pane.sessionId) {
        stored = localStorage.getItem(`seven.secondary.${pane.id}.new`);
        if (stored) {
          localStorage.setItem(`seven.secondary.${pane.id}.${pane.sessionId}`, stored);
          localStorage.removeItem(`seven.secondary.${pane.id}.new`);
        }
      }
    } catch {
      stored = null;
    }
    setSecondarySessionId((prev) => (prev === stored ? prev : stored));
  }, [pane.id, pane.sessionId]);

  // This pane itself is a side-chat fork: it does not offer another one.
  const [isSecondaryPane, setIsSecondaryPane] = useState(false);
  useEffect(() => {
    setIsSecondaryPane(!!pane.sessionId && readSecondaryIds().includes(pane.sessionId));
  }, [pane.sessionId]);

  async function handleOpenSecondary() {
    if (secondaryCreatingRef.current) return;
    let targetId = secondarySessionId;
    if (!targetId && pane.sessionId) {
      secondaryCreatingRef.current = true;
      try {
        const forked = await forkSession(cfg, pane.sessionId);
        sessionStore.setInfo(forked);
        rememberSecondaryId(forked.id);
        setSecondaryPersisted(forked.id, pane.sessionId);
        targetId = forked.id;
      } catch (err) {
        appendTerm('err', describeError(err).title);
        return;
      } finally {
        secondaryCreatingRef.current = false;
      }
    }
    onOpenSecondaryPane?.(pane.id, targetId);
  }

  function executeTerminalCommand(raw: string): boolean {
    const trimmed = raw.trim();
    const [word, ...rest] = trimmed.split(/\s+/);
    switch (word) {
      case 'pwd':
        appendTerm('cmd', trimmed);
        appendTerm('out', pane.directory);
        return true;
      case 'ls':
      case 'll': {
        appendTerm('cmd', trimmed);
        const target = rest.length
          ? resolveDirectoryInput(rest.join(' '), pane.directory)
          : pane.directory;
        if (!target) {
          appendTerm('err', t('pane.termInvalidPath', { path: rest.join(' ') }));
          return true;
        }
        void listDirectoryEntries(cfg, target)
          .then((entries) => {
            if (entries.length === 0) {
              appendTerm('out', t('pane.termEmpty'));
              return;
            }
            const names = entries.map((e) => (e.isDirectory ? `${e.name}/` : e.name));
            for (const line of formatLsColumns(names)) appendTerm('out', line);
          })
          .catch((err) => appendTerm('err', describeError(err).title));
        return true;
      }
      case 'fav': {
        appendTerm('cmd', trimmed);
        const n = Number.parseInt(rest[0] ?? '', 10);
        if (!Number.isInteger(n) || n < 1) {
          appendTerm('out', t('pane.termUsageFav'));
          return true;
        }
        if (!sessionBrowserRef.current) {
          appendTerm('err', t('pane.termListNotOpen'));
          return true;
        }
        const msg = sessionBrowserRef.current.toggleFavoriteByIndex(n);
        appendTerm(msg ? 'out' : 'err', msg ?? t('pane.termNoSessionN', { n }));
        return true;
      }
      case 'note': {
        appendTerm('cmd', trimmed);
        const n = Number.parseInt(rest[0] ?? '', 10);
        if (!Number.isInteger(n) || n < 1) {
          appendTerm('out', t('pane.termUsageNote'));
          return true;
        }
        if (!sessionBrowserRef.current) {
          appendTerm('err', t('pane.termListNotOpen'));
          return true;
        }
        const msg = sessionBrowserRef.current.setNoteByIndex(n, rest.slice(1).join(' '));
        appendTerm(msg ? 'out' : 'err', msg ?? t('pane.termNoSessionN', { n }));
        return true;
      }
      case 'clear':
        terminalStore.clear(pane.id);
        return true;
      case 'help':
        appendTerm('cmd', trimmed);
        for (const line of t('pane.helpLines').split('\n')) appendTerm('out', line);
        return true;
      default:
        return false;
    }
  }

  useEffect(() => {
    executeCommandRef.current = executeTerminalCommand;
  });

  // Self-heal a pane stranded in a nonexistent directory (e.g. restored
  // layout pointing at a deleted/typo'd path): walk up to the nearest
  // existing ancestor instead of erroring forever.
  const triedInvalidDirRef = useRef<string | null>(null);
  useEffect(() => {
    const title = chat.actionError?.title ?? '';
    if (!title.includes('Location not found')) return;
    if (triedInvalidDirRef.current === pane.directory) return;
    triedInvalidDirRef.current = pane.directory;
    const invalidDir = pane.directory;
    void (async () => {
      // Validate the current directory itself first: the error may be stale
      // (from a previous directory) while this one is perfectly valid.
      let dir = invalidDir;
      for (;;) {
        try {
          await listSubdirectoryNames(cfg, dir);
        } catch {
          if (dir === '/') return;
          dir = parentDirectory(dir);
          continue;
        }
        if (dir !== invalidDir) {
          appendTerm('err', t('pane.dirGone', { from: invalidDir, to: dir }));
          onDirectoryChange(pane.id, dir);
        }
        return;
      }
    })();
  }, [chat.actionError, pane.directory, cfg, onDirectoryChange, pane.id, t]);

  function handleReply(assistantText: string) {
    const quoted = assistantText
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    const block = `${quoted}\n\n`;
    chat.setDraft(chat.draft.trim() ? `${block}${chat.draft}` : block);
    textareaRef.current?.focus();
  }

  async function handleFork() {
    if (!pane.sessionId || forking) return;
    setForking(true);
    try {
      const forked = await forkSession(cfg, pane.sessionId);
      sessionStore.setInfo(forked);
      onSessionChange(pane.id, forked.id);
      appendTerm(
        'out',
        t('pane.forked', { title: forked.title?.trim() ? forked.title : forked.id.slice(0, 18) }),
      );
      textareaRef.current?.focus();
    } catch (err) {
      appendTerm('err', describeError(err).title);
    } finally {
      setForking(false);
    }
  }

  // Permanently delete the bound session (server-side), then unbind this
  // pane. Unlike the ✕ pane close (or detach), the session is gone from
  // every list and cannot be reopened.
  async function handleDeleteSession() {
    if (!pane.sessionId || deleting) return;
    setDeleting(true);
    try {
      await deleteSession(cfg, pane.sessionId);
      setShowDeleteConfirm(false);
      chat.detachSession();
    } catch (err) {
      appendTerm('err', describeError(err).title);
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    if (!showDeleteConfirm) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !deleting) setShowDeleteConfirm(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDeleteConfirm, deleting]);

  function handleSend() {
    const trimmed = chat.draft.trim();
    const slashCmd = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
    // A /cd draft carrying attachments is a message, not a directory change.
    const cdTarget =
      chat.attachments.length === 0 ? parseCdCommand(slashCmd, pane.directory, prevDir) : null;
    if (cdTarget) {
      onDirectoryChange(pane.id, cdTarget);
      chat.setDraft('');
      return;
    }
    void chat.send();
  }

  function focusDirectory() {
    onFocusDirectoryBar?.();
  }

  const { createSessionHere: createSessionInHook } = chat;
  const createSessionHere = useCallback(async () => {
    await createSessionInHook();
    textareaRef.current?.focus();
  }, [createSessionInHook]);

  // Register actions with the Dashboard: keyboard shortcuts (Alt+T / Alt+N)
  // and the directory bar's delegation into this pane's terminal/session list.
  useEffect(() => {
    if (!registerActions) return;
    registerActions(pane.id, {
      focusTerminal: focusDirectory,
      focusComposer: () => textareaRef.current?.focus(),
      createSessionHere: () => void createSessionHere(),
      runTerminalCommand: (raw) => executeCommandRef.current?.(raw) ?? false,
      logCommand: (raw) => {
        if (raw.trim()) appendTerm('cmd', raw.trim());
      },
      logCommandError: (message) => appendTerm('err', message),
      navigateSessions: (delta) => sessionBrowserRef.current?.move(delta) ?? false,
      openHighlightedSession: () => sessionBrowserRef.current?.openHighlighted() ?? false,
      openSessionByIndex: (n) => {
        const ok = sessionBrowserRef.current?.openByIndex(n) ?? false;
        if (ok) appendTerm('cmd', `open ${n}`);
        return ok;
      },
      newSessionCommand: () => {
        appendTerm('cmd', 'new');
        textareaRef.current?.focus();
        return true;
      },
      moveFocusToSessions: () => sessionBrowserRef.current?.focus(),
    });
    return () => registerActions(pane.id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registerActions, pane.id, createSessionHere]);

  const title = chat.meta?.title || (pane.sessionId ? pane.sessionId.slice(0, 18) : t('pane.newSession'));
  const statusDot = chat.isDeleted
    ? 'bg-red-500'
    : chat.busy
      ? 'animate-pulse bg-amber-400'
      : 'bg-neutral-600';

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden bg-neutral-950 ${isFocused ? 'ring-2 ring-inset ring-emerald-600/70' : ''}`}
    >
      {/* Header */}
      <div className="border-b border-neutral-700 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-neutral-200" title={title}>
            {title}
          </span>
          <span className="shrink-0 text-[11px] text-neutral-600">
            {chat.meta?.status.type === 'retry' ? t('pane.retrying') : chat.busy ? t('pane.running') : pane.sessionId ? t('pane.idle') : t('pane.noSessionStatus')}
          </span>
          <button type="button" className={headerButtonClass} onClick={() => setShowDiff((v) => !v)}>
            {t('pane.diff')}
          </button>
          {!isSecondaryPane && (
            <button
              type="button"
              data-testid="secondary-open"
              className={headerButtonClass}
              onClick={() => void handleOpenSecondary()}
              title={t('pane.secondaryTitle')}
            >
              {t('pane.secondary')}
            </button>
          )}
          {pane.sessionId && (
            <>
              <button
                type="button"
                className={headerButtonClass}
                onClick={() => void handleFork()}
                disabled={forking}
                title={t('pane.forkTitle')}
              >
                {t('pane.fork')}
              </button>
              <button type="button" className={headerButtonClass} onClick={chat.detachSession}>
                {t('pane.new')}
              </button>
              <button
                type="button"
                data-testid="delete-session"
                disabled={deleting}
                className="rounded border border-red-900 px-2 py-1 text-[11px] text-red-300 hover:bg-red-950 disabled:opacity-40"
                onClick={() => setShowDeleteConfirm(true)}
                title={t('pane.deleteSessionTitle')}
              >
                {t('pane.deleteSession')}
              </button>
            </>
          )}
          <button
            type="button"
            className={`${headerButtonClass} disabled:opacity-40`}
            disabled={!canSplit}
            onClick={() => onSplit(pane.id, 'horizontal')}
            title={canSplit ? t('dashboard.splitRight') : t('pane.maxPanes')}
          >
            ⧉→
          </button>
          <button
            type="button"
            className={`${headerButtonClass} disabled:opacity-40`}
            disabled={!canSplit}
            onClick={() => onSplit(pane.id, 'vertical')}
            title={canSplit ? t('dashboard.splitDown') : t('pane.maxPanes')}
          >
            ⧉↓
          </button>
          {pane.sessionId && (
            <button
              type="button"
              data-testid="open-external"
              className={headerButtonClass}
              onClick={() => openStandaloneWindow(pane.sessionId!, pane.directory)}
              title={t('pane.openExternalTitle')}
              aria-label={t('pane.openExternal')}
            >
              ↗
            </button>
          )}
          <button
            type="button"
            className={headerButtonClass}
            onClick={() => onToggleFullscreen(isFullscreen ? null : pane.id)}
            title={isFullscreen ? t('dashboard.exitFullscreen') : t('pane.fullscreen')}
          >
            {isFullscreen ? '⤢−' : '⤢'}
          </button>
          <button type="button" className={headerButtonClass} onClick={() => onClosePane(pane.id)} title={t('pane.closeTitle')}>
            ✕
          </button>
        </div>
      </div>

      {chat.isDeleted && (
        <div className="flex items-center gap-2 bg-red-950/50 px-4 py-2 text-xs text-red-300">
          <span className="flex-1">{t('pane.deletedTitle')}</span>
          <button
            type="button"
            onClick={chat.detachSession}
            className="rounded border border-red-800 px-2 py-0.5 text-[11px] hover:bg-red-950"
          >
            {t('pane.detach')}
          </button>
        </div>
      )}

      {chat.actionError && !errorDismissed && (
        <div className="flex items-start gap-2 bg-red-950/40 px-4 py-2 text-xs">
          <p className="flex-1 text-red-300">
            {chat.actionError.title}
            {chat.actionError.hint ? <span className="text-red-400/80"> — {chat.actionError.hint}</span> : null}
          </p>
          <button type="button" onClick={() => setErrorDismissed(true)} className="text-red-400 hover:text-red-200">
            ✕
          </button>
        </div>
      )}

      {!pane.sessionId && (
        <SessionBrowser
          ref={sessionBrowserRef}
          cfg={cfg}
          directory={pane.directory}
          onOpen={(id) => onSessionChange(pane.id, id)}
          onCd={(dir) => onDirectoryChange(pane.id, dir)}
          onStartNew={() => textareaRef.current?.focus()}
          onFocusDirectory={focusDirectory}
        />
      )}

      {/* Messages */}
      <div className="min-h-0 flex-1">
        <MessageList
          messages={chat.view.messages}
          liveText={chat.view.liveText || undefined}
          liveReasoning={chat.view.liveReasoning || undefined}
          hasSession={pane.sessionId !== null}
          isBusy={chat.busy}
          onReply={handleReply}
        />
      </div>

      <PermissionBar pending={chat.pendingPermissions} onReply={chat.replyPermission} />


      {showDiff && <SessionDiffPanel cfg={cfg} sessionId={pane.sessionId} directory={pane.directory} />}

      <Composer
        draft={chat.draft}
        onDraftChange={chat.setDraft}
        attachments={chat.attachments}
        onAddFiles={(files) => void chat.addFiles(files)}
        onRemoveAttachment={chat.removeAttachment}
        onSend={handleSend}
        onInterrupt={() => void chat.interrupt()}
        onFocusDirectory={focusDirectory}
        registerTextarea={(el) => {
          textareaRef.current = el;
        }}
        busy={chat.busy}
        busyAction={chat.busyAction}
        agents={chat.agents}
        agentValue={chat.selectedAgent}
        onAgentChange={chat.selectAgent}
        models={chat.models}
        modelValue={chat.selectedModelKey}
        onModelChange={chat.selectModel}
        catalogLoaded={chat.catalogLoaded}
      />

      {showDeleteConfirm && pane.sessionId && (
        <div
          data-testid="delete-session-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setShowDeleteConfirm(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('pane.deleteSession')}
            className="w-[min(420px,92vw)] rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
              <h2 className="text-sm font-semibold text-red-300">{t('pane.deleteSession')}</h2>
              <span className="flex-1" />
              <button
                type="button"
                autoFocus
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                title={t('settings.close')}
                aria-label={t('settings.close')}
                className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-40"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 px-4 py-3">
              <p className="truncate text-xs text-neutral-400" title={title}>
                {title}
              </p>
              <p className="text-sm leading-relaxed text-neutral-300">{t('pane.deleteConfirm')}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setShowDeleteConfirm(false)}
                  className="rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  data-testid="delete-session-confirm"
                  disabled={deleting}
                  onClick={() => void handleDeleteSession()}
                  className="rounded bg-red-900 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-800 disabled:opacity-40"
                >
                  {t('pane.deleteSession')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
