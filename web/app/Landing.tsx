"use client";

import Link from "next/link";
import { useState } from "react";
import { DEFAULT_CAP_USDC, formatUsdCents, formatUsdc } from "@/lib/money";
import { DEMO_STORE_URL } from "./app/copy";
import { SkipLink } from "./AppNav";
import DropRuleChart from "./DropRuleChart";
import { DEMO_VIDEO_URL, EXTENSION_URL, REPO_URL, TESTER_COUNT, X_URL } from "./home-config";
import { copy, LANG_COOKIE, type Lang } from "./i18n-copy";
import WaitlistForm from "./WaitlistForm";
import Wordmark from "./Wordmark";

/** Live numbers from the devnet pool, read on the server (page.tsx). */
export type PoolStats = {
  reserves: number; // micro-USDC
  active: number;
  totalPaid: number; // micro-USDC
};

const LANGS: Lang[] = ["en", "fr"];

// A $200.00 phone that drops to $190.00: a $10.00 gap, paid back up to the $5.00 cap.
const EXAMPLE = { paid: 20_000, lowest: 19_000 };

/**
 * The front page (wax.pages.dev), the first thing visitors see. It reads like the receipt
 * Wax pays out: what you paid, minus the lowest price since, is what comes back.
 */
export default function Landing({
  initialLang,
  stats,
  programId,
}: {
  initialLang: Lang;
  stats: PoolStats | null;
  programId: string | null;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = copy[lang];

  function choose(next: Lang) {
    setLang(next);
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

    // A light that follows the pointer over each step card (read by brand.css as --mx / --my).
  function spotlight(e: React.PointerEvent<HTMLLIElement>) {
    const card = e.currentTarget;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
  }
  function clearSpotlight(e: React.PointerEvent<HTMLLIElement>) {
    e.currentTarget.style.removeProperty("--mx");
    e.currentTarget.style.removeProperty("--my");
  }

  const wax = EXAMPLE.paid - EXAMPLE.lowest;
  const payoutCents = Math.min(wax, DEFAULT_CAP_USDC / 10_000);

  const tryIt = [
    { ...t.tryIt.demo, href: DEMO_STORE_URL, external: true },
    { ...t.tryIt.extension, href: EXTENSION_URL, external: true },
    { ...t.tryIt.app, href: "/app", external: false },
    { ...t.tryIt.pool, href: "/pool", external: false },
  ];

  return (
    <div className="home-page" lang={lang}>
      <SkipLink lang={lang} />
      <header className="home-header">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
        <nav className="home-nav" aria-label={t.nav.label}>
          <a href="#how">{t.nav.how}</a>
          <a href="#try">{t.nav.try}</a>
          <a href="#numbers">{t.nav.numbers}</a>
          <a href="#about">{t.nav.about}</a>
        </nav>
        <nav className="lang-switch inline" aria-label={t.switchLabel}>
          {LANGS.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => choose(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </nav>
      </header>

      <main className="home" id="main">
        <section className="home-hero">
          <div>
            <h1>{t.hero.title}</h1>
            <p className="home-lead">{t.hero.lead}</p>
            <div className="home-actions">
              <a className="btn" href={DEMO_STORE_URL} target="_blank" rel="noreferrer">
                {t.hero.tryDemo}
              </a>
              <Link className="btn btn-quiet" href="/app">
                {t.hero.openApp}
              </Link>
            </div>
            <p className="home-note">{t.hero.devnet}</p>
          </div>
          <figure className="ledger home-receipt">
            <dl>
              <div className="ledger-row">
                <dt>{t.hero.receipt.paid}</dt>
                <dd>{formatUsdCents(EXAMPLE.paid, lang)}</dd>
              </div>
              <div className="ledger-row">
                <dt>{t.hero.receipt.lowest}</dt>
                <dd>
                  <span className="ledger-op" aria-hidden="true">
                    −
                  </span>
                  {formatUsdCents(EXAMPLE.lowest, lang)}
                </dd>
              </div>
              <div className="ledger-row ledger-total">
                <dt>
                  {t.hero.receipt.diff}
                  <span className="tri" aria-hidden="true" />
                </dt>
                <dd>{formatUsdCents(wax, lang)}</dd>
              </div>
            </dl>
            <figcaption>
              <span className="ledger-usdc">{t.hero.receipt.back(formatUsdCents(payoutCents, lang))}</span>
              <span>{t.hero.receipt.caption}</span>
            </figcaption>
          </figure>
        </section>

        <section className="home-section" id="how" aria-labelledby="how-title">
          <h2 id="how-title">{t.how.title}</h2>
          <ol className="home-steps">
            {t.how.steps.map((s) => (
                            <li key={s.title} onPointerMove={spotlight} onPointerLeave={clearSpotlight}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="drop-rule">
            <DropRuleChart t={t.how.chart} />
            <div>
              <h3>{t.how.why.title}</h3>
              <p>{t.how.why.body}</p>
            </div>
          </div>
        </section>

        <section className="home-section" id="video" aria-labelledby="video-title">
          <h2 id="video-title">{t.video.title}</h2>
          <div className={DEMO_VIDEO_URL ? "home-video" : "home-video home-video-soon"}>
            {!DEMO_VIDEO_URL ? (
              <p>{t.video.soon}</p>
            ) : DEMO_VIDEO_URL.endsWith(".mp4") ? (
              <video src={DEMO_VIDEO_URL} controls preload="metadata" title={t.video.frameTitle} />
            ) : (
              <iframe
                src={DEMO_VIDEO_URL}
                title={t.video.frameTitle}
                loading="lazy"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            )}
          </div>
        </section>

        <section className="home-section" id="try" aria-labelledby="try-title">
          <h2 id="try-title">{t.tryIt.title}</h2>
          <ul className="home-lines">
            {tryIt.map((item) => (
              <li key={item.name}>
                <h3>{item.name}</h3>
                <p>{item.body}</p>
                {item.external ? (
                  <a href={item.href} target="_blank" rel="noreferrer">
                    {item.link}
                  </a>
                ) : (
                  <Link href={item.href}>{item.link}</Link>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="home-section" id="numbers" aria-labelledby="numbers-title">
          <h2 id="numbers-title">{t.numbers.title}</h2>
          <div className="home-numbers">
            <div>
              <h3>{t.numbers.dataTitle}</h3>
              <dl className="home-ledger">
                {t.numbers.data.map(([label, value]) => (
                  <div className="ledger-row" key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="home-note">{t.numbers.dataNote}</p>
            </div>
            {stats && (
              <div>
                <h3>{t.numbers.liveTitle}</h3>
                <dl className="home-ledger">
                  <div className="ledger-row">
                    <dt>{t.numbers.live.reserves}</dt>
                    <dd>{formatUsdc(stats.reserves, lang)}</dd>
                  </div>
                  <div className="ledger-row">
                    <dt>{t.numbers.live.active}</dt>
                    <dd>{stats.active}</dd>
                  </div>
                  <div className="ledger-row">
                    <dt>{t.numbers.live.paid}</dt>
                    <dd>{formatUsdc(stats.totalPaid, lang)}</dd>
                  </div>
                  {TESTER_COUNT !== null && (
                    <div className="ledger-row">
                      <dt>{t.numbers.live.testers}</dt>
                      <dd>{TESTER_COUNT}</dd>
                    </div>
                  )}
                </dl>
                <p className="home-note">
                  {t.numbers.liveNote} <Link href="/pool">{t.numbers.poolLink}</Link>
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="home-section" id="about" aria-labelledby="about-title">
          <h2 id="about-title">{t.about.title}</h2>
          <div className="home-about">
            <div>
              <h3>{t.about.model.title}</h3>
              <p>{t.about.model.body}</p>
            </div>
            <div>
              <h3>{t.about.solana.title}</h3>
              <p>{t.about.solana.body}</p>
              {programId && (
                <p className="home-program">
                  <span>{t.about.solana.program}</span>
                  <code translate="no">{programId}</code>
                  <a
                    href={`https://explorer.solana.com/address/${programId}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t.about.solana.explorer}
                  </a>
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="home-section home-join" id="join" aria-labelledby="join-title">
          <h2 id="join-title">{t.join.title}</h2>
          <p>{t.join.body}</p>
          <WaitlistForm t={t.waitlist} />
        </section>
      </main>

      <footer className="home-footer">
        <Wordmark />
        <p>{t.footer.made}</p>
        <nav className="home-footer-links">
            {X_URL && (
            <a href={X_URL} target="_blank" rel="noreferrer">
              X
            </a>
          )}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            {t.footer.code}
          </a>
        </nav>
      </footer>
    </div>
  );
}