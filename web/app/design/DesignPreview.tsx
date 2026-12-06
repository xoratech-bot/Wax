"use client";

import Link from "next/link";
import { useState } from "react";
import type { Item } from "@/lib/items";
import { CENTS_PER_USDC, DEFAULT_CAP_USDC, estimatePayout } from "@/lib/money";
import { dashCopy, type Status } from "../app/copy";
import Ledger from "../app/Ledger";
import Payouts from "../app/Payouts";
import Purchases from "../app/Purchases";
import type { Lang } from "../i18n-copy";
import Wordmark from "../Wordmark";

/**
 * Design preview: the real dashboard components fed with SAMPLE data, so the interface can be
 * reviewed without the API or the blockchain. Nothing here is a real purchase or payment.
 */

const LANGS: Lang[] = ["en", "fr"];

const text = {
  en: {
    title: "Design preview",
    notice: "Sample data. None of this is a real purchase or a real payment.",
    colours: "Colours",
    actions: "Buttons and status chips",
    dashboard: "Dashboard with sample data",
    heroTitle: "Your difference",
    caption: "Across 2 protected purchases (sample)",
    walletTitle: "Refund wallet",
    walletBody: "Wallet ending 4F9A",
    primary: "Primary action",
    secondary: "Secondary action",
    rules: "Blue is for actions, mint is for money received. Mint and slate are never used as text on white.",
    back: "Back to the site",
    swatches: [
      ["Ink", "#0D1117", "Backgrounds, text", "#FFFFFF"],
      ["Blue", "#2F6BFF", "Actions", "#FFFFFF"],
      ["White", "#FFFFFF", "Surfaces", "#0D1117"],
      ["Mint", "#25D0A0", "Money received", "#0D1117"],
      ["Slate", "#94A3B8", "Quiet text on dark", "#0D1117"],
    ],
  },
  fr: {
    title: "Aperçu du design",
    notice: "Données d’exemple. Rien ici n’est un vrai achat ni un vrai paiement.",
    colours: "Couleurs",
    actions: "Boutons et pastilles de statut",
    dashboard: "Tableau de bord avec données d’exemple",
    heroTitle: "Ta différence",
    caption: "Pour 2 achats protégés (exemple)",
    walletTitle: "Portefeuille de remboursement",
    walletBody: "Portefeuille finissant par 4F9A",
    primary: "Action principale",
    secondary: "Action secondaire",
    rules: "Le bleu sert aux actions, la menthe à l’argent reçu. La menthe et l’ardoise ne servent jamais de texte sur fond blanc.",
    back: "Retour au site",
    swatches: [
      ["Encre", "#0D1117", "Fonds, texte", "#FFFFFF"],
      ["Bleu", "#2F6BFF", "Actions", "#FFFFFF"],
      ["Blanc", "#FFFFFF", "Surfaces", "#0D1117"],
      ["Menthe", "#25D0A0", "Argent reçu", "#0D1117"],
      ["Ardoise", "#94A3B8", "Texte discret sur fond sombre", "#0D1117"],
    ],
  },
} as const;

const STATUSES: Status[] = ["active", "confirming", "paid", "expired", "rejected"];

const TITLES = {
  en: ["Smartphone 128 GB", "Wireless headphones", "10-inch tablet", "Phone charger", "Backpack", "Running shoes"],
  fr: ["Smartphone 128 Go", "Écouteurs sans fil", "Tablette 10 pouces", "Chargeur de téléphone", "Sac à dos", "Chaussures de course"],
} as const;

const url = "https://demo.wax.pages.dev/";
const cap = DEFAULT_CAP_USDC;
const none = { policyPubkey: null, createTx: null, productId: "sample", reason: null, store: "demo", url } as const;
const pt = (price: number, at: string) => ({ price, at });

function sampleItems(lang: Lang): Item[] {
  const n = TITLES[lang];
  return [
    {
      ...none,
      key: "s1",
      title: n[0],
      purchasePrice: 18_200,
      purchasedAt: "2026-12-03T09:00:00Z",
      status: "active",
      startsAt: "2026-12-03T09:00:00Z",
      expiresAt: "2027-01-02T09:00:00Z",
      capUsdc: cap,
      prices: [pt(18_200, "2026-12-03T09:00:00Z"), pt(18_200, "2026-12-04T09:00:00Z"), pt(18_200, "2026-12-05T09:00:00Z")],
      lowestSeen: 18_200,
      drop: null,
      payout: null,
    },
    {
      ...none,
      key: "s2",
      title: n[1],
      purchasePrice: 3_900,
      purchasedAt: "2026-12-02T10:00:00Z",
      status: "active",
      startsAt: "2026-12-02T10:00:00Z",
      expiresAt: "2027-01-01T10:00:00Z",
      capUsdc: cap,
      prices: [
        pt(3_900, "2026-12-02T10:00:00Z"),
        pt(3_900, "2026-12-03T10:00:00Z"),
        pt(3_900, "2026-12-04T10:00:00Z"),
        pt(3_300, "2026-12-05T20:00:00Z"),
        pt(3_300, "2026-12-06T08:00:00Z"),
      ],
      lowestSeen: 3_300,
      drop: { price: 3_300, seenAt: "2026-12-05T20:00:00Z", payableAt: "2026-12-06T20:00:00Z" },
      payout: null,
    },
    {
      ...none,
      key: "s3",
      title: n[2],
      purchasePrice: 14_900,
      purchasedAt: "2026-11-20T11:00:00Z",
      status: "paid",
      startsAt: "2026-11-20T11:00:00Z",
      expiresAt: "2026-12-20T11:00:00Z",
      capUsdc: cap,
      prices: [pt(14_900, "2026-11-20T11:00:00Z"), pt(14_900, "2026-11-28T11:00:00Z"), pt(13_900, "2026-11-30T09:00:00Z"), pt(13_900, "2026-12-01T10:00:00Z")],
      lowestSeen: 13_900,
      drop: null,
      payout: { amountUsdc: 5_000_000, tx: null, paidAt: "2026-12-02T10:00:00Z" },
    },
    {
      ...none,
      key: "s4",
      title: n[3],
      purchasePrice: 2_900,
      purchasedAt: "2026-11-18T14:00:00Z",
      status: "paid",
      startsAt: "2026-11-18T14:00:00Z",
      expiresAt: "2026-12-18T14:00:00Z",
      capUsdc: cap,
      prices: [pt(2_900, "2026-11-18T14:00:00Z"), pt(2_900, "2026-11-24T14:00:00Z"), pt(2_660, "2026-11-26T09:00:00Z"), pt(2_660, "2026-11-27T10:00:00Z")],
      lowestSeen: 2_660,
      drop: null,
      payout: { amountUsdc: 2_400_000, tx: null, paidAt: "2026-11-28T10:00:00Z" },
    },
    {
      ...none,
      key: "s5",
      title: n[4],
      purchasePrice: 4_500,
      purchasedAt: "2026-10-20T08:00:00Z",
      status: "expired",
      startsAt: "2026-10-20T08:00:00Z",
      expiresAt: "2026-11-19T08:00:00Z",
      capUsdc: cap,
      prices: [pt(4_500, "2026-10-20T08:00:00Z"), pt(4_500, "2026-11-05T08:00:00Z"), pt(4_500, "2026-11-18T08:00:00Z")],
      lowestSeen: 4_500,
      drop: null,
      payout: null,
    },
    {
      ...none,
      key: "s6",
      title: n[5],
      purchasePrice: 6_400,
      purchasedAt: "2026-12-05T16:00:00Z",
      status: "rejected",
      reason: "price_mismatch",
      productId: null,
      startsAt: null,
      expiresAt: null,
      capUsdc: null,
      prices: [],
      lowestSeen: null,
      drop: null,
      payout: null,
    },
  ];
}

export default function DesignPreview() {
  const [lang, setLang] = useState<Lang>("en");
  const x = text[lang];
  const t = dashCopy[lang];
  const items = sampleItems(lang);
  const example = { paid: 50_000, lowest: 45_000 };

  return (
    <div className="app" lang={lang}>
      <header className="app-header">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
        <span className="badge">Beta</span>
        <div className="spacer" />
        <nav className="lang-switch inline" aria-label={t.switchLabel}>
          {LANGS.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </nav>
      </header>

      <main className="dash" id="main">
              <h1 style={{ fontSize: "clamp(2rem, 5vw, 3.2rem)", lineHeight: 1.1, margin: "1.5rem 0 0.75rem" }}>{x.title}</h1>
        <p className="muted" role="note">
          <strong>{x.notice}</strong>
        </p>

        <section aria-labelledby="d-colours">
          <h2 id="d-colours">{x.colours}</h2>
          <ul style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", padding: 0, listStyle: "none" }}>
            {x.swatches.map(([name, hex, use, fg]) => (
              <li
                key={hex}
                style={{
                  background: hex,
                  color: fg,
                  padding: "1rem",
                  borderRadius: 12,
                  boxShadow: "inset 0 0 0 1px rgba(13,17,23,0.12)",
                }}
              >
                <strong>{name}</strong>
                <br />
                <code>{hex}</code>
                <br />
                <small>{use}</small>
              </li>
            ))}
          </ul>
          <p className="muted">{x.rules}</p>
        </section>

        <section aria-labelledby="d-actions">
          <h2 id="d-actions">{x.actions}</h2>
          <p style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button type="button" className="btn">
              {x.primary}
            </button>
            <button type="button" className="btn btn-quiet">
              {x.secondary}
            </button>
          </p>
          <p style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "1.5rem" }}>
            {STATUSES.map((s) => (
              <span key={s} className={`status status-${s}`}>
                {t.status[s]}
              </span>
            ))}
          </p>
        </section>

        <section aria-labelledby="d-dash">
          <h2 id="d-dash">{x.dashboard}</h2>
          <div className="hero">
            <div className="hero-sum">
              <h1>{x.heroTitle}</h1>
              <Ledger
                paid={example.paid}
                lowest={example.lowest}
                payout={estimatePayout(example.paid - example.lowest, DEFAULT_CAP_USDC, CENTS_PER_USDC)}
                paidOut={7_400_000}
                caption={x.caption}
                lang={lang}
                t={t}
              />
            </div>
            <aside className="hero-side">
              <div className="side-box">
                <h2>{x.walletTitle}</h2>
                <p className="muted">{x.walletBody}</p>
                <p>{t.testUsdc}</p>
              </div>
            </aside>
          </div>
          <Purchases items={items} error={false} justPaid={[]} centsPerUsdc={CENTS_PER_USDC} lang={lang} t={t} />
          <Payouts items={items} lang={lang} t={t} />
        </section>
      </main>
    </div>
  );
}