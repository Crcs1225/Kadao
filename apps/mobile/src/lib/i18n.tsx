import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { FIL } from './fil';

/**
 * R-12 (P2-09): English or Filipino, chosen in the app and remembered on the phone. English text is
 * the key: `t('Go online')`; `{name}` placeholders are filled from `vars`. Text with no Filipino entry
 * stays in English, so a screen is never blank.
 */
export type Lang = 'en' | 'fil';
const KEY = 'kadao.language';

type Vars = Record<string, string | number>;
const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text);

export function translate(lang: Lang, text: string, vars?: Vars) {
  return fill(lang === 'fil' ? FIL[text] ?? text : text, vars);
}

const LanguageContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({ lang: 'en', setLang: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    void SecureStore.getItemAsync(KEY).then((saved) => { if (saved === 'fil' || saved === 'en') setLangState(saved); }).catch(() => {});
  }, []);
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    void SecureStore.setItemAsync(KEY, next).catch(() => {});
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);

/** `const t = useT(); t('Hello {name}', { name })` */
export function useT() {
  const { lang } = useContext(LanguageContext);
  return useCallback((text: string, vars?: Vars) => translate(lang, text, vars), [lang]);
}
