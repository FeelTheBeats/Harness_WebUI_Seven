// Composition root: connection hook + dashboard. Phase 1 diagnostic panels
// remain available in a collapsed section for regression checks.

import { ConnectionPanel } from './components/ConnectionPanel';
import { Dashboard } from './components/Dashboard';
import { DirectoryProbe } from './components/DirectoryProbe';
import { ProjectsPanel } from './components/ProjectsPanel';
import { useServerConnection } from './hooks/useServerConnection';
import { useTheme } from './hooks/useTheme';

function App() {
  const connection = useServerConnection();
  const theme = useTheme();
  const { activeConfig, status } = connection;
  const connected = status === 'connected' && activeConfig !== null;

  return (
    <main className="app-bg flex min-h-screen flex-col text-neutral-100">
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">Seven Agents Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Multiple independent OpenCode sessions, side by side — each pane
            owns its directory, model, agent, and approvals.
          </p>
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
            Connect a server above — then panes appear here, one independent
            session each.
          </p>
        )}

        {connected && activeConfig && (
          <details className="rounded-lg border border-neutral-900 bg-neutral-950 p-4">
            <summary className="cursor-pointer text-xs text-neutral-500">
              Phase 1 diagnostics (projects + directory catalog probe)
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
