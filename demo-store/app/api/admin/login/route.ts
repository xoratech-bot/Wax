import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, loginToken } from '@/lib/auth';

export async function POST(req: Request) {
  const form = await req.formData();
  const token = loginToken(String(form.get('password') ?? ''));
  const res = new NextResponse(null, { status: 303, headers: { Location: token ? '/admin' : '/admin?error=1' } });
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
