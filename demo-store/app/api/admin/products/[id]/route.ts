import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/auth';
import { db } from '@/lib/db';

// Admin price change. Body: { "price": <integer USD cents> }
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const price = body?.price;
  if (!Number.isSafeInteger(price) || price <= 0 || price > 100_000_000) {
    return NextResponse.json({ error: 'price must be a positive integer in USD cents' }, { status: 400 });
  }
  const product = await db().setPrice(id, price);
  if (!product) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json(product);
}
