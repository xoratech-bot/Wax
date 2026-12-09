'use client';

import { useEffect, useState } from 'react';

const text = {
  en: { title: 'The shop is taking a short break', body: 'We couldn’t load the catalogue. Please try again in a moment.', retry: 'Try again' },
  fr: { title: 'La boutique fait une courte pause', body: 'Impossible de charger le catalogue. Réessaie dans un instant.', retry: 'Réessayer' },
};

/** Shown when a page can't load (for example when the Wax API is not running). */
export default function ErrorPage({ reset }: { reset: () => void }) {
  const [lang, setLang] = useState<'en' | 'fr'>('en');
  useEffect(() => {
    setLang(document.documentElement.lang === 'fr' ? 'fr' : 'en');
  }, []);
  const t = text[lang];
  return (
    <div className="panel narrow" role="alert">
      <h1>{t.title}</h1>
      <p className="note">{t.body}</p>
      <button type="button" onClick={reset}>
        {t.retry}
      </button>
    </div>
  );
}