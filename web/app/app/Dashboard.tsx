"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useWallet } from "@solana/wallet-adapter-react";
import { getApiSession, onApiSessionChange, type ApiSession } from "@/lib/api";
import { itemName, loadItems, lowestPrice, type Item } from "@/lib/items";
import { DEFAULT_CAP_USDC, estimatePayout, formatUsdc, CENTS_PER_USDC } from "@/lib/money";
import { refreshDelay } from "@/lib/progress";
import { LANG_COOKIE, type Lang } from "../i18n-copy";
import AppNav, { SkipLink } from "../AppNav";
import Wordmark from "../Wordmark";
import { dashCopy } from "./copy";
import Ledger from "./Ledger";
import Payouts from "./Payouts";
import Purchases from "./Purchases";
import SignIn from "./SignIn";
import WalletBox from "./WalletBox";
import WalletButton from "./WalletButton";
import { useExtensionHandoff } from "./useExtensionHandoff";

const LANGS: Lang[] = ["fr", "en"];
const AskWax = dynamic(() => import("./AskWax"), { ssr: false });

// Shown before sign-in, and while there's nothing protected yet: a ₺1.299 pair of
// headphones that dropped to ₺1.149.
const EXAMPLE = { paid: 50_000, lowest: 45_000 };

export default function Dashboard({ initialLang, voiceEnabled }: { initialLang: Lang; voiceEnabled: boolean }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = dashCopy[lang];
  const { publicKey } = useWallet();
  const [session, setSession] = useState<ApiSession | null | undefined>(undefined);
  const { items, error, justPaid } = useItems(session?.user.id ?? null);
  const centsPerUsdc = CENTS_PER_USDC;
  useExtensionHandoff(session);

  useEffect(() => {
    setSession(getApiSession());
    return onApiSessionChange(() => setSession(getApiSession()));
  }, []);

  function choose(next: Lang) {
    setLang(next);
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  // The hero sum covers purchases that are (or were) protected.
  const counted = (items ?? []).filter((i) => i.status === "active" || i.status === "paid");
  const showExample = !session || counted.length === 0;
  const sum = showExample
    ? {
        paid: EXAMPLE.paid,
        lowest: EXAMPLE.lowest,
        payout: estimatePayout(EXAMPLE.paid - EXAMPLE.lowest, DEFAULT_CAP_USDC, centsPerUsdc),
      }
    : counted.reduce(
        (acc, i) => {
          const low = lowestPrice(i);
          acc.paid += i.purchasePrice;
          acc.lowest += Math.min(low, i.purchasePrice); // a price rise isn't a negative difference
          // Paid purchases count what was paid (paidOut below), not an estimate; active ones
          // only while the agent is confirming a drop (a dip that recovered pays nothing).
          if (i.status === "active" && i.drop) {
            acc.payout += estimatePayout(
              i.purchasePrice - i.drop.price,
              i.capUsdc ?? DEFAULT_CAP_USDC,
              centsPerUsdc,
            );
          }
          return acc;
        },
        { paid: 0, lowest: 0, payout: 0 },
      );

  const paidOut = showExample ? 0 : counted.reduce((n, i) => n + (i.payout?.amountUsdc ?? 0), 0);

  return (
    <div className="app" lang={lang}>
      <SkipLink lang={lang} />
      <header className="app-header">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
               <span className="badge">Beta</span>
        <AppNav lang={lang} current="app" />
        <div className="spacer" />
        <nav className="lang-switch inline" aria-label={t.switchLabel}>
          {LANGS.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => choose(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </nav>
        {/* Once connected, the header button shows the wallet and lets you disconnect. */}
        {publicKey && <WalletButton lang={lang} />}
      </header>

      <main className="dash" id="main">
        <section className="hero">
          <div className="hero-sum">
            <h1>{showExample ? t.heroSignedOut : t.heroSignedIn}</h1>
            <Ledger
              paid={sum.paid}
              lowest={sum.lowest}
              payout={sum.payout}
              paidOut={paidOut}
              caption={showExample ? t.example : t.across(counted.length)}
              lang={lang}
              t={t}
            />
          </div>
          <aside className="hero-side">
            {session === undefined ? (
              <div className="side-box">
                <p className="muted">{t.loading}</p>
              </div>
            ) : session === null ? (
              <SignIn lang={lang} t={t} />
            ) : (
              <WalletBox session={session} lang={lang} t={t} />
            )}
          </aside>
        </section>

        {session && (voiceEnabled ? (
          <AskWax
            key={session.user.id}
            session={session}
            items={items}
            error={error}
            justPaid={justPaid.map((i) => i.key)}
            centsPerUsdc={centsPerUsdc}
            lang={lang}
            t={t}
          />
        ) : (
          <Purchases
            items={items}
            error={error}
            justPaid={justPaid.map((i) => i.key)}
            centsPerUsdc={centsPerUsdc}
            lang={lang}
            t={t}
          />
        ))}
        {session && items && <Payouts items={items} lang={lang} t={t} />}
        <p className="sr-only" aria-live="polite">
          {justPaid.map((i) => t.payoutAnnounce(itemName(i, lang), formatUsdc(i.payout!.amountUsdc, lang))).join(" ")}
        </p>
      </main>
    </div>
  );
}

/**
 * The signed-in user's purchases: refreshed every 30 seconds, or every 10 while a drop is
 * being confirmed. `justPaid` holds the purchases paid since the previous load.
 */
function useItems(userId: string | null) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  const [justPaid, setJustPaid] = useState<Item[]>([]);
  const paidKeys = useRef<Set<string> | null>(null); // null until the first load
  useEffect(() => {
    setItems(null);
    setError(false);
    setJustPaid([]);
    paidKeys.current = null;
    if (!userId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      let delay = refreshDelay([]);
      try {
        const list = await loadItems();
        if (cancelled) return;
        setItems(list);
        setError(false);
        delay = refreshDelay(list);
        // Announce payouts that arrived while the page was open, not the ones already there.
        const paid = list.filter((i) => i.payout);
        const before = paidKeys.current;
        if (before) setJustPaid(paid.filter((i) => !before.has(i.key)));
        paidKeys.current = new Set(paid.map((i) => i.key));
      } catch (e) {
        console.error("loadItems", e);
        if (cancelled) return;
        setError(true);
      }
      timer = setTimeout(load, delay);
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId]);

  return { items, error, justPaid };
}

