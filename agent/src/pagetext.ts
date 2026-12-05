// Turns a product page into a short text excerpt for the LLM fallback: the title, price-related
// meta tags, and visible text around dollar amounts. Keeps the model's input small (cheap and
// focused) and gives us the exact text to verify the model's answer against.
import { decodeEntities } from './jsonld.js';

export const MAX_EXCERPT_CHARS = 6000;
const WINDOW = 120; // characters of context on each side of a price
const MAX_SNIPPETS = 25;

// "$389.00", "$1,299", "USD 2,400.00"
const PRICE_RE = /(?:\$\s?\d[\d,.]*|\bUSD\s?\d[\d,.]*)/gi;

export function visibleText(html: string): string {
  const withoutCode = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|p|div|li|tr|h[1-6]|span|td|th|section|article)\b[^>]*>/gi, ' ');
  return decodeEntities(withoutCode.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function metaContent(html: string, names: string[]): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = tag.match(/(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1];
    if (key && content && names.includes(key)) out.push(`${key}: ${decodeEntities(content)}`);
  }
  return out;
}

export type Excerpt = { text: string; title: string | null };

export function pageExcerpt(html: string): Excerpt {
  const title =
    metaContent(html, ['og:title'])[0]?.replace(/^og:title: /, '') ??
    decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim() ??
    null;
  const h1 = visibleText(html.match(/<h1\b[\s\S]*?<\/h1>/i)?.[0] ?? '');
  const metas = metaContent(html, [
    'og:price:amount', 'og:price:currency', 'product:price:amount', 'product:price:currency', 'price', 'pricecurrency', 'availability',
  ]);

  const text = visibleText(html);
  const snippets: string[] = [];
  let lastEnd = -1;
  for (const m of text.matchAll(PRICE_RE)) {
    if (snippets.length >= MAX_SNIPPETS) break;
    const start = Math.max(0, m.index! - WINDOW);
    const end = Math.min(text.length, m.index! + m[0].length + WINDOW);
    if (start <= lastEnd && snippets.length) {
      snippets[snippets.length - 1] += text.slice(lastEnd, end); // merge overlapping windows
    } else {
      snippets.push(text.slice(start, end));
    }
    lastEnd = end;
  }

  const parts = [
    `TITLE: ${title || '(none)'}`,
    h1 && h1 !== title ? `H1: ${h1}` : '',
    metas.length ? `META:\n${metas.join('\n')}` : '',
    `TEXT AROUND PRICES:\n${snippets.map((s) => `… ${s} …`).join('\n') || '(no dollar amounts found)'}`,
  ].filter(Boolean);

  return { text: parts.join('\n\n').slice(0, MAX_EXCERPT_CHARS), title: title || null };
}
