// Typed session operations. Every function takes the active ServerConfig
// explicitly. Envelope behaviour below is as generated in the v2.6.7 promise
// client (the SDK itself unwraps `{data}` for some endpoints, and passes the
// envelope through for list endpoints) — wrappers mirror that exactly.

import type {
  FileDiffInfo,
  MessageListInput,
  SessionInboxUser,
  SessionInfo,
  SessionInterruptResponse,
  SessionMessagesResponse,
  SessionsResponse,
} from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';
import { locationParam } from './location';

/**
 * POST /api/session — the SDK unwraps the `{data: SessionInfo}` envelope
 * (`.then((value) => value.data)`), so this returns a bare SessionInfo.
 * `locationParam(directory)` supplies `location: {directory}`
 * (or `{}` for an empty directory, i.e. the server default location).
 */
export async function createSession(
  cfg: ServerConfig,
  directory: string,
  opts?: {
    title?: string;
    agent?: string;
    model?: { id: string; providerID: string; variant?: string };
  },
): Promise<SessionInfo> {
  return getClient(cfg).session.create({
    ...locationParam(directory),
    title: opts?.title,
    agent: opts?.agent,
    model: opts?.model,
  });
}

/**
 * GET /api/session/:sessionID — the SDK unwraps `{data: SessionInfo}`,
 * so this returns a bare SessionInfo. Session-scoped: no directory sent.
 */
export async function getSession(
  cfg: ServerConfig,
  sessionID: string,
): Promise<SessionInfo> {
  return getClient(cfg).session.get({ sessionID });
}

/**
 * GET /api/session — envelope passthrough: the SDK does NOT unwrap, so this
 * returns the full SessionsResponse `{data, cursor: {previous, next}}`.
 * Here `directory` is a plain query-string filter (SessionListInput), NOT a
 * `location: {directory}` param; `cursor` (input) is an opaque string.
 * Additional verified SessionListInput fields: order/search/project/subpath.
 */
export async function listSessions(
  cfg: ServerConfig,
  input?: {
    directory?: string;
    parentID?: string | null;
    limit?: number;
    cursor?: string;
    archived?: boolean;
    order?: 'asc' | 'desc';
    search?: string;
    project?: string;
    subpath?: string;
  },
): Promise<SessionsResponse> {
  return getClient(cfg).session.list(input);
}

/**
 * DELETE /api/session/:sessionID — verified method name is `session.remove`
 * (there is no `session.delete`); 204 empty response, returns void.
 */
export async function deleteSession(
  cfg: ServerConfig,
  sessionID: string,
): Promise<void> {
  await getClient(cfg).session.remove({ sessionID });
}

/**
 * POST /api/session/:sessionID/prompt — `text` is required in
 * SessionPromptInput. The SDK unwraps `{data: SessionInboxUser}`, so this
 * returns a bare SessionInboxUser.
 */
export async function promptSession(
  cfg: ServerConfig,
  sessionID: string,
  text: string,
  opts?: {
    id?: string;
    delivery?: 'steer' | 'queue';
    resume?: boolean;
  },
): Promise<SessionInboxUser> {
  return getClient(cfg).session.prompt({
    sessionID,
    id: opts?.id,
    text,
    delivery: opts?.delivery,
    resume: opts?.resume,
  });
}

/**
 * POST /api/session/:sessionID/interrupt — `resume` is a query param.
 * No envelope: the SDK returns SessionInterruptResponse
 * (`{interrupted: boolean}`) directly.
 */
export async function interruptSession(
  cfg: ServerConfig,
  sessionID: string,
  resume?: boolean,
): Promise<SessionInterruptResponse> {
  return getClient(cfg).session.interrupt({ sessionID, resume });
}

/**
 * GET /api/session/:sessionID/message — verified namespace is the top-level
 * `client.message.list` (NOT `client.session.message.list`, which only has
 * `get`). Envelope passthrough: the SDK does NOT unwrap, so this returns the
 * full SessionMessagesResponse `{data: SessionMessageInfo[], cursor}`.
 * `type` is the MessageListInput union, not a free-form string.
 */
export async function listMessages(
  cfg: ServerConfig,
  sessionID: string,
  input?: {
    limit?: number;
    cursor?: string;
    order?: 'asc' | 'desc';
    type?: MessageListInput['type'];
  },
): Promise<SessionMessagesResponse> {
  return getClient(cfg).message.list({
    sessionID,
    limit: input?.limit,
    cursor: input?.cursor,
    order: input?.order,
    type: input?.type,
  });
}

/**
 * POST /api/session/:sessionID/agent — input key is `agent` (not `agentId`);
 * 204 empty response, returns void.
 */
export async function switchSessionAgent(
  cfg: ServerConfig,
  sessionID: string,
  agentId: string,
): Promise<void> {
  await getClient(cfg).session.switchAgent({ sessionID, agent: agentId });
}

/**
 * POST /api/session/:sessionID/model — input key is `model` with shape
 * `{id, providerID, variant?}`; 204 empty response, returns void.
 */
export async function switchSessionModel(
  cfg: ServerConfig,
  sessionID: string,
  model: { id: string; providerID: string; variant?: string },
): Promise<void> {
  await getClient(cfg).session.switchModel({ sessionID, model });
}

/**
 * GET /api/session/:sessionID/diff — the SDK unwraps the `{data}` envelope
 * (SessionDiffOutput is `{data: FileDiffInfo[]}["data"]`), so this returns a
 * bare FileDiffInfo[] directly from the client call. Each item has
 * {file, patch, additions, deletions, status, more?}. Note the SDK type is
 * named `FileDiffInfo`, not `FileDiff`.
 */
export async function getSessionDiff(
  cfg: ServerConfig,
  sessionID: string,
  input?: { from?: string; to?: string; context?: number },
): Promise<FileDiffInfo[]> {
  return getClient(cfg).session.diff({
    sessionID,
    from: input?.from,
    to: input?.to,
    context: input?.context,
  });
}
