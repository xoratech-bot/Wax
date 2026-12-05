// Demo affiliate network: it records sales that came through a Wax link (?aff=wax), holds the
// commission during the store's return window, then confirms it, or reverses it if the order is
// returned. Each status change is reported to Wax as a row in `affiliate_events`, which is
// what a real network's webhook would deliver.
import 'server-only';
import { createHash } from 'node:crypto';
import { db } from './db';
import { PARTNER, commissionFor, latestByOrder, nextStatus } from './commission';
import type { AffiliateEvent, Order } from './types';

/** The demo store's return window. Real stores use 14 days; the demo uses minutes. */
export function returnWindowSecs(): number {
  const v = Number(process.env.AFFILIATE_RETURN_WINDOW_SECS);
  return Number.isFinite(v) && v >= 0 ? v : 120;
}

/** Same as the extension and the API policy request: sha256("demo:" + order no). */
export function orderRefHash(orderNo: string): string {
  return createHash('sha256').update(`demo:${orderNo}`, 'utf8').digest('hex');
}

/** Brings the network's view of these orders up to date; returns the latest event per order no. */
export async function syncOrders(orders: Order[], opts: { force?: boolean } = {}): Promise<Map<string, AffiliateEvent>> {
  const ours = orders.filter((o) => o.affiliate === PARTNER);
  const latest = latestByOrder(await db().affiliateEvents(ours.map((o) => orderRefHash(o.order_no))));
  const out = new Map<string, AffiliateEvent>();
  for (const o of ours) {
    const ref = orderRefHash(o.order_no);
    let current = latest.get(ref) ?? null;
    const next = nextStatus(o, current?.status ?? null, Date.now(), returnWindowSecs(), opts.force);
    if (next) {
      current = {
        order_ref_hash: ref,
        store: 'demo',
        sale_amount: o.price,
        commission: commissionFor(o.price),
        currency: 'USD',
        status: next,
        created_at: new Date().toISOString(),
      };
      await db().insertAffiliateEvent(current);
    }
    if (current) out.set(o.order_no, current);
  }
  return out;
}
