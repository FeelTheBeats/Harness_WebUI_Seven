// Reconnect / resync coordination: SSE reconnect previously only re-pulled
// tracked messages, leaving session status, pending permissions and list
// views stale. This module heals all of them and lets list views refresh.

import { listPendingPermissions } from '../api/permissions';
import { getSession } from '../api/sessions';
import type { ServerConfig } from './connection';
import { isClaudeSessionId } from './sessionRef';
import { claudeStore } from '../store/claudeStore';
import { messageStore } from '../store/messageStore';
import { permissionStore } from '../store/permissionStore';
import { sessionStore } from '../store/sessionStore';

const listeners = new Set<() => void>();

export function subscribeResync(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerResync(): void {
  messageStore.requestSyncForAllTracked();
  void claudeStore.refresh();
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // a faulty listener must not break other resync paths
    }
  }
}

export async function resyncOpenCodeSessions(
  cfg: ServerConfig,
  sessionIds: Array<string | null | undefined>,
): Promise<void> {
  const unique = [
    ...new Set(
      sessionIds.filter((id): id is string => !!id && !isClaudeSessionId(id)),
    ),
  ];
  await Promise.allSettled(
    unique.map(async (id) => {
      const [info, pending] = await Promise.all([
        getSession(cfg, id),
        listPendingPermissions(cfg, id).catch(() => null),
      ]);
      sessionStore.setInfo(info);
      const busy = (info.time?.busy ?? 0) > (info.time?.idle ?? 0);
      sessionStore.setStatus(id, busy ? { type: 'busy' } : { type: 'idle' });
      if (pending) permissionStore.setForSession(id, pending);
    }),
  );
}
