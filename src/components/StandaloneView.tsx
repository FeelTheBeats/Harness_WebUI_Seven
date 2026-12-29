// Standalone single-session window: opened via
// `?session=<id>&directory=<dir>` from a pane header or sidebar card.
// Renders exactly one ChatPane full-window — no layout tree, no sidebar —
// backed by its own connection/SSE stream in the new browser window.
import { useEffect, useState } from 'react';

import { describeError } from '../api/errors';
import { getSession, interruptSession } from '../api/sessions';
import type { ServerConfig } from '../lib/connection';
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

  // Directory may be missing from the URL — resolve it from the session.
  useEffect(() => {
    if (directory) return;
    let cancelled = false;
    void getSession(cfg, initialSessionId)
      .then((info) => {
        if (!cancelled) setDirectory(info.location?.directory ?? '/');
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err).title);
      });
    return () => {
      cancelled = true;
    };
  }, [cfg, directory, initialSessionId]);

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
  if (!directory) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6">
        <p className="text-center text-sm text-neutral-500">{t('browser.loadingSessions')}</p>
      </div>
    );
  }

  const leaf: PaneLeaf = {
    type: 'leaf',
    id: 'standalone-pane',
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
          // Detach = explicit close: stop the backend execution too.
          if (!id && sessionId) void interruptSession(cfg, sessionId).catch(() => undefined);
          setSessionId(id);
        }}
        onDirectoryChange={(_paneId, dir) => {
          if (sessionId) void interruptSession(cfg, sessionId).catch(() => undefined);
          setDirectory(dir);
        }}
        onSplit={() => undefined}
        onOpenSecondaryPane={undefined}
        onClosePane={() => {
          const id = sessionId;
          void (async () => {
            // Await the interrupt before closing, or window.close()
            // would abort the still in-flight request.
            if (id) await interruptSession(cfg, id).catch(() => undefined);
            window.close();
          })();
        }}
        onToggleFullscreen={() => undefined}
      />
    </div>
  );
}
