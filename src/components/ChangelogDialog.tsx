// Changelog modal: opened from the header button next to Settings.
// Entries are generated from git history (newest first) and exist in both UI
// languages — the dialog follows the dashboard language switch.
import { GENERATED_RELEASES } from '../generated/changelog';
import { useModalFocus } from '../hooks/useModalFocus';
import { useLanguage } from '../lib/LanguageContext';

export function ChangelogDialog({ onClose }: { onClose: () => void }) {
  const { t, language } = useLanguage();
  const dialogRef = useModalFocus(onClose);

  return (
    <div
      data-testid="changelog-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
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
          {GENERATED_RELEASES.map((release) => (
            <section key={release.date}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-400">
                {release.date}
              </h3>
              <ul className="space-y-1">
                {release.items.map((item, index) => (
                  <li key={`${release.date}-${index}`} className="flex gap-2 text-xs leading-relaxed text-neutral-300">
                    <span aria-hidden="true" className="text-emerald-500">
                      •
                    </span>
                    <span>{language === 'cn' ? item.cn : item.en}</span>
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
