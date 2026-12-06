// Money formatting and payout estimates. Product prices are USD cents; USDC is micro-USDC.

const LOCALE = { fr: "fr-FR", en: "en-GB" } as const;
type Lang = keyof typeof LOCALE;

/**
 * USD cents per USDC for display estimates. One USDC tracks one US dollar.
 */
export const CENTS_PER_USDC = 100;
/** Pool default cap per policy, used before a policy exists (program/devnet.json, `capUsdc`). */
export const DEFAULT_CAP_USDC = 5_000_000;

/** USD cents → a localized USD amount. */
export const formatUsdCents = (cents: number, lang: Lang) =>
  (cents / 100).toLocaleString(LOCALE[lang], {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
  });

/** micro-USDC → a localized dollar amount ($5.00 / 5,00 $): 1 USDC is worth 1 US dollar. */
export const formatUsdc = (micro: number, lang: Lang) =>
  (micro / 1e6).toLocaleString(LOCALE[lang], {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
  });

/** The USD price drop converted to micro-USDC, up to the policy cap. */
export const estimatePayout = (dropUsdCents: number, capUsdc: number, centsPerUsdc = CENTS_PER_USDC) =>
  dropUsdCents <= 0 ? 0 : Math.min(Math.floor((dropUsdCents * 1e6) / centsPerUsdc), capUsdc);

/** A short date in the viewer's time zone unless `timeZone` is given. */
export const formatDate = (iso: string, lang: Lang, timeZone?: string) =>
  new Date(iso).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", timeZone });

const formatTime = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" });

/** A date and local time, always including the date. */
export const formatDateTime = (iso: string, lang: Lang) => `${formatDate(iso, lang)} ${formatTime(iso, lang)}`;

/** Show only the local time today; otherwise include the date. */
export function formatWhen(iso: string, lang: Lang, now = Date.now()) {
  return new Date(iso).toDateString() === new Date(now).toDateString()
    ? formatTime(iso, lang)
    : formatDateTime(iso, lang);
}

/** Convert seconds to a localized duration. */
export function formatDuration(secs: number, lang: Lang) {
  const units: [number, string, string, string, string][] = [
    [86_400, "jour", "jours", "day", "days"],
    [3_600, "heure", "heures", "hour", "hours"],
    [60, "minute", "minutes", "minute", "minutes"],
    [1, "seconde", "secondes", "second", "seconds"],
  ];
  const [size, fr1, fr, en1, en] =
    units.find(([s]) => secs >= (s === 86_400 ? 2 * s : s) && secs % s === 0) ?? units[3];
  const n = secs / size;
  if (lang === "fr") return `${n} ${n === 1 ? fr1 : fr}`;
  return `${n} ${n === 1 ? en1 : en}`;
}

/** Format a ratio as a percentage. */
export const formatPercent = (ratio: number, lang: Lang) =>
  ratio.toLocaleString(LOCALE[lang], { style: "percent", maximumFractionDigits: 0 });

/** Format Unix seconds as a localized date. */
export const formatUnixDate = (secs: number, lang: Lang, timeZone?: string) =>
  formatDate(new Date(secs * 1000).toISOString(), lang, timeZone);
