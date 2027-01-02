// Composition root: connection hook + dashboard. Phase 1 diagnostic panels
// remain available in a collapsed section for regression checks.

import { useEffect, useMemo, useState } from 'react';

import { ChangelogDialog } from './components/ChangelogDialog';
import { ConnectionStatusPill } from './components/ConnectionPanel';
import { Dashboard } from './components/Dashboard';
import { LanguageToggle } from './components/LanguageToggle';
import { SettingsDialog } from './components/SettingsDialog';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { StandaloneView } from './components/StandaloneView';
import { CHANGELOG_VERSION } from './generated/changelog';
import { getClaudeConfig, updateClaudeConfig } from './lib/claudeConfig';
import { useLanguage } from './lib/LanguageContext';
import { getPreferences } from './lib/preferences';
import { useServerConnection } from './hooks/useServerConnection';
import { useTheme } from './hooks/useTheme';

function App() {
  const { t } = useLanguage();
  const connection = useServerConnection();
  const theme = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const { activeConfig, status } = connection;
  const connected = status === 'connected' && activeConfig !== null;

  // Auto-show the changelog once per generated version (opt-out in Settings),
  // and auto-fill the Claude Code board token from the dev-only endpoint.
  useEffect(() => {
    try {
      if (getPreferences().autoShowChangelog) {
        const seen = localStorage.getItem('seven.changelog.seen.v1');
        if (seen !== CHANGELOG_VERSION) {
          setChangelogOpen(true);
          localStorage.setItem('seven.changelog.seen.v1', CHANGELOG_VERSION);
        }
      }
    } catch {
      // storage unavailable — skip auto-show
    }
    let cancelled = false;
    void (async () => {
      if (getClaudeConfig().token) return;
      try {
        const response = await fetch('/__seven__/claude-auth');
        if (!response.ok) return;
        const data = (await response.json()) as { baseUrl?: string; token?: string };
        if (cancelled || !data.token || getClaudeConfig().token) return;
        updateClaudeConfig({
          baseUrl: data.baseUrl || getClaudeConfig().baseUrl,
          token: data.token,
        });
      } catch {
        // dev endpoint unavailable (production build or no board token) — manual config remains
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Standalone session window: ?session=<id>&directory=<dir> renders one
  // session full-window instead of the multi-pane dashboard.
  const standaloneParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session');
    return sessionId ? { sessionId, directory: params.get('directory') } : null;
  }, []);

  // Pressing `?` outside any input opens the shortcuts reference. Inside
  // inputs (composer, directory prompt, ...) `?` stays literal text.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (settingsOpen || changelogOpen || shortcutsOpen) return;
      event.preventDefault();
      setShortcutsOpen(true);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, changelogOpen, shortcutsOpen]);

  return (
    <main className="app-bg flex h-screen flex-col overflow-hidden text-neutral-100 supports-[height:100dvh]:h-dvh">
      <div className="flex min-h-0 w-full flex-1 flex-col gap-3 px-4 py-4">
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">{t('app.heading')}</h1>
            <p className="mt-1 text-sm text-neutral-500">
              {t('app.tagline')}
            </p>
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-start gap-2 sm:justify-end">
            <ConnectionStatusPill
              status={connection.status}
              serverInfo={connection.serverInfo}
              url={connection.activeConfig?.baseUrl ?? connection.draft.baseUrl}
              username={connection.draft.username}
            />
            <button
              type="button"
              data-testid="shortcuts-open"
              onClick={() => setShortcutsOpen(true)}
              title={t('app.shortcuts')}
              aria-label={t('app.shortcuts')}
              className="shrink-0 rounded-full border border-neutral-700 bg-neutral-900/70 px-2.5 py-1.5 text-[11px] text-neutral-300 shadow-sm hover:bg-neutral-800"
            >
              ?
            </button>
            <button
              type="button"
              data-testid="changelog-open"
              onClick={() => {
                setChangelogOpen(true);
                try {
                  localStorage.setItem('seven.changelog.seen.v1', CHANGELOG_VERSION);
                } catch {
                  // storage unavailable
                }
              }}
              title={t('app.changelog')}
              aria-label={t('app.changelog')}
              className="shrink-0 rounded-full border border-neutral-700 bg-neutral-900/70 px-2.5 py-1.5 text-[11px] text-neutral-300 shadow-sm hover:bg-neutral-800"
            >
              ☰ {t('app.changelog')}
            </button>
            <button
              type="button"
              data-testid="settings-open"
              onClick={() => setSettingsOpen(true)}
              title={t('settings.title')}
              aria-label={t('settings.title')}
              className="shrink-0 rounded-full border border-neutral-700 bg-neutral-900/70 px-2.5 py-1.5 text-[11px] text-neutral-300 shadow-sm hover:bg-neutral-800"
            >
              ⚙ {t('settings.title')}
            </button>
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={theme.toggle}
              title={theme.mode === 'dark' ? t('connection.switchToLightTitle') : t('connection.switchToDarkTitle')}
              aria-label={theme.mode === 'dark' ? t('connection.switchToLight') : t('connection.switchToDark')}
              className="shrink-0 rounded-full border border-neutral-700 bg-neutral-900/70 px-2.5 py-1.5 text-[11px] text-neutral-300 shadow-sm hover:bg-neutral-800"
            >
              {theme.mode === 'dark' ? t('connection.themeDark') : t('connection.themeLight')}
            </button>
            <LanguageToggle />
          </div>
        </header>

        {connected && activeConfig ? (
          standaloneParams ? (
            <StandaloneView
              cfg={activeConfig}
              initialSessionId={standaloneParams.sessionId}
              initialDirectory={standaloneParams.directory}
            />
          ) : (
            <Dashboard cfg={activeConfig} />
          )
        ) : (
          <div className="flex max-w-xl flex-col items-start gap-2 rounded-2xl border border-neutral-800 bg-neutral-900/40 p-4">
            <p className="text-sm text-neutral-400">{t('app.connectPrompt')}</p>
            {connection.error && (
              <p role="alert" className="text-xs text-red-400">
                {connection.error.title}
                {connection.error.hint ? (
                  <span className="text-red-400/70"> — {connection.error.hint}</span>
                ) : null}
              </p>
            )}
            {connection.autofillNote === 'unavailable' && (
              <p className="text-xs text-amber-400/90">{t('connection.autofillUnavailable')}</p>
            )}
            <button
              type="button"
              data-testid="connect-open-settings"
              onClick={() => setSettingsOpen(true)}
              className="rounded bg-neutral-100 px-3 py-1.5 text-xs font-medium text-neutral-900 hover:bg-neutral-50"
            >
              {t('connection.openSettings')}
            </button>
          </div>
        )}

        {changelogOpen && <ChangelogDialog onClose={() => setChangelogOpen(false)} />}

        {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}

        {settingsOpen && (
          <SettingsDialog
            onClose={() => setSettingsOpen(false)}
            draft={connection.draft}
            onDraftChange={connection.updateDraft}
            onConnect={() => void connection.connect()}
            onDisconnect={connection.disconnect}
            status={connection.status}
            error={connection.error}
            autofillNote={connection.autofillNote}
            themeId={theme.themeId}
            onThemeChange={theme.setTheme}
            diagConfig={connected ? activeConfig : null}
          />
        )}
      </div>
    </main>
  );
}

export default App;
