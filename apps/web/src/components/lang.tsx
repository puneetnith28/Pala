'use client';

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { type CopyKey, type Lang, t } from '@/lib/copy';

const STORAGE_KEY = 'pala.lang';

interface LangState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  tr: (key: CopyKey) => string;
}

const LangContext = createContext<LangState | null>(null);

/** Hindi first by default; the choice is remembered on this device. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('hi');

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'hi' || saved === 'en') setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }, []);

  const value = useMemo<LangState>(() => ({ lang, setLang, tr: (key) => t(key, lang) }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangState {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used inside LangProvider');
  return ctx;
}

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label="Language / भाषा" className="flex rounded-[var(--radius)] border border-[var(--line)] p-0.5">
      {(['hi', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          lang={l}
          className={`min-h-11 min-w-11 rounded-[calc(var(--radius)-2px)] px-3 text-sm font-semibold transition-colors ${
            lang === l ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          {l === 'hi' ? 'हिन्दी' : 'EN'}
        </button>
      ))}
    </div>
  );
}
