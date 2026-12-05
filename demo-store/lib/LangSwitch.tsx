'use client';

import { useRouter } from 'next/navigation';
import { LANG_COOKIE, LANGS, type Lang } from './i18n-copy';

/** TR / EN buttons: saves the choice in a cookie for a year and re-renders the page. */
export default function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  function choose(l: Lang) {
    if (l === lang) return;
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=${365 * 24 * 3600}; samesite=lax`;
    router.refresh();
  }
  return (
    <nav className="lang-switch" aria-label={label}>
      {LANGS.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => choose(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </nav>
  );
}
