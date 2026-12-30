// React language context: current language + persisted switching.
// Components use `useLanguage().t(key, vars)`; the provider also keeps
// <html lang> and the document title in sync with the chosen language.
// (Kept separate from i18n.ts so the pure dictionary stays JSX-free.)

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  getStoredLanguage,
  LANGUAGE_STORAGE_KEY,
  storeLanguage,
  translate,
  type Language,
  type TranslationKey,
  type TranslationVars,
} from './i18n';
import { onStorageKey } from './storageSync';

export interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey, vars?: TranslationVars) => string;
}

const FALLBACK: LanguageContextValue = {
  language: 'en',
  setLanguage: () => undefined,
  t: (key, vars) => translate('en', key, vars),
};

const LanguageContext = createContext<LanguageContextValue>(FALLBACK);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => getStoredLanguage());

  const setLanguage = useCallback((next: Language) => {
    storeLanguage(next);
    setLanguageState(next);
  }, []);

  useEffect(() => {
    return onStorageKey(LANGUAGE_STORAGE_KEY, () => {
      setLanguageState(getStoredLanguage());
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'cn' ? 'zh-CN' : 'en';
    document.title = translate(language, 'app.title');
  }, [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, vars) => translate(language, key, vars),
    }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
