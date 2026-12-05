import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import nodemailer from 'nodemailer';
import { Pool, type PoolClient } from 'pg';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizeUrl, productHash } from '../../agent/src/normalize.ts';
import { CODE_TTL_SECONDS, MAX_CODE_ATTEMPTS, SESSION_TTL_SECONDS, hashEmailCode, hashSecret, makeEmailCode, normalizeEmail, newSessionToken } from './auth.js';

const MAX_SOURCE_PRICE = 10_000_000_000;
const MAX_PURCHASE_AGE_MS = 7 * 86_400_000;
const CLOCK_SKEW_MS = 5 * 60_000;
const publicOrigins = new Set((process.env.CORS_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean));
const pepper = process.env.AUTH_TOKEN_PEPPER;
if (!pepper || pepper.length < 32) throw new Error('AUTH_TOKEN_PEPPER must contain at least 32 characters');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: databaseUrl, max: 10 });
const smtpUrl = process.env.SMTP_URL;
const mailFrom = process.env.MAIL_FROM;
if (!smtpUrl || !mailFrom) throw new Error('SMTP_URL and MAIL_FROM are required');
const mailer = nodemailer.createTransport(smtpUrl);

type AuthUser = { id: string; email: string };
declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

const app = Fastify({ logger: true, bodyLimit: 16_384 });

app.addHook('onRequest', async (request, reply) => {
  const origin = request.headers.origin;
  if (origin && publicOrigins.has(origin)) {
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Vary', 'Origin');
    reply.header('Access-Control-Allow-Headers', 'authorization, content-type');
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  } else if (origin && !publicOrigins.has(origin)) {
    return reply.code(403).send({ error: 'origin_not_allowed' });
  }
  if (request.method === 'OPTIONS') return reply.code(204).send();
});

app.addHook('preHandler', async (request, reply) => {
  if (
    !request.url.startsWith('/v1/') ||
    (request.url.startsWith('/v1/auth/') &&
      !(request.method === 'DELETE' && request.url === '/v1/auth/session')) ||
    request.url === '/v1/session-handoff/verify' ||
    request.url === '/v1/products' ||
    request.url === '/v1/waitlist' ||
    request.url.startsWith('/v1/demo/admin/') ||
    request.url.startsWith('/v1/demo/products') ||
    (request.method === 'POST' && request.url === '/v1/demo/orders') ||
    (request.method === 'GET' && request.url.startsWith('/v1/demo/orders/'))
  ) return;
  const token = request.headers.authorization?.match(/^Bearer\s+([A-Za-z0-9_-]+)$/)?.[1];
  if (!token) return reply.code(401).send({ error: 'not_signed_in' });
  const tokenHash = hashSecret(token, pepper!);
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      "select set_config('app.session_token_hash', $1, true)",
      [tokenHash.toString('hex')],
    );
    const { rows: sessions } = await client.query<{ user_id: string }>(
      `select user_id from api_sessions
        where token_hash = $1 and revoked_at is null and expires_at > now()`,
      [tokenHash],
    );
    if (!sessions[0]) {
      await client.query('commit');
      return reply.code(401).send({ error: 'not_signed_in' });
    }
    await client.query("select set_config('app.user_id', $1, true)", [sessions[0].user_id]);
    const { rows: users } = await client.query<{ id: string; email: string }>(
      'select id, email from users where id = app.current_user_id()',
    );
    await client.query('commit');
    if (!users[0]) return reply.code(401).send({ error: 'not_signed_in' });
    request.user = users[0];
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
});

app.get('/health', async () => ({ status: 'ok' }));

app.post<{ Body: { email?: unknown; locale?: unknown } }>('/v1/auth/code', async (request, reply) => {
  const email = normalizeEmail(request.body?.email);
  if (!email) return reply.code(400).send({ error: 'bad_email' });
  const ip = request.ip;
  if (!(await consumeLimit('email_code_email', email, 3, 60 * 60)) || !(await consumeLimit('email_code_ip', ip, 10, 60 * 60))) {
    return reply.code(429).send({ error: 'rate_limited' });
  }
  const code = makeEmailCode();
  const locale = request.body?.locale === 'fr' ? 'fr' : 'en';
  await pool.query(
    `insert into email_codes (email, code_hash, expires_at)
     values ($1, $2, now() + ($3 * interval '1 second'))`,
    [email, hashEmailCode(email, code, pepper!), CODE_TTL_SECONDS],
  );
  try {
    const subject = locale === 'fr' ? 'Votre code de connexion Wax' : 'Your Wax sign-in code';
    const text = locale === 'fr'
      ? `Votre code de connexion Wax est ${code}. Il expire dans 10 minutes.`
      : `Your Wax sign-in code is ${code}. It expires in 10 minutes.`;
    await mailer.sendMail({ from: mailFrom, to: email, subject, text });
  } catch (error) {
    request.log.error({ err: error }, 'email code delivery failed');
    await pool.query('update email_codes set consumed_at = now() where email = $1 and consumed_at is null', [email]);
    return reply.code(502).send({ error: 'email_delivery_failed' });
  }
  return reply.code(202).send({ status: 'sent' });
});

app.post<{ Body: { email?: unknown; code?: unknown } }>('/v1/auth/session', async (request, reply) => {
  const email = normalizeEmail(request.body?.email);
  const code = request.body?.code;
  if (!email || typeof code !== 'string' || !/^\d{8}$/.test(code)) return reply.code(400).send({ error: 'bad_code' });
  if (!(await consumeLimit('code_verify_email', email, 10, 60 * 60)) || !(await consumeLimit('code_verify_ip', request.ip, 30, 60 * 60))) {
    return reply.code(429).send({ error: 'rate_limited' });
  }
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await client.query<{ id: string; code_hash: Buffer; attempts: number; expires_at: Date }>(
      `select id, code_hash, attempts, expires_at from email_codes
        where email = $1 and consumed_at is null order by created_at desc limit 1 for update`,
      [email],
    );
    const row = result.rows[0];
    const supplied = hashEmailCode(email, code, pepper!);
    if (!row || row.attempts >= MAX_CODE_ATTEMPTS || row.expires_at <= new Date() || !timingSafeEqual(row.code_hash, supplied)) {
      if (row && row.attempts < MAX_CODE_ATTEMPTS) {
        await client.query(
          `update email_codes set attempts = least(attempts + 1, $2),
             consumed_at = case when attempts + 1 >= $2 then now() else consumed_at end where id = $1`,
          [row.id, MAX_CODE_ATTEMPTS],
        );
      }
      await client.query('commit');
      return reply.code(401).send({ error: 'invalid_or_expired_code' });
    }
    await client.query('update email_codes set consumed_at = now() where id = $1', [row.id]);
    const user = await client.query<{ id: string }>('select app.find_or_create_user($1) as id', [email]);
    await client.query("select set_config('app.user_id', $1, true)", [user.rows[0].id]);
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
    await client.query(
      'insert into api_sessions (user_id, token_hash, expires_at) values ($1, $2, $3)',
      [user.rows[0].id, hashSecret(token, pepper!), expiresAt],
    );
    await client.query('commit');
    return reply.send({ access_token: token, expires_at: expiresAt.toISOString(), user: { id: user.rows[0].id, email } });
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
});

app.delete('/v1/auth/session', async (request, reply) => {
  const token = request.headers.authorization?.match(/^Bearer\s+([A-Za-z0-9_-]+)$/)?.[1];
  if (token) {
    await withUser(request.user!, async (client) => {
      await client.query(
        'update api_sessions set revoked_at = now() where token_hash = $1 and user_id = app.current_user_id() and revoked_at is null',
        [hashSecret(token, pepper!)],
      );
    });
  }
  return reply.code(204).send();
});

app.post('/v1/session-handoff', async (request, reply) => {
  if (!(await consumeLimit('handoff_user', request.user!.id, 5, 3600))) return reply.code(429).send({ error: 'rate_limited' });
  const code = makeEmailCode();
  await pool.query(
    `insert into session_handoffs (user_id, email, code_hash, expires_at)
     values ($1, $2, $3, now() + interval '5 minutes')`,
    [request.user!.id, request.user!.email, hashEmailCode(request.user!.email, code, pepper!)],
  );
  return { email: request.user!.email, code };
});

app.post<{ Body: { email?: unknown; code?: unknown } }>('/v1/session-handoff/verify', async (request, reply) => {
  const email = normalizeEmail(request.body?.email);
  const code = request.body?.code;
  if (!email || typeof code !== 'string' || !/^\d{8}$/.test(code)) return reply.code(400).send({ error: 'bad_input' });
  if (!(await consumeLimit('handoff_verify_ip', request.ip, 15, 3600)) || !(await consumeLimit('handoff_verify_email', email, 8, 3600))) {
    return reply.code(429).send({ error: 'rate_limited' });
  }
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await client.query<{ id: string; user_id: string; code_hash: Buffer }>(
      `select id, user_id, code_hash from session_handoffs
        where email = $1 and consumed_at is null and expires_at > now()
        order by created_at desc limit 1 for update`,
      [email],
    );
    const row = result.rows[0];
    if (!row || !timingSafeEqual(row.code_hash, hashEmailCode(email, code, pepper!))) {
      await client.query('commit');
      return reply.code(401).send({ error: 'invalid_or_expired_code' });
    }
    await client.query('update session_handoffs set consumed_at = now() where id = $1', [row.id]);
    await client.query("select set_config('app.user_id', $1, true)", [row.user_id]);
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
    await client.query('insert into api_sessions (user_id, token_hash, expires_at) values ($1, $2, $3)', [row.user_id, hashSecret(token, pepper!), expiresAt]);
    await client.query('commit');
    return { access_token: token, expires_at: expiresAt.toISOString(), user: { id: row.user_id, email } };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
});

app.get('/v1/me', async (request) => request.user);

app.get('/v1/me/wallet', async (request) => withUser(request.user!, async (client) => {
  const { rows } = await client.query('select wallet_address from users where id = app.current_user_id()');
  return { wallet_address: rows[0]?.wallet_address ?? null };
}));

app.patch<{ Body: { wallet_address?: unknown } }>('/v1/me/wallet', async (request, reply) => {
  const address = request.body?.wallet_address;
  if (typeof address !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return reply.code(400).send({ error: 'bad_wallet' });
  try {
    return await withUser(request.user!, async (client) => {
      const { rows } = await client.query(
        'update users set wallet_address = $1 where id = app.current_user_id() returning wallet_address',
        [address],
      );
      return { wallet_address: rows[0]?.wallet_address ?? null };
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'wallet_already_used' });
    throw error;
  }
});

app.post<{ Body: Record<string, unknown> }>('/v1/policy-requests', async (request, reply) => {
  if (!(await consumeLimit('policy_request_user', request.user!.id, 10, 86_400)) || !(await consumeLimit('policy_request_ip', request.ip, 30, 86_400))) {
    return reply.code(429).send({ error: 'rate_limited' });
  }
  const body = request.body ?? {};
  const url = typeof body.product_url === 'string' ? body.product_url : '';
  let normalized: string;
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('unsupported protocol');
    normalized = normalizeUrl(url);
  } catch {
    return reply.code(400).send({ error: 'bad_product_url' });
  }
  const store = policyStore(normalized);
  if (!store) return reply.code(404).send({ error: 'unsupported_store' });
  if (body.store !== undefined && body.store !== store) return reply.code(400).send({ error: 'store_mismatch' });
  if (typeof body.order_ref !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(body.order_ref)) return reply.code(400).send({ error: 'bad_order_ref' });
  const price = body.purchase_price;
  const currency = typeof body.currency === 'string' ? body.currency.toUpperCase() : 'USD';
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0 || price > MAX_SOURCE_PRICE || currency !== 'USD') {
    return reply.code(400).send({ error: 'bad_price_or_currency' });
  }
  const hash = productHash(normalized);
  const { rows: pagePrices } = await pool.query<{ price: string }>(
    `select observations.price
       from products
       join price_observations observations on observations.product_id = products.id
      where products.product_hash = $1 and products.active = true and observations.currency = 'USD'
      order by observations.observed_at desc
      limit 1`,
    [hash],
  );
  const pagePrice = pagePrices[0]?.price;
  if (!pagePrice) return reply.code(422).send({ error: 'price_unavailable' });
  const priceDifference = BigInt(price) - BigInt(pagePrice);
  if ((priceDifference < 0n ? -priceDifference : priceDifference) * 100n > BigInt(pagePrice) * 2n) {
    return reply.code(422).send({ error: 'price_mismatch' });
  }
  const purchasedAt = typeof body.purchased_at === 'string' ? Date.parse(body.purchased_at) : NaN;
  if (!Number.isFinite(purchasedAt) || purchasedAt > Date.now() + CLOCK_SKEW_MS || purchasedAt < Date.now() - MAX_PURCHASE_AGE_MS) {
    return reply.code(400).send({ error: 'bad_purchase_date' });
  }
  const orderHash = createHash('sha256').update(`${store}:${body.order_ref}`).digest('hex');
  try {
    const response = await withUser(request.user!, async (client) => {
      const { rows: users } = await client.query('select wallet_address from users where id = app.current_user_id()');
      const wallet = users[0]?.wallet_address;
      if (!wallet) return null;
      const { rows } = await client.query(
        `insert into policy_requests
          (user_id, store, product_url, product_hash, order_ref_hash, claimed_price, currency, purchased_at, wallet_address)
         values (app.current_user_id(), $1, $2, $3, $4, $5, $6, $7, $8)
         returning id, status`,
        [store, normalized, hash, orderHash, price, currency, new Date(purchasedAt), wallet],
      );
      return rows[0];
    });
    if (!response) return reply.code(428).send({ error: 'wallet_missing' });
    return reply.code(202).send({ request_id: response.id, status: response.status });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'already_requested' });
    throw error;
  }
});

app.get<{ Params: { id: string } }>('/v1/policy-requests/:id', async (request, reply) => {
  const { rows } = await withUser(request.user!, (client) =>
    client.query(
      `select id, status, reason, observed_price, claimed_price, currency, policy_pubkey, tx_signature, created_at
         from policy_requests where id = $1 and user_id = app.current_user_id()`,
      [request.params.id],
    ),
  );
  if (!rows[0]) return reply.code(404).send({ error: 'not_found' });
  return rows[0];
});

app.get('/v1/policy-requests', async (request) => withUser(request.user!, async (client) => {
  const { rows } = await client.query(
    `select id, status, reason, store, product_url, claimed_price, currency, created_at, policy_id
       from policy_requests where user_id = app.current_user_id() order by created_at desc limit 50`,
  );
  return rows;
}));

app.get('/v1/dashboard/items', async (request) => withUser(request.user!, async (client) => {
  const [requestResult, policyResult] = await Promise.all([
    client.query(
      `select id, store, product_url, product_hash, order_ref_hash, claimed_price, currency,
              purchased_at, status, reason, policy_id
         from policy_requests where user_id = app.current_user_id() order by created_at desc`,
    ),
    client.query(
      `select p.id, p.product_id, p.store, p.order_ref_hash, p.purchase_price, p.currency,
              p.source_purchase_price, p.source_currency, p.purchased_at, p.starts_at, p.expires_at,
              p.cap_cents, p.status, p.policy_pubkey, p.create_tx,
              pr.url, pr.title, pr.product_hash
         from policies p join products pr on pr.id = p.product_id
        where p.user_id = app.current_user_id() order by p.purchased_at desc`,
    ),
  ]);
  const requests = requestResult.rows;
  const policies = policyResult.rows;
  const hashes = [...new Set([
    ...requests.map((row) => row.product_hash),
    ...policies.map((row) => row.product_hash),
  ])];
  if (hashes.length === 0) return { requests, policies, products: [], observations: [], lowest: [], claims: [], attestations: [] };

  const productResult = await client.query(
    'select id, url, title, product_hash from products where product_hash = any($1::text[])',
    [hashes],
  );
  const products = productResult.rows;
  const productByHash = new Map(products.map((product) => [product.product_hash, product]));
  const productsById = products.map((product) => product.id);
  const specs = [
    ...requests.map((row) => ({ key: row.id, product_id: productByHash.get(row.product_hash)?.id ?? null, purchased_at: row.purchased_at })),
    ...policies.map((row) => ({ key: row.id, product_id: row.product_id, purchased_at: row.purchased_at })),
  ].filter((row) => row.product_id);
  const policyIds = policies.map((row) => row.id);
  const [observationResult, lowestResult, claimResult, attestationResult] = await Promise.all([
    client.query(
      `select product_id, usd_cents, observed_at from (
         select product_id, usd_cents, observed_at,
                row_number() over (partition by product_id order by observed_at desc) as position
           from price_observations
          where product_id = any($1::uuid[]) and usd_cents is not null and observed_at >= now() - interval '45 days'
       ) recent where position <= 1000 order by product_id, observed_at`,
      [productsById],
    ),
    client.query(
      `select i.key, min(o.usd_cents) as price
         from jsonb_to_recordset($1::jsonb) as i(key text, product_id uuid, purchased_at timestamptz)
         left join price_observations o on o.product_id = i.product_id
          and o.observed_at >= i.purchased_at and o.usd_cents is not null
        group by i.key`,
      [JSON.stringify(specs)],
    ),
    policyIds.length
      ? client.query(
          `select policy_id, amount_usdc, tx_signature, status, created_at
             from claims where policy_id = any($1::uuid[])`,
          [policyIds],
        )
      : Promise.resolve({ rows: [] }),
    client.query(
        `select a.product_id, o.usd_cents as price, a.observed_at
           from attestations a join price_observations o on o.id = a.observation_id
          where a.product_id = any($1::uuid[]) and a.closed_at is null
            and o.usd_cents is not null
          order by a.observed_at desc limit 500`,
      [productsById],
    ),
  ]);
  return {
    requests,
    policies,
    products,
    observations: observationResult.rows,
    lowest: lowestResult.rows,
    claims: claimResult.rows,
    attestations: attestationResult.rows,
  };
}));

app.get<{ Querystring: { limit?: string } }>('/v1/claims', async (request) => withUser(request.user!, async (client) => {
  const limit = Math.min(20, Math.max(1, Number(request.query.limit) || 10));
  const { rows } = await client.query(
    `select c.id, c.policy_id, c.amount_usdc, c.tx_signature, c.created_at,
            p.purchase_price, p.currency, pr.title, pr.url,
            greatest(a.price, b.price) as paid_on_price
       from claims c join policies p on p.id = c.policy_id join products pr on pr.id = p.product_id
       join attestations a on a.id = c.attestation_a join attestations b on b.id = c.attestation_b
      where p.user_id = app.current_user_id() and c.status = 'confirmed'
      order by c.created_at desc limit $1`,
    [limit],
  );
  return rows;
}));

app.post<{ Body: Record<string, unknown> }>('/v1/shadow-purchases', async (request, reply) => {
  const body = request.body ?? {};
  const currency = typeof body.currency === 'string' ? body.currency.toUpperCase() : '';
  const paidPrice = body.paid_price;
  const pagePrice = body.page_price;
  if (typeof body.product_url !== 'string' || typeof body.store !== 'string' || currency !== 'USD') {
    return reply.code(400).send({ error: 'bad_purchase' });
  }
  if (typeof paidPrice !== 'number' || !Number.isSafeInteger(paidPrice) || paidPrice <= 0 || paidPrice > MAX_SOURCE_PRICE) {
    return reply.code(400).send({ error: 'bad_paid_price' });
  }
  if (pagePrice !== null && pagePrice !== undefined && (typeof pagePrice !== 'number' || !Number.isSafeInteger(pagePrice) || pagePrice <= 0 || pagePrice > MAX_SOURCE_PRICE)) {
    return reply.code(400).send({ error: 'bad_page_price' });
  }
  const purchasedOn = typeof body.purchased_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.purchased_on) ? body.purchased_on : null;
  const parsedPurchaseDate = purchasedOn ? new Date(`${purchasedOn}T00:00:00Z`) : null;
  if (!purchasedOn || !parsedPurchaseDate || Number.isNaN(parsedPurchaseDate.getTime()) ||
      parsedPurchaseDate.toISOString().slice(0, 10) !== purchasedOn || purchasedOn > new Date().toISOString().slice(0, 10)) {
    return reply.code(400).send({ error: 'bad_purchase_date' });
  }
  let normalized: string;
  try {
    normalized = normalizeUrl(body.product_url);
    if (policyStore(normalized) !== body.store) return reply.code(400).send({ error: 'store_mismatch' });
  } catch {
    return reply.code(400).send({ error: 'bad_product_url' });
  }
  const { rows } = await withUser(request.user!, (client) =>
    client.query(
      `insert into shadow_purchases
        (user_id, store, product_url, title, paid_price, page_price, currency, category, seller, purchased_on)
       values (app.current_user_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, store, product_url, title, paid_price, page_price, currency, category, seller, purchased_on, created_at`,
      [body.store, normalized, typeof body.title === 'string' ? body.title.slice(0, 300) : null, paidPrice, pagePrice ?? null, currency,
        typeof body.category === 'string' ? body.category.slice(0, 500) : null, typeof body.seller === 'string' ? body.seller.slice(0, 200) : null, purchasedOn],
    ),
  );
  return reply.code(201).send(rows[0]);
});

app.get('/v1/products', async () => {
  const { rows } = await pool.query('select id, url, product_hash, store, title from products where active = true order by created_at desc limit 500');
  return rows;
});

app.get('/v1/demo/products', async () => {
  const { rows } = await pool.query(
    'select id, slug, name, description, brand, category, emoji, price::int as price, base_price::int as base_price, currency, in_stock, sort, updated_at from demo_products order by sort',
  );
  return rows;
});

app.get<{ Params: { slug: string } }>('/v1/demo/products/:slug', async (request, reply) => {
  const { rows } = await pool.query(
    `select id, slug, name, description, brand, category, emoji, price::int as price, base_price::int as base_price, currency, in_stock, sort, updated_at
       from demo_products where slug = $1`,
    [request.params.slug],
  );
  if (!rows[0]) return reply.code(404).send({ error: 'not_found' });
  return rows[0];
});

app.post<{ Body: { slug?: unknown; affiliate?: unknown } }>('/v1/demo/orders', async (request, reply) => {
  if (!(await consumeLimit('demo_order_ip', request.ip, 30, 3600))) return reply.code(429).send({ error: 'rate_limited' });
  const slug = request.body?.slug;
  const affiliate = request.body?.affiliate;
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(slug)) return reply.code(400).send({ error: 'bad_product' });
  if (affiliate !== undefined && affiliate !== null && affiliate !== 'wax') return reply.code(400).send({ error: 'bad_affiliate' });

  const { rows: products } = await pool.query<{
    id: string;
    slug: string;
    name: string;
    price: number;
    currency: string;
    in_stock: boolean;
  }>(
    'select id, slug, name, price::int as price, currency, in_stock from demo_products where slug = $1',
    [slug],
  );
  const product = products[0];
  if (!product || !product.in_stock) return reply.code(404).send({ error: 'product_not_available' });
  const orderNo = `DM-${randomBytes(8).toString('hex').toUpperCase()}`;
  const { rows } = await pool.query(
    `insert into demo_orders (order_no, product_id, product_slug, product_name, price, currency, affiliate, status)
     values ($1, $2, $3, $4, $5, $6, $7, 'placed')
     returning id, order_no, product_id, product_slug, product_name, price::int as price, currency, affiliate, status, created_at`,
    [orderNo, product.id, product.slug, product.name, product.price, product.currency, affiliate ?? null],
  );
  return reply.code(201).send(rows[0]);
});

app.get<{ Params: { orderNo: string } }>('/v1/demo/orders/:orderNo', async (request, reply) => {
  const { rows } = await pool.query(
    `select id, order_no, product_id, product_slug, product_name, price::int as price, currency, affiliate, status, created_at
       from demo_orders where order_no = $1`,
    [request.params.orderNo],
  );
  if (!rows[0]) return reply.code(404).send({ error: 'not_found' });
  return rows[0];
});

app.get<{ Querystring: { limit?: string } }>('/v1/demo/admin/orders', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  const limit = Math.min(100, Math.max(1, Number(request.query.limit) || 20));
  const { rows } = await pool.query(
    `select id, order_no, product_id, product_slug, product_name, price::int as price, currency, affiliate, status, created_at
       from demo_orders order by created_at desc limit $1`,
    [limit],
  );
  return rows;
});

app.patch<{ Params: { id: string }; Body: { price?: unknown } }>('/v1/demo/admin/products/:id', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request.params.id)) return reply.code(400).send({ error: 'bad_product_id' });
  const price = request.body?.price;
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0 || price > 100_000_000) {
    return reply.code(400).send({ error: 'bad_price' });
  }
  const { rows } = await pool.query(
    `update demo_products set price = $1, updated_at = now() where id = $2
     returning id, slug, name, description, brand, category, emoji, price::int as price, base_price::int as base_price, currency, in_stock, sort, updated_at`,
    [price, request.params.id],
  );
  if (!rows[0]) return reply.code(404).send({ error: 'not_found' });
  return rows[0];
});

app.post('/v1/demo/admin/reset', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  await pool.query('update demo_products set price = base_price, updated_at = now() where price <> base_price');
  const { rows } = await pool.query(
    'select id, slug, name, description, brand, category, emoji, price::int as price, base_price::int as base_price, currency, in_stock, sort, updated_at from demo_products order by sort',
  );
  return rows;
});

app.patch<{ Params: { orderNo: string }; Body: { status?: unknown } }>('/v1/demo/admin/orders/:orderNo', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  const status = request.body?.status;
  if (status !== 'placed' && status !== 'returned') return reply.code(400).send({ error: 'bad_order_status' });
  const { rows } = await pool.query(
    `update demo_orders set status = $1 where order_no = $2
     returning id, order_no, product_id, product_slug, product_name, price::int as price, currency, affiliate, status, created_at`,
    [status, request.params.orderNo],
  );
  if (!rows[0]) return reply.code(404).send({ error: 'not_found' });
  return rows[0];
});

app.get<{ Querystring: { hashes?: string } }>('/v1/demo/admin/affiliate-events', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  const hashes = request.query.hashes?.split(',') ?? [];
  if (hashes.some((hash) => !/^[0-9a-f]{64}$/.test(hash)) || hashes.length > 100) {
    return reply.code(400).send({ error: 'bad_hashes' });
  }
  if (hashes.length === 0) return [];
  const { rows } = await pool.query(
    `select order_ref_hash, store, sale_amount::int as sale_amount, commission::int as commission, currency, status, created_at
       from affiliate_events
      where store = 'demo' and order_ref_hash = any($1::text[])
      order by created_at, id`,
    [hashes],
  );
  return rows;
});

app.post<{ Body: Record<string, unknown> }>('/v1/demo/admin/affiliate-events', async (request, reply) => {
  if (!authorizeDemoAdmin(request, reply)) return;
  const body = request.body ?? {};
  const { order_ref_hash, store, sale_amount, commission, currency, status } = body;
  if (
    typeof order_ref_hash !== 'string' || !/^[0-9a-f]{64}$/.test(order_ref_hash) ||
    store !== 'demo' || currency !== 'USD' ||
    typeof sale_amount !== 'number' || !Number.isSafeInteger(sale_amount) || sale_amount <= 0 ||
    typeof commission !== 'number' || !Number.isSafeInteger(commission) || commission <= 0 ||
    !['sale_pending', 'confirmed', 'reversed'].includes(String(status))
  ) {
    return reply.code(400).send({ error: 'bad_affiliate_event' });
  }
  const { rows } = await pool.query(
    `insert into affiliate_events (order_ref_hash, store, sale_amount, commission, currency, status)
     values ($1, 'demo', $2, $3, 'USD', $4)
     returning order_ref_hash, store, sale_amount, commission, currency, status, created_at`,
    [order_ref_hash, sale_amount, commission, status],
  );
  return reply.code(201).send(rows[0]);
});

app.post<{ Body: { email?: unknown; consent?: unknown } }>('/v1/waitlist', async (request, reply) => {
  const email = normalizeEmail(request.body?.email);
  if (!email) return reply.code(400).send({ error: 'bad_email' });
  if (request.body?.consent !== true) return reply.code(400).send({ error: 'consent_required' });
  if (!(await consumeLimit('waitlist_email', email, 3, 3600))) return reply.code(429).send({ error: 'rate_limited' });
  try {
    await pool.query('insert into waitlist (email) values ($1)', [email]);
    return reply.code(201).send({ status: 'received' });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return reply.code(201).send({ status: 'received' });
    }
    request.log.error({ err: error }, 'waitlist insert failed');
    throw error;
  }
});

function authorizeDemoAdmin(request: FastifyRequest, reply: FastifyReply): boolean {
  const expected = process.env.DEMO_STORE_API_TOKEN;
  if (!expected) {
    reply.code(503).send({ error: 'demo_admin_not_configured' });
    return false;
  }
  const supplied = request.headers['x-demo-admin-token'];
  if (typeof supplied !== 'string') {
    reply.code(401).send({ error: 'unauthorized' });
    return false;
  }
  const actualBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) {
    reply.code(401).send({ error: 'unauthorized' });
    return false;
  }
  return true;
}

async function withUser<T>(user: AuthUser, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.user_id', $1, true)", [user.id]);
    const result = await operation(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

async function consumeLimit(bucket: string, key: string, max: number, windowSecs: number): Promise<boolean> {
  const keyHash = hashSecret(key, pepper!);
  const { rows } = await pool.query<{ request_count: number }>(
    `insert into api_rate_limits (bucket, key_hash, window_start, request_count)
     values ($1, $2, now(), 1)
     on conflict (bucket, key_hash) do update set
       request_count = case when api_rate_limits.window_start <= now() - ($3 * interval '1 second') then 1 else api_rate_limits.request_count + 1 end,
        window_start = case when api_rate_limits.window_start <= now() - ($3 * interval '1 second') then now() else api_rate_limits.window_start end
     returning request_count`,
    [bucket, keyHash, windowSecs],
  );
  return rows[0].request_count <= max;
}

function policyStore(url: string): string | null {
  const host = new URL(url).hostname.toLowerCase();
  const configuredHost = process.env.DEMO_STORE_HOST?.toLowerCase();
  if (
    host === 'demo.wax.pages.dev' ||
    host === 'demo.wax.test' ||
    host === configuredHost ||
    (process.env.NODE_ENV !== 'production' && (host === 'localhost' || host === '127.0.0.1'))
  ) return 'demo';
  return null;
}

app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, 'request failed');
  return reply.code(500).send({ error: 'internal_error' });
});

const port = Number(process.env.PORT ?? 8787);
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port });
