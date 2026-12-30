// Detection of model context-limit failures and handoff prompt construction
// used when continuing a session in a new one.

const CONTEXT_LIMIT_PATTERNS: RegExp[] = [
  /input exceeds the context limit/i,
  /context length exceeded/i,
  /context (?:length|window|limit) (?:exceeded|exceeds|exceed)/i,
  /maximum context (?:length|window|limit)/i,
  /prompt is too long/i,
  /too many tokens/i,
  /token limit exceeded/i,
  /exceed(?:s|ed)? (?:the )?(?:model'?s? )?context (?:limit|window|length)/i,
  /上下文超限/,
  /超过上下文/,
  /超出上下文/,
  /上下文长度上限/,
  /上下文窗口(?:已满|超限|不足)/,
];

export function isContextLimitError(text: string | undefined | null): boolean {
  if (!text) return false;
  return CONTEXT_LIMIT_PATTERNS.some((pattern) => pattern.test(text));
}

const PROMPT_HEADER =
  'Handoff context from the previous session (it reached the context limit). Continue its work without repeating finished steps.';

const TOTAL_BUDGET = 6000;
const MESSAGE_CLIP = 600;

export function buildContinuationPrompt(input: {
  title?: string;
  directory?: string;
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
}): string {
  const headerLines = [PROMPT_HEADER];
  const title = input.title?.trim();
  if (title) headerLines.push(`Title: ${title}`);
  const directory = input.directory?.trim();
  if (directory) headerLines.push(`Directory: ${directory}`);
  const header = headerLines.join('\n');

  let budget = TOTAL_BUDGET - header.length - 2;
  const lines: string[] = [];
  for (let i = input.messages.length - 1; i >= 0 && budget > 0; i--) {
    const message = input.messages[i];
    const text = message.text.trim();
    if (!text) continue;
    const clipped = text.length > MESSAGE_CLIP ? `${text.slice(0, MESSAGE_CLIP)}…` : text;
    const line = `[${message.role}] ${clipped}`;
    if (line.length > budget) {
      if (lines.length === 0) {
        const room = budget - message.role.length - 5;
        if (room > 0) lines.push(`[${message.role}] ${clipped.slice(0, room)}…`);
      }
      break;
    }
    lines.push(line);
    budget -= line.length + 2;
  }
  lines.reverse();
  if (lines.length === 0) return header;
  return `${header}\n\n${lines.join('\n\n')}`;
}
