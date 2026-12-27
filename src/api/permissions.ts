// Permission operations (Phase 5). Reply always carries the request's own
// sessionID — never a "currently viewed" session (deck's known bug).

import type { PermissionRequest } from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';
import { locationParam } from './location';

export type PermissionDecision = 'once' | 'always' | 'reject';

/** Per-session pending list (unwrapped PermissionRequest[]). */
export async function listPendingPermissions(
  cfg: ServerConfig,
  sessionID: string,
): Promise<PermissionRequest[]> {
  return getClient(cfg).permission.list({ sessionID });
}

/** Global pending list for one directory (envelope {location, data}). */
export async function listGlobalPermissions(
  cfg: ServerConfig,
  directory: string,
): Promise<PermissionRequest[]> {
  const output = await getClient(cfg).permission.request.list(locationParam(directory));
  return output.data;
}

export async function replyToPermission(
  cfg: ServerConfig,
  sessionID: string,
  requestID: string,
  decision: PermissionDecision,
): Promise<void> {
  await getClient(cfg).permission.reply({ sessionID, requestID, decision });
}
