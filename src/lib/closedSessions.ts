// Sessions the user explicitly closed (pane ✕ or detach). They leave the
// Live lists (sidebar + board + Alt+↑/↓ cycle) and remain available in
// History until reopened, which clears the mark. Persisted locally.
const STORAGE_KEY = 'seven.closedSessions.v1';

export function readClosedSessionIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

export function persistClosedSessionIds(ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // storage unavailable — closed marks stay in-memory only
  }
}
