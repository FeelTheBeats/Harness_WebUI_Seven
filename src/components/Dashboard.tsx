// Dashboard composition: owns the single SSE subscription, the pane tree,
// focus + fullscreen state, and wires ChatPane callbacks to the layout store.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { subscribeServerEvents } from '../api/events';
import { listProjects } from '../api/server';
import type { ServerConfig } from '../lib/connection';
import {
  allLeaves,
  usePaneLayout,
  type PaneLeaf,
} from '../store/paneLayoutStore';
import { applyServerEvent } from '../store/eventRouter';
import { messageStore } from '../store/messageStore';
import { ChatPane, type PaneActions } from './chat/ChatPane';
import { GlobalPermissionInbox } from './GlobalPermissionInbox';
import { SplitContainer } from './chat/SplitContainer';

interface DashboardProps {
  cfg: ServerConfig;
}

export function Dashboard({ cfg }: DashboardProps) {
  const layout = usePaneLayout();
  const leaves = useMemo(() => allLeaves(layout.tree), [layout.tree]);
  const [focusedPaneId, setFocusedPaneId] = useState<string | null>(null);
  const [fullscreenPaneId, setFullscreenPaneId] = useState<string | null>(null);
  const [autoFocusPaneId, setAutoFocusPaneId] = useState<string | null>(null);
  const paneActionsRef = useRef(new Map<string, PaneActions>());

  const registerActions = useCallback((paneId: string, actions: PaneActions | null) => {
    if (actions) paneActionsRef.current.set(paneId, actions);
    else paneActionsRef.current.delete(paneId);
  }, []);

  // Global keyboard shortcuts (work from any focus target inside the panes):
  //   Alt+T / Ctrl+`  focus the focused pane's terminal prompt
  //   Alt+N           create a new session in the focused pane's directory
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat) return;
      const isTerminalFocus =
        (event.ctrlKey && event.key === '`') || (event.altKey && event.code === 'KeyT');
      const isNewSession = event.altKey && event.code === 'KeyN';
      if (!isTerminalFocus && !isNewSession) return;
      const targetId =
        focusedPaneId && leaves.some((leaf) => leaf.id === focusedPaneId)
          ? focusedPaneId
          : leaves[0]?.id;
      if (!targetId) return;
      const actions = paneActionsRef.current.get(targetId);
      if (!actions) return;
      event.preventDefault();
      if (isTerminalFocus) actions.focusTerminal();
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

  // The one global SSE stream for this window. Reconnect -> re-pull every
  // tracked session (deltas lost while down are healed from message.list).
  useEffect(() => {
    const subscription = subscribeServerEvents(cfg, {
      onEvent: applyServerEvent,
      onReconnect: () => messageStore.requestSyncForAllTracked(),
    });
    return () => subscription.close();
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
      layout.setLeafSession(paneId, sessionId);
    },
    [layout],
  );

  const handleDirectoryChange = useCallback(
    (paneId: string, directory: string) => {
      layout.setLeafDirectory(paneId, directory);
    },
    [layout],
  );

  const handleClosePane = useCallback(
    (paneId: string) => {
      layout.closeLeaf(paneId);
      if (fullscreenPaneId === paneId) setFullscreenPaneId(null);
    },
    [layout, fullscreenPaneId],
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
          recentDirectories={recentDirectories}
          autoFocusDirectory={autoFocusPaneId === leaf.id}
          isFocused={focusedPaneId === leaf.id}
          isFullscreen={fullscreenPaneId === leaf.id}
          onSessionChange={handleSessionChange}
          onDirectoryChange={handleDirectoryChange}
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
      recentDirectories,
      autoFocusPaneId,
    ],
  );

  const toolButton =
    'rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-neutral-500">
          {leaves.length} pane{leaves.length === 1 ? '' : 's'}
        </span>
        <span className="flex-1" />
        <button type="button" className={toolButton} onClick={() => splitFocused('horizontal')}>
          Split right
        </button>
        <button type="button" className={toolButton} onClick={() => splitFocused('vertical')}>
          Split down
        </button>
        <button
          type="button"
          className={toolButton}
          disabled={leaves.length < 2}
          onClick={swapFirstTwoSessions}
          title="Swap the sessions of the first two panes"
        >
          Swap sessions
        </button>
        {fullscreenPaneId && (
          <button type="button" className={toolButton} onClick={() => setFullscreenPaneId(null)}>
            Exit fullscreen
          </button>
        )}
      </div>

      <GlobalPermissionInbox cfg={cfg} />

      <div className="min-h-[480px] flex-1 rounded-lg border border-neutral-800">
        <SplitContainer
          node={layout.tree}
          renderLeaf={renderLeaf}
          fullscreenPaneId={fullscreenPaneId}
          onRatioChange={(splitId, ratio) => layout.setSplitRatio(splitId, ratio)}
        />
      </div>
    </div>
  );
}
