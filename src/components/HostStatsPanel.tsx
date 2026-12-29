// Host resource board pinned to the bottom of the sidebar's blank area:
// CPU load, DDR, root disk (served by the Vite dev endpoint
// /__seven__/host-stats), plus agent parallelism computed from the
// sidebar's already-polled active sessions (main agents vs subagents).
import { useEffect, useMemo, useState } from 'react';

import type { SessionInfo } from '@opencode/client/promise';

import { useLanguage } from '../lib/LanguageContext';

interface HostStats {
  cpu: { percent: number; load1: number; cores: number };
  memory: { totalBytes: number; usedBytes: number; percent: number };
  disk: { totalBytes: number; usedBytes: number; percent: number } | null;
  uptimeSec: number;
}

const POLL_MS = 3000;

function formatGB(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function barColor(percent: number): string {
  if (percent >= 90) return 'bg-red-500';
  if (percent >= 70) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function StatRow({
  label,
  percent,
  value,
}: {
  label: string;
  percent: number | null;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 whitespace-nowrap text-[11px] text-neutral-400">{label}</span>
      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-neutral-800">
        <span
          className={`block h-full rounded-full transition-[width] duration-500 ${barColor(percent ?? 0)}`}
          style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
        />
      </span>
      <span className="w-28 shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums text-neutral-300">{value}</span>
    </div>
  );
}

export function HostStatsPanel({
  activeIds,
  sessions,
}: {
  /** Server-reported running session ids. */
  activeIds: string[];
  /** All sessions the sidebar already knows (history + extras). */
  sessions: SessionInfo[];
}) {
  const { t } = useLanguage();
  const [stats, setStats] = useState<HostStats | null>(null);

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
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  const agents = useMemo(() => {
    const byId = new Map(sessions.map((s) => [s.id, s]));
    let main = 0;
    let sub = 0;
    for (const id of activeIds) {
      const session = byId.get(id);
      if (session?.parentID) sub += 1;
      else main += 1;
    }
    return { main, sub };
  }, [activeIds, sessions]);

  return (
    <div data-testid="host-stats" className="shrink-0 space-y-1.5 border-t border-neutral-700 px-3 py-2.5">
      <div className="text-[11px] font-semibold tracking-wide text-neutral-300">{t('stats.title')}</div>
      <StatRow
        label={t('stats.cpu')}
        percent={stats?.cpu.percent ?? null}
        value={stats ? `${stats.cpu.percent}% · ${stats.cpu.load1.toFixed(2)}/${stats.cpu.cores}` : '—'}
      />
      <StatRow
        label={t('stats.memory')}
        percent={stats?.memory.percent ?? null}
        value={
          stats
            ? `${formatGB(stats.memory.usedBytes)} / ${formatGB(stats.memory.totalBytes)}`
            : '—'
        }
      />
      <StatRow
        label={t('stats.disk')}
        percent={stats?.disk?.percent ?? null}
        value={stats?.disk ? `${formatGB(stats.disk.usedBytes)} / ${formatGB(stats.disk.totalBytes)}` : '—'}
      />
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 whitespace-nowrap text-[11px] text-neutral-400">{t('stats.agents')}</span>
        <span className="flex-1 text-[11px] tabular-nums text-neutral-300">
          {t('stats.agentsDetail', { main: agents.main, sub: agents.sub })}
          {` · ${t('stats.total')} ${agents.main + agents.sub}`}
        </span>
      </div>
    </div>
  );
}
