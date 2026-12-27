// One independent pane = one (directory, session) binding rendered through
// useChatSession. All cross-pane state lives in the stores, so panes never
// share composer/permission/model state.

import { useCallback, useEffect, useRef, useState } from 'react';

import { describeError } from '../../api/errors';
import { listDirectoryEntries, listSubdirectoryNames } from '../../api/fs';
import { parseCdCommand, parentDirectory, resolveDirectoryInput } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import type { PaneLeaf } from '../../store/paneLayoutStore';
import { Composer } from './Composer';
import { DirectoryField } from './DirectoryField';
import { MessageList } from './MessageList';
import { PermissionBar } from './PermissionBar';
import { SessionBrowser, type SessionBrowserHandle } from './SessionBrowser';
import { SessionDiffPanel } from './SessionDiffPanel';
import { TerminalLog, type TerminalLine } from './TerminalLog';
import { useChatSession } from '../../features/chat/useChatSession';

interface ChatPaneProps {
  cfg: ServerConfig;
  pane: PaneLeaf;
  recentDirectories?: string[];
  autoFocusDirectory?: boolean;
  isFocused: boolean;
  isFullscreen: boolean;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
  onDirectoryChange: (paneId: string, directory: string) => void;
  onSplit: (paneId: string, direction: 'horizontal' | 'vertical') => void;
  onClosePane: (paneId: string) => void;
  onToggleFullscreen: (paneId: string | null) => void;
  registerActions?: (paneId: string, actions: PaneActions | null) => void;
}

/** Keyboard actions the Dashboard's global shortcuts dispatch to a pane. */
export interface PaneActions {
  focusTerminal: () => void;
  createSessionHere: () => void;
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
  if (names.length > MAX_SHOWN) lines.push(`… ${names.length - MAX_SHOWN} more`);
  return lines;
}

export function ChatPane({
  cfg,
  pane,
  recentDirectories,
  autoFocusDirectory,
  isFocused,
  isFullscreen,
  onSessionChange,
  onDirectoryChange,
  onSplit,
  onClosePane,
  onToggleFullscreen,
  registerActions,
}: ChatPaneProps) {
  const chat = useChatSession({
    cfg,
    paneId: pane.id,
    directory: pane.directory,
    sessionId: pane.sessionId,
    onSessionChange,
  });
  const [showDiff, setShowDiff] = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionBrowserRef = useRef<SessionBrowserHandle | null>(null);
  const autoFocusedRef = useRef(false);

  // Terminal-like: a freshly mounted / newly split pane starts with its
  // directory prompt focused, ready to type without clicking.
  useEffect(() => {
    if (autoFocusDirectory && !autoFocusedRef.current) {
      autoFocusedRef.current = true;
      dirInputRef.current?.focus();
      dirInputRef.current?.select();
    }
  }, [autoFocusDirectory]);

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

  // ---- Terminal output log (empty-pane browsing: ls/pwd/clear/help + cd echo)
  const [termLines, setTermLines] = useState<TerminalLine[]>([]);
  const termLineIdRef = useRef(0);
  const appendTerm = (kind: TerminalLine['kind'], text: string) => {
    const id = ++termLineIdRef.current;
    setTermLines((prev) => [...prev.slice(-199), { id, kind, text }]);
  };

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
          appendTerm('err', `ls: invalid path: ${rest.join(' ')}`);
          return true;
        }
        void listDirectoryEntries(cfg, target)
          .then((entries) => {
            if (entries.length === 0) {
              appendTerm('out', '(empty)');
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
          appendTerm('out', 'Usage: fav <n>  (toggle favorite on listed session n)');
          return true;
        }
        if (!sessionBrowserRef.current) {
          appendTerm('err', 'Session list not open — detach the current session first');
          return true;
        }
        const msg = sessionBrowserRef.current.toggleFavoriteByIndex(n);
        appendTerm(msg ? 'out' : 'err', msg ?? `No session #${n} on this page`);
        return true;
      }
      case 'note': {
        appendTerm('cmd', trimmed);
        const n = Number.parseInt(rest[0] ?? '', 10);
        if (!Number.isInteger(n) || n < 1) {
          appendTerm('out', 'Usage: note <n> [text]  (no text clears the note)');
          return true;
        }
        if (!sessionBrowserRef.current) {
          appendTerm('err', 'Session list not open — detach the current session first');
          return true;
        }
        const msg = sessionBrowserRef.current.setNoteByIndex(n, rest.slice(1).join(' '));
        appendTerm(msg ? 'out' : 'err', msg ?? `No session #${n} on this page`);
        return true;
      }
      case 'clear':
        setTermLines([]);
        return true;
      case 'help':
        appendTerm('cmd', trimmed);
        for (const line of [
          'Commands:',
          '  cd <path>   change directory (paths, cd .., cd -, cd ~ also work)',
          '  ls [path]   list files in current or given directory',
          '  pwd         print working directory (new sessions open here)',
          '  open <n>    open session n from the list (or ↑↓ + Enter)',
          '  fav <n>     toggle favorite on session n (★)',
          '  note <n> t  set/clear note on session n',
          '  new         new session here (focus message box)',
          '  clear       clear this output',
          'Shortcuts: Alt+T (or Ctrl+`) focus terminal · Alt+N / Ctrl+Enter in prompt: create session here',
        ]) appendTerm('out', line);
        return true;
      default:
        return false;
    }
  }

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
          appendTerm('err', `Directory no longer exists: ${invalidDir} — moved to ${dir}`);
          onDirectoryChange(pane.id, dir);
        }
        return;
      }
    })();
  }, [chat.actionError, pane.directory, cfg, onDirectoryChange, pane.id]);

  function handleSend() {
    const trimmed = chat.draft.trim();
    const slashCmd = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
    const cdTarget = parseCdCommand(slashCmd, pane.directory, prevDir);
    if (cdTarget) {
      onDirectoryChange(pane.id, cdTarget);
      chat.setDraft('');
      return;
    }
    void chat.send();
  }

  function focusDirectory() {
    dirInputRef.current?.focus();
    dirInputRef.current?.select();
  }

  const { createSessionHere: createSessionInHook } = chat;
  const createSessionHere = useCallback(async () => {
    await createSessionInHook();
    textareaRef.current?.focus();
  }, [createSessionInHook]);

  // Register keyboard actions with the Dashboard (Alt+T / Alt+N shortcuts).
  useEffect(() => {
    if (!registerActions) return;
    registerActions(pane.id, {
      focusTerminal: focusDirectory,
      createSessionHere: () => void createSessionHere(),
    });
    return () => registerActions(pane.id, null);
  }, [registerActions, pane.id, createSessionHere]);

  const title = chat.meta?.title || (pane.sessionId ? pane.sessionId.slice(0, 18) : 'New session');
  const statusDot = chat.isDeleted
    ? 'bg-red-500'
    : chat.busy
      ? 'animate-pulse bg-amber-400'
      : 'bg-neutral-600';

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden bg-neutral-950 ${isFocused ? 'ring-1 ring-inset ring-neutral-700' : ''}`}
    >
      {/* Header */}
      <div className="space-y-1.5 border-b border-neutral-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-neutral-200" title={title}>
            {title}
          </span>
          <button type="button" className={headerButtonClass} onClick={() => setShowDiff((v) => !v)}>
            Diff
          </button>
          {pane.sessionId && (
            <button type="button" className={headerButtonClass} onClick={chat.detachSession}>
              New
            </button>
          )}
          <button type="button" className={headerButtonClass} onClick={() => onSplit(pane.id, 'horizontal')} title="Split right">
            ⧉→
          </button>
          <button type="button" className={headerButtonClass} onClick={() => onSplit(pane.id, 'vertical')} title="Split down">
            ⧉↓
          </button>
          <button
            type="button"
            className={headerButtonClass}
            onClick={() => onToggleFullscreen(isFullscreen ? null : pane.id)}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen pane'}
          >
            {isFullscreen ? '⤢−' : '⤢'}
          </button>
          <button type="button" className={headerButtonClass} onClick={() => onClosePane(pane.id)} title="Close pane">
            ✕
          </button>
        </div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <DirectoryField
              cfg={cfg}
              directory={pane.directory}
              previousDirectory={prevDir}
              recentDirectories={recentDirectories}
              onCommitDirectory={(dir) => onDirectoryChange(pane.id, dir)}
              registerInput={(el) => {
                dirInputRef.current = el;
              }}
              onNavigateSessions={(delta) => sessionBrowserRef.current?.move(delta) ?? false}
              onOpenHighlightedSession={() => sessionBrowserRef.current?.openHighlighted() ?? false}
              onOpenSessionByIndex={(n) => {
                const ok = sessionBrowserRef.current?.openByIndex(n) ?? false;
                if (ok) appendTerm('cmd', `open ${n}`);
                return ok;
              }}
              onNewSessionCommand={() => {
                appendTerm('cmd', 'new');
                textareaRef.current?.focus();
                return true;
              }}
              onCommitted={(raw) => {
                if (raw.trim()) appendTerm('cmd', raw.trim());
              }}
              onMoveFocusToSessions={() => sessionBrowserRef.current?.focus()}
              onCommand={executeTerminalCommand}
              onCommandError={(msg) => appendTerm('err', msg)}
              onCreateSessionHere={() => void createSessionHere()}
            />
          </div>
          <span className="shrink-0 pt-1 text-[11px] text-neutral-600">
            {chat.meta?.status.type === 'retry' ? 'retry…' : chat.busy ? 'running' : pane.sessionId ? 'idle' : 'no session'}
          </span>
        </div>
      </div>

      {chat.isDeleted && (
        <div className="flex items-center gap-2 bg-red-950/50 px-4 py-2 text-xs text-red-300">
          <span className="flex-1">This session was deleted.</span>
          <button
            type="button"
            onClick={chat.detachSession}
            className="rounded border border-red-800 px-2 py-0.5 text-[11px] hover:bg-red-950"
          >
            Detach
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

      {/* Terminal output is always available (ls/pwd work in bound panes too);
          it renders nothing while the log is empty. */}
      <TerminalLog lines={termLines} currentDirectory={pane.directory} />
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
        />
      </div>

      <PermissionBar pending={chat.pendingPermissions} onReply={chat.replyPermission} />

      {showDiff && <SessionDiffPanel cfg={cfg} sessionId={pane.sessionId} directory={pane.directory} />}

      <Composer
        draft={chat.draft}
        onDraftChange={chat.setDraft}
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
    </div>
  );
}
