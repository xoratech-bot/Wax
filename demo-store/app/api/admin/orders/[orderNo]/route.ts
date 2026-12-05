import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/auth';
import { syncOrders } from '@/lib/affiliate';
import { db } from '@/lib/db';

// Mark an order returned (or undo). The mock affiliate network reverses a pending commission on a
// return. Body { "confirm": true } instead ends the return window now (for the live demo).
export async function PATCH(req: Request, { params }: { params: Promise<{ orderNo: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { orderNo } = await params;
  const body = await req.json().catch(() => null);
  if (body?.confirm === true) {
    const order = await db().getOrder(orderNo);
    if (!order) return NextResponse.json({ error: 'not found' }, { status: 404 });
    const commission = (await syncOrders([order], { force: true })).get(orderNo) ?? null;
    return NextResponse.json({ ...order, commission });
  }
  const status = body?.status;
  if (status !== 'placed' && status !== 'returned') {
    return NextResponse.json({ error: 'status must be "placed" or "returned"' }, { status: 400 });
  }
  const order = await db().setOrderStatus(orderNo, status);
  if (!order) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const commission = (await syncOrders([order])).get(orderNo) ?? null;
  return NextResponse.json({ ...order, commission });
}
