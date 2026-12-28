// Shared session timestamp helpers (board cards, session browser, sidebar).
import type { SessionInfo } from '@opencode/client/promise';

import { translate, type Language } from './i18n';

/** Localized relative time: just-now / minutes / hours / date. */
export function formatRelativeTime(timestamp: number | undefined, language: Language): string {
  if (!timestamp) return '';
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return translate(language, 'time.justNow');
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return translate(language, 'time.minutes', { count: diffMinutes });
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return translate(language, 'time.hours', { count: diffHours });
  return new Date(timestamp).toLocaleDateString(language === 'cn' ? 'zh-CN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function sessionTimestamp(session: SessionInfo): number {
  return session.time?.updated ?? session.time?.created ?? 0;
}
