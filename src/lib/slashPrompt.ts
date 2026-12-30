// Rewrite the text before it is sent: turn leading /skill tokens into an
// explicit Skill-tool instruction and strip the tokens from the request.

export function rewriteSlashSkills(text: string, skillNames: string[]): string {
  if (skillNames.length === 0) return text;
  const names = new Set(skillNames);
  const matched: string[] = [];
  const stripped = text.replace(
    /(^|\s)\/([A-Za-z0-9][A-Za-z0-9_-]*)(?=\s|$)/g,
    (full, lead: string, name: string) => {
      if (!names.has(name)) return full;
      if (!matched.includes(name)) matched.push(name);
      return lead;
    },
  );
  if (matched.length === 0) return text;
  const rest = stripped
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const list = matched.join(', ');
  if (!rest) {
    return `Load the skill ${list} (use the Skill tool) and follow its instructions.`;
  }
  return `First load the skill(s) ${list} using the Skill tool, then perform the following request:\n${rest}`;
}
