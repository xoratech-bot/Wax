// Payout notifications: which confirmed claims are new since the last check, and what to say.
// Used by background.js (notifications) and popup.js (paid amounts in the list).

export const SEEN_KEY = 'seenPayouts';
export const DASHBOARD_URL = 'https://wax.pages.dev/app';
export const explorerTx = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

/**
 * Claims not seen before. The first check for a user only remembers what's already there, so
 * installing the extension or signing in doesn't replay old payouts.
 * @param {{ id: number }[]} claims
 * @param {{ user: string, ids: number[] } | undefined} seen what was stored last time
 * @returns {{ fresh: object[], seen: { user: string, ids: number[] } }}
 */
export function newPayouts(claims, seen, user) {
  const ids = claims.map((c) => c.id);
  if (!seen || seen.user !== user) return { fresh: [], seen: { user, ids } };
  const known = new Set(seen.ids);
  const fresh = claims.filter((c) => !known.has(c.id));
  // Keep the newest 50 ids: enough to never re-notify, small enough for storage.
  return { fresh, seen: { user, ids: [...new Set([...ids, ...seen.ids])].slice(0, 50) } };
}

/** "1,85" / "1.85": USDC to two decimals, rounded down so we never overstate a payout. */
export function formatUsdc(micro, lang) {
  const n = Math.floor(micro / 1e4) / 100;
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

/** A readable product name: the stored title, else the URL's last path segment. */
export function productLabel(claim) {
  if (claim.title) return claim.title;
  try {
    const slug = decodeURIComponent(new URL(claim.productUrl).pathname.split('/').pop() ?? '');
    return slug.replace(/\.html?$/, '').replace(/-p-\d+$/, '').replace(/-/g, ' ') || null;
  } catch {
    return null;
  }
}

/** Notification title and text in the user's language. Payout prices are USD cents. */
export function payoutMessage(claim, t, lang, formatUsdCents) {
  const usdc = formatUsdc(claim.amountUsdc, lang);
  const drop = claim.purchasePrice != null && claim.paidOnPrice != null ? claim.purchasePrice - claim.paidOnPrice : null;
  const name = productLabel(claim) ?? t.product;
  return {
    title: t.paidTitle(usdc),
    message: drop > 0 ? t.paidBody(name, formatUsdCents(drop, lang)) : t.paidBodyNoDrop(name),
  };
}
