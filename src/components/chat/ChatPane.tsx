// One independent pane = one (directory, session) binding rendered through
// useChatSession. All cross-pane state lives in the stores, so panes never
// share composer/permission/model state.

import { useEffect, useRef, useState } from 'react';
import type { SessionInfo } from '@opencode/client/promise';

import { describeError } from '../../api/errors';
import { listSessions } from '../../api/sessions';
import { parseCdCommand } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import type { PaneLeaf } from '../../store/paneLayoutStore';
import { Composer } from './Composer';
import { DirectoryField } from './DirectoryField';
import { MessageList } from './MessageList';
import { PermissionBar } from './PermissionBar';
import { SessionDiffPanel } from './SessionDiffPanel';
import { useChatSession } from '../../features/chat/useChatSession';

interface ChatPaneProps {
  cfg: ServerConfig;
  pane: PaneLeaf;
  recentDirectories?: string[];
  isFocused: boolean;
  isFullscreen: boolean;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
  onDirectoryChange: (paneId: string, directory: string) => void;
  onSplit: (paneId: string, direction: 'horizontal' | 'vertical') => void;
  onClosePane: (paneId: string) => void;
  onToggleFullscreen: (paneId: string | null) => void;
}

const headerButtonClass =
  'rounded border border-neutral-800 px-2 py-1 text-[11px] text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200';

function SessionPicker({
  cfg,
  directory,
  onAttach,
}: {
  cfg: ServerConfig;
  directory: string;
  onAttach: (sessionId: string) => void;
}) {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const output = await listSessions(cfg, { directory, limit: 20, archived: false });
        if (cancelled) return;
        setSessions(output.data);
        setSelected((prev) => prev || output.data[0]?.id || '');
      } catch (err) {
        if (!cancelled) setError(describeError(err).title);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, directory]);

  if (error) return <p className="px-4 py-2 text-xs text-red-400">{error}</p>;
  if (sessions.length === 0) return null;

  return (
    <div className="flex items-center gap-2 border-b border-neutral-900 px-4 py-2">
      <span className="text-[11px] text-neutral-500">Recent in this directory:</span>
      <select
        className="max-w-56 flex-1 truncate rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
      >
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.title || session.id}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!selected}
        onClick={() => onAttach(selected)}
        className="rounded bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700 disabled:opacity-40"
      >
        Open
      </button>
    </div>
  );
}

export function ChatPane({
  cfg,
  pane,
  recentDirectories,
  isFocused,
  isFullscreen,
  onSessionChange,
  onDirectoryChange,
  onSplit,
  onClosePane,
  onToggleFullscreen,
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

  const title = chat.meta?.title || (pane.sessionId ? pane.sessionId.slice(0, 18) : 'New session');
  const statusDot = chat.isDeleted
    ? 'bg-red-500'
    : chat.busy
      ? 'animate-pulse bg-amber-400'
      : 'bg-neutral-600';

  return (
    <div
      className={`flex h-full w-full flex-col bg-neutral-950 ${isFocused ? 'ring-1 ring-inset ring-neutral-700' : ''}`}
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

      {!pane.sessionId && (
        <SessionPicker cfg={cfg} directory={pane.directory} onAttach={(id) => onSessionChange(pane.id, id)} />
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
