import Link from "next/link";
import { getLang } from "./i18n";
import Wordmark from "./Wordmark";

const text = {
  en: { title: "Page not found", body: "This page doesn’t exist, or it has moved.", home: "Back to the home page" },
  fr: { title: "Page introuvable", body: "Cette page n’existe pas, ou elle a été déplacée.", home: "Retour à l’accueil" },
};

export default async function NotFound() {
  const lang = await getLang();
  const t = text[lang];
  return (
    <div className="home-page notice-page" lang={lang}>
      <main className="notice-card" id="main">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
        <p className="notice-code" aria-hidden="true">
          404
        </p>
        <h1>{t.title}</h1>
        <p>{t.body}</p>
        <Link className="btn" href="/">
          {t.home}
        </Link>
      </main>
    </div>
  );
}