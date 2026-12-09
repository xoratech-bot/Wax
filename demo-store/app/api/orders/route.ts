import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { placeOrder } from '@/lib/db';
import { cleanAffiliate } from '@/lib/format';
import { getLang } from '@/lib/i18n';
import { copy } from '@/lib/i18n-copy';

// Checkout price always comes from the database, not the submitted form.
export async function POST(req: Request) {
  const form = await req.formData();
  const slug = String(form.get('slug') ?? '');
  // The tag from the page, else the attribution cookie set by proxy.ts.
  const aff = cleanAffiliate(form.get('aff')) ?? cleanAffiliate((await cookies()).get('aff')?.value);

  const order = /^[a-z0-9-]{1,80}$/.test(slug) ? await placeOrder(slug, aff) : null;
  if (!order) {
    const lang = await getLang();
    return NextResponse.json({ error: copy[lang].outOfStock }, { status: 404 });
  }

    // 303: the browser follows with a GET to the confirmation page. The address is relative on
  // purpose: behind a phone or a proxy, the server's own host name (0.0.0.0) is not reachable.
  return new NextResponse(null, { status: 303, headers: { Location: `/orders/${order.order_no}` } });
}
