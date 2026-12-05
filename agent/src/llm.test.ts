import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractWithLlm, llmConfigFromEnv, GEMINI_OPENAI_BASE, type LlmConfig } from './llm.js';
import { pageExcerpt } from './pagetext.js';
import { decodeEntities } from './jsonld.js';

const PAGE = `<!doctype html><html><head>
<title>Everyday Travel Backpack</title>
<script>var price = "$999.00"; window.tracking = {}</script>
<style>.price { color: red }</style>
</head><body>
<h1 id="title"><span>Everyday Travel Backpack</span></h1>
<div id="price"><span class="current">$389.00</span></div>
<div>List price: <s>$449.00</s></div>
<div>Free delivery this week</div>
<div>In stock</div><button>Add to cart</button>
<div>Accessories from $19.99</div>
</body></html>`;

type Call = { url: string; body: any; auth: string | null };

function fakeModel(reply: unknown, opts: { status?: number; throws?: boolean } = {}) {
  const calls: Call[] = [];
  const fakeFetch: typeof globalThis.fetch = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') });
    if (opts.throws) throw new Error('getaddrinfo ENOTFOUND');
    const content = typeof reply === 'string' ? reply : JSON.stringify(reply);
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: opts.status ?? 200 });
  }) as typeof fetch;
  const cfg: LlmConfig = { baseUrl: 'https://llm.test/v1', apiKey: 'key-123', model: 'test-model', fetch: fakeFetch };
  return { cfg, calls };
}

test('excerpt removes scripts and styles while retaining USD price context', () => {
  const excerpt = pageExcerpt(PAGE);
  assert.match(excerpt.text, /^TITLE: Everyday Travel Backpack/);
  assert.ok(excerpt.text.includes('$389.00'));
  assert.ok(!excerpt.text.includes('$999.00'), 'script content is excluded');
  assert.ok(!excerpt.text.includes('color: red'));
  assert.ok(excerpt.text.includes('Free delivery this week'));
  assert.ok(excerpt.text.length < 2000);
});

test('decodeEntities handles named and numeric entities', () => {
  assert.equal(decodeEntities('Brand&#39;s &amp; travel&nbsp;pack &#x26; more'), "Brand's & travel pack & more");
});

test('accepts a price copied verbatim from the page and computes USD cents', async () => {
  const { cfg, calls } = fakeModel({ found: true, price_text: '$389.00', in_stock: true, title: 'Everyday Backpack' });
  const result = await extractWithLlm(PAGE, cfg);
  assert.deepEqual(result, { ok: true, price: { price: 38900, currency: 'USD', inStock: true, seller: null, title: 'Everyday Backpack' } });

  const call = calls[0];
  assert.equal(call.url, 'https://llm.test/v1/chat/completions');
  assert.equal(call.auth, 'Bearer key-123');
  assert.equal(call.body.model, 'test-model');
  assert.equal(call.body.temperature, 0);
  assert.equal(call.body.messages[0].role, 'system');
  assert.ok(call.body.messages[1].content.includes('$389.00'));
  assert.ok(call.body.messages[1].content.length < 2000);
});

test('rejects invented or reformatted prices and missing USD markers', async () => {
  assert.deepEqual(
    await extractWithLlm(PAGE, fakeModel({ found: true, price_text: '$349.00' }).cfg),
    { ok: false, reason: 'price_text not found verbatim on page' },
  );
  assert.equal((await extractWithLlm(PAGE, fakeModel({ found: true, price_text: '$389' }).cfg)).ok, false);
  assert.deepEqual(
    await extractWithLlm(PAGE, fakeModel({ found: true, price_text: '389.00' }).cfg),
    { ok: false, reason: 'price_text has no USD marker' },
  );
  const huge = PAGE.replace('$389.00', '$999,999,999.99');
  assert.equal((await extractWithLlm(huge, fakeModel({ found: true, price_text: '$999,999,999.99' }).cfg)).ok, false);
});

test('accepts fenced JSON and uses the page title when model title is absent', async () => {
  const { cfg } = fakeModel('```json\n{"found": true, "price_text": "$389.00"}\n```');
  const result = await extractWithLlm(PAGE, cfg);
  assert.ok(result.ok);
  assert.equal(result.ok && result.price.inStock, null);
  assert.equal(result.ok && result.price.title, 'Everyday Travel Backpack');
});

test('model, HTTP and network errors return explicit failures', async () => {
  assert.deepEqual(await extractWithLlm(PAGE, fakeModel({ found: false, price_text: null }).cfg), { ok: false, reason: 'llm found no price' });
  assert.deepEqual(await extractWithLlm(PAGE, fakeModel('not json').cfg), { ok: false, reason: 'llm returned no JSON' });
  assert.deepEqual(await extractWithLlm(PAGE, fakeModel({}, { status: 429 }).cfg), { ok: false, reason: 'llm http 429' });
  const network = await extractWithLlm(PAGE, fakeModel({}, { throws: true }).cfg);
  assert.equal(network.ok, false);
  assert.match(!network.ok ? network.reason : '', /ENOTFOUND/);
});

test('pages without USD amounts are skipped without calling the model', async () => {
  const { cfg, calls } = fakeModel({ found: true, price_text: '$1.00' });
  assert.deepEqual(await extractWithLlm('<html><title>x</title><body>Product unavailable</body></html>', cfg), { ok: false, reason: 'no dollar amounts on page' });
  assert.equal(calls.length, 0);
});

test('config requires both credentials and defaults to the Gemini endpoint', () => {
  assert.equal(llmConfigFromEnv({}), null);
  assert.equal(llmConfigFromEnv({ LLM_API_KEY: 'k' }), null);
  assert.deepEqual(llmConfigFromEnv({ LLM_API_KEY: 'k', LLM_MODEL: 'm' }), { baseUrl: GEMINI_OPENAI_BASE, apiKey: 'k', model: 'm' });
  assert.equal(llmConfigFromEnv({ LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: 'https://api.example.com/' })?.baseUrl, 'https://api.example.com');
});
