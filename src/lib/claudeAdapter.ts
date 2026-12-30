// Normalizes agents-board-seven Claude Code payloads into the shapes the
// dashboard already renders (SessionInfo, SessionMessageInfo,
// PermissionRequest) so panes/sidebar/board can stay mostly source-agnostic.

import type {
  PermissionRequest,
  SessionInfo,
  SessionMessageInfo,
} from '@opencode/client/promise';

import type {
  ClaudeActivity,
  ClaudeAgent,
  ClaudeMessage,
  ClaudePendingPermission,
} from '../api/claudeBoard';
import { translateStored, type TranslationKey } from './i18n';
import { boardKeyFromClaudeSessionId, makeClaudeSessionId } from './sessionRef';

export function claudeTimeToMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Board mixes epoch seconds (floats like 1798602130.011) and ms.
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && !Number.isNaN(numeric)) {
      return numeric < 1e12 ? Math.round(numeric * 1000) : Math.round(numeric);
    }
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

const CLAUDE_POLICY_ERROR_PATTERNS: RegExp[] = [
  /Unable to read managed policy settings/i,
  /Unable to read whether this machine's managed settings/i,
  /managed-settings\.json/i,
  /策略读取失败/,
];

export function isClaudePolicyError(text: string | null | undefined): boolean {
  if (!text) return false;
  return CLAUDE_POLICY_ERROR_PATTERNS.some((pattern) => pattern.test(text));
}

export function isClaudeAgentRunning(agent: ClaudeAgent | null | undefined): boolean {
  if (!agent) return false;
  if ((agent.pendingPermissions?.length ?? 0) > 0) return true;
  const status = String(agent.status ?? '').toLowerCase();
  return ['starting', 'busy', 'working', 'waiting', 'blocked', 'running'].includes(status);
}

export function claudeAgentLastAssistantMs(agent: ClaudeAgent | null | undefined): number {
  if (!agent) return 0;
  return (
    claudeTimeToMs(agent.lastAssistantActivity) ||
    claudeTimeToMs(agent.lastAssistantTs) ||
    claudeTimeToMs(agent.lastTs) ||
    claudeTimeToMs(agent.lastActivity) ||
    0
  );
}

export function claudeStatusInfo(agent: ClaudeAgent | null | undefined): {
  running: boolean;
  labelKey: TranslationKey;
  dotClass: string;
} {
  if (!agent) return { running: false, labelKey: 'claude.statusIdle', dotClass: 'bg-neutral-600' };
  const status = String(agent.status ?? '').toLowerCase();
  if ((agent.pendingPermissions?.length ?? 0) > 0) {
    return { running: true, labelKey: 'claude.statusWaiting', dotClass: 'animate-pulse bg-amber-400' };
  }
  if (status === 'starting') {
    return { running: true, labelKey: 'claude.statusStarting', dotClass: 'animate-pulse bg-emerald-400' };
  }
  if (status === 'busy' || status === 'working' || status === 'running' || status === 'waiting' || status === 'blocked') {
    return { running: true, labelKey: 'claude.statusBusy', dotClass: 'animate-pulse bg-emerald-400' };
  }
  if (status === 'error') return { running: false, labelKey: 'claude.statusError', dotClass: 'bg-red-500' };
  if (status === 'stopped' || status === 'exited') {
    return { running: false, labelKey: 'claude.statusStopped', dotClass: 'bg-neutral-600' };
  }
  if (agent.kind === 'history') {
    return { running: false, labelKey: 'claude.statusHistory', dotClass: 'bg-neutral-600' };
  }
  if (agent.kind === 'compressed') {
    return { running: false, labelKey: 'claude.statusCompressed', dotClass: 'bg-neutral-600' };
  }
  return { running: false, labelKey: 'claude.statusIdle', dotClass: 'bg-neutral-600' };
}

export function claudeActivityPhase(agent: ClaudeAgent): {
  kind: 'waiting' | 'thinking' | 'tool' | 'generating' | 'permission' | 'retry';
  tool?: string;
} | null {
  if ((agent.pendingPermissions?.length ?? 0) > 0) return { kind: 'permission' };
  const activity: ClaudeActivity | null | undefined = agent.activity;
  if (!activity) {
    const status = String(agent.status ?? '').toLowerCase();
    if (status === 'busy' || status === 'working' || status === 'running') return { kind: 'waiting' };
    return null;
  }
  if (activity.kind === 'thinking') return { kind: 'thinking' };
  if (activity.kind === 'tool') return { kind: 'tool', tool: activity.tool || 'tool' };
  if (activity.kind === 'text') return { kind: 'generating' };
  if (activity.kind === 'waiting') return { kind: 'waiting' };
  return { kind: 'waiting' };
}

export type UnifiedSessionInfo = SessionInfo & { claude?: ClaudeAgent };

export function claudeAgentToSessionInfo(agent: ClaudeAgent): UnifiedSessionInfo {
  const id = makeClaudeSessionId(agent.key);
  const created = claudeTimeToMs(agent.startedAt) || Date.now();
  const updated =
    claudeTimeToMs(agent.lastAssistantActivity) ||
    claudeTimeToMs(agent.lastActivity) ||
    claudeTimeToMs(agent.lastTs) ||
    created;
  const title = (agent.name || agent.taskTitle || '').trim() || agent.key;
  const info = {
    id,
    projectID: 'claude-code',
    title,
    agent: 'claude-code',
    model: agent.model ? { id: agent.model, providerID: 'claude' } : undefined,
    time: { created, updated },
    location: { directory: agent.cwd || '' },
    parentID: undefined,
    cost: 0,
    tokens: {},
  };
  // Extra non-SessionInfo field lets callers recover the raw board agent
  // without a second lookup when convenient.
  return { ...(info as unknown as SessionInfo), claude: agent };
}

function claudeMessageText(message: ClaudeMessage): string {
  let text = message.text ?? '';
  const attachments = message.attachments ?? [];
  if (attachments.length > 0) {
    const names = attachments.map((att) => att.name || att.mime || 'file').join(', ');
    text = text.trim() ? `${text}\n\n[attachments] ${names}` : `[attachments] ${names}`;
  }
  return text;
}

export function claudeMessagesToOpenCode(
  sessionId: string,
  messages: ClaudeMessage[],
): SessionMessageInfo[] {
  const out: SessionMessageInfo[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    const created = claudeTimeToMs(message.ts) || Date.now();
    const id = message.uuid || `${sessionId}:claude:${i}`;
    if (message.role === 'user') {
      out.push({
        id,
        type: 'user',
        time: { created },
        text: claudeMessageText(message),
      } as SessionMessageInfo);
      continue;
    }
    if (message.role === 'interrupted') {
      out.push({
        id,
        type: 'system',
        time: { created },
        description: translateStored('claude.interrupted'),
        text: claudeMessageText(message),
      } as SessionMessageInfo);
      continue;
    }
    const content: Array<Record<string, unknown>> = [];
    const thinking = (message.thinking ?? '').trim();
    if (thinking) {
      content.push({ type: 'reasoning', text: thinking, time: { created, completed: created } });
    }
    const text = (message.text ?? '').trim();
    if (text) {
      content.push({ type: 'text', text });
    }
    const tools = Array.isArray(message.tools) ? message.tools : [];
    for (let j = 0; j < tools.length; j += 1) {
      const tool = tools[j];
      const summary = tool.summary ?? '';
      content.push({
        type: 'tool',
        id: `${id}:tool:${j}`,
        name: tool.name || 'tool',
        state: {
          status: 'completed',
          input: summary ? { summary } : {},
          content: summary ? [{ type: 'text', text: summary }] : [{ type: 'text', text: '' }],
        },
        time: { created, ran: created, completed: created },
      });
    }
    // A blank assistant message still carries meaning if it had content.
    out.push({
      id,
      type: 'assistant',
      agent: 'claude-code',
      model: { providerID: 'claude', id: message.model || 'claude' },
      time: { created, completed: created },
      content,
    } as SessionMessageInfo);
  }
  return out;
}

export function claudePermissionsToRequests(
  sessionId: string,
  pending: ClaudePendingPermission[] | undefined,
): PermissionRequest[] {
  if (!pending || pending.length === 0) return [];
  return pending.map((perm) => {
    const resources: string[] = [];
    if (perm.input_summary) resources.push(perm.input_summary);
    const request = {
      id: perm.request_id,
      sessionID: sessionId,
      action: perm.tool_name || 'tool',
      resources,
      message:
        perm.input_text ||
        (perm.is_question ? translateStored('claude.questionPermission') : undefined),
      metadata: { claude: true, questions: perm.questions },
    };
    return request as unknown as PermissionRequest;
  });
}

export function claudeBoardKeyOfSessionId(sessionId: string): string {
  return boardKeyFromClaudeSessionId(sessionId);
}
