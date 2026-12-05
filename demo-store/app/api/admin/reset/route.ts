import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/auth';
import { db } from '@/lib/db';

// Put every product back at its starting price (between demo rehearsals).
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await db().resetPrices();
  return NextResponse.json(await db().listProducts());
}
