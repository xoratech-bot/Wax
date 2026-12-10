"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Wordmark from "./Wordmark";

const text = {
  en: { title: "Something went wrong", body: "Please try again in a moment.", retry: "Try again", home: "Back to the home page" },
  fr: { title: "Un problème est survenu", body: "Réessaie dans un instant.", retry: "Réessayer", home: "Retour à l’accueil" },
};

/** Shown when a page fails to load. The technical details stay in the console, never on screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [lang, setLang] = useState<"en" | "fr">("en");
  useEffect(() => {
    setLang(document.documentElement.lang === "fr" ? "fr" : "en");
  }, []);
  useEffect(() => {
    console.error(error);
  }, [error]);
  const t = text[lang];
  return (
    <div className="home-page notice-page" lang={lang}>
      <main className="notice-card" id="main" role="alert">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
        <h1>{t.title}</h1>
        <p>{t.body}</p>
        <button type="button" className="btn" onClick={reset}>
          {t.retry}
        </button>
        <Link className="notice-link" href="/">
          {t.home}
        </Link>
      </main>
    </div>
  );
}