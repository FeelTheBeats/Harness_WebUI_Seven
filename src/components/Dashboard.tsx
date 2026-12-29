// Dashboard composition: owns the single SSE subscription, the pane tree,
// focus + fullscreen state, and wires ChatPane callbacks to the layout store.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { subscribeServerEvents } from '../api/events';
import { interruptSession } from '../api/sessions';
import { listProjects } from '../api/server';
import type { ServerConfig } from '../lib/connection';
import {
  allLeaves,
  findLeaf,
  MAX_PANES,
  paneLayoutStore,
  usePaneLayout,
  type PaneLeaf,
} from '../store/paneLayoutStore';
import { persistClosedSessionIds, readClosedSessionIds } from '../lib/closedSessions';
import { translateStored } from '../lib/i18n';
import { useLanguage } from '../lib/LanguageContext';
import { getPreferences } from '../lib/preferences';
import { applyServerEvent } from '../store/eventRouter';
import { messageStore } from '../store/messageStore';
import { sessionStore } from '../store/sessionStore';
import { useTerminalLines } from '../store/terminalStore';
import type { OpenCodeEvent, SessionInfo } from '@opencode/client/promise';

import { BoardMode } from './BoardMode';
import { HostStatsPanel } from './HostStatsPanel';
import { SessionSidebar, type SessionSidebarHandle } from './SessionSidebar';
import { ChatPane, type PaneActions } from './chat/ChatPane';
import { DirectoryField } from './chat/DirectoryField';
import { GlobalPermissionInbox } from './GlobalPermissionInbox';
import { SplitContainer } from './chat/SplitContainer';

type DashboardMode = 'geek' | 'board';

interface DashboardProps {
  cfg: ServerConfig;
}

export function Dashboard({ cfg }: DashboardProps) {
  const { t } = useLanguage();
  const layout = usePaneLayout();
  const leaves = useMemo(() => allLeaves(layout.tree), [layout.tree]);
  const [focusedPaneId, setFocusedPaneId] = useState<string | null>(null);
  const [fullscreenPaneId, setFullscreenPaneId] = useState<string | null>(null);
  const [autoFocusPaneId, setAutoFocusPaneId] = useState<string | null>(null);
  const paneActionsRef = useRef(new Map<string, PaneActions>());
  const sidebarRef = useRef<SessionSidebarHandle | null>(null);

  // Explicitly closed sessions leave Live lists until reopened.
  const [closedSessionIds, setClosedSessionIds] = useState<ReadonlySet<string>>(() =>
    readClosedSessionIds(),
  );
  const markSessionClosed = useCallback((id: string) => {
    setClosedSessionIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persistClosedSessionIds(next);
      return next;
    });
  }, []);
  const markSessionOpened = useCallback((id: string) => {
    setClosedSessionIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      persistClosedSessionIds(next);
      return next;
    });
  }, []);
  // Explicit close = leave Live lists AND stop the backend execution
  // (best-effort: idle sessions have nothing running to interrupt).
  const closeSession = useCallback(
    (id: string) => {
      markSessionClosed(id);
      void interruptSession(cfg, id).catch(() => undefined);
    },
    [cfg, markSessionClosed],
  );

  const [mode, setMode] = useState<DashboardMode>(() => {
    try {
      return localStorage.getItem('seven.dashboard.mode.v1') === 'board' ? 'board' : 'geek';
    } catch {
      return 'geek';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('seven.dashboard.mode.v1', mode);
    } catch {
      // storage unavailable — mode just won't persist
    }
  }, [mode]);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('seven.sidebar.v1') !== 'closed';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('seven.sidebar.v1', sidebarOpen ? 'open' : 'closed');
    } catch {
      // storage unavailable — sidebar state just won't persist
    }
  }, [sidebarOpen]);

  const openSessionIds = useMemo(
    () => new Set(leaves.flatMap((leaf) => (leaf.sessionId ? [leaf.sessionId] : []))),
    [leaves],
  );

  // Directory bar (path selection lives outside the panes, bound to the
  // focused pane; terminal commands still execute inside that pane).
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const barAutoFocusedRef = useRef<string | null>(null);
  const focusedLeaf =
    (focusedPaneId ? leaves.find((leaf) => leaf.id === focusedPaneId) : undefined) ?? leaves[0];
  const focusDirectoryBar = useCallback(() => {
    dirInputRef.current?.focus();
    dirInputRef.current?.select();
  }, []);
  const focusedActions = useCallback(
    () => (focusedLeaf ? paneActionsRef.current.get(focusedLeaf.id) : undefined),
    [focusedLeaf],
  );

  // Previous directory per pane for the bar's `cd -`.
  const [prevDirByPane, setPrevDirByPane] = useState<Record<string, string | null>>({});
  const lastDirByPaneRef = useRef(new Map<string, string>());
  useEffect(() => {
    const updates: Record<string, string> = {};
    for (const leaf of leaves) {
      const last = lastDirByPaneRef.current.get(leaf.id);
      if (last !== undefined && last !== leaf.directory) updates[leaf.id] = last;
      lastDirByPaneRef.current.set(leaf.id, leaf.directory);
    }
    if (Object.keys(updates).length > 0) {
      setPrevDirByPane((prev) => ({ ...prev, ...updates }));
    }
  }, [leaves]);
  const focusedPrevDir = focusedLeaf ? (prevDirByPane[focusedLeaf.id] ?? null) : null;
  const focusedTerminalLines = useTerminalLines(focusedLeaf?.id ?? null);

  const registerActions = useCallback((paneId: string, actions: PaneActions | null) => {
    if (actions) paneActionsRef.current.set(paneId, actions);
    else paneActionsRef.current.delete(paneId);
  }, []);

  // Global keyboard shortcuts (work from any focus target inside the panes):
  //   Alt+T / Ctrl+`  focus the focused pane's terminal prompt
  //   Alt+N           create a new session in the focused pane's directory
  //   Alt+B           toggle geek <> board mode
  //   Alt+↑ / Alt+↓   cycle the sidebar Live sessions in the focused pane
  //   Alt+I           focus the focused pane's message composer
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat) return;
      const targetId =
        focusedPaneId && leaves.some((leaf) => leaf.id === focusedPaneId)
          ? focusedPaneId
          : leaves[0]?.id;
      if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        // The directory bar keeps plain ↑/↓ session navigation for
        // unbound panes; Alt+arrows cycle Live sessions everywhere else.
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-testid="directory-input"]')) return;
        if (sidebarRef.current?.cycleLive(event.key === 'ArrowDown' ? 1 : -1)) {
          event.preventDefault();
          // Land the cursor in the composer so the switched-to session
          // can be typed into immediately.
          if (targetId) paneActionsRef.current.get(targetId)?.focusComposer();
        }
        return;
      }
      if (event.altKey && event.code === 'KeyB') {
        event.preventDefault();
        setMode((prev) => (prev === 'geek' ? 'board' : 'geek'));
        return;
      }
      const isTerminalFocus =
        (event.ctrlKey && event.key === '`') || (event.altKey && event.code === 'KeyT');
      const isNewSession = event.altKey && event.code === 'KeyN';
      // Alt+I is the primary composer-focus chord, but some hosts (VS Code
      // embedded browser, IME) swallow it before the page sees it — Alt+P
      // and Ctrl+Enter outside any input are equivalent fallbacks.
      const eventTarget = event.target as HTMLElement | null;
      const inInput = !!eventTarget?.closest('input, textarea, select, [contenteditable="true"]');
      const isComposerFocus =
        (event.altKey && (event.code === 'KeyI' || event.code === 'KeyP')) ||
        ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !inInput);
      if (!isTerminalFocus && !isNewSession && !isComposerFocus) return;
      if (!targetId) return;
      const actions = paneActionsRef.current.get(targetId);
      if (!actions) return;
      event.preventDefault();
      if (isTerminalFocus) actions.focusTerminal();
      else if (isComposerFocus) actions.focusComposer();
      else actions.createSessionHere();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedPaneId, leaves]);

  // Terminal-like: first pane autofocuses its directory prompt on load.
  useEffect(() => {
    if (autoFocusPaneId === null && leaves[0]) {
      setAutoFocusPaneId(leaves[0].id);
    }
  }, [autoFocusPaneId, leaves]);

  // Focus the directory bar once per auto-focus target (load / new split).
  useEffect(() => {
    if (autoFocusPaneId && barAutoFocusedRef.current !== autoFocusPaneId) {
      barAutoFocusedRef.current = autoFocusPaneId;
      dirInputRef.current?.focus();
      dirInputRef.current?.select();
    }
  }, [autoFocusPaneId, focusedPaneId]);
  const [recentDirectories, setRecentDirectories] = useState<string[]>([]);

  // Recent project directories for DirectoryField chips (best-effort).
  useEffect(() => {
    let cancelled = false;
    listProjects(cfg)
      .then((projects) => {
        if (!cancelled) {
          setRecentDirectories([...new Set(projects.map((p) => p.canonical))]);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [cfg]);

  // Keep focus valid as panes open/close.
  useEffect(() => {
    if (focusedPaneId && leaves.some((leaf) => leaf.id === focusedPaneId)) return;
    setFocusedPaneId(leaves[0]?.id ?? null);
  }, [focusedPaneId, leaves]);

  useEffect(() => {
    if (fullscreenPaneId && !leaves.some((leaf) => leaf.id === fullscreenPaneId)) {
      setFullscreenPaneId(null);
    }
  }, [fullscreenPaneId, leaves]);

  // Browser notification when a pane-bound session finishes, while the
  // tab is backgrounded (opt-in via Settings › General). Reads live
  // preference/store state at fire time, so the SSE closure never stales.
  function maybeNotifyComplete(event: OpenCodeEvent) {
    if (!getPreferences().notifyOnComplete) return;
    const type = event.type as string;
    if (type !== 'session.execution.succeeded' && type !== 'session.execution.failed') return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!document.hidden && document.hasFocus()) return;
    const sessionID = (event as { data?: { sessionID?: string } }).data?.sessionID;
    if (!sessionID) return;
    const bound = allLeaves(paneLayoutStore.getSnapshot()).some((leaf) => leaf.sessionId === sessionID);
    if (!bound) return;
    const title = sessionStore.getMeta(sessionID)?.title?.trim() || sessionID.slice(0, 18);
    const notification = new Notification(title, {
      body: translateStored(
        type === 'session.execution.succeeded' ? 'notify.finishedBody' : 'notify.failedBody',
      ),
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  }

  // Re-grid panes when the window flips orientation (landscape <-> portrait).
  useEffect(() => {
    let landscape = window.innerWidth >= window.innerHeight;
    let timer: number | undefined;
    function onResize() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const now = window.innerWidth >= window.innerHeight;
        if (now !== landscape) {
          landscape = now;
          paneLayoutStore.equalizePanes();
        }
      }, 200);
    }
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
    };
  }, []);

  // The one global SSE stream for this window. Reconnect -> re-pull every
  // tracked session (deltas lost while down are healed from message.list).
  useEffect(() => {
    const subscription = subscribeServerEvents(cfg, {
      onEvent: (event) => {
        applyServerEvent(event);
        maybeNotifyComplete(event);
      },
      onReconnect: () => messageStore.requestSyncForAllTracked(),
    });
    return () => subscription.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);

  const splitFocused = useCallback(
    (direction: 'horizontal' | 'vertical') => {
      const targetId = focusedPaneId && leaves.some((leaf) => leaf.id === focusedPaneId)
        ? focusedPaneId
        : leaves[0]?.id;
      if (!targetId) return;
      const target = leaves.find((leaf) => leaf.id === targetId);
      const result = layout.splitLeaf(targetId, direction, target?.directory ?? '/');
      if (result.newPaneId) {
        setFocusedPaneId(result.newPaneId);
        setAutoFocusPaneId(result.newPaneId);
      }
    },
    [focusedPaneId, layout, leaves],
  );

  const swapFirstTwoSessions = useCallback(() => {
    const [a, b] = leaves;
    if (!a || !b) return;
    layout.swapLeafSessions(a.id, b.id);
    setFocusedPaneId(a.id);
  }, [layout, leaves]);

  const handleSessionChange = useCallback(
    (paneId: string, sessionId: string | null) => {
      const previous = findLeaf(layout.tree, paneId)?.sessionId ?? null;
      if (sessionId) markSessionOpened(sessionId);
      else if (previous) closeSession(previous);
      layout.setLeafSession(paneId, sessionId);
    },
    [layout, markSessionOpened, closeSession],
  );

  const handleDirectoryChange = useCallback(
    (paneId: string, directory: string) => {
      // setLeafDirectory unbinds the session — that counts as closing it.
      const previous = findLeaf(layout.tree, paneId)?.sessionId ?? null;
      if (previous) closeSession(previous);
      layout.setLeafDirectory(paneId, directory);
    },
    [layout, closeSession],
  );

  // Board mode: open a session card into the focused pane (geek view).
  const enterSession = useCallback(
    (session: SessionInfo) => {
      const target = leaves.find((leaf) => leaf.id === focusedPaneId) ?? leaves[0];
      if (!target) return;
      const dir = session.location?.directory;
      if (dir && dir !== target.directory) {
        layout.setLeafDirectory(target.id, dir);
      }
      layout.setLeafSession(target.id, session.id);
      markSessionOpened(session.id);
      setFocusedPaneId(target.id);
      setAutoFocusPaneId(target.id);
      setFullscreenPaneId(null);
      setMode('geek');
    },
    [focusedPaneId, layout, leaves, markSessionOpened],
  );

  const handleClosePane = useCallback(
    (paneId: string) => {
      const closing = findLeaf(layout.tree, paneId)?.sessionId ?? null;
      if (closing) closeSession(closing);
      layout.closeLeaf(paneId);
      if (fullscreenPaneId === paneId) setFullscreenPaneId(null);
    },
    [layout, fullscreenPaneId, closeSession],
  );

  // Side chat: open (or focus) the secondary session in its own pane,
  // split to the right of the main pane so both stay side by side.
  const openSecondaryPane = useCallback(
    (fromPaneId: string, secondarySessionId: string | null) => {
      const from = leaves.find((leaf) => leaf.id === fromPaneId);
      if (!from) return;
      if (secondarySessionId) markSessionOpened(secondarySessionId);
      if (secondarySessionId) {
        const existing = leaves.find((leaf) => leaf.sessionId === secondarySessionId);
        if (existing) {
          setFocusedPaneId(existing.id);
          setAutoFocusPaneId(existing.id);
          setFullscreenPaneId(null);
          setMode('geek');
          requestAnimationFrame(() => paneActionsRef.current.get(existing.id)?.focusComposer());
          return;
        }
      }
      if (leaves.length >= MAX_PANES) return;
      const result = layout.splitLeaf(fromPaneId, 'horizontal', from.directory);
      if (!result.newPaneId) return;
      if (secondarySessionId) {
        layout.setLeafSession(result.newPaneId, secondarySessionId);
      }
      setFocusedPaneId(result.newPaneId);
      setAutoFocusPaneId(result.newPaneId);
      setFullscreenPaneId(null);
      setMode('geek');
      requestAnimationFrame(() => paneActionsRef.current.get(result.newPaneId)?.focusComposer());
    },
    [layout, leaves, markSessionOpened],
  );

  const renderLeaf = useCallback(
    (leaf: PaneLeaf) => (
      <div
        className="h-full w-full"
        onPointerDownCapture={() => setFocusedPaneId(leaf.id)}
      >
        <ChatPane
          cfg={cfg}
          pane={leaf}
          canSplit={leaves.length < MAX_PANES}
          onFocusDirectoryBar={focusDirectoryBar}
          isFocused={focusedPaneId === leaf.id}
          isFullscreen={fullscreenPaneId === leaf.id}
          onSessionChange={handleSessionChange}
          onDirectoryChange={handleDirectoryChange}
          onOpenSecondaryPane={openSecondaryPane}
          onSplit={(paneId, direction) => {
            const result = layout.splitLeaf(paneId, direction, leaf.directory);
            if (result.newPaneId) {
              setFocusedPaneId(result.newPaneId);
              setAutoFocusPaneId(result.newPaneId);
            }
          }}
          onClosePane={handleClosePane}
          registerActions={registerActions}
          onToggleFullscreen={(paneId) => {
            setFullscreenPaneId(paneId);
            if (paneId) setFocusedPaneId(paneId);
          }}
        />
      </div>
    ),
    [
      cfg,
      focusedPaneId,
      fullscreenPaneId,
      handleClosePane,
      handleDirectoryChange,
      handleSessionChange,
      layout,
      focusDirectoryBar,
      openSecondaryPane,
    ],
  );

  const toolButton =
    'rounded-full border border-neutral-700/80 bg-neutral-900/60 px-3.5 py-1.5 text-xs text-neutral-300 shadow-sm backdrop-blur hover:bg-neutral-800';

  const modeButton = (active: boolean) =>
    active
      ? 'rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-900 shadow'
      : 'rounded-full px-3.5 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label={t('dashboard.modeAria')}
          className="flex gap-0.5 overflow-hidden rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner backdrop-blur"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'geek'}
            data-testid="mode-geek"
            title={t('dashboard.geekTitle')}
            className={modeButton(mode === 'geek')}
            onClick={() => setMode('geek')}
          >
            {t('dashboard.geek')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'board'}
            data-testid="mode-board"
            title={t('dashboard.boardTitle')}
            className={modeButton(mode === 'board')}
            onClick={() => setMode('board')}
          >
            {t('dashboard.board')}
          </button>
        </div>
        {mode === 'geek' && (
          <span className="text-xs text-neutral-500">
            {t(leaves.length === 1 ? 'dashboard.paneOne' : 'dashboard.paneMany', { count: leaves.length })}
          </span>
        )}
        {mode === 'geek' && leaves.length >= MAX_PANES && (
          <span className="text-[11px] text-amber-400/80">{t('pane.maxPanes')}</span>
        )}
        <span className="flex-1" />
        <HostStatsPanel
          cfg={cfg}
          directoriesKey={[...new Set([...leaves.map((leaf) => leaf.directory), ...recentDirectories].filter(Boolean))].join('\n')}
        />
        <span className="flex-1" />
        {mode === 'geek' && (
          <>
            <button
              type="button"
              className={`${toolButton} disabled:opacity-40`}
              disabled={leaves.length >= MAX_PANES}
              title={leaves.length >= MAX_PANES ? t('pane.maxPanes') : t('dashboard.splitRight')}
              onClick={() => splitFocused('horizontal')}
            >
              {t('dashboard.splitRight')}
            </button>
            <button
              type="button"
              className={`${toolButton} disabled:opacity-40`}
              disabled={leaves.length >= MAX_PANES}
              title={leaves.length >= MAX_PANES ? t('pane.maxPanes') : t('dashboard.splitDown')}
              onClick={() => splitFocused('vertical')}
            >
              {t('dashboard.splitDown')}
            </button>
            <button
              type="button"
              className={toolButton}
              disabled={leaves.length < 2}
              onClick={swapFirstTwoSessions}
              title={t('dashboard.swapTitle')}
            >
              {t('dashboard.swapSessions')}
            </button>
            <button
              type="button"
              className={`${toolButton} disabled:opacity-40`}
              disabled={leaves.length < 2}
              onClick={() => layout.equalizePanes()}
            >
              {t('dashboard.equalize')}
            </button>
            {fullscreenPaneId && (
              <button type="button" className={toolButton} onClick={() => setFullscreenPaneId(null)}>
                {t('dashboard.exitFullscreen')}
              </button>
            )}
          </>
        )}
      </div>

      <GlobalPermissionInbox cfg={cfg} />

      {focusedLeaf && (
        <div
          data-testid="dir-bar"
          className="flex items-center gap-2 rounded-xl border border-neutral-700 bg-neutral-950/60 px-3 py-1.5 shadow-2xl"
        >
          <span className="hidden shrink-0 text-[11px] font-medium text-neutral-400 sm:inline">{t('dir.barTitle')}</span>
          <div className="min-w-0 flex-1">
            <DirectoryField
              cfg={cfg}
              directory={focusedLeaf.directory}
              previousDirectory={focusedPrevDir}
              recentDirectories={recentDirectories}
              onCommitDirectory={(dir) => handleDirectoryChange(focusedLeaf.id, dir)}
              registerInput={(el) => {
                dirInputRef.current = el;
              }}
              onNavigateSessions={(delta) => focusedActions()?.navigateSessions(delta) ?? false}
              onOpenHighlightedSession={() => focusedActions()?.openHighlightedSession() ?? false}
              onOpenSessionByIndex={(n) => focusedActions()?.openSessionByIndex(n) ?? false}
              onNewSessionCommand={() => focusedActions()?.newSessionCommand() ?? false}
              onCommitted={(raw) => focusedActions()?.logCommand(raw)}
              onMoveFocusToSessions={() => focusedActions()?.moveFocusToSessions()}
              onCommand={(raw) => focusedActions()?.runTerminalCommand(raw) ?? false}
              onCommandError={(msg) => focusedActions()?.logCommandError(msg)}
              onCreateSessionHere={() => focusedActions()?.createSessionHere()}
              terminalLines={focusedTerminalLines}
            />
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 items-stretch gap-3">
        {mode === 'geek' &&
          (sidebarOpen ? (
            <SessionSidebar
            ref={sidebarRef}
            cfg={cfg}
            additionalDirectories={leaves.map((leaf) => leaf.directory)}
            projectDirectories={recentDirectories}
            openSessionIds={openSessionIds}
            closedSessionIds={closedSessionIds}
            currentSessionId={focusedLeaf?.sessionId ?? null}
            onOpenSession={enterSession}
            onCollapse={() => setSidebarOpen(false)}
          />
        ) : (
          <button
            type="button"
            data-testid="sidebar-expand"
            onClick={() => setSidebarOpen(true)}
            title={t('sidebar.expand')}
            aria-label={t('sidebar.expand')}
            className="flex w-7 shrink-0 flex-col items-center gap-2 rounded-xl border border-neutral-700 bg-neutral-900/70 py-3 text-neutral-300 shadow-sm hover:bg-neutral-800 hover:text-neutral-100"
          >
            <span aria-hidden="true">›</span>
            <span className="text-[11px] tracking-widest [writing-mode:vertical-rl]">{t('sidebar.expand')}</span>
          </button>
          ))}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {mode === 'board' ? (
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-neutral-700 bg-neutral-950/50 p-4 shadow-2xl backdrop-blur">
              <BoardMode
                cfg={cfg}
                additionalDirectories={leaves.map((leaf) => leaf.directory)}
                openSessionIds={openSessionIds}
                closedSessionIds={closedSessionIds}
                onOpenSession={enterSession}
              />
            </div>
          ) : (
            <div className="min-h-0 flex-1 rounded-2xl border border-neutral-700 bg-neutral-950/60 shadow-2xl">
              <SplitContainer
                node={layout.tree}
                renderLeaf={renderLeaf}
                fullscreenPaneId={fullscreenPaneId}
                onRatioChange={(splitId, ratio) => layout.setSplitRatio(splitId, ratio)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
