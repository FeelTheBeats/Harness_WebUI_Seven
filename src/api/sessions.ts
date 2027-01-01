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
 * POST /api/session/:sessionID/fork — create a new session carrying this
 * session's conversation (the context-limit escape hatch: continue in a
 * fresh session built on the existing content). SDK unwraps `{data}`.
 */
export async function forkSession(
  cfg: ServerConfig,
  sessionID: string,
): Promise<SessionInfo> {
  return getClient(cfg).session.fork({ sessionID });
}

/**
 * Find an existing side-chat fork of `mainSessionID` on the server.
 * Forks carry no parentID (verified against the live service), so the
 * only server-side provenance is the "<main title> (fork #N)" naming —
 * which manual forks share. A genuine side fork is recognisable by the
 * `Side chat` synthetic snapshots the dashboard injects before each
 * side-chat send, so only adopt a candidate proven by those, newest
 * first. Returns null when no proven side fork exists.
 */
export async function findExistingSideFork(
  cfg: ServerConfig,
  mainSessionID: string,
): Promise<SessionInfo | null> {
  const main = await getSession(cfg, mainSessionID);
  const mainTitle = main.title?.trim() ?? '';
  const directory = main.location?.directory;
  if (!mainTitle || !directory) return null;
  const forkTitle = new RegExp(
    `^${mainTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(fork #\\d+\\)$`,
  );
  const listed = await listSessions(cfg, {
    directory,
    parentID: null,
    archived: false,
    order: 'desc',
    limit: 50,
  });
  const value: unknown = listed;
  const sessions = (
    Array.isArray(value)
      ? value
      : ((value as { data?: SessionInfo[] } | null)?.data ?? [])
  ) as SessionInfo[];
  const candidates = sessions
    .filter((s) => s.id !== mainSessionID && forkTitle.test(s.title?.trim() ?? ''))
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, 8);
  for (const candidate of candidates) {
    let messages: SessionMessagesResponse | null = null;
    try {
      messages = await listMessages(cfg, candidate.id, { limit: 200, order: 'desc' });
    } catch {
      continue;
    }
    const proven = messages.data.some(
      (m) =>
        m.type === 'synthetic' &&
        (m as { description?: string }).description === 'Side chat',
    );
    if (proven) return candidate;
  }
  return null;
}

/** One file to attach to a prompt. `uri` may be a `data:` URL (≤20 MB
 * per the server's PromptInput.FileAttachment schema), a `file:` URL on
 * the server, or a `media:` ref. */
export interface PromptFileInput {
  uri: string;
  name?: string;
}

/**
 * POST /api/session/:sessionID/prompt — `text` is required in
 * SessionPromptInput (may be empty when files are attached). The SDK
 * unwraps `{data: SessionInboxUser}`, so this returns a bare
 * SessionInboxUser.
 */
export async function promptSession(
  cfg: ServerConfig,
  sessionID: string,
  text: string,
  opts?: {
    id?: string;
    delivery?: 'steer' | 'queue';
    resume?: boolean;
    files?: PromptFileInput[];
  },
): Promise<SessionInboxUser> {
  return getClient(cfg).session.prompt({
    sessionID,
    id: opts?.id,
    text,
    files: opts?.files?.length
      ? opts.files.map((file) => ({ uri: file.uri, name: file.name, source: { type: 'inline' as const } }))
      : undefined,
    delivery: opts?.delivery,
    resume: opts?.resume,
  });
}

/**
 * POST /api/session/:sessionID/synthetic — queue a synthetic message
 * into a session's inbox without starting a run (`resume: false`), so
 * the next prompt in that session sees it as context. Used to attach
 * side-chat forks to their main session.
 */
export async function injectSyntheticMessage(
  cfg: ServerConfig,
  sessionID: string,
  text: string,
  description?: string,
): Promise<void> {
  await getClient(cfg).session.synthetic({
    sessionID,
    text,
    description,
    delivery: 'steer',
    resume: false,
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

/**
 * Sessions with a running execution right now, keyed by sessionID
 * (`{ [sessionID]: { type: 'running' } }` — the sidebar's Live tab).
 * The server emits no session.status busy events, so this endpoint is
 * the only cross-session liveness source for untracked sessions.
 */
export async function getActiveSessions(
  cfg: ServerConfig,
): Promise<Record<string, { type: string }>> {
  return getClient(cfg).session.active();
}

/**
 * Flat newest-first list of root sessions across directories (sidebar
 * history). Per-directory failures degrade to that directory being
 * skipped; duplicates (same session reachable via two listed dirs)
 * keep the first occurrence.
 */
export async function listAllSessionsFlat(
  cfg: ServerConfig,
  directories: string[],
  limitPerDirectory = 30,
): Promise<SessionInfo[]> {
  const uniqueDirs = [...new Set(directories.filter(Boolean))].slice(0, 12);
  const results = await Promise.allSettled(
    uniqueDirs.map((directory) =>
      listSessions(cfg, {
        directory,
        limit: limitPerDirectory,
        archived: false,
        order: 'desc',
        parentID: null,
      }),
    ),
  );
  if (uniqueDirs.length > 0 && results.every((result) => result.status === 'rejected')) {
    const first = results[0] as PromiseRejectedResult;
    throw first.reason;
  }
  const byId = new Map<string, SessionInfo>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const value: unknown = result.value;
    const sessions = (Array.isArray(value) ? value : ((value as { data?: SessionInfo[] } | null)?.data ?? [])) as SessionInfo[];
    for (const session of sessions) {
      if (!byId.has(session.id)) byId.set(session.id, session);
    }
  }
  return [...byId.values()].sort(
    (a, b) =>
      (b.time?.updated ?? b.time?.created ?? 0) - (a.time?.updated ?? a.time?.created ?? 0),
  );
}
