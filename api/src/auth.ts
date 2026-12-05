import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const CODE_TTL_SECONDS = 10 * 60;
export const MAX_CODE_ATTEMPTS = 5;

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const value = email.trim().toLowerCase();
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
}

export function makeEmailCode(): string {
  return randomInt(10_000_000, 100_000_000).toString();
}

export function hashEmailCode(email: string, code: string, pepper: string): Buffer {
  return createHmac('sha256', pepper).update(`${email}\0${code}`).digest();
}

export function hashSecret(value: string, pepper: string): Buffer {
  return createHmac('sha256', pepper).update(value).digest();
}

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function constantTimeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
