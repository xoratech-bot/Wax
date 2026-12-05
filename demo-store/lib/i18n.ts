// Server side of the language switch (same rule as web/app/i18n.ts).
import 'server-only';
import { cookies, headers } from 'next/headers';
import { LANG_COOKIE, resolveLang, type Lang } from './i18n-copy';

/** The visitor's choice from the cookie, else French when preferred by the browser, else English. */
export async function getLang(): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  const accept = (await headers()).get('accept-language') ?? '';
  return resolveLang(saved, accept);
}
