// Polite HTTP: robots.txt check, per-origin delay, timeouts. Never throws for HTTP errors.
import { createRequire } from 'node:module';

// robots-parser is CommonJS and its types don't line up with ESM default imports.
const robotsParser = createRequire(import.meta.url)('robots-parser') as (url: string, contents: string) => Robots;

const USER_AGENT =
  process.env.USER_AGENT ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const ROBOTS_AGENT = 'WaxBot'; // matched against robots.txt groups; falls back to "*"
const TIMEOUT_MS = 20_000;

export type FetchResult =
  | { ok: true; status: number; html: string }
  | { ok: false; stage: 'robots' | 'http'; status: number | null; error: string };

export type Robots = { isAllowed(url: string, ua?: string): boolean | undefined; getCrawlDelay(ua?: string): number | undefined };
const robotsCache = new Map<string, Promise<Robots | 'unavailable'>>();

async function robotsFor(origin: string): Promise<Robots | 'unavailable'> {
  if (!robotsCache.has(origin)) {
    robotsCache.set(
      origin,
      (async () => {
        const robotsUrl = `${origin}/robots.txt`;
        try {
          const res = await fetch(robotsUrl, { headers: headers(), signal: AbortSignal.timeout(TIMEOUT_MS) });
          if (res.status === 404 || res.status === 410) return robotsParser(robotsUrl, ''); // no robots.txt = allow all
          if (res.ok) return robotsParser(robotsUrl, await res.text());
        } catch {
          // fall through: unreachable this time
        }
        return 'unavailable';
      })(),
    );
  }
  return robotsCache.get(origin)!;
}

/** Seconds to wait between requests to this origin: robots.txt Crawl-delay, or random 2–5s. */
export async function delayFor(origin: string): Promise<number> {
  const robots = await robotsFor(origin);
  const crawlDelay = robots === 'unavailable' ? undefined : robots.getCrawlDelay(ROBOTS_AGENT);
  const jitter = 2 + Math.random() * 3;
  return Math.max(jitter, crawlDelay ?? 0);
}

export async function politeFetch(url: string): Promise<FetchResult> {
  const origin = new URL(url).origin;
  const robots = await robotsFor(origin);
  if (robots === 'unavailable') return { ok: false, stage: 'robots', status: null, error: 'robots.txt unavailable' };
  if (robots.isAllowed(url, ROBOTS_AGENT) === false) return { ok: false, stage: 'robots', status: null, error: 'disallowed by robots.txt' };

  try {
    const res = await fetch(url, { headers: headers(), redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { ok: false, stage: 'http', status: res.status, error: `HTTP ${res.status}` };
    return { ok: true, status: res.status, html: await res.text() };
  } catch (e) {
    return { ok: false, stage: 'http', status: null, error: (e as Error).message };
  }
}

function headers(): Record<string, string> {
  return {
    'User-Agent': USER_AGENT,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
  };
}

export const sleep = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1000));
