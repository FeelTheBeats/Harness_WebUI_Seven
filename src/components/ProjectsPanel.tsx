// Project list (GET /api/project) with manual refresh + retry states.
import { useCallback, useEffect, useState } from 'react';
import type { Project } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../api/errors';
import { listProjects } from '../api/server';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';

interface ProjectsPanelProps {
  config: ServerConfig;
}

export function ProjectsPanel({ config }: ProjectsPanelProps) {
  const { t } = useLanguage();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProjects(await listProjects(config));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [config]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-200">
          {t('projects.title')} {projects ? <span className="text-neutral-500">({projects.length})</span> : ''}
        </h2>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded border border-neutral-700 px-3 py-1 text-xs text-neutral-300 hover:bg-neutral-900 disabled:opacity-50"
        >
          {loading ? t('common.loading') : t('common.refresh')}
        </button>
      </div>

      {error && (
        <div className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-sm">
          <p className="text-red-300">{error.title}</p>
          {error.hint && <p className="mt-1 text-xs text-red-400/90">{error.hint}</p>}
        </div>
      )}

      {!error && projects === null && <p className="text-sm text-neutral-500">{t('common.loading')}</p>}
      {!error && projects !== null && projects.length === 0 && (
        <p className="text-sm text-neutral-500">{t('projects.noProjects')}</p>
      )}

      {projects && projects.length > 0 && (
        <ul className="divide-y divide-neutral-900">
          {projects.map((project) => (
            <li key={project.id} className="py-2">
              <p className="text-sm text-neutral-200">
                {project.name ?? project.id}
                <span className="ml-2 text-xs text-neutral-500">{project.id}</span>
              </p>
              <p className="truncate text-xs text-neutral-500" title={project.canonical}>
                {project.canonical}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
