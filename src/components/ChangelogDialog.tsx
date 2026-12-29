// Changelog modal: opened from the header button next to Settings.
// Entries mirror the git history (newest first); the top section is the
// not-yet-committed batch.
import { useEffect } from 'react';

import { useLanguage } from '../lib/LanguageContext';

interface Release {
  date: string;
  items: string[];
}

const RELEASES: Release[] = [
  {
    date: 'Unreleased',
    items: [
      'feat: prompt attachments — file picker, paste/drop into the composer, image previews (server `files` payload)',
      'fix: collapse long system/synthetic notices (e.g. instruction-catalog updates) to one line with expand, instead of dumping the whole payload into the transcript',
      'ui: header theme and language buttons now show the current value (single toggle), and a Changelog button joins the header cluster',
    ],
  },
  {
    date: '2026-12-29',
    items: [
      'docs: standardize README structure and add comprehensive usage guide',
      'chore: scrub local absolute paths from tracked files, ignore .env',
      'docs: polished README with dashboard screenshot',
      'refactor: organize root files into docs/ and config/',
      'feat: auto grid layout by pane count and viewport orientation (landscape 3x2, portrait 2x3)',
      'feat: narrow vertical sidebar strip when collapsed; auto-equalize pane ratios on split/close plus Equalize button',
      'feat: cap panes at 6 (3x2) with prune/disabled hints, compact spacing, full-bleed responsive layout',
    ],
  },
  {
    date: '2026-12-28',
    items: [
      'fix: Live/History tab only changes on manual click (persisted), never from background polls',
      'feat: general preferences (page size, column width, send key, follow streaming, reasoning default, completion notifications) + jump-to-latest',
      'feat: fold settings diagnostics by default (state persisted locally)',
      'feat: settings gear button + dialog (connection, appearance, diagnostics); manual bar removed',
      'feat: compact connection pill in header; theme toggle beside language switch',
      'feat: sidebar card status+notes, assistant bubble polish with reply/copy, session fork',
      'fix: lock app height to viewport so panes scroll internally instead of growing the page',
      'feat: render only latest 50 messages by default with show-earlier expansion',
      'fix: exclude child sessions from the Live tab',
      'feat: cap message column at 896px centered for long conversations',
      'fix: Live tab = running or open-in-pane or active within 24h, not only while generating',
      'feat: directory input pops up on focus; terminal output moves to popup, no permanent pane terminal',
      'feat: left session quick-open sidebar (live/history tabs); directory bar decoupled from panes',
      'fix: visible light borders, compact path row, skip empty encrypted reasoning, generation progress',
      'feat: ENG/CN language toggle for the whole dashboard UI',
      'fix: default pane directory to /root/Lab; migrate legacy unbound /root panes',
    ],
  },
  {
    date: '2026-12-27',
    items: [
      'docs: project workflow skill (fast verify loop, CDP recipe, browser pitfalls)',
      'fix: msg_-prefixed prompt ids (bare UUID rejected by server); cap session list height with scroll',
      'feat: hide child sessions by default (server parentID filter + 含子会话 toggle)',
      'ui: premium polish — ambient gradient bg, glass panels, card shadows, glow focus, refined scrollbars',
      'feat: header pager with page-number jump input; stable layout across pages',
      'feat: session favorites + notes (board cards, terminal list, fav/note commands)',
      'fix: keep cursor in terminal prompt after cd (focus moves only on empty Enter)',
      'feat: ls output uses multi-column layout',
      'fix: terminal output visible in bound panes; Tab completes command names first',
      'refactor: remove completion popup — silent Tab completion only, ls for browsing',
      'feat: board mode — session cards grouped by directory, click to enter (Alt+B toggles)',
      'fix: shell-prefix-aware Tab completion; blur no longer executes/clears half-typed line',
      'fix: self-heal pane stranded in nonexistent directory (walk to valid ancestor)',
      'fix: validate cd target exists before switching; clear stale error banner on success',
      'feat: clear terminal prompt line after Enter executes a command',
      'feat: terminal prompt defaults to /root with empty input (pwd shows path)',
      'feat: paginate session history (10/page, cursor prev/next, keyboard paging)',
    ],
  },
];

export function ChangelogDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-testid="changelog-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('app.changelog')}
        className="flex max-h-[86vh] w-[min(640px,92vw)] flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-100">{t('app.changelog')}</h2>
          <span className="flex-1" />
          <button
            type="button"
            autoFocus
            onClick={onClose}
            title={t('settings.close')}
            aria-label={t('settings.close')}
            className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {RELEASES.map((release) => (
            <section key={release.date}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-400">{release.date}</h3>
              <ul className="space-y-1">
                {release.items.map((item) => (
                  <li key={item} className="flex gap-2 text-xs leading-relaxed text-neutral-300">
                    <span aria-hidden="true" className="text-emerald-500">
                      •
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
