// Global permission inbox (Phase 5): every pending request across all
// sessions flattened into one actionable list. Per-Pane bars remain the
// primary surface; this is the "nothing is waiting unnoticed" guarantee.

import { useState } from 'react';
import type { PermissionRequest } from '@opencode/client/promise';

import { replyToPermission, type PermissionDecision } from '../api/permissions';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';
import { permissionStore, useAllPendingPermissions } from '../store/permissionStore';
import { useSessionMeta } from '../store/sessionStore';

function InboxRow({ cfg, request }: { cfg: ServerConfig; request: PermissionRequest }) {
  const { t } = useLanguage();
  const meta = useSessionMeta(request.sessionID);
  const [busy, setBusy] = useState(false);

  async function reply(decision: PermissionDecision) {
    setBusy(true);
    try {
      await replyToPermission(cfg, request.sessionID, request.id, decision);
      permissionStore.applyReplied(request.sessionID, request.id);
    } catch {
      // Keep the row visible on failure; the pane bar shows the same error path.
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-2 rounded border border-amber-900 bg-amber-950/20 px-3 py-2">
      <span className="min-w-0 flex-1 truncate text-xs text-amber-100">
        <span className="font-medium">{meta?.title || request.sessionID.slice(0, 18)}</span>
        <span className="text-amber-200/60"> · {request.action}</span>{' '}
        <span className="font-mono text-[11px] text-amber-200/50">
          {request.resources.slice(0, 2).join(' · ')}
        </span>
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void reply('once')}
        className="rounded bg-amber-500 px-2 py-1 text-[11px] font-medium text-neutral-950 hover:bg-amber-400 disabled:opacity-50"
      >
        {t('permission.once')}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void reply('always')}
        className="rounded border border-amber-700 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-950 disabled:opacity-50"
      >
        {t('permission.always')}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void reply('reject')}
        className="rounded border border-red-800 px-2 py-1 text-[11px] text-red-300 hover:bg-red-950 disabled:opacity-50"
      >
        {t('permission.reject')}
      </button>
    </li>
  );
}

export function GlobalPermissionInbox({ cfg }: { cfg: ServerConfig }) {
  const { t } = useLanguage();
  const pending = useAllPendingPermissions();
  if (pending.length === 0) return null;
  return (
    <section className="rounded-lg border border-amber-900 bg-neutral-950 p-3">
      <h2 className="mb-2 text-xs font-semibold text-amber-200">
        {t('inbox.title', { count: pending.length })}
      </h2>
      <ul className="space-y-1.5">
        {pending.map((request) => (
          <InboxRow key={`${request.sessionID}:${request.id}`} cfg={cfg} request={request} />
        ))}
      </ul>
    </section>
  );
}
