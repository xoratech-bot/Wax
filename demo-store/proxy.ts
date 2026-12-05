import { NextResponse, type NextRequest } from 'next/server';

// Affiliate attribution: arriving through a Wax link (?aff=wax) sets a 30-day cookie, so
// the sale still counts if the buyer browses around before checking out. Same rule as cleanAffiliate.
export function proxy(req: NextRequest) {
  const res = NextResponse.next();
  const aff = req.nextUrl.searchParams.get('aff');
  if (aff && /^[a-z0-9_-]{1,32}$/.test(aff)) {
    res.cookies.set('aff', aff, { maxAge: 30 * 24 * 3600, path: '/', sameSite: 'lax', httpOnly: true });
  }
  return res;
}

export const config = { matcher: ['/((?!api|_next|favicon|.*\\..*).*)'] };
