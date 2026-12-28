// Per-Pane permission approval bar. Decisions reply with the request's own
// sessionID (handled by the caller hook).

import type { PermissionRequest } from '@opencode/client/promise';

import type { PermissionDecision } from '../../api/permissions';
import type { TranslationKey } from '../../lib/i18n';
import { useLanguage } from '../../lib/LanguageContext';

interface PermissionBarProps {
  pending: PermissionRequest[];
  onReply: (requestID: string, decision: PermissionDecision) => void;
}

const DECISIONS: Array<{ value: PermissionDecision; labelKey: TranslationKey; className: string }> = [
  { value: 'once', labelKey: 'permission.allowOnce', className: 'bg-amber-500 text-neutral-950 hover:bg-amber-400' },
  { value: 'always', labelKey: 'permission.alwaysAllow', className: 'border border-amber-700 text-amber-300 hover:bg-amber-950' },
  { value: 'reject', labelKey: 'permission.reject', className: 'border border-red-800 text-red-300 hover:bg-red-950' },
];

export function PermissionBar({ pending, onReply }: PermissionBarProps) {
  const { t } = useLanguage();
  if (pending.length === 0) return null;
  return (
    <div className="space-y-2 px-4 py-2">
      {pending.map((request) => (
        <div key={request.id} className="rounded border border-amber-800 bg-amber-950/30 px-3 py-2">
          <p className="text-xs font-medium text-amber-200">
            {t('permission.required')} <span className="font-mono">{request.action}</span>
          </p>
          {request.resources.length > 0 && (
            <p className="mt-1 truncate font-mono text-[11px] text-amber-200/70" title={request.resources.join('\n')}>
              {request.resources.join(' · ')}
            </p>
          )}
          {request.message && <p className="mt-1 text-xs text-amber-200/80">{request.message}</p>}
          <div className="mt-2 flex gap-2">
            {DECISIONS.map((decision) => (
              <button
                key={decision.value}
                type="button"
                onClick={() => onReply(request.id, decision.value)}
                className={`rounded px-3 py-1 text-xs font-medium ${decision.className}`}
              >
                {t(decision.labelKey)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
