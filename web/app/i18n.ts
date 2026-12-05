// Server side of the language switch: which language to render (see i18n-copy.ts).
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, resolveLang, type Lang } from "./i18n-copy";

/** Use the saved choice, then the browser's French preference, otherwise default to English. */
export async function getLang(): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  const accept = (await headers()).get("accept-language") ?? "";
  return resolveLang(saved, accept);
}
