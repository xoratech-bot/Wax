// Formatting helpers. Prices are integer USD cents.

const nf = {
  fr: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }),
  en: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }),
};

export function formatUSD(cents: number, lang: 'fr' | 'en' = 'fr'): string {
  return nf[lang].format(cents / 100);
}

/** Schema.org uses a dot decimal separator and no thousands separator. */
export function schemaPrice(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/** Affiliate tags from ?aff=…: short slugs only. */
export function cleanAffiliate(value: unknown): string | null {
  return typeof value === 'string' && /^[a-z0-9_-]{1,32}$/.test(value) ? value : null;
}

/** JSON for a <script type="application/ld+json"> tag, safe against "</script>" in strings. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** Percent below the starting price, rounded down (0 when not lower). */
export function discountPercent(price: number, basePrice: number): number {
  return price < basePrice ? Math.floor(((basePrice - price) * 100) / basePrice) : 0;
}

/** A path with the affiliate tag (and other query values) kept, e.g. withQuery('/', { aff, kategori }). */
export function withQuery(path: string, params: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
