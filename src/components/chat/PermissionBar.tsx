// Per-Pane permission approval bar. Decisions reply with the request's own
// sessionID (handled by the caller hook).

import { useState } from 'react';
import type { PermissionRequest } from '@opencode/client/promise';

import type { PermissionDecision } from '../../api/permissions';
import type { TranslationKey } from '../../lib/i18n';
import { useLanguage } from '../../lib/LanguageContext';
import { classifyPermissionRisk } from '../../lib/risk';

interface PermissionBarProps {
  pending: PermissionRequest[];
  onReply: (requestID: string, decision: PermissionDecision) => void | Promise<void>;
}

const DECISIONS: Array<{ value: PermissionDecision; labelKey: TranslationKey; className: string }> = [
  { value: 'once', labelKey: 'permission.allowOnce', className: 'bg-amber-500 text-black hover:bg-amber-400' },
  { value: 'always', labelKey: 'permission.alwaysAllow', className: 'border border-amber-700 text-amber-300 hover:bg-amber-950' },
  { value: 'reject', labelKey: 'permission.reject', className: 'border border-red-800 text-red-300 hover:bg-red-950' },
];

export function PermissionBar({ pending, onReply }: PermissionBarProps) {
  const { t } = useLanguage();
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  if (pending.length === 0) return null;

  async function reply(requestID: string, decision: PermissionDecision) {
    if (busyIds.has(requestID)) return;
    setBusyIds((prev) => new Set(prev).add(requestID));
    try {
      await Promise.resolve(onReply(requestID, decision));
    } catch {
      // Caller surfaces the error banner alongside the pane.
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(requestID);
        return next;
      });
    }
  }
  return (
    <div className="space-y-2 px-4 py-2">
      {pending.map((request) => {
        const risk = classifyPermissionRisk(request.action, request.resources, request.message);
        const high = risk?.level === 'high';
        const medium = risk?.level === 'medium';
        return (
          <div
            key={request.id}
            className={`rounded border px-3 py-2 ${
              high ? 'border-red-700 bg-red-950/40' : 'border-amber-800 bg-amber-950/30'
            }`}
          >
            <p
              className={`flex flex-wrap items-center gap-2 text-xs font-medium ${
                high ? 'text-red-200' : 'text-amber-200'
              }`}
            >
              <span>
                {t('permission.required')} <span className="font-mono">{request.action}</span>
              </span>
              {high && (
                <span className="rounded bg-red-700 px-1.5 py-0.5 text-[10px] font-semibold text-red-100">
                  {t('permission.riskHigh')}
                </span>
              )}
              {medium && (
                <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  {t('permission.riskMedium')}
                </span>
              )}
            </p>
            {high && risk && <p className="mt-1 text-[11px] text-red-300">{t(risk.hintKey)}</p>}
            {request.resources.length > 0 && (
              <p
                className={`mt-1 truncate font-mono text-[11px] ${
                  high ? 'text-red-200/70' : 'text-amber-200/70'
                }`}
                title={request.resources.join('\n')}
              >
                {request.resources.join(' · ')}
              </p>
            )}
            {request.message && (
              <p className={`mt-1 text-xs ${high ? 'text-red-200/80' : 'text-amber-200/80'}`}>
                {request.message}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {DECISIONS.map((decision) => (
                <button
                  key={decision.value}
                  type="button"
                  disabled={busyIds.has(request.id)}
                  onClick={() => void reply(request.id, decision.value)}
                  className={`rounded px-3 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${decision.className}`}
                >
                  {t(decision.labelKey)}
                </button>
              ))}
              {busyIds.has(request.id) && (
                <span className="self-center text-[11px] text-neutral-400">{t('common.loading')}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
