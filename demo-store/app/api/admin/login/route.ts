import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, loginToken } from '@/lib/auth';

export async function POST(req: Request) {
  const form = await req.formData();
  const token = loginToken(String(form.get('password') ?? ''));
  const res = NextResponse.redirect(new URL(token ? '/admin' : '/admin?error=1', req.url), 303);
  if (token) {
    res.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: new URL(req.url).protocol === 'https:',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return res;
}
