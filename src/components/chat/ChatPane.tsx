// One independent pane = one (directory, session) binding rendered through
// useChatSession. All cross-pane state lives in the stores, so panes never
// share composer/permission/model state.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeError } from '../../api/errors';
import {
  findExistingSideFork,
  forkSession,
  getSession,
  injectSyntheticMessage,
  listMessages,
  promptSession,
} from '../../api/sessions';
import { spawnClaudeAgent } from '../../api/claudeBoard';
import { listDirectoryEntries, listSubdirectoryNames } from '../../api/fs';
import { claudeAgentToSessionInfo, claudeStatusInfo, isClaudePolicyError } from '../../lib/claudeAdapter';
import { isClaudeConfigured, useClaudeConfig } from '../../lib/claudeConfig';
import { buildContinuationPrompt, isContextLimitError } from '../../lib/contextFull';
import { addContinuationLink, useContinuationRelations } from '../../lib/continuationLinks';
import { parseCdCommand, parentDirectory, resolveDirectoryInput } from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import { ResizableSidePanel, usePersistedWidth } from '../../lib/resizableSidePanel';
import { isClaudeSessionId, makeClaudeSessionId, shortSessionRef } from '../../lib/sessionRef';
import { useSidePopout } from '../../lib/sidePopout';
import type { PaneLeaf } from '../../store/paneLayoutStore';
import { sessionStore } from '../../store/sessionStore';
import { useSessionBookmark } from '../../store/sessionBookmarks';
import { useClaudeAgent } from '../../store/claudeStore';
import { Composer } from './Composer';
import { FormBar } from './FormBar';
import { MessageList } from './MessageList';
import { PermissionBar } from './PermissionBar';
import { SessionBrowser, type SessionBrowserHandle } from './SessionBrowser';
import { SessionDiffPanel } from './SessionDiffPanel';
import { terminalStore, type TerminalLine } from '../../store/terminalStore';
import { useChatSession } from '../../features/chat/useChatSession';
import { useClaudeSession } from '../../features/chat/useClaudeSession';
import { translateStored } from '../../lib/i18n';
import { usePreferences } from '../../lib/preferences';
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

/** Open a side-chat session in a singleton popup window (reuses/focuses it). */
export function openSideChatWindow(sessionId: string, directory: string): void {
  const params = new URLSearchParams({ session: sessionId, directory, side: '1' });
  window.open(`${window.location.pathname}?${params.toString()}`, 'seven-side-chat', 'popup,width=760,height=820');
}

/** Session ids that are side-chat forks (their panes hide the Side chat button). */
export function shortSessionId(id: string): string {
  return shortSessionRef(id);
}

/** Server fork naming: "<title> (fork #N)" — side-chat forks carry the
 * main session's title plus this suffix, however they were created. */
export function isForkTitle(title?: string | null): boolean {
  return /\(fork #\d+\)\s*$/.test(title?.trim() ?? '');
}

export function readSecondaryIds(): string[] {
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

// Side-chat bindings are keyed by the MAIN session id only. They used to
// be keyed by `<paneId>.<mainId>`, so any pane recreation (close + split,
// standalone window, layout reset) orphaned the binding and opening the
// sub-window forked a brand-new empty session instead of restoring the
// existing one. Legacy pane-keyed entries are migrated on first use.
function secondaryStorageKey(mainId: string | null): string {
  return `seven.secondary.${mainId ?? 'new'}`;
}

function secondaryAtStorageKey(mainId: string | null): string {
  return `seven.secondaryAt.${mainId ?? 'new'}`;
}

function secondaryOpenStorageKey(mainId: string | null): string {
  return `seven.secondaryOpen.${mainId ?? 'new'}`;
}

/** Copy a legacy `seven.<kind>.<paneId>.<mainId>` entry to the main-keyed slot. */
function migrateLegacySecondaryEntry(kind: 'secondary' | 'secondaryAt', mainId: string): void {
  const newKey = kind === 'secondary' ? secondaryStorageKey(mainId) : secondaryAtStorageKey(mainId);
  try {
    if (localStorage.getItem(newKey)) return;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      const parts = key.split('.');
      if (parts.length === 4 && parts[0] === 'seven' && parts[1] === kind && parts[3] === mainId) {
        const value = localStorage.getItem(key);
        if (value) {
          localStorage.setItem(newKey, value);
          return;
        }
      }
    }
  } catch {
    // storage unavailable — binding stays in-memory only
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
  onClosePane,
  onToggleFullscreen,
  registerActions,
}: ChatPaneProps) {
  const { t } = useLanguage();
  const prefs = usePreferences();
  const claudeCfg = useClaudeConfig();
  const isClaude = isClaudeSessionId(pane.sessionId);
  const openChat = useChatSession({
    cfg,
    paneId: pane.id,
    directory: pane.directory,
    sessionId: pane.sessionId,
    onSessionChange,
    enabled: !isClaude,
  });
  const claudeChat = useClaudeSession({
    paneId: pane.id,
    directory: pane.directory,
    sessionId: pane.sessionId,
    onSessionChange,
    enabled: isClaude,
  });
  const chat = isClaude ? claudeChat : openChat;
  const claudeFromStore = useClaudeAgent(isClaude ? pane.sessionId : null);
  const activeClaudeAgent = isClaude
    ? (claudeChat.claudeAgent ?? claudeFromStore)
    : undefined;
  const claudeInfo = isClaude ? claudeStatusInfo(activeClaudeAgent) : null;
  const continuationRelations = useContinuationRelations(pane.sessionId);
  const bookmark = useSessionBookmark(pane.sessionId);
  const sideWidth = usePersistedWidth('seven.sideChat.width.v1', 380, 260, 720);
  const sidePopout = useSidePopout();
  const [showDiff, setShowDiff] = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const [forking, setForking] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [idCopied, setIdCopied] = useState(false);

  async function copyPaneSessionId() {
    if (!pane.sessionId) return;
    try {
      await navigator.clipboard.writeText(pane.sessionId);
      setIdCopied(true);
      window.setTimeout(() => setIdCopied(false), 1200);
    } catch {
      // clipboard unavailable (permissions/insecure context) — ignore
    }
  }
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
  // Keyed by main session id so each conversation keeps its own secondary
  // across pane recreations and session switches.
  const [secondarySessionId, setSecondarySessionId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(secondaryStorageKey(pane.sessionId));
    } catch {
      return null;
    }
  });
  const secondaryCreatingRef = useRef(false);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const secondaryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Latest main session id for async completions (fork/adopt) that must
  // not clobber the display state of a newer main session.
  const mainSessionIdRef = useRef(pane.sessionId);
  useEffect(() => {
    mainSessionIdRef.current = pane.sessionId;
  }, [pane.sessionId]);
  const persistSecondaryMapping = useCallback((id: string | null, mainId: string | null) => {
    try {
      const key = secondaryStorageKey(mainId);
      if (id) localStorage.setItem(key, id);
      else localStorage.removeItem(key);
    } catch {
      // storage unavailable — secondary stays in-memory only
    }
  }, []);
  const setSecondaryPersisted = useCallback(
    (id: string | null, mainId: string | null) => {
      persistSecondaryMapping(id, mainId);
      setSecondarySessionId(id);
    },
    [persistSecondaryMapping],
  );
  const setSecondaryOpenPersisted = useCallback(
    (open: boolean) => {
      setSecondaryOpen(open);
      try {
        localStorage.setItem(secondaryOpenStorageKey(pane.sessionId), open ? '1' : '0');
      } catch {
        // storage unavailable — open state stays in-memory only
      }
    },
    [pane.sessionId],
  );

  const secondaryChat = useChatSession({
    cfg,
    paneId: `${pane.id}:secondary`,
    directory: pane.directory,
    sessionId: isClaude ? null : secondarySessionId,
    enabled: !isClaude,
    onSessionChange: useCallback(
      (_paneId: string, id: string | null) => {
        setSecondaryPersisted(id, pane.sessionId);
      },
      [pane.sessionId, setSecondaryPersisted],
    ),
  });

  // The fork carries the main conversation as context for the agent, but
  // the sub-window starts empty: only messages exchanged after the fork
  // was created are shown. Cutoff = fork session's creation time.
  const [secondaryCutoff, setSecondaryCutoff] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(secondaryAtStorageKey(pane.sessionId));
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });
  const secondaryVisibleMessages = useMemo(
    () =>
      secondaryChat.view.messages.filter(
        (m) =>
          // Our own attached-to-main snapshots are agent context, not
          // conversation — keep the sub-window visually empty of them.
          !(m.type === 'synthetic' && (m as { description?: string }).description === 'Side chat') &&
          (!secondaryCutoff || (m.time?.created ?? 0) >= secondaryCutoff),
      ),
    [secondaryChat.view.messages, secondaryCutoff],
  );

  // Before each side-chat send, refresh the fork's context with the main
  // session's current information (identity, agent/model, status and the
  // recent transcript), so the sub-window agent can always answer about
  // its parent conversation — including messages after the fork point.
  async function handleSecondarySend() {
    const mainId = pane.sessionId;
    const forkId = secondarySessionId;
    if (mainId && forkId) {
      try {
        const [info, msgs] = await Promise.all([
          getSession(cfg, mainId),
          listMessages(cfg, mainId, { limit: 30, order: 'desc' }),
        ]);
        const lines: string[] = [];
        for (const m of [...msgs.data].reverse()) {
          if (m.type === 'user') {
            lines.push(`[user] ${(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 400)}`);
          } else if (m.type === 'assistant') {
            const text = m.content
              .filter((c) => c.type === 'text')
              .map((c) => c.text)
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
            if (text) lines.push(`[assistant] ${text.slice(0, 400)}`);
          }
        }
        const mainTitle = info.title?.trim() || mainId;
        const status = info.time?.busy && !info.time?.idle ? 'running' : 'idle';
        await injectSyntheticMessage(
          cfg,
          forkId,
          [
            'Side-chat context snapshot (refreshed by the dashboard just before the next message):',
            `Main session: "${mainTitle}" (${mainId})`,
            `This side session: ${forkId} (fork attached to the main session above)`,
            `Main agent/model: ${info.agent ?? '?'} / ${info.model ? `${info.model.providerID}/${info.model.id}` : '?'}`,
            `Main status: ${status}`,
            'Recent main conversation (newest last):',
            lines.slice(-15).join('\n'),
            'When asked about your parent/main conversation, refer to it by the title and session ID above.',
          ].join('\n'),
          'Side chat',
        );
      } catch {
        // Best effort — the fork still carries its creation-time context.
      }
    }
    await secondaryChat.send();
  }

  // Legacy forks (created before cutoffs were recorded) resolve their
  // creation time on first open.
  useEffect(() => {
    if (!secondaryOpen || !secondarySessionId || secondaryCutoff) return;
    let cancelled = false;
    const mainKey = pane.sessionId;
    void getSession(cfg, secondarySessionId)
      .then((info) => {
        if (cancelled || !info.time?.created) return;
        setSecondaryCutoff(info.time.created);
        try {
          localStorage.setItem(
            secondaryAtStorageKey(mainKey),
            String(info.time.created),
          );
        } catch {
          // storage unavailable — cutoff stays in-memory only
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [secondaryOpen, secondarySessionId, secondaryCutoff, cfg, pane.id, pane.sessionId]);

  // Agent/model follow the main session while the sub-window is open.
  useEffect(() => {
    if (!secondaryOpen) return;
    if (chat.selectedAgent && secondaryChat.selectedAgent !== chat.selectedAgent) {
      secondaryChat.selectAgent(chat.selectedAgent);
    }
    if (chat.selectedModelKey && secondaryChat.selectedModelKey !== chat.selectedModelKey) {
      secondaryChat.selectModel(chat.selectedModelKey);
    }
  }, [
    secondaryOpen,
    chat.selectedAgent,
    chat.selectedModelKey,
    secondaryChat.selectedAgent,
    secondaryChat.selectedModelKey,
    secondaryChat.selectAgent,
    secondaryChat.selectModel,
  ]);

  // Load (or migrate from legacy pane-keyed / unbound slots) the
  // secondary belonging to the currently bound main session whenever it
  // changes — including whether its sub-window was left open, so
  // switching away and back restores the exact same side conversation.
  useEffect(() => {
    const mainId = pane.sessionId;
    if (mainId) {
      migrateLegacySecondaryEntry('secondary', mainId);
      migrateLegacySecondaryEntry('secondaryAt', mainId);
    }
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(secondaryStorageKey(mainId));
      if (!stored && mainId) {
        stored = localStorage.getItem(secondaryStorageKey(null));
        if (stored) {
          localStorage.setItem(secondaryStorageKey(mainId), stored);
          localStorage.removeItem(secondaryStorageKey(null));
        }
      }
    } catch {
      stored = null;
    }
    setSecondarySessionId((prev) => (prev === stored ? prev : stored));
    try {
      const rawCutoff = localStorage.getItem(secondaryAtStorageKey(mainId));
      const parsedCutoff = rawCutoff ? Number(rawCutoff) : NaN;
      setSecondaryCutoff(Number.isFinite(parsedCutoff) ? parsedCutoff : null);
    } catch {
      setSecondaryCutoff(null);
    }
    if (mainId) {
      try {
        setSecondaryOpen(localStorage.getItem(secondaryOpenStorageKey(mainId)) === '1');
      } catch {
        // storage unavailable — keep current in-memory open state
      }
    }
  }, [pane.sessionId]);

  // This pane itself is a side-chat fork: it does not offer another one.
  const [isSecondaryPane, setIsSecondaryPane] = useState(false);
  useEffect(() => {
    setIsSecondaryPane(!!pane.sessionId && readSecondaryIds().includes(pane.sessionId));
  }, [pane.sessionId]);

  // Resolve the secondary for the bound main session on panel open:
  // - no stored fork → adopt a proven side fork from the server if one
  //   exists (recovers bindings lost before main-keyed storage), else
  //   fork a fresh one;
  // - stored fork without any Side-chat history (e.g. an orphaned empty
  //   fork left behind by the old pane-keyed storage) → adopt the
  //   proven fork instead when one exists.
  // Validated once per (main, fork) binding; the tick re-runs the check
  // after an async attempt settles for a session switched away from.
  const secondaryValidatedRef = useRef<string | null>(null);
  const [secondaryCreateTick, setSecondaryCreateTick] = useState(0);
  useEffect(() => {
    if (!secondaryOpen || !pane.sessionId || secondaryCreatingRef.current) return;
    const currentForkId = secondarySessionId;
    if (secondaryValidatedRef.current === `${pane.sessionId}:${currentForkId ?? 'none'}`) return;
    secondaryCreatingRef.current = true;
    const mainId = pane.sessionId;
    void (async () => {
      const proven = await findExistingSideFork(cfg, mainId).catch(() => null);
      if (proven) return proven.id === currentForkId ? null : proven;
      if (!currentForkId) return forkSession(cfg, mainId);
      return null;
    })()
      .then((forked) => {
        if (!forked) {
          if (currentForkId) secondaryValidatedRef.current = `${mainId}:${currentForkId}`;
          return;
        }
        sessionStore.setInfo(forked);
        rememberSecondaryId(forked.id);
        persistSecondaryMapping(forked.id, mainId);
        if (forked.time?.created) {
          try {
            localStorage.setItem(secondaryAtStorageKey(mainId), String(forked.time.created));
          } catch {
            // storage unavailable — cutoff stays in-memory only
          }
        }
        secondaryValidatedRef.current = `${mainId}:${forked.id}`;
        // Only drive the display state when the user is still on the
        // main session this fork belongs to; a switch mid-flight must
        // not rebind the panel to the stale fork.
        if (mainSessionIdRef.current === mainId) {
          setSecondarySessionId(forked.id);
          if (forked.time?.created) setSecondaryCutoff(forked.time.created);
        }
      })
      .catch((err) => {
        // Mark attempted so a permanently failing create/adopt does not
        // retry-loop via the tick; toggling the panel retries next mount.
        secondaryValidatedRef.current = `${mainId}:${currentForkId ?? 'none'}`;
        appendTerm('err', describeError(err).title);
      })
      .finally(() => {
        secondaryCreatingRef.current = false;
        setSecondaryCreateTick((tick) => tick + 1);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondaryOpen, pane.sessionId, secondarySessionId, cfg, persistSecondaryMapping, secondaryCreateTick]);

  // Land the cursor in the secondary composer when the sub-window opens.
  useEffect(() => {
    if (secondaryOpen) secondaryTextareaRef.current?.focus();
  }, [secondaryOpen]);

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

  const contextFull = useMemo(() => {
    if (isClaude && activeClaudeAgent?.contextFull) return true;
    const msgs = chat.view.messages;
    for (let i = Math.max(0, msgs.length - 8); i < msgs.length; i += 1) {
      const message = msgs[i];
      if (message.type === 'assistant') {
        if (message.error && isContextLimitError(message.error.message)) return true;
        for (const part of message.content) {
          if (part.type === 'text' && isContextLimitError(part.text)) return true;
        }
      } else if (message.type === 'idle' && message.outcome === 'failed' && message.error) {
        if (isContextLimitError(message.error.message)) return true;
      } else if (message.type === 'system' && isContextLimitError(message.text)) {
        return true;
      }
    }
    return false;
  }, [activeClaudeAgent, chat.view.messages, isClaude]);

  const lastClaudeErrorText = useMemo(() => {
    if (!isClaude) return '';
    const msgs = chat.view.messages;
    for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - 4); i -= 1) {
      const message = msgs[i];
      if (message.type !== 'assistant') continue;
      const text = message.content
        .filter((part) => part.type === 'text')
        .map((part) => (part as { text: string }).text)
        .join('\n')
        .trim();
      if (text && /(?:API Error:|managed policy|Unable to read)/i.test(text)) return text;
    }
    return '';
  }, [chat.view.messages, isClaude]);

  const showClaudeErrorBanner =
    isClaude &&
    activeClaudeAgent?.kind === 'managed' &&
    !contextFull &&
    activeClaudeAgent.status === 'error';
  const claudeManagedError = showClaudeErrorBanner
    ? activeClaudeAgent?.detail?.trim() || lastClaudeErrorText
    : '';
  const claudeErrorIsPolicy = isClaudePolicyError(claudeManagedError);
  const canRetryClaude =
    showClaudeErrorBanner &&
    activeClaudeAgent?.key?.startsWith('managed:') === true &&
    activeClaudeAgent?.canRetry !== false &&
    (activeClaudeAgent?.canRetry === true || Boolean(activeClaudeAgent?.sessionId));

  async function handleContinueInNewSession() {
    if (!pane.sessionId || continuing) return;
    setContinuing(true);
    try {
      const handoffMessages: Array<{ role: 'user' | 'assistant'; text: string }> = [];
      for (const message of chat.view.messages) {
        if (message.type === 'user') {
          if (message.text?.trim()) handoffMessages.push({ role: 'user', text: message.text });
        } else if (message.type === 'assistant') {
          const text = message.content
            .filter((part) => part.type === 'text')
            .map((part) => (part as { text: string }).text)
            .join('\n')
            .trim();
          if (text) handoffMessages.push({ role: 'assistant', text });
        }
      }
      const prompt = buildContinuationPrompt({
        title: chat.meta?.title,
        directory: pane.directory,
        messages: handoffMessages,
      });
      if (isClaude) {
        if (!isClaudeConfigured(claudeCfg)) throw new Error(t('claude.notConfigured'));
        const spawned = await spawnClaudeAgent(claudeCfg, {
          cwd: pane.directory,
          name: `${chat.meta?.title || 'Claude session'} (cont)`,
          prompt,
        });
        const nextId = makeClaudeSessionId(spawned.key);
        addContinuationLink(pane.sessionId, nextId);
        if (spawned.agent) sessionStore.setInfo(claudeAgentToSessionInfo(spawned.agent));
        onSessionChange(pane.id, nextId);
        return;
      }
      const forked = await forkSession(cfg, pane.sessionId);
      sessionStore.setInfo(forked);
      addContinuationLink(pane.sessionId, forked.id);
      const messageId = `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      await promptSession(cfg, forked.id, prompt, { id: messageId, delivery: 'steer' });
      sessionStore.setStatus(forked.id, { type: 'busy' });
      onSessionChange(pane.id, forked.id);
    } catch (err) {
      appendTerm('err', `${t('contextFull.failed')}: ${describeError(err).title}`);
    } finally {
      setContinuing(false);
    }
  }

  function handleReply(assistantText: string) {
    const quoted = assistantText
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    const block = `${quoted}\n\n`;
    chat.setDraft(chat.draft.trim() ? `${block}${chat.draft}` : block);
    textareaRef.current?.focus();
  }

  function handleSecondaryReply(assistantText: string) {
    const quoted = assistantText
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    const block = `${quoted}\n\n`;
    secondaryChat.setDraft(
      secondaryChat.draft.trim() ? `${block}${secondaryChat.draft}` : block,
    );
    secondaryTextareaRef.current?.focus();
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
    : claudeInfo
      ? claudeInfo.dotClass
      : chat.busy
        ? 'animate-pulse bg-amber-400'
        : 'bg-neutral-600';
  const statusText = claudeInfo
    ? t(claudeInfo.labelKey)
    : chat.meta?.status.type === 'retry'
      ? t('pane.retrying')
      : chat.busy
        ? t('pane.running')
        : pane.sessionId
          ? t('pane.idle')
          : t('pane.noSessionStatus');

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden bg-neutral-950 ${isFocused ? 'ring-2 ring-inset ring-emerald-600/70' : ''}`}
    >
      {/* Header */}
      <div className="border-b border-neutral-700 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
          <span className="flex min-w-0 flex-1 basis-32 items-center gap-1.5">
            <span className="min-w-0 truncate text-xs font-medium text-neutral-200" title={title}>
              {title}
            </span>
            {bookmark.note && (
              <span
                data-testid="pane-note"
                title={t('board.notePrefix', { note: bookmark.note })}
                aria-label={t('board.notePrefix', { note: bookmark.note })}
                className="min-w-0 max-w-[45%] shrink-0 truncate rounded border border-amber-700/70 bg-amber-950/30 px-1.5 py-0.5 text-[10px] font-medium leading-none text-amber-300"
              >
                ✎ {bookmark.note}
              </span>
            )}
          </span>
          <span
            className={`shrink-0 rounded border px-1 py-0.5 text-[10px] leading-none ${
              isClaude
                ? 'border-orange-700 bg-orange-950/40 text-orange-300'
                : 'border-neutral-700 bg-neutral-900/70 text-neutral-400'
            }`}
          >
            {isClaude ? t('session.badgeClaude') : t('session.badgeOpenCode')}
          </span>
          {pane.sessionId && (
            <button
              type="button"
              data-testid="pane-session-id"
              onClick={() => void copyPaneSessionId()}
              title={idCopied ? t('messages.copied') : `${pane.sessionId} — ${t('pane.copySessionId')}`}
              aria-label={t('pane.copySessionId')}
              className="shrink-0 max-w-44 truncate rounded border border-neutral-800 bg-neutral-900/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500 hover:text-neutral-200"
            >
              {shortSessionId(pane.sessionId)}
            </button>
          )}
          {pane.sessionId && secondarySessionId && (
            <button
              type="button"
              data-testid="pane-sub-id"
              onClick={() => setSecondaryOpenPersisted(true)}
              title={secondarySessionId}
              aria-label={t('pane.secondary')}
              className="shrink-0 max-w-44 truncate rounded border border-neutral-800 bg-neutral-900/70 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400/80 hover:text-emerald-300"
            >
              {t('pane.secondary')} {shortSessionId(secondarySessionId)}
            </button>
          )}
          <span className="shrink-0 text-[11px] text-neutral-600">
            {statusText}
          </span>
          {continuationRelations.prev.map((id) => (
            <button
              key={`prev-${id}`}
              type="button"
              data-testid="continuation-prev"
              onClick={() => onSessionChange(pane.id, id)}
              title={id}
              className="shrink-0 max-w-40 truncate rounded border border-sky-900 bg-sky-950/40 px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-sky-900/50"
            >
              {t('contextFull.prevLink', { id: shortSessionId(id) })}
            </button>
          ))}
          {continuationRelations.next.map((id) => (
            <button
              key={`next-${id}`}
              type="button"
              data-testid="continuation-next"
              onClick={() => onSessionChange(pane.id, id)}
              title={id}
              className="shrink-0 max-w-40 truncate rounded border border-sky-900 bg-sky-950/40 px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-sky-900/50"
            >
              {t('contextFull.nextLink', { id: shortSessionId(id) })}
            </button>
          ))}
          {!isClaude && (
            <button type="button" className={headerButtonClass} onClick={() => setShowDiff((v) => !v)}>
              {t('pane.diff')}
            </button>
          )}
          {!isSecondaryPane && !isClaude && (
            <button
              type="button"
              data-testid="secondary-open"
              aria-expanded={secondaryOpen}
              className={
                secondaryOpen
                  ? 'rounded border border-emerald-600 bg-neutral-900 px-2 py-1 text-[11px] text-emerald-300 hover:bg-neutral-800'
                  : headerButtonClass
              }
              onClick={() => {
                if (sidePopout) {
                  window.open('', 'seven-side-chat')?.focus();
                  appendTerm('out', t('pane.popoutExists'));
                  return;
                }
                setSecondaryOpenPersisted(!secondaryOpen);
              }}
              title={sidePopout ? t('pane.popoutExists') : t('pane.secondaryTitle')}
            >
              {t('pane.secondary')}
            </button>
          )}
          {pane.sessionId && !isClaude && (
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
          <button
            type="button"
            onClick={() => setErrorDismissed(true)}
            aria-label={t('settings.close')}
            title={t('settings.close')}
            className="text-red-400 hover:text-red-200"
          >
            ✕
          </button>
        </div>
      )}

      {showClaudeErrorBanner && pane.sessionId && (
        <div
          data-testid="claude-error-banner"
          className="flex flex-col gap-2 border-b border-red-900/60 bg-red-950/35 px-4 py-2 text-xs"
        >
          <div className="flex flex-wrap items-start gap-2">
            <div role="alert" className="min-w-0 flex-1">
              <div className="font-medium text-red-300">{t('claude.errorTitle')}</div>
              <div data-testid="claude-error-detail" className="mt-0.5 break-words text-red-200/85">
                {claudeManagedError || t('claude.errorUnknown')}
              </div>
              {claudeErrorIsPolicy && (
                <div data-testid="claude-error-policy-hint" className="mt-1 text-amber-300/90">
                  {t('claude.errorPolicyHint')}
                </div>
              )}
              {claudeChat.retryError && (
                <div data-testid="claude-retry-error" className="mt-1 text-red-300" role="alert">
                  {claudeChat.retryError.title}
                  {claudeChat.retryError.hint ? ` — ${claudeChat.retryError.hint}` : ''}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="claude-retry"
                disabled={!canRetryClaude || claudeChat.retrying || continuing}
                title={!canRetryClaude ? t('claude.retryUnavailableHint') : undefined}
                onClick={() => void claudeChat.retryLast()}
                className="rounded border border-red-700 bg-red-900/40 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/60 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {claudeChat.retrying ? t('claude.retrying') : t('claude.retryLast')}
              </button>
              <button
                type="button"
                data-testid="claude-continue-new"
                disabled={continuing || claudeChat.retrying}
                onClick={() => void handleContinueInNewSession()}
                className="rounded border border-amber-700 bg-amber-900/30 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-900/50 disabled:opacity-40"
              >
                {continuing ? t('contextFull.continuing') : t('contextFull.continue')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isClaude && activeClaudeAgent?.kind === 'history' && (
        <div className="bg-sky-950/30 px-4 py-1.5 text-[11px] text-sky-300">
          {t('claude.historyReadonly')}
        </div>
      )}
      {isClaude && activeClaudeAgent?.pendingDialogs && activeClaudeAgent.pendingDialogs.length > 0 && (
        <div className="bg-amber-950/30 px-4 py-1.5 text-[11px] text-amber-300">
          {t('claude.pendingDialog', {
            summary:
              activeClaudeAgent.pendingDialogs[0].summary ||
              activeClaudeAgent.pendingDialogs[0].tool_name ||
              activeClaudeAgent.pendingDialogs[0].kind ||
              '',
          })}
        </div>
      )}
      {contextFull && pane.sessionId && (
        <div
          data-testid="context-full-banner"
          className="flex flex-wrap items-center gap-2 border-b border-amber-800/60 bg-amber-950/30 px-4 py-2 text-xs"
        >
          <span className="font-medium text-amber-300">{t('contextFull.title')}</span>
          <span className="min-w-0 flex-1 text-amber-200/80">{t('contextFull.body')}</span>
          <button
            type="button"
            data-testid="context-full-continue"
            disabled={continuing}
            onClick={() => void handleContinueInNewSession()}
            className="shrink-0 rounded border border-amber-600 bg-amber-900/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-900/60 disabled:opacity-50"
          >
            {continuing ? t('contextFull.continuing') : t('contextFull.continue')}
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
          onStartNew={() => {
            void chat.createSessionHere().then(() => textareaRef.current?.focus());
          }}
          onFocusDirectory={focusDirectory}
        />
      )}

      {/* Messages: main conversation left, side-chat sub-window right —
          both inside this pane, side by side. */}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <MessageList
              messages={chat.view.messages}
              liveText={chat.view.liveText || undefined}
              liveReasoning={chat.view.liveReasoning || undefined}
              hasSession={pane.sessionId !== null}
              isBusy={chat.busy}
              busySince={chat.busySince}
              phase={chat.phase ?? undefined}
              onReply={handleReply}
            />
          </div>
          <PermissionBar pending={chat.pendingPermissions} onReply={chat.replyPermission} />
          <FormBar pending={chat.pendingForms} onReply={chat.replyForm} onCancel={chat.cancelForm} />
        </div>

        {secondaryOpen && !isClaude && !sidePopout && (
          <ResizableSidePanel
            width={sideWidth.width}
            onWidthChange={sideWidth.setWidth}
            onReset={sideWidth.reset}
            storageKey="seven.sideChat.width.v1"
            ariaLabel={t('pane.resizeSide')}
            className="border-l border-neutral-700 bg-neutral-900/30"
            header={
              <div data-testid="secondary-panel" className="flex items-center gap-2 border-b border-neutral-800 px-3 py-1.5">
                <span className="shrink-0 text-[11px] font-medium text-neutral-300">{t('pane.secondary')}</span>
                {secondarySessionId && (
                  <span
                    className="max-w-32 truncate font-mono text-[10px] text-neutral-600"
                    title={secondarySessionId}
                  >
                    {shortSessionId(secondarySessionId)}
                  </span>
                )}
                {pane.sessionId && (
                  <button
                    type="button"
                    data-testid="secondary-parent-id"
                    onClick={() => textareaRef.current?.focus()}
                    title={pane.sessionId}
                    aria-label={t('pane.mainSession')}
                    className="shrink-0 max-w-40 truncate rounded border border-neutral-800 bg-neutral-900/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 hover:text-emerald-300"
                  >
                    {t('pane.mainSession')} {shortSessionId(pane.sessionId)}
                  </button>
                )}
                <span className="min-w-0 flex-1 truncate text-[10px] text-neutral-500">{t('pane.secondaryDesc')}</span>
                {secondarySessionId && (
                  <button
                    type="button"
                    data-testid="secondary-popout"
                    onClick={() => openSideChatWindow(secondarySessionId, pane.directory)}
                    title={t('pane.openPopout')}
                    aria-label={t('pane.openPopout')}
                    className="shrink-0 rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-emerald-300"
                  >
                    ↗
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSecondaryOpenPersisted(false)}
                  title={t('settings.close')}
                  aria-label={t('settings.close')}
                  className="shrink-0 rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
                >
                  ✕
                </button>
              </div>
            }
          >
            <div className="min-h-0 flex-1">
              <MessageList
                messages={secondaryVisibleMessages}
                liveText={secondaryChat.view.liveText || undefined}
                liveReasoning={secondaryChat.view.liveReasoning || undefined}
                hasSession
                isBusy={secondaryChat.busy}
                busySince={secondaryChat.busySince}
                phase={secondaryChat.phase ?? undefined}
                onReply={handleSecondaryReply}
              />
            </div>
            <PermissionBar pending={secondaryChat.pendingPermissions} onReply={secondaryChat.replyPermission} />
            <FormBar pending={secondaryChat.pendingForms} onReply={secondaryChat.replyForm} onCancel={secondaryChat.cancelForm} />
            {/* Minimal sub-window input: no selectors or chrome — agent and
                model are inherited from the main session, Enter sends. */}
            <div className="border-t border-neutral-800 px-3 py-2">
              <textarea
                ref={(el) => {
                  secondaryTextareaRef.current = el;
                }}
                value={secondaryChat.draft}
                onChange={(e) => secondaryChat.setDraft(e.target.value)}
                onPaste={(e) => {
                  if (e.clipboardData.files.length > 0) {
                    e.preventDefault();
                    void secondaryChat.addFiles(Array.from(e.clipboardData.files));
                  }
                }}
                onKeyDown={(e) => {
                  const native = e.nativeEvent;
                  if (native.isComposing || e.keyCode === 229 || native.keyCode === 229) return;
                  if (e.key === 'Enter' && !e.shiftKey) {
                    const shouldSend = prefs.enterToSend || e.ctrlKey || e.metaKey;
                    if (shouldSend) {
                      e.preventDefault();
                      void handleSecondarySend();
                    }
                  }
                }}
                rows={2}
                aria-label={t('pane.secondaryInputAria')}
                placeholder={t('composer.placeholderReady')}
                className="w-full resize-y rounded-xl border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 shadow-inner focus:border-emerald-600 focus:shadow-[0_0_0_3px_var(--focus-ring-soft)] focus:outline-none"
              />
            </div>
          </ResizableSidePanel>
        )}
      </div>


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
        disabled={isClaude && (!claudeChat.canSend || claudeChat.retrying)}
        sendHint={isClaude && !claudeChat.canSend ? claudeChat.sendHint : null}
        agents={chat.agents}
        agentValue={chat.selectedAgent}
        onAgentChange={chat.selectAgent}
        models={chat.models}
        modelValue={chat.selectedModelKey}
        onModelChange={chat.selectModel}
        catalogLoaded={chat.catalogLoaded}
        skills={chat.composerSkills}
        hideSelectors={isClaude}
      />

    </div>
  );
}
