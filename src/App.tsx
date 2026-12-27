// Composition root only: connection state comes from the hook, panels are
// presentational. Feature panels mount once a server is connected.

import { ConnectionPanel } from './components/ConnectionPanel';
import { DirectoryProbe } from './components/DirectoryProbe';
import { ProjectsPanel } from './components/ProjectsPanel';
import { useServerConnection } from './hooks/useServerConnection';

function App() {
  const connection = useServerConnection();
  const { activeConfig, status } = connection;
  const connected = status === 'connected' && activeConfig !== null;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <header>
          <h1 className="text-xl font-semibold">Seven Agents Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Phase 1 — connect to one OpenCode server; multi-Pane panes land in
            Phases 2–7 (see IMPLEMENTATION_PLAN.md).
          </p>
        </header>

        <ConnectionPanel
          draft={connection.draft}
          onDraftChange={connection.updateDraft}
          onConnect={() => void connection.connect()}
          onDisconnect={connection.disconnect}
          status={connection.status}
          serverInfo={connection.serverInfo}
          error={connection.error}
        />

        {connected && activeConfig && (
          <>
            <ProjectsPanel config={activeConfig} />
            <DirectoryProbe config={activeConfig} />
          </>
        )}

        {!connected && status !== 'connecting' && (
          <p className="text-sm text-neutral-500">
            Connect a server above to list projects and probe directories.
          </p>
        )}
      </div>
    </main>
  );
}

export default App
