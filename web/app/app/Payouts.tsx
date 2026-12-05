import { itemName, type Item } from "@/lib/items";
import { formatDate, formatUsdc } from "@/lib/money";
import { explorerUrl } from "@/lib/solana";
import type { Lang } from "../i18n-copy";
import type { DashCopy } from "./copy";

/** Every payout, newest first, as receipt lines. Shown once there is at least one. */
export default function Payouts({ items, lang, t }: { items: Item[]; lang: Lang; t: DashCopy }) {
  const when = (i: Item) => i.payout?.paidAt ?? i.purchasedAt;
  const paid = items.filter((i) => i.payout).sort((a, b) => Date.parse(when(b)) - Date.parse(when(a)));
  if (paid.length === 0) return null;

  return (
    <section className="payouts" aria-labelledby="payouts-title">
      <h2 id="payouts-title">{t.payoutsTitle}</h2>
      <ul>
        {paid.map((i) => (
          <li key={i.key} className="payout-line">
            <span className="payout-date">{formatDate(when(i), lang)}</span>
            <span className="payout-name">
              <span>{itemName(i, lang)}</span>
            </span>
            <span className="payout-amount">{formatUsdc(i.payout!.amountUsdc, lang)}</span>
            {i.payout!.tx ? (
              <a className="payout-tx" href={explorerUrl("tx", i.payout!.tx)} target="_blank" rel="noreferrer">
                {t.payoutLink}
              </a>
            ) : (
              <span className="payout-tx" />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
