// Per-Pane diff views (Phase 6):
// - "Session diff": per-turn FileDiff[] via session.diff (directory is
//   implied by sessionID server-side — correct under multi-directory panes).
// - "Working tree": vcs.status + vcs.diff for this pane's directory.

import { useCallback, useEffect, useState } from 'react';
import type { FileDiffInfo } from '@opencode/client/promise';

import { describeError, type DisplayError } from '../../api/errors';
import { getSessionDiff } from '../../api/sessions';
import { getVcsStatus, getVcsWorkingDiff, type VcsStatusEntry } from '../../api/vcs';
import type { ServerConfig } from '../../lib/connection';
import { useLanguage } from '../../lib/LanguageContext';

type Tab = 'session' | 'working';

function DiffList({ diffs }: { diffs: FileDiffInfo[] }) {
  const { t } = useLanguage();
  if (diffs.length === 0) {
    return <p className="text-xs text-neutral-500">{t('diff.noChanges')}</p>;
  }
  return (
    <ul className="space-y-1">
      {diffs.map((diff) => (
        <li key={diff.file} className="rounded border border-neutral-800 bg-neutral-900/50 px-2 py-1">
          <details>
            <summary className="cursor-pointer truncate font-mono text-[11px] text-neutral-300">
              {diff.file}{' '}
              <span className="text-neutral-600">
                {diff.status} +{diff.additions} −{diff.deletions}
                {diff.more ? t('diff.more') : ''}
              </span>
            </summary>
            <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-neutral-400">
              {diff.patch}
            </pre>
          </details>
        </li>
      ))}
    </ul>
  );
}

export function SessionDiffPanel({
  cfg,
  sessionId,
  directory,
}: {
  cfg: ServerConfig;
  sessionId: string | null;
  directory: string;
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>('session');
  const [sessionDiffs, setSessionDiffs] = useState<FileDiffInfo[] | null>(null);
  const [workingDiffs, setWorkingDiffs] = useState<FileDiffInfo[] | null>(null);
  const [statusEntries, setStatusEntries] = useState<VcsStatusEntry[] | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const jobs: Promise<unknown>[] = [
        getVcsStatus(cfg, directory).then(setStatusEntries),
        getVcsWorkingDiff(cfg, directory).then(setWorkingDiffs),
      ];
      if (sessionId) jobs.push(getSessionDiff(cfg, sessionId).then(setSessionDiffs));
      await Promise.all(jobs);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [cfg, directory, sessionId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tabButton = (value: Tab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(value)}
      className={
        tab === value
          ? 'rounded bg-neutral-800 px-2 py-1 text-xs text-neutral-100'
          : 'rounded px-2 py-1 text-xs text-neutral-500 hover:text-neutral-300'
      }
    >
      {label}
    </button>
  );

  return (
    <div className="flex max-h-80 flex-col border-t border-neutral-800 bg-neutral-950">
      <div className="flex items-center gap-1 px-3 py-2">
        {tabButton('session', t('diff.sessionTab'))}
        {tabButton('working', t('diff.workingTab'))}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-900 disabled:opacity-50"
        >
          {loading ? t('common.loading') : t('common.refresh')}
        </button>
      </div>
      {error && (
        <p className="px-3 pb-2 text-xs text-red-400">
          {error.title}
          {error.hint ? ` — ${error.hint}` : ''}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {tab === 'session' &&
          (!sessionId ? (
            <p className="text-xs text-neutral-500">
              {t('diff.noSessionHint')}
            </p>
          ) : sessionDiffs === null ? (
            <p className="text-xs text-neutral-500">{t('common.loading')}</p>
          ) : (
            <DiffList diffs={sessionDiffs} />
          ))}
        {tab === 'working' && (
          <div className="space-y-3">
            {statusEntries !== null && statusEntries.length > 0 && (
              <ul className="space-y-0.5 font-mono text-[11px] text-neutral-400">
                {statusEntries.map((entry) => (
                  <li key={entry.file} className="truncate">
                    {entry.file}{' '}
                    <span className="text-neutral-600">
                      {entry.status} +{entry.additions} −{entry.deletions}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {workingDiffs === null ? (
              <p className="text-xs text-neutral-500">{t('common.loading')}</p>
            ) : (
              <DiffList diffs={workingDiffs} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
