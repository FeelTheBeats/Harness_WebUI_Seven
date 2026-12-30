// Session id namespacing: OpenCode session ids stay raw; Claude Code
// sessions come from the agents-board-seven API and are stored with a
// `claude:` prefix so both kinds share one id space in panes/sidebar.

export const CLAUDE_PREFIX = 'claude:';

export function isClaudeSessionId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(CLAUDE_PREFIX);
}

export function makeClaudeSessionId(boardKey: string): string {
  return `${CLAUDE_PREFIX}${boardKey}`;
}

export function boardKeyFromClaudeSessionId(id: string): string {
  return isClaudeSessionId(id) ? id.slice(CLAUDE_PREFIX.length) : id;
}

/** Strip the prefix for display (short board keys keep their kind tag). */
export function shortSessionRef(id: string): string {
  if (!isClaudeSessionId(id)) {
    return id.length > 14 ? `${id.slice(0, 10)}…${id.slice(-4)}` : id;
  }
  const key = boardKeyFromClaudeSessionId(id);
  const colon = key.indexOf(':');
  const kind = colon > 0 ? key.slice(0, colon) : '';
  const rest = colon > 0 ? key.slice(colon + 1) : key;
  const shortRest = rest.length > 10 ? `${rest.slice(0, 8)}…${rest.slice(-2)}` : rest;
  return `claude:${kind ? `${kind}:` : ''}${shortRest}`;
}
