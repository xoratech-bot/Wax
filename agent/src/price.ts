// Parse dollar amounts into integer cents. Stored prices are never floating point.
export function toUsdCents(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    const cents = Math.round(value * 100);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
  }
  if (typeof value !== 'string') return null;

  const match = value.trim().match(/^(?:USD\s*)?\$?\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?\s*(?:USD)?$/i);
  if (!match) return null;
  const cents = Number(match[1].replace(/,/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
