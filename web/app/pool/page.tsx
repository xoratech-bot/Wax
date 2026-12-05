import type { Metadata } from "next";
import Link from "next/link";
import { loadPool, type PolicySummary, type PoolState } from "@/lib/pool";
import {
  formatDuration,
  formatPercent,
  formatUsdCents,
  formatUnixDate,
  formatUsdc,
} from "@/lib/money";
import { explorerUrl, PROGRAM_ID } from "@/lib/solana";
import AppNav, { SkipLink } from "../AppNav";
import { getLang } from "../i18n";
import { pageMetadata } from "../seo";
import type { Lang } from "../i18n-copy";
import Wordmark from "../Wordmark";
import LangSwitch from "./LangSwitch";
import { poolCopy, type PoolCopy } from "./copy";

// Read from devnet on every request, so a payout shows up on reload.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("pool", await getLang());
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const RECENT = 8;
const POOL_TIMEOUT_MS = 8_000; // the public devnet RPC can hang; show the error state instead

export default async function PoolPage() {
  const lang = await getLang();
  const t = poolCopy[lang];

  let data: Awaited<ReturnType<typeof loadPool>> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    data = await Promise.race([
      loadPool(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          console.error(`pool page: loadPool timed out after ${POOL_TIMEOUT_MS} ms`);
          resolve(null);
        }, POOL_TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    console.error("pool page:", e);
  } finally {
    clearTimeout(timer);
  }
  return (
    <div className="app" lang={lang}>
      <SkipLink lang={lang} />
      <header className="app-header">
        <Link href="/" className="wordmark-link" aria-label="Wax">
          <Wordmark />
        </Link>
        <span className="badge">Devnet</span>
        <AppNav lang={lang} current="pool" />
        <div className="spacer" />
        <LangSwitch lang={lang} label={lang === "fr" ? "Langue" : "Language"} />
      </header>

      <main className="dash" id="main">
        {!data ? (
          <section className="hero">
            <div className="hero-sum">
              <h1>{t.title}</h1>
              <p className="error" role="alert">
                {t.error}
              </p>
            </div>
          </section>
        ) : (
          <Pool pool={data.pool} policies={data.policies} lang={lang} t={t} />
        )}
      </main>
    </div>
  );
}

function Pool({
  pool,
  policies,
  lang,
  t,
}: {
  pool: PoolState;
  policies: PolicySummary[];
  lang: Lang;
  t: PoolCopy;
}) {
  const usdc = (micro: number) => formatUsdc(micro, lang);
  const ratio = pool.maxExposureRatioBps / 10_000;
  const pct = formatPercent(ratio, lang);
  const limit = Math.floor(pool.reserves * ratio);
  const room = Math.max(limit - pool.outstandingExposure, 0);
  const used = limit > 0 ? Math.min(pool.outstandingExposure / limit, 1) : 0;
  const more = pool.capUsdc > 0 ? Math.floor(room / pool.capUsdc) : 0;

  const count = (s: PolicySummary["status"]) => policies.filter((p) => p.status === s).length;
  const [active, paid, expired] = [count("active"), count("paid"), count("expired")];
  const resolved = paid + expired;

  const accounts: [string, string][] = [
    [t.accounts.program, PROGRAM_ID?.toBase58() ?? ""],
    [t.accounts.pool, pool.address],
    [t.accounts.vault, pool.vault],
    [t.accounts.mint, pool.usdcMint],
    [t.accounts.agent, pool.agent],
  ];

  const rules: [string, { label: string; body: string }][] = [
    ["1¢ = 10,000 micro-USDC", t.rules.conversion],
    [usdc(pool.capUsdc), t.rules.cap],
    [formatDuration(pool.policyDurationSecs, lang), t.rules.duration],
    [
      formatDuration(pool.minAttestationGapSecs, lang),
      // The gap is shortened on devnet for testing; say so next to the 24h rule on the front page.
      pool.minAttestationGapSecs < 86_400
        ? { ...t.rules.gap, body: `${t.rules.gap.body} ${t.gapDevnet}` }
        : t.rules.gap,
    ],
    [formatDuration(pool.claimGraceSecs, lang), t.rules.grace],
    [pct, t.rules.ratio],
  ];

  const time = new Date().toLocaleTimeString(lang === "fr" ? "fr-FR" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

  return (
    <>
      <section className="hero">
        <div className="hero-sum">
          <h1>{t.title}</h1>
          <p className="hero-lead">{t.lead}</p>
          <figure className="ledger">
            <dl>
              <div className="ledger-row">
                <dt>{t.limit(pct)}</dt>
                <dd>{usdc(limit)}</dd>
              </div>
              <div className="ledger-row">
                <dt>{t.promised}</dt>
                <dd>
                  <span className="ledger-op" aria-hidden="true">
                    −
                  </span>
                  {usdc(pool.outstandingExposure)}
                </dd>
              </div>
              <div className="ledger-row ledger-total ledger-total-usdc">
                <dt>{t.room}</dt>
                <dd>{usdc(room)}</dd>
              </div>
            </dl>
            <figcaption>
              <span className="ledger-usdc">
                {pool.capUsdc > 0 && more === 0 ? t.roomFull : t.roomCaption(more, usdc(pool.capUsdc))}
              </span>
              <span>{t.reserves(usdc(pool.reserves))}</span>
            </figcaption>
          </figure>
        </div>

        <aside className="hero-side">
          <div className="side-box">
            <h2>{t.usageTitle}</h2>
            <p>{t.usageBody(pct)}</p>
            <p className="usage-pct">{formatPercent(used, lang)}</p>
            <div
              className="meter"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(used * 100)}
              aria-valuetext={formatPercent(used, lang)}
              aria-label={t.usageTitle}
            >
              <span style={{ width: `${Math.max(used * 100, used > 0 ? 1.5 : 0)}%` }} />
            </div>
            <p className="side-note">{t.usageOf(usdc(pool.outstandingExposure), usdc(limit))}</p>
          </div>
        </aside>
      </section>

      <section className="pool-section" aria-labelledby="rules-title">
        <h2 id="rules-title">{t.rulesTitle}</h2>
        <dl className="rules">
          {rules.map(([value, rule]) => (
            <div key={rule.label}>
              <dt>{rule.label}</dt>
              <dd>
                <b>{value}</b>
                <span>{rule.body}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="pool-section" aria-labelledby="numbers-title">
        <h2 id="numbers-title">{t.numbersTitle}</h2>
        <dl className="ledger ledger-compact">
          <div className="ledger-row">
            <dt>{t.totalPolicies}</dt>
            <dd>{pool.policyCount}</dd>
          </div>
          <div className="ledger-row">
            <dt>{t.active}</dt>
            <dd>{active}</dd>
          </div>
          <div className="ledger-row">
            <dt>{t.paid}</dt>
            <dd>{paid}</dd>
          </div>
          <div className="ledger-row">
            <dt>{t.expired}</dt>
            <dd>{expired}</dd>
          </div>
          <div className="ledger-row">
            <dt>{t.totalPaid}</dt>
            <dd>{usdc(pool.totalPaid)}</dd>
          </div>
          <div className="ledger-row">
            <dt>{t.dropRate}</dt>
            <dd>{resolved > 0 ? formatPercent(paid / resolved, lang) : "—"}</dd>
          </div>
        </dl>
        <p className="pool-note">{resolved > 0 ? t.dropRateNote : t.dropRateNone}</p>
      </section>

      <section className="pool-section" aria-labelledby="recent-title">
        <h2 id="recent-title">{t.recentTitle}</h2>
        {policies.length === 0 ? (
          <p className="pool-note">{t.noPolicies}</p>
        ) : (
          <div className="table-wrap">
            <table className="policies">
              <thead>
                <tr>
                  <th scope="col">{t.col.date}</th>
                  <th scope="col" className="num">
                    {t.col.price}
                  </th>
                  <th scope="col" className="num hide-sm">
                    {t.col.cap}
                  </th>
                  <th scope="col">{t.col.status}</th>
                  <th scope="col" className="num">
                    {t.col.payout}
                  </th>
                  <th scope="col" className="hide-sm">
                    {t.col.link}
                  </th>
                </tr>
              </thead>
              <tbody>
                {policies.slice(0, RECENT).map((p) => (
                  <tr key={p.address}>
                    <td>{formatUnixDate(p.startTs, lang, "UTC")}</td>
                    <td className="num">{formatUsdCents(p.purchasePrice, lang)}</td>
                    <td className="num hide-sm">{usdc(p.capUsdc)}</td>
                    <td>
                      <span className={`status status-${p.status}`}>{t.status[p.status]}</span>
                    </td>
                    <td className={p.payoutUsdc > 0 ? "num payout" : "num muted"}>
                      {p.payoutUsdc > 0 ? usdc(p.payoutUsdc) : "—"}
                    </td>
                    <td className="hide-sm">
                      <a
                        href={explorerUrl("address", p.address)}
                        target="_blank"
                        rel="noreferrer"
                        translate="no"
                      >
                        {short(p.address)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pool-section" aria-labelledby="chain-title">
        <h2 id="chain-title">{t.chainTitle}</h2>
        <p className="pool-note">{t.chainBody}</p>
        <dl className="ledger ledger-compact accounts">
          {accounts.map(([label, address]) => (
            <div className="ledger-row" key={label}>
              <dt>{label}</dt>
              <dd>
                <a
                  href={explorerUrl("address", address)}
                  target="_blank"
                  rel="noreferrer"
                  translate="no"
                >
                  {short(address)}
                </a>
              </dd>
            </div>
          ))}
        </dl>
        <p className="pool-note">{t.readAt(time)}</p>
      </section>
    </>
  );
}
