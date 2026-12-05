// Admin access for the price slider. One shared password from ADMIN_PASSWORD (env only).
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE = 'dm_admin';

function token(password: string): string {
  return createHmac('sha256', password).update('demo-store-admin').digest('hex');
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function adminConfigured(): boolean {
  return !!process.env.ADMIN_PASSWORD;
}

/** Cookie value for a correct password, or null. */
export function loginToken(password: string): string | null {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !same(password, expected)) return null;
  return token(expected);
}

export async function isAdmin(): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!value && same(value, token(expected));
}
