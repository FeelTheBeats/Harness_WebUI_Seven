// Standalone single-session window: opened via
// `?session=<id>&directory=<dir>` from a pane header or sidebar card.
// Renders exactly one ChatPane full-window — no layout tree, no sidebar —
// backed by its own connection/SSE stream in the new browser window.
import { useEffect, useRef, useState } from 'react';

import { describeError } from '../api/errors';
import { subscribeServerEvents } from '../api/events';
import { getSession } from '../api/sessions';
import type { ServerConfig } from '../lib/connection';
import { resyncOpenCodeSessions, triggerResync } from '../lib/resync';
import { isClaudeSessionId } from '../lib/sessionRef';
import { claimSidePopout } from '../lib/sidePopout';
import { applyServerEvent } from '../store/eventRouter';
import { sessionStore } from '../store/sessionStore';
import { claudeStore, useClaudePolling, useClaudeSnapshot } from '../store/claudeStore';
import type { PaneLeaf } from '../store/paneLayoutStore';
import { useLanguage } from '../lib/LanguageContext';
import { ChatPane } from './chat/ChatPane';

export function StandaloneView({
  cfg,
  initialSessionId,
  initialDirectory,
}: {
  cfg: ServerConfig;
  initialSessionId: string;
  initialDirectory: string | null;
}) {
  const { t } = useLanguage();
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId);
  const [directory, setDirectory] = useState<string | null>(initialDirectory);
  const [error, setError] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(sessionId);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  const isClaudeInit = isClaudeSessionId(initialSessionId);
  const isSidePopout = new URLSearchParams(window.location.search).get('side') === '1';
  useEffect(() => {
    if (!isSidePopout) return;
    return claimSidePopout(initialSessionId);
  }, [initialSessionId, isSidePopout]);
  useClaudePolling(3000);
  const claudeSnap = useClaudeSnapshot();

  // Own SSE subscription (mirrors Dashboard): without it, durable events
  // never bump needsSync, replies never render, and the pane stays stuck
  // on "generating" until the next send forces a sync.
  useEffect(() => {
    const subscription = subscribeServerEvents(cfg, {
      onEvent: (event) => {
        applyServerEvent(event);
      },
      onReconnect: () => {
        triggerResync();
        void resyncOpenCodeSessions(cfg, [sessionIdRef.current]);
      },
    });
    return () => subscription.close();
  }, [cfg]);

  // Always validate the session exists before rendering the pane (even
  // when the URL carries a directory): a bogus id must deterministically
  // show the error instead of an empty pseudo-session.
  const [validated, setValidated] = useState(false);
  useEffect(() => {
    if (!isClaudeInit) return;
    if (!claudeSnap.loaded) return;
    if (!claudeSnap.configured) {
      setError(t('claude.notConfigured'));
      return;
    }
    const agent = claudeStore.findAgent(initialSessionId);
    if (agent) {
      if (!initialDirectory) setDirectory(agent.cwd ?? '/');
      setValidated(true);
    } else {
      setError(t('standalone.sessionNotFound'));
    }
  }, [claudeSnap, initialDirectory, initialSessionId, isClaudeInit, t]);
  useEffect(() => {
    if (isClaudeInit) return;
    let cancelled = false;
    void getSession(cfg, initialSessionId)
      .then((info) => {
        if (cancelled) return;
        sessionStore.setInfo(info);
        if (!initialDirectory) setDirectory(info.location?.directory ?? '/');
        setValidated(true);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err).title);
      });
    return () => {
      cancelled = true;
    };
  }, [cfg, initialDirectory, initialSessionId, isClaudeInit]);

  // Keep the main-window Alt+I habit working in the standalone window.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey && (event.code === 'KeyI' || event.code === 'KeyP')) {
        event.preventDefault();
        document.querySelector('textarea')?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (error) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6">
        <p className="max-w-sm text-center text-sm text-red-400">{error}</p>
      </div>
    );
  }
  if (!directory || !validated) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6">
        <p className="text-center text-sm text-neutral-500">{t('browser.loadingSessions')}</p>
      </div>
    );
  }

  const leaf: PaneLeaf = {
    type: 'leaf',
    id: `standalone-${initialSessionId}`,
    directory,
    sessionId,
  };

  return (
    <div className="min-h-0 flex-1">
      <ChatPane
        cfg={cfg}
        pane={leaf}
        canSplit={false}
        isFocused
        isFullscreen
        onSessionChange={(_paneId, id) => {
          // Detach/switch only releases the view; closing a session is an
          // explicit card action.
          setSessionId(id);
        }}
        onDirectoryChange={(_paneId, dir) => {
          setDirectory(dir);
        }}
        onSplit={() => undefined}
        onClosePane={() => {
          window.close();
        }}
        onToggleFullscreen={() => undefined}
      />
    </div>
  );
}
