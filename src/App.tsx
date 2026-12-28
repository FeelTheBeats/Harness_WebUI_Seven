// Composition root: connection hook + dashboard. Phase 1 diagnostic panels
// remain available in a collapsed section for regression checks.

import { ConnectionPanel } from './components/ConnectionPanel';
import { Dashboard } from './components/Dashboard';
import { LanguageToggle } from './components/LanguageToggle';
import { useLanguage } from './lib/LanguageContext';
import { DirectoryProbe } from './components/DirectoryProbe';
import { ProjectsPanel } from './components/ProjectsPanel';
import { useServerConnection } from './hooks/useServerConnection';
import { useTheme } from './hooks/useTheme';

function App() {
  const { t } = useLanguage();
  const connection = useServerConnection();
  const theme = useTheme();
  const { activeConfig, status } = connection;
  const connected = status === 'connected' && activeConfig !== null;

  return (
    <main className="app-bg flex h-screen flex-col overflow-hidden text-neutral-100">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-5">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">{t('app.heading')}</h1>
            <p className="mt-1 text-sm text-neutral-500">
              {t('app.tagline')}
            </p>
          </div>
          <LanguageToggle />
        </header>

        <ConnectionPanel
          draft={connection.draft}
          displayUrl={connection.activeConfig?.baseUrl ?? connection.draft.baseUrl}
          onDraftChange={connection.updateDraft}
          onConnect={() => void connection.connect()}
          onDisconnect={connection.disconnect}
          status={connection.status}
          serverInfo={connection.serverInfo}
          error={connection.error}
          autofillNote={connection.autofillNote}
          themeMode={theme.mode}
          onToggleTheme={theme.toggle}
        />

        {connected && activeConfig ? (
          <Dashboard cfg={activeConfig} />
        ) : (
          <p className="text-sm text-neutral-500">
            {t('app.connectPrompt')}
          </p>
        )}

        {connected && activeConfig && (
          <details className="rounded-lg border border-neutral-700 bg-neutral-950 p-4">
            <summary className="cursor-pointer text-xs text-neutral-500">
              {t('app.diagnosticsSummary')}
            </summary>
            <div className="mt-3 space-y-4">
              <ProjectsPanel config={activeConfig} />
              <DirectoryProbe config={activeConfig} />
            </div>
          </details>
        )}
      </div>
    </main>
  );
}

export default App;
