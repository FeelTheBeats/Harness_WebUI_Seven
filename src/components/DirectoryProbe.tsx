// Phase 1 acceptance probe: two independent directories, each fetches its
// own Location-scoped catalogs (agent/model/provider). Proves one server
// serves multiple directories and that per-Pane `location` routing works.
// Empty results are shown as a cold-load state, not an error (a fresh
// directory's catalogs can be [] until its plugins finish loading).

import { useState } from 'react';

import { describeError, type DisplayError } from '../api/errors';
import { listAgents, listModels, listProviders } from '../api/server';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';

interface CatalogResult {
  agents?: string[];
  models?: string[];
  providers?: string[];
  errors: Partial<Record<'agents' | 'models' | 'providers', DisplayError>>;
}

const EMPTY_RESULT: CatalogResult = { errors: {} };

function CatalogList({ label, names }: { label: string; names?: string[] }) {
  const { t } = useLanguage();
  if (!names) return null;
  return (
    <div>
      <p className="text-xs font-medium text-neutral-300">
        {label} <span className="text-neutral-500">({names.length})</span>
      </p>
      {names.length === 0 ? (
        <p className="mt-1 text-xs text-amber-400/90">
          {t('probe.noDataYet')}
        </p>
      ) : (
        <p className="mt-1 truncate text-xs text-neutral-500" title={names.join(', ')}>
          {names.slice(0, 5).join(', ')}
          {names.length > 5 ? `, … +${names.length - 5}` : ''}
        </p>
      )}
    </div>
  );
}

function DirectorySlot({
  label,
  config,
  initialDirectory,
}: {
  label: string;
  config: ServerConfig;
  initialDirectory: string;
}) {
  const { t } = useLanguage();
  const [directory, setDirectory] = useState(initialDirectory);
  const [result, setResult] = useState<CatalogResult>(EMPTY_RESULT);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    setLoading(true);
    setLoaded(false);
    const next: CatalogResult = { errors: {} };
    const [agents, models, providers] = await Promise.allSettled([
      listAgents(config, directory),
      listModels(config, directory),
      listProviders(config, directory),
    ]);
    if (agents.status === 'fulfilled') next.agents = agents.value.map((a) => a.name);
    else next.errors.agents = describeError(agents.reason);
    if (models.status === 'fulfilled') next.models = models.value.map((m) => m.name);
    else next.errors.models = describeError(models.reason);
    if (providers.status === 'fulfilled') next.providers = providers.value.map((p) => p.name);
    else next.errors.providers = describeError(providers.reason);
    setResult(next);
    setLoaded(true);
    setLoading(false);
  }

  const errorEntries = Object.entries(result.errors);

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <h3 className="mb-3 text-sm font-semibold text-neutral-200">{t('probe.directoryLabel', { label })}</h3>
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 focus:border-neutral-500 focus:outline-none"
          value={directory}
          onChange={(e) => setDirectory(e.target.value)}
          spellCheck={false}
          aria-label={t('probe.directoryLabel', { label })}
        />
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="shrink-0 rounded bg-neutral-100 px-3 py-2 text-xs font-medium text-neutral-900 hover:bg-white disabled:opacity-50"
        >
          {loading ? t('common.loading') : t('probe.loadCatalogs')}
        </button>
      </div>

      {errorEntries.length > 0 && (
        <div className="mt-3 space-y-1">
          {errorEntries.map(([key, err]) => (
            <p key={key} className="text-xs text-red-400">
              {key}: {err.title}
              {err.hint ? <span className="text-red-400/70"> — {err.hint}</span> : null}
            </p>
          ))}
        </div>
      )}

      {loaded && (
        <div className="mt-3 space-y-2">
          <CatalogList label={t('probe.agents')} names={result.agents} />
          <CatalogList label={t('probe.models')} names={result.models} />
          <CatalogList label={t('probe.providers')} names={result.providers} />
        </div>
      )}
    </div>
  );
}

export function DirectoryProbe({ config }: { config: ServerConfig }) {
  const { t } = useLanguage();
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-neutral-200">
        {t('probe.heading')} <span className="font-normal text-neutral-500">{t('probe.headingSub')}</span>
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <DirectorySlot
          label="A"
          config={config}
          initialDirectory="/root/Lab/my_github/Seven_agents_dashboard"
        />
        <DirectorySlot
          label="B"
          config={config}
          initialDirectory="/root/Lab/opencode-dashboard/research/opencode"
        />
      </div>
    </section>
  );
}
