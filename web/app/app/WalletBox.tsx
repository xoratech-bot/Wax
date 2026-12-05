"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { loadWallet, saveWallet as saveWalletApi, signOutApi, type ApiSession } from "@/lib/api";
import { rememberSignOut } from "@/lib/extension";
import { explorerUrl, USDC_MINT } from "@/lib/solana";
import type { Lang } from "../i18n-copy";
import type { DashCopy } from "./copy";
import { usePollarWallet, type PollarWallet } from "./PollarWallet";
import WalletButton from "./WalletButton";

const REFRESH_MS = 10_000;

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * Where payouts go: the connected wallet, its test USDC balance, and the saved payout wallet.
 * The wallet is Phantom/Solflare when one is connected, else the user's Pollar wallet (§13).
 * Payouts go to the saved wallet, so once one is saved it is shown even when no wallet is
 * connected in this browser, and the ways to connect one sit behind "Change wallet".
 */
export default function WalletBox({
  session,
  lang,
  t,
}: {
  session: ApiSession;
  lang: Lang;
  t: DashCopy;
}) {
  const { connection } = useConnection();
  const { publicKey: adapterKey, wallet: adapter } = useWallet();
  const adapterName = adapter?.adapter.name ?? null; // "Phantom", "Solflare", ...
  const pollar = usePollarWallet();
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const pollarOwner = usePollarOwner(pollar, session.user.id, saved);
  const pollarWallet = pollarOwner === "mine" ? (pollar?.address ?? null) : null;
  const adapterWallet = adapterKey?.toBase58() ?? null;
  const live = adapterWallet ?? pollarWallet; // connected in this browser right now
  const wallet = live ?? (saved || null); // the wallet shown: the live one, else the saved one
  const fromPollar = !adapterWallet && pollarWallet !== null;
  // Signed in to Pollar, wallet still being made (or failed): its progress is in the choices.
  const pollarPending = !!pollar?.signedIn && pollarOwner === "mine" && !pollar.address;
  const [changing, setChanging] = useState(false);
  const showChoices = !live && (!saved || changing || pollarPending);
  const publicKey = useMemo(() => (wallet ? new PublicKey(wallet) : null), [wallet]);
  const [usdc, setUsdc] = useState<number | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null); // balances; cleared by each good poll
  const [saveError, setSaveError] = useState<string | null>(null);

  // The payout wallet saved on the user row (the extension writes the same column).
  useEffect(() => {
    let cancelled = false;
    loadWallet().then(({ wallet_address }) => {
      if (!cancelled) setSaved(wallet_address);
    }).catch((error) => {
      console.warn("load wallet", error);
      if (!cancelled) setSaveError(t.saveWalletFailed);
    });
    return () => { cancelled = true; };
  }, [session.user.id, t.saveWalletFailed]);

  // Balances, polled so a payout shows up without a reload.
  useEffect(() => {
    setUsdc(null);
    setSol(null);
    setError(null); // a balance error belongs to the wallet it was for
    if (!publicKey) return;
    let cancelled = false;
    const load = async () => {
      try {
        const lamports = await connection.getBalance(publicKey);
        let micro = 0;
        if (USDC_MINT) {
          const ata = getAssociatedTokenAddressSync(USDC_MINT, publicKey);
          // No token account yet means a balance of 0.
          if (await connection.getAccountInfo(ata)) {
            micro = Number((await connection.getTokenAccountBalance(ata)).value.amount);
          }
        }
        if (!cancelled) {
          setSol(lamports / LAMPORTS_PER_SOL);
          setUsdc(micro);
          setError(null);
        }
      } catch {
        if (!cancelled) setError(t.balancesError);
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [connection, publicKey, t.balancesError]);

  const saveWallet = async (address: string) => {
    try {
      await saveWalletApi(address);
      setSaveError(null);
      setSaved(address);
      setJustSaved(true);
      setChanging(false);
    } catch (error) {
      console.error("save wallet", error);
      setSaveError(t.saveWalletFailed);
    }
  };

  // The first wallet connected becomes the payout wallet without another click. Replacing a
  // saved one stays a choice (the notice below), since it changes where new payouts go.
  const autoSaved = useRef<string | null>(null);
  useEffect(() => {
    if (!live || saved !== null || autoSaved.current === live) return;
    autoSaved.current = live;
    saveWallet(live);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, saved]);

  const fmt = (n: number, digits: number) =>
    n.toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });

  return (
    <div className="side-box">
      <h2>{t.walletTitle}</h2>
      {showChoices || !wallet ? (
        <>
          <p>{pollar ? t.connectChoose : t.connectBody}</p>
          {saved && <p className="side-note">{t.payoutSaved(short(saved))}</p>}
          <div className="wallet-choices">
            <section className="wallet-choice" aria-labelledby="choice-have">
              <h3 id="choice-have">{t.choiceHaveTitle}</h3>
              {pollar && <p>{t.choiceHaveBody}</p>}
              <div className="side-action">
                <WalletButton lang={lang} />
              </div>
            </section>
            {pollar && (
              <section className="wallet-choice" aria-labelledby="choice-new">
                <h3 id="choice-new">{t.choiceNewTitle}</h3>
                {!pollar.signedIn ? (
                  <>
                    <p>{t.choiceNewBody}</p>
                    <button
                      type="button"
                      className="btn wallet-choice-btn"
                      onClick={() => {
                        claimPollar(session.user.id);
                        pollar.openLogin();
                      }}
                    >
                      {t.pollarCreate}
                    </button>
                  </>
                ) : (
                  pollarOwner === "mine" && (
                    <>
                      <p role={pollar.failed ? "alert" : undefined}>
                        {pollar.failed ? t.pollarFailed : t.pollarCreating}
                      </p>
                      <p className="side-pollar-actions">
                        {pollar.failed && (
                          <button type="button" className="btn btn-small btn-ghost" onClick={pollar.retry}>
                            {t.pollarRetry}
                          </button>
                        )}
                        <button type="button" className="link-button" onClick={pollar.logout}>
                          {t.pollarSignOut}
                        </button>
                      </p>
                    </>
                  )
                )}
              </section>
            )}
          </div>
          {changing && saved && (
            <button type="button" className="link-button" onClick={() => setChanging(false)}>
              {t.walletKeep}
            </button>
          )}
        </>
      ) : (
        <>
          <a
            className="wallet-addr"
            href={explorerUrl("address", wallet)}
            target="_blank"
            rel="noreferrer"
            translate="no"
          >
            {short(wallet)}
          </a>
          <p className={fromPollar ? "wallet-kind wallet-kind-pollar" : "wallet-kind"}>
            {!live ? t.kindSaved : fromPollar ? t.kindPollar : t.kindAdapter(adapterName ?? "Solana")}
          </p>
          <p className="balance" aria-live="polite">
            <b>{usdc === null ? "…" : fmt(usdc / 1e6, 2)}</b> {t.testUsdc}
            <span className="balance-sol">{sol === null ? "" : `${fmt(sol, 3)} SOL`}</span>
          </p>
          {live && saved !== undefined && saved !== live && (
            <div className="side-notice">
              <p>{saved ? t.payoutDifferent : t.payoutMissing}</p>
              <button type="button" className="btn btn-small" onClick={() => saveWallet(live)}>
                {saved ? t.payoutSwitch : t.payoutSave}
              </button>
            </div>
          )}
          <p className="side-note" aria-live="polite">
            {justSaved && saved === wallet ? t.payoutSavedNow : ""}
          </p>
          {fromPollar && pollar && (
            <div className="side-pollar">
              <p>{t.pollarSource}</p>
              <p className="side-pollar-actions">
                <button type="button" className="btn btn-small btn-ghost" onClick={pollar.openSend}>
                  {t.pollarSend}
                </button>
                <button type="button" className="link-button" onClick={pollar.logout}>
                  {t.pollarSignOut}
                </button>
              </p>
              <p className="side-note">{t.pollarCashout}</p>
            </div>
          )}
          {!live && (
            <button type="button" className="link-button" onClick={() => setChanging(true)}>
              {t.walletChange}
            </button>
          )}
        </>
      )}
      {(saveError ?? error) && (
        <p className="error" role="alert">
          {saveError ?? error}
        </p>
      )}
      <p className="side-account">
        <span>{session.user.email}</span>
        <button type="button" className="link-button" onClick={() => {
            rememberSignOut(); // the extension's account doesn't sign the dashboard back in (§7)
            pollar?.logout(); // the next account on this browser mustn't get this Pollar wallet
            void signOutApi().catch((error) => console.error("sign out", error));
          }}
        >
          {t.signOut}
        </button>
      </p>
    </div>
  );
}

// Which Wax account opened the Pollar session in this browser. Pollar keeps its session
// on its own, so without this a second account here would be offered the first one’s wallet.
const POLLAR_OWNER_KEY = "wax:pollar-user";

function claimPollar(userId: string) {
  try {
    localStorage.setItem(POLLAR_OWNER_KEY, userId);
  } catch {
    // storage blocked: the session check below then signs Pollar out
  }
}

function readPollarOwner(): string | null {
  try {
    return localStorage.getItem(POLLAR_OWNER_KEY);
  } catch {
    return null;
  }
}

/**
 * "mine" when this account opened the Pollar session, or when the session's wallet is this
 * account's saved payout wallet (a session opened elsewhere, e.g. from the extension). A session
 * that is someone else's is ended. `saved` is undefined until the user row has loaded.
 */
function usePollarOwner(
  pollar: PollarWallet | null,
  userId: string,
  saved: string | null | undefined,
): "mine" | "none" {
  const claimed = readPollarOwner() === userId;
  const savedMatch = !!pollar?.address && pollar.address === saved;
  const mine = !!pollar?.signedIn && (claimed || savedMatch);
  // Decide "someone else's" only with the facts in: the saved wallet and the session's address.
  const stranger = !!pollar?.signedIn && !mine && saved !== undefined && !!pollar.address;
  useEffect(() => {
    if (mine && !claimed) claimPollar(userId);
    if (stranger) pollar?.logout();
  }, [mine, claimed, stranger, pollar, userId]);
  return mine ? "mine" : "none";
}
