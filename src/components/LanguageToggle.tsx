// Single toggle button showing the *current* language (same pattern as
// the header theme button): click switches to the other language.
import { useLanguage } from '../lib/LanguageContext';

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();
  const next = language === 'cn' ? 'en' : 'cn';

  return (
    <button
      type="button"
      data-testid={`lang-${language}`}
      aria-label="Language / 语言"
      title="Language / 语言"
      onClick={() => setLanguage(next)}
      className="shrink-0 rounded-full border border-neutral-700/70 bg-neutral-900/70 px-3 py-1.5 text-xs font-semibold text-neutral-200 shadow-sm hover:bg-neutral-800"
    >
      {language === 'cn' ? '中文' : 'English'}
    </button>
  );
}
