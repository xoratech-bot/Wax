// Mock affiliate network rules (see affiliate.ts). Pure functions, no I/O, so they can be tested.
import type { AffiliateEvent, CommissionStatus, Order } from './types';

export const PARTNER = 'wax';
export const COMMISSION_BPS = 400; // 4%

/** 4% of the sale, in whole USD cents (rounded down). */
export function commissionFor(price: number): number {
  return Math.floor((price * COMMISSION_BPS) / 10_000);
}

/**
 * The next commission status for an order, or null if nothing changes. Pure, so it's easy to test.
 * - A Wax sale starts as `sale_pending`.
 * - A return while pending reverses it; undoing the return puts it back to pending.
 * - Once the return window has passed (or `force`), a pending commission is `confirmed`. Confirmed
 *   is final: that's what the return window is for.
 */
export function nextStatus(order: Order, current: CommissionStatus | null, nowMs: number, windowSecs: number, force = false): CommissionStatus | null {
  if (order.affiliate !== PARTNER) return null;
  const returned = order.status === 'returned';
  if (current === null) return returned ? null : 'sale_pending';
  if (current === 'reversed') return returned ? null : 'sale_pending';
  if (current === 'confirmed') return null;
  // sale_pending
  if (returned) return 'reversed';
  const age = (nowMs - Date.parse(order.created_at)) / 1000;
  return force || age >= windowSecs ? 'confirmed' : null;
}

/** Latest status per order (events are an append-only log). */
export function latestByOrder(events: AffiliateEvent[]): Map<string, AffiliateEvent> {
  const latest = new Map<string, AffiliateEvent>();
  for (const e of [...events].sort((a, b) => a.created_at.localeCompare(b.created_at))) latest.set(e.order_ref_hash, e);
  return latest;
}

