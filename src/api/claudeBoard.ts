// HTTP client for the agents-board-seven API (Claude Code agents).
// Every call takes the ClaudeBoardConfig explicitly. Auth is the
// X-Board-Token header (the board also accepts ?token= for media URLs).

import type { ClaudeBoardConfig } from '../lib/claudeConfig';
import { normalizeBaseUrl } from '../lib/connection';

export interface ClaudeActivity {
  kind?: 'waiting' | 'tool' | 'thinking' | 'text' | string;
  label?: string;
  text?: string;
  active?: boolean;
  ts?: string | number;
  tool?: string;
  thinking?: string;
  tools?: string[];
}

export interface ClaudePendingPermission {
  request_id: string;
  tool_name: string;
  input_summary?: string;
  input_text?: string;
  is_question?: boolean;
  questions?: Array<{
    question: string;
    header?: string;
    multiSelect?: boolean;
    options?: Array<{ label: string; description?: string; preview?: string }>;
  }>;
}

export interface ClaudePendingDialog {
  id: string;
  kind?: 'question' | 'plan' | 'permission' | string;
  tool_name?: string;
  summary?: string;
  input_summary?: string;
  input_text?: string;
  ts?: string | number;
}

export interface ClaudeAgent {
  key: string;
  kind: 'managed' | 'interactive' | 'background' | 'history' | 'compressed' | string;
  id?: string;
  pid?: number;
  name?: string;
  taskTitle?: string;
  taskPrompt?: string;
  status?: string;
  detail?: string;
  contextFull?: boolean;
  sessionId?: string;
  cwd?: string;
  model?: string;
  version?: string;
  startedAt?: number | string;
  lastActivity?: number | string;
  lastSnippet?: string;
  lastTs?: string | number;
  lastUserTs?: string | number;
  lastUserActivity?: number | string;
  lastAssistantTs?: string | number;
  lastAssistantActivity?: number | string;
  activity?: ClaudeActivity | null;
  permissionMode?: string;
  pendingPermissions?: ClaudePendingPermission[];
  pendingDialogs?: ClaudePendingDialog[];
  lastResult?: { is_error?: boolean; result?: string; duration_ms?: number } | null;
  alive?: boolean;
  canSend?: boolean;
  canRetry?: boolean | null;
  sendMode?: string | null;
  sendHint?: string | null;
  note?: string;
  pinned?: boolean;
  pinnedAt?: number;
  continuations?: Array<{ key?: string; name?: string; createdAt?: number }>;
  transcript?: unknown;
}

export interface ClaudeAttachment {
  name?: string;
  path: string;
  mime?: string;
  size?: number;
  isImage?: boolean;
  url?: string;
}

export interface ClaudeToolCall {
  name: string;
  summary?: string;
}

export interface ClaudeMessage {
  role: 'user' | 'assistant' | 'interrupted' | string;
  ts?: string | number;
  text?: string;
  thinking?: string;
  tools?: ClaudeToolCall[];
  model?: string;
  uuid?: string;
  attachments?: ClaudeAttachment[];
}

export interface ClaudeAgentDetail {
  agent?: ClaudeAgent;
  messages: ClaudeMessage[];
  timeline?: unknown[];
  state?: Record<string, unknown>;
  rev?: string;
  unchanged?: boolean;
}

export interface ClaudeSkillItem {
  name: string;
  description?: string;
  path?: string;
  scope?: string;
}

const REQUEST_TIMEOUT_MS = 20_000;

export class ClaudeBoardError extends Error {
  status: number;
  readonly cause?: unknown;
  constructor(message: string, status = 0, cause?: unknown) {
    super(message);
    this.name = 'ClaudeBoardError';
    this.status = status;
    this.cause = cause;
  }
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

function urlOf(cfg: ClaudeBoardConfig, path: string): string {
  return `${normalizeBaseUrl(cfg.baseUrl)}${path}`;
}

async function boardFetch<T>(
  cfg: ClaudeBoardConfig,
  path: string,
  init?: RequestInit,
  body?: unknown,
): Promise<T> {
  if (!cfg.baseUrl.trim()) {
    throw new ClaudeBoardError('Claude Code board API is not configured');
  }
  const headers: Record<string, string> = { 'X-Board-Token': cfg.token };
  const requestInit: RequestInit = { ...init, headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) } };
  if (body !== undefined) {
    requestInit.method = requestInit.method ?? 'POST';
    requestInit.headers = { ...(requestInit.headers as Record<string, string>), 'Content-Type': 'application/json' };
    requestInit.body = JSON.stringify(body);
  }
  const signal = timeoutSignal(REQUEST_TIMEOUT_MS);
  if (signal) requestInit.signal = signal;
  let response: Response;
  try {
    response = await fetch(urlOf(cfg, path), requestInit);
  } catch (err) {
    throw new ClaudeBoardError(
      err instanceof Error ? err.message : String(err),
      0,
      err,
    );
  }
  const contentType = response.headers.get('content-type') ?? '';
  const isJsonType = /application\/json|\+json/i.test(contentType);
  let payload: unknown = null;
  let parsed = false;
  if (isJsonType || !contentType) {
    try {
      payload = await response.json();
      parsed = true;
    } catch {
      payload = null;
    }
  } else {
    try {
      await response.text();
    } catch {
      // ignore body read failure
    }
  }
  const record = (payload && typeof payload === 'object' && !Array.isArray(payload)
    ? payload
    : {}) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof record.error === 'string' ? record.error : `HTTP ${response.status}`;
    throw new ClaudeBoardError(message, response.status);
  }
  if (!parsed || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ClaudeBoardError(
      `Board returned an unexpected response (HTTP ${response.status}, content-type ${contentType || 'none'})`,
      response.status,
    );
  }
  if (record.ok === false) {
    const message = typeof record.error === 'string' ? record.error : 'Board request failed';
    throw new ClaudeBoardError(message, response.status);
  }
  return record as T;
}

export async function testClaudeConnection(cfg: ClaudeBoardConfig): Promise<void> {
  const out = await boardFetch<{ ok?: boolean; agents?: unknown }>(
    cfg,
    '/api/agents?probe=1',
  );
  if (!Array.isArray(out.agents)) {
    throw new ClaudeBoardError('Board probe response did not include an agents list');
  }
}

export async function listClaudeAgents(cfg: ClaudeBoardConfig): Promise<ClaudeAgent[]> {
  const out = await boardFetch<{ agents?: ClaudeAgent[] }>(cfg, '/api/agents');
  if (!Array.isArray(out.agents)) {
    throw new ClaudeBoardError('Board response did not include an agents list');
  }
  return out.agents;
}

export async function listClaudeHistory(cfg: ClaudeBoardConfig): Promise<ClaudeAgent[]> {
  const out = await boardFetch<{ agents?: ClaudeAgent[] }>(cfg, '/api/history');
  if (!Array.isArray(out.agents)) {
    throw new ClaudeBoardError('Board response did not include a history list');
  }
  return out.agents;
}

export async function getClaudeAgentDetail(
  cfg: ClaudeBoardConfig,
  key: string,
  opts?: { limit?: number; rev?: string },
): Promise<ClaudeAgentDetail> {
  const params = new URLSearchParams({ key, limit: String(opts?.limit ?? 200) });
  if (opts?.rev) params.set('rev', opts.rev);
  const out = await boardFetch<{
    agent?: ClaudeAgent;
    messages?: ClaudeMessage[];
    timeline?: unknown[];
    state?: Record<string, unknown>;
    rev?: string;
    unchanged?: boolean;
  }>(cfg, `/api/agent?${params.toString()}`);
  return {
    agent: out.agent,
    messages: Array.isArray(out.messages) ? out.messages : [],
    timeline: out.timeline,
    state: out.state,
    rev: out.rev,
    unchanged: out.unchanged,
  };
}

export async function sendClaudeMessage(
  cfg: ClaudeBoardConfig,
  key: string,
  text: string,
  attachments?: ClaudeAttachment[],
): Promise<{ key?: string; resumed?: boolean }> {
  const out = await boardFetch<{ key?: string; resumed?: boolean }>(cfg, '/api/agents/send', undefined, {
    key,
    text,
    attachments: attachments?.length ? attachments : undefined,
  });
  return out;
}

export async function retryClaudeAgent(cfg: ClaudeBoardConfig, key: string): Promise<void> {
  await boardFetch<{ ok: boolean }>(cfg, '/api/agents/retry', undefined, { key });
}

export interface ClaudeSpawnInput {
  name?: string;
  cwd?: string;
  model?: string;
  permissionMode?: string;
  prompt?: string;
}

export async function spawnClaudeAgent(
  cfg: ClaudeBoardConfig,
  input: ClaudeSpawnInput,
): Promise<{ key: string; agent?: ClaudeAgent }> {
  const out = await boardFetch<{ key?: string; agent?: ClaudeAgent }>(
    cfg,
    '/api/agents/spawn',
    undefined,
    input,
  );
  if (!out.key) throw new ClaudeBoardError('Board did not return a key for the new agent');
  return { key: out.key, agent: out.agent };
}

export async function stopClaudeAgent(cfg: ClaudeBoardConfig, key: string): Promise<void> {
  await boardFetch<{ ok: boolean }>(cfg, '/api/agents/close', undefined, { key });
}

export async function interruptClaudeAgent(cfg: ClaudeBoardConfig, key: string): Promise<void> {
  await boardFetch<{ ok: boolean }>(cfg, '/api/agents/interrupt', undefined, { key });
}

export async function respondClaudePermission(
  cfg: ClaudeBoardConfig,
  key: string,
  requestId: string,
  behavior: 'allow' | 'deny',
  answers?: Record<string, string | string[]>,
): Promise<void> {
  await boardFetch<{ ok: boolean }>(cfg, '/api/agents/permission', undefined, {
    key,
    request_id: requestId,
    behavior,
    answers,
  });
}

export async function listClaudeSkills(cfg: ClaudeBoardConfig, cwd: string): Promise<ClaudeSkillItem[]> {
  const params = new URLSearchParams();
  if (cwd) params.set('cwd', cwd);
  const out = await boardFetch<{ skills?: ClaudeSkillItem[] }>(cfg, `/api/skills?${params.toString()}`);
  return Array.isArray(out.skills) ? out.skills : [];
}

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const mime = /^data:([^;,]+)/.exec(header)?.[1] ?? 'application/octet-stream';
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { mime, bytes };
}

/** Upload a pending attachment (data URL) to the board and return its descriptor. */
export async function uploadClaudeAttachment(
  cfg: ClaudeBoardConfig,
  file: { name: string; mime: string; uri: string },
): Promise<ClaudeAttachment> {
  const { mime, bytes } = dataUrlToBytes(file.uri);
  const params = new URLSearchParams({ name: file.name || 'attachment' });
  const signal = timeoutSignal(60_000);
  const response = await fetch(urlOf(cfg, `/api/upload?${params.toString()}`), {
    method: 'POST',
    headers: { 'X-Board-Token': cfg.token, 'Content-Type': file.mime || mime },
    body: bytes as unknown as BodyInit,
    signal,
  });
  let payload: Record<string, unknown> = {};
  let parsed = false;
  try {
    payload = (await response.json()) as Record<string, unknown>;
    parsed = true;
  } catch {
    payload = {};
  }
  if (!response.ok || payload.ok === false) {
    const message = typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`;
    throw new ClaudeBoardError(message, response.status);
  }
  if (!parsed || typeof payload.path !== 'string' || !payload.path.trim()) {
    throw new ClaudeBoardError('Board upload response did not include a file path', response.status);
  }
  return {
    name: typeof payload.name === 'string' ? payload.name : file.name,
    path: payload.path,
    mime: typeof payload.mime === 'string' ? payload.mime : mime,
    size: typeof payload.size === 'number' ? payload.size : bytes.length,
    isImage: Boolean(payload.isImage),
    url: typeof payload.url === 'string' ? payload.url : undefined,
  };
}
