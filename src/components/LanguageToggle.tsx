// ENG/CN segmented toggle, styled like the dashboard mode switch.
import { useLanguage } from '../lib/LanguageContext';
import type { Language } from '../lib/i18n';

const OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'en', label: 'ENG' },
  { value: 'cn', label: 'CN' },
];

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language / 语言"
      className="flex shrink-0 rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner"
    >
      {OPTIONS.map((option) => {
        const active = language === option.value;
        return (
          <button
            key={option.value}
            type="button"
            data-testid={`lang-${option.value}`}
            aria-pressed={active}
            onClick={() => setLanguage(option.value)}
            className={
              active
                ? 'rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-900 shadow'
                : 'rounded-full px-3 py-1 text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
