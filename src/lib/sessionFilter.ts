// Session-card agent filter helpers shared by the board and sidebar.

import type { SessionInfo } from '@opencode/client/promise';

import { isClaudeSessionId } from './sessionRef';

export const AGENT_FILTER_STORAGE_KEY = 'seven.agentFilter.v1';
export const ALL_AGENTS = 'all';

/** Stable agent id used by the filter (Claude sessions carry claude-code). */
export function sessionAgentKey(session: SessionInfo): string {
  const raw = (session.agent ?? '').trim();
  if (raw) return raw;
  return isClaudeSessionId(session.id) ? 'claude-code' : 'unknown';
}

export function agentFilterLabel(key: string): string {
  if (key === 'all') return '';
  if (key === 'claude-code') return 'Claude Code';
  if (key === 'unknown') return 'Unknown';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function collectAgentKeys(sessions: SessionInfo[]): string[] {
  const keys = new Set<string>();
  for (const session of sessions) {
    if (!session?.id) continue;
    keys.add(sessionAgentKey(session));
  }
  return [...keys].sort((a, b) => {
    if (a === 'claude-code') return -1;
    if (b === 'claude-code') return 1;
    return a.localeCompare(b);
  });
}

export function matchesAgentFilter(session: SessionInfo, filter: string): boolean {
  return !filter || filter === ALL_AGENTS || sessionAgentKey(session) === filter;
}

export function readStoredAgentFilter(): string {
  try {
    const raw = localStorage.getItem(AGENT_FILTER_STORAGE_KEY);
    return raw && raw.trim() ? raw : ALL_AGENTS;
  } catch {
    return ALL_AGENTS;
  }
}

export function storeAgentFilter(filter: string): void {
  try {
    localStorage.setItem(AGENT_FILTER_STORAGE_KEY, filter || ALL_AGENTS);
  } catch {
    // storage unavailable — filter stays in-memory only
  }
}
