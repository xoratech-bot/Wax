"use client";

import { useRouter } from "next/navigation";
import { LANG_COOKIE, type Lang } from "../i18n-copy";

const LANGS: Lang[] = ["en", "fr"];

/** FR/EN switch for server-rendered pages: saves the cookie and re-renders on the server. */
export default function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  return (
    <nav className="lang-switch inline" aria-label={label}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === lang}
          onClick={() => {
            document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
            router.refresh();
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </nav>
  );
}
