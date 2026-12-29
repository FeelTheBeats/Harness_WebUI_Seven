// Host resource board for the dashboard toolbar's empty middle: CPU load,
// DDR, root disk (served by the Vite dev endpoint /__seven__/host-stats,
// polled every 3s) plus agent parallelism (main vs subagents, polled
// every 5s from the session APIs). Self-contained: it fetches its own
// inputs so it can live outside the sidebar.
import { useEffect, useState } from 'react';

import { getActiveSessions, getSession, listAllSessionsFlat } from '../api/sessions';
import { isForkTitle, readSecondaryIds } from './chat/ChatPane';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';

interface HostStats {
  cpu: { percent: number; load1: number; cores: number };
  memory: { totalBytes: number; usedBytes: number; percent: number };
  disk: { totalBytes: number; usedBytes: number; percent: number } | null;
  uptimeSec: number;
}

const STATS_POLL_MS = 3000;
const AGENTS_POLL_MS = 5000;

function formatGB(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function formatGB0(bytes: number): string {
  return `${Math.round(bytes / 1024 ** 3)} GB`;
}

function barColor(percent: number): string {
  if (percent >= 90) return 'bg-red-500';
  if (percent >= 70) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function StatItem({
  label,
  percent,
  value,
  title,
}: {
  label: string;
  percent: number | null;
  value: string;
  title?: string;
}) {
  return (
    <span className="flex items-center gap-1.5" title={title}>
      <span className="text-[11px] text-neutral-400">{label}</span>
      <span className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-neutral-800">
        <span
          className={`block h-full rounded-full transition-[width] duration-500 ${barColor(percent ?? 0)}`}
          style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
        />
      </span>
      <span className="whitespace-nowrap text-[11px] tabular-nums text-neutral-200">{value}</span>
    </span>
  );
}

export function HostStatsPanel({
  cfg,
  directoriesKey,
}: {
  cfg: ServerConfig;
  /** Pane + project directories joined by '\n' (stable poll identity). */
  directoriesKey: string;
}) {
  const { t } = useLanguage();
  const [stats, setStats] = useState<HostStats | null>(null);
  const [agents, setAgents] = useState({ main: 0, sub: 0 });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function poll() {
      try {
        const res = await fetch('/__seven__/host-stats', { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as HostStats;
        if (!cancelled) setStats(data);
      } catch {
        // Dev endpoint absent (production build) — keep last values / dashes.
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), STATS_POLL_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function pollAgents() {
      try {
        const directories = directoriesKey ? directoriesKey.split('\n') : [];
        const [activeResult, listResult] = await Promise.allSettled([
          getActiveSessions(cfg),
          listAllSessionsFlat(cfg, directories),
        ]);
        if (cancelled) return;
        const activeIds = activeResult.status === 'fulfilled' ? Object.keys(activeResult.value) : [];
        const byId = new Map(
          (listResult.status === 'fulfilled' ? listResult.value : []).map((s) => [s.id, s]),
        );
        // Running sessions outside the aggregated root list (e.g.
        // subagents) are classified by fetching them directly.
        const missing = activeIds.filter((id) => !byId.has(id));
        const fetched = await Promise.allSettled(missing.map((id) => getSession(cfg, id)));
        if (cancelled) return;
        for (const result of fetched) {
          if (result.status === 'fulfilled') byId.set(result.value.id, result.value);
        }
        // Side-chat forks run attached to their main session: count them
        // as sub-agents, not independent main agents.
        const secondaryIds = new Set(readSecondaryIds());
        let main = 0;
        let sub = 0;
        for (const id of activeIds) {
          if (byId.get(id)?.parentID || secondaryIds.has(id) || isForkTitle(byId.get(id)?.title)) sub += 1;
          else main += 1;
        }
        setAgents({ main, sub });
      } catch {
        // Keep last counts on transient failures.
      }
    }
    void pollAgents();
    const timer = setInterval(() => void pollAgents(), AGENTS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [cfg, directoriesKey]);

  return (
    <div
      data-testid="host-stats"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-full border border-neutral-700/70 bg-neutral-900/70 px-4 py-1.5 shadow-sm backdrop-blur"
    >
      <span className="text-[11px] font-semibold tracking-wide text-neutral-300">{t('stats.title')}</span>
      <StatItem
        label={t('stats.cpu')}
        percent={stats?.cpu.percent ?? null}
        value={stats ? `${stats.cpu.percent}%` : '—'}
        title={stats ? `load1 ${stats.cpu.load1.toFixed(2)} / ${stats.cpu.cores}` : undefined}
      />
      <StatItem
        label={t('stats.memory')}
        percent={stats?.memory.percent ?? null}
        value={stats ? `${formatGB(stats.memory.usedBytes)} / ${formatGB(stats.memory.totalBytes)}` : '—'}
      />
      <StatItem
        label={t('stats.disk')}
        percent={stats?.disk?.percent ?? null}
        value={stats?.disk ? `${formatGB0(stats.disk.usedBytes)} / ${formatGB0(stats.disk.totalBytes)}` : '—'}
      />
      <span className="flex items-center gap-1.5">
        <span className="text-[11px] text-neutral-400">{t('stats.agents')}</span>
        <span className="whitespace-nowrap text-[11px] tabular-nums text-neutral-200">
          {t('stats.agentsDetail', { main: agents.main, sub: agents.sub })}
          {` · ${t('stats.total')} ${agents.main + agents.sub}`}
        </span>
      </span>
    </div>
  );
}
