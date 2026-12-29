// New-session dialog: opened with Alt+N after navigating the pane's
// directory to the target path. Choose an optional title, agent and
// model; Enter (or Create) creates the session in that directory and
// binds it to the originating pane.
import { useEffect, useState } from 'react';

import type { AgentInfo, ModelInfo } from '@opencode/client/promise';

import { getClient } from '../api/client';
import { createSession } from '../api/sessions';
import { listAgents, listModels } from '../api/server';
import { locationParam } from '../api/location';
import { describeError } from '../api/errors';
import { useLanguage } from '../lib/LanguageContext';

interface NewSessionDialogProps {
  directory: string;
  onClose: () => void;
  onCreated: (sessionId: string) => void;
  cfg: import('../lib/connection').ServerConfig;
}

function modelRefFromKey(key: string): { id: string; providerID: string } | null {
  const slash = key.indexOf('/');
  if (slash <= 0) return null;
  return { id: key.slice(slash + 1), providerID: key.slice(0, slash) };
}

export function NewSessionDialog({ cfg, directory, onClose, onCreated }: NewSessionDialogProps) {
  const { t } = useLanguage();
  const [title, setTitle] = useState('');
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [agentValue, setAgentValue] = useState('');
  const [modelValue, setModelValue] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Catalogs for the target directory (cold locations retry, like the
  // pane hook), defaulting to server defaults then build/first.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const [agentList, modelList] = await Promise.all([
            listAgents(cfg, directory),
            listModels(cfg, directory),
          ]);
          if (cancelled) return;
          setAgents(agentList);
          setModels(modelList);
          if (agentList.length > 0) {
            let chosen: string | undefined;
            try {
              const entries = await getClient(cfg).config.get(locationParam(directory));
              for (const entry of entries) {
                if (entry.type === 'document' && entry.info.default_agent) {
                  chosen = entry.info.default_agent;
                }
              }
            } catch {
              // config unavailable — fall through to built-in defaults
            }
            if (!chosen || !agentList.some((a) => a.id === chosen && !a.hidden)) {
              chosen =
                agentList.find((a) => a.id === 'build' && !a.hidden)?.id ??
                agentList.find((a) => (a.mode === 'primary' || a.mode === 'all') && !a.hidden)?.id ??
                agentList[0].id;
            }
            if (!cancelled) setAgentValue((prev) => prev || chosen || '');
            try {
              const output = await getClient(cfg).model.default(locationParam(directory));
              const defaultModel = output.data;
              if (!cancelled && defaultModel) {
                setModelValue((prev) => prev || `${defaultModel.providerID}/${defaultModel.id}`);
              }
            } catch {
              // fall through to first model below
            }
            if (!cancelled) {
              setModelValue((prev) => prev || (modelList[0] ? `${modelList[0].providerID}/${modelList[0].modelID}` : ''));
            }
            break;
          }
        } catch {
          // retry while the cold catalog warms up
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, directory]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !creating) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creating, onClose]);

  async function createFromDialog() {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createSession(cfg, directory, {
        title: title.trim() || undefined,
        agent: agentValue || undefined,
        model: modelRefFromKey(modelValue) ?? undefined,
      });
      onCreated(created.id);
    } catch (err) {
      setError(describeError(err).title);
      setCreating(false);
    }
  }

  const selectClass =
    'w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-sm text-neutral-200 focus:border-emerald-600 focus:outline-none';
  const labelClass = 'mb-1 block text-[11px] font-medium text-neutral-400';

  const visibleAgents = agents.filter((a) => !a.hidden);
  const primaryAgents = visibleAgents.filter((a) => a.mode === 'primary' || a.mode === 'all');
  const subAgents = visibleAgents.filter((a) => a.mode === 'subagent');
  const agentOpt = (a: AgentInfo) => (
    <option key={a.id} value={a.id}>
      {a.name || a.id}
    </option>
  );
  const modelsByProvider = new Map<string, ModelInfo[]>();
  for (const model of models) {
    const list = modelsByProvider.get(model.providerID) ?? [];
    list.push(model);
    modelsByProvider.set(model.providerID, list);
  }

  return (
    <div
      data-testid="new-session-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={t('newsession.title')}
        onSubmit={(e) => {
          e.preventDefault();
          void createFromDialog();
        }}
        className="w-[min(460px,92vw)] rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-100">{t('newsession.title')}</h2>
          <span className="flex-1" />
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            title={t('settings.close')}
            aria-label={t('settings.close')}
            className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 px-4 py-3">
          <div>
            <span className={labelClass}>{t('newsession.directory')}</span>
            <p className="truncate rounded-lg border border-neutral-800 bg-neutral-900/60 px-2.5 py-2 font-mono text-xs text-neutral-300" title={directory}>
              {directory}
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="new-session-title">
              {t('newsession.name')}
            </label>
            <input
              id="new-session-title"
              data-testid="new-session-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                // Explicit Enter-to-create (form implicit submission is
                // not relied upon).
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void createFromDialog();
                }
              }}
              placeholder={t('newsession.namePlaceholder')}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="new-session-agent">
              {t('composer.agent')}
            </label>
            <select
              id="new-session-agent"
              data-testid="new-session-agent"
              value={agentValue}
              onChange={(e) => setAgentValue(e.target.value)}
              className={selectClass}
            >
              {agents.length === 0 && <option value="">{t('composer.agentPlaceholder')}</option>}
              {primaryAgents.length > 0 && (
                <optgroup label={t('composer.primaryGroup')}>{primaryAgents.map(agentOpt)}</optgroup>
              )}
              {subAgents.length > 0 && (
                <optgroup label={t('composer.subagentGroup')}>{subAgents.map(agentOpt)}</optgroup>
              )}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="new-session-model">
              {t('composer.model')}
            </label>
            <select
              id="new-session-model"
              data-testid="new-session-model"
              value={modelValue}
              onChange={(e) => setModelValue(e.target.value)}
              className={selectClass}
            >
              {models.length === 0 && <option value="">{t('composer.modelPlaceholder')}</option>}
              {[...modelsByProvider.entries()].map(([providerID, list]) => (
                <optgroup key={providerID} label={providerID}>
                  {list.map((model) => {
                    const key = `${model.providerID}/${model.modelID}`;
                    return (
                      <option key={key} value={key}>
                        {model.name || model.modelID}
                      </option>
                    );
                  })}
                </optgroup>
              ))}
            </select>
          </div>
          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-neutral-700 px-4 py-3">
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            className="rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            data-testid="new-session-create"
            disabled={creating}
            className="rounded bg-neutral-100 px-4 py-1.5 text-xs font-medium text-neutral-900 hover:bg-white disabled:opacity-40"
          >
            {creating ? t('newsession.creating') : t('newsession.create')}
          </button>
        </div>
      </form>
    </div>
  );
}
