import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { test } from "node:test";
import { hashEmailCode, hashSecret } from "./auth.js";
import { normalizeUrl, productHash } from "../../agent/src/normalize.ts";
import { estimatePayout } from "../../web/lib/money.ts";

const adminUrl = process.env.WAX_TEST_ADMIN_DATABASE_URL;

async function unusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("test server did not receive a TCP port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

function smtpCapture() {
  const messages: string[] = [];
  const server: Server = createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    let dataMode = false;
    socket.write("220 localhost Wax test SMTP\r\n");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        if (dataMode) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          messages.push(buffer.slice(0, end));
          buffer = buffer.slice(end + 5);
          dataMode = false;
          socket.write("250 2.0.0 accepted\r\n");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (/^(EHLO|HELO)\b/i.test(line)) {
          socket.write("250-localhost\r\n250-SIZE 1048576\r\n250 OK\r\n");
        } else if (/^DATA\b/i.test(line)) {
          dataMode = true;
          socket.write("354 end with <CRLF>.<CRLF>\r\n");
        } else if (/^QUIT\b/i.test(line)) {
          socket.write("221 2.0.0 bye\r\n");
          socket.end();
        } else {
          socket.write("250 2.0.0 OK\r\n");
        }
      }
    });
  });
  return {
    messages,
    server,
    async listen() {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("SMTP test server did not receive a TCP port");
      return address.port;
    },
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

async function waitForApi(child: ChildProcess, baseUrl: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null)
      throw new Error(`API process exited with ${child.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      // The process may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("API did not become ready in 10 seconds");
}

async function stopApi(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await once(child, "exit");
}

test(
  "PostgreSQL API enforces user isolation, code lifecycle, rate limits, and session expiry",
  {
    skip: adminUrl
      ? false
      : "Set WAX_TEST_ADMIN_DATABASE_URL or run npm run test:db",
  },
  async () => {
    if (!adminUrl) throw new Error("WAX_TEST_ADMIN_DATABASE_URL is required");
    const adminPool = new Pool({ connectionString: adminUrl, max: 2 });
    const dbName = `wax_api_test_${process.pid}_${randomBytes(4).toString("hex")}`;
    const loginRole = `wax_api_test_login_${process.pid}_${randomBytes(4).toString("hex")}`;
    const loginPassword = randomBytes(24).toString("base64url");
    const testDatabaseUrl = new URL(adminUrl);
    testDatabaseUrl.pathname = `/${dbName}`;
    const apiDatabaseUrl = new URL(testDatabaseUrl);
    apiDatabaseUrl.username = loginRole;
    apiDatabaseUrl.password = loginPassword;
    const pepper = randomBytes(32).toString("base64url");
    const demoAdminToken = randomBytes(32).toString("base64url");
    const smtp = smtpCapture();
    let databaseCreated = false;
    let roleCreated = false;
    let apiChild: ChildProcess | undefined;
    let smtpStarted = false;
    let testPool: Pool | undefined;
    let directPool: Pool | undefined;

    try {
      await adminPool.query(`create database "${dbName}"`);
      databaseCreated = true;
      testPool = new Pool({
        connectionString: testDatabaseUrl.toString(),
        max: 2,
      });
      const migrationDirectory = new URL("../migrations/", import.meta.url);
      for (const migrationName of [
        "001_initial.sql",
        "002_agent_shadow_access.sql",
        "003_demo_store.sql",
        "004_session_isolation.sql",
      ]) {
        const sql = await readFile(
          new URL(migrationName, migrationDirectory),
          "utf8",
        );
        await testPool.query(sql);
      }
      await adminPool.query(
        `create role "${loginRole}" login password '${loginPassword}'`,
      );
      roleCreated = true;
      await adminPool.query(`grant wax_api to "${loginRole}"`);
      directPool = new Pool({ connectionString: apiDatabaseUrl.toString(), max: 2 });

      const permissions = await testPool.query<{
        api_price_write: boolean;
        api_attestation_write: boolean;
        agent_code_read: boolean;
        agent_session_read: boolean;
        readonly_writes: number;
      }>(`
        select
          (has_table_privilege('wax_api', 'price_observations', 'INSERT')
            or has_table_privilege('wax_api', 'price_observations', 'UPDATE')
            or has_table_privilege('wax_api', 'price_observations', 'DELETE')
            or has_table_privilege('wax_api', 'price_observations', 'TRUNCATE')) as api_price_write,
          (has_table_privilege('wax_api', 'attestations', 'INSERT')
            or has_table_privilege('wax_api', 'attestations', 'UPDATE')
            or has_table_privilege('wax_api', 'attestations', 'DELETE')
            or has_table_privilege('wax_api', 'attestations', 'TRUNCATE')) as api_attestation_write,
          has_table_privilege('wax_agent', 'email_codes', 'SELECT') as agent_code_read,
          has_table_privilege('wax_agent', 'api_sessions', 'SELECT') as agent_session_read,
          (select count(*)::int from information_schema.tables t
            where t.table_schema = 'public'
              and (has_table_privilege('wax_readonly', format('%I.%I', t.table_schema, t.table_name), 'INSERT')
                or has_table_privilege('wax_readonly', format('%I.%I', t.table_schema, t.table_name), 'UPDATE')
                or has_table_privilege('wax_readonly', format('%I.%I', t.table_schema, t.table_name), 'DELETE')
                or has_table_privilege('wax_readonly', format('%I.%I', t.table_schema, t.table_name), 'TRUNCATE')
              )) as readonly_writes
      `);
      assert.equal(permissions.rows[0].api_price_write, false);
      assert.equal(permissions.rows[0].api_attestation_write, false);
      assert.equal(permissions.rows[0].agent_code_read, false);
      assert.equal(permissions.rows[0].agent_session_read, false);
      assert.equal(permissions.rows[0].readonly_writes, 0);

      const monetaryColumns = await testPool.query<{ table_name: string; column_name: string; data_type: string }>(`
        select table_name, column_name, data_type
          from information_schema.columns
         where table_schema = 'public'
           and column_name ~* '(price|amount|commission|cap_cents|usd_cents)'
      `);
      assert.ok(monetaryColumns.rows.length > 0);
      for (const column of monetaryColumns.rows) {
        assert.ok(
          ["smallint", "integer", "bigint"].includes(column.data_type),
          `${column.table_name}.${column.column_name} must use an integer type`,
        );
      }

      assert.equal(estimatePayout(1, 100_000), 10_000, "one cent converts to 10,000 micro-USDC");

      const smtpPort = await smtp.listen();
      smtpStarted = true;
      const apiPort = await unusedPort();
      const apiDirectory = fileURLToPath(new URL("../", import.meta.url));
      apiChild = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
        cwd: apiDirectory,
        env: {
          ...process.env,
          DATABASE_URL: apiDatabaseUrl.toString(),
          AUTH_TOKEN_PEPPER: pepper,
          DEMO_STORE_API_TOKEN: demoAdminToken,
          SMTP_URL: `smtp://127.0.0.1:${smtpPort}`,
          MAIL_FROM: "Wax test <test@example.com>",
          CORS_ORIGINS: "",
          HOST: "127.0.0.1",
          PORT: String(apiPort),
          NODE_ENV: "test",
        },
        stdio: "ignore",
      });
      const baseUrl = `http://127.0.0.1:${apiPort}`;
      await waitForApi(apiChild, baseUrl);

      const issueCode = async (email: string) => {
        const response = await fetch(`${baseUrl}/v1/auth/code`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        });
        return response;
      };
      const codeFromLastEmail = () => {
        const match = smtp.messages
          .at(-1)
          ?.match(/Your Wax sign-in code is (\d{8})/);
        assert.ok(match, "SMTP captured a sign-in code");
        return match[1];
      };
      const signIn = async (email: string) => {
        const sent = await issueCode(email);
        assert.equal(sent.status, 202);
        const code = codeFromLastEmail();
        assert.match(code, /^\d{8}$/);
        const response = await fetch(`${baseUrl}/v1/auth/session`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, code }),
        });
        assert.equal(response.status, 200);
        return (await response.json()) as {
          access_token: string;
          user: { id: string; email: string };
        };
      };

      const catalogResponse = await fetch(`${baseUrl}/v1/demo/products`);
      assert.equal(catalogResponse.status, 200);
      const catalog = (await catalogResponse.json()) as Array<{
        id: string;
        slug: string;
        price: number;
        base_price: number;
        currency: string;
      }>;
      assert.equal(catalog.length, 6);
      const publicProducts = await fetch(`${baseUrl}/v1/products`);
      assert.equal(publicProducts.status, 200);
      const publicJson = `${JSON.stringify(await publicProducts.json())}${JSON.stringify(catalog)}`;
      for (const privateField of ["email", "wallet_address", "access_token", "code_hash", "session"]) {
        assert.equal(publicJson.includes(privateField), false, `public routes must not expose ${privateField}`);
      }
      const demoProduct = catalog.find(
        (product) => product.slug === "aurora-anc-headphones",
      );
      assert.ok(demoProduct);
      assert.equal(demoProduct.currency, "USD");
      assert.equal(demoProduct.price, 2400, "demo prices use integer USD cents");
      assert.equal(
        (await fetch(`${baseUrl}/v1/demo/admin/orders?limit=20`)).status,
        401,
        "admin API routes require the private token",
      );
      const orderResponse = await fetch(`${baseUrl}/v1/demo/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: demoProduct.slug,
          affiliate: "wax",
          price: 1,
        }),
      });
      assert.equal(orderResponse.status, 201);
      const demoOrder = (await orderResponse.json()) as {
        id: string;
        order_no: string;
        product_slug: string;
        price: number;
        currency: string;
        affiliate: string;
      };
      assert.equal(
        demoOrder.price,
        demoProduct.price,
        "checkout reads the current price from PostgreSQL",
      );
      assert.equal(demoOrder.currency, "USD");
      assert.equal(demoOrder.affiliate, "wax");
      const orderLookup = await fetch(
        `${baseUrl}/v1/demo/orders/${demoOrder.order_no}`,
      );
      assert.equal(orderLookup.status, 200);

      const adminHeaders = {
        "content-type": "application/json",
        "x-demo-admin-token": demoAdminToken,
      };
      const updatedProduct = await fetch(
        `${baseUrl}/v1/demo/admin/products/${demoProduct.id}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ price: 2100 }),
        },
      );
      assert.equal(updatedProduct.status, 200);
      assert.equal(
        ((await updatedProduct.json()) as { price: number }).price,
        2100,
      );
      const reset = await fetch(`${baseUrl}/v1/demo/admin/reset`, {
        method: "POST",
        headers: { "x-demo-admin-token": demoAdminToken },
      });
      assert.equal(reset.status, 200);
      assert.equal(
        (
          (await reset.json()) as Array<{ slug: string; price: number }>
        ).find((product) => product.slug === demoProduct.slug)?.price,
        demoProduct.base_price,
      );
      const eventHash = createHash("sha256")
        .update(`demo:${demoOrder.order_no}`)
        .digest("hex");
      const eventResponse = await fetch(
        `${baseUrl}/v1/demo/admin/affiliate-events`,
        {
          method: "POST",
          headers: adminHeaders,
          body: JSON.stringify({
            order_ref_hash: eventHash,
            store: "demo",
            sale_amount: demoOrder.price,
            commission: 96,
            currency: "USD",
            status: "sale_pending",
          }),
        },
      );
      assert.equal(eventResponse.status, 201);
      const eventsResponse = await fetch(
        `${baseUrl}/v1/demo/admin/affiliate-events?hashes=${eventHash}`,
        { headers: { "x-demo-admin-token": demoAdminToken } },
      );
      assert.equal(eventsResponse.status, 200);
      assert.equal(
        (
          (await eventsResponse.json()) as Array<{ order_ref_hash: string }>
        )[0]?.order_ref_hash,
        eventHash,
      );
      const returnedOrder = await fetch(
        `${baseUrl}/v1/demo/admin/orders/${demoOrder.order_no}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ status: "returned" }),
        },
      );
      assert.equal(returnedOrder.status, 200);
      assert.equal(
        ((await returnedOrder.json()) as { status: string }).status,
        "returned",
      );

      assert.equal(
        (
          await fetch(`${baseUrl}/v1/waitlist`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              email: "wax-waitlist@example.test",
              consent: false,
            }),
          })
        ).status,
        400,
        "waitlist consent is required",
      );
      const waitlistResponse = await fetch(`${baseUrl}/v1/waitlist`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "wax-waitlist@example.test",
          consent: true,
        }),
      });
      assert.equal(waitlistResponse.status, 201);
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/waitlist`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              email: "wax-waitlist@example.test",
              consent: true,
            }),
          })
        ).status,
        201,
        "duplicate waitlist requests have the same successful response",
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/waitlist`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              email: "wax-waitlist@example.test",
              consent: true,
            }),
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/waitlist`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: "not-an-email", consent: true }),
          })
        ).status,
        400,
        "waitlist validates email addresses",
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/waitlist`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              email: "wax-waitlist@example.test",
              consent: true,
            }),
          })
        ).status,
        429,
        "waitlist submissions are rate limited per email",
      );

      const expiredEmail = "expired@example.test";
      assert.equal((await issueCode(expiredEmail)).status, 202);
      const expiredCode = codeFromLastEmail();
      const expiredHash = hashEmailCode(expiredEmail, expiredCode, pepper);
      const storedCode = await testPool.query<{
        code_hash: Buffer;
        expires_at: Date;
      }>(
        "select code_hash, expires_at from email_codes where email = $1 order by created_at desc limit 1",
        [expiredEmail],
      );
      assert.ok(storedCode.rows[0]);
      assert.deepEqual(
        storedCode.rows[0].code_hash,
        expiredHash,
        "only a keyed hash is stored",
      );
      assert.equal(
        storedCode.rows[0].code_hash.includes(Buffer.from(expiredCode)),
        false,
        "plaintext codes are not stored",
      );
      assert.ok(storedCode.rows[0].expires_at > new Date());
      await testPool.query(
        "update email_codes set expires_at = now() - interval '1 second' where email = $1",
        [expiredEmail],
      );
      const expiredLogin = await fetch(`${baseUrl}/v1/auth/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: expiredEmail, code: expiredCode }),
      });
      assert.equal(
        expiredLogin.status,
        401,
        "expired codes cannot create sessions",
      );

      const lockedEmail = "locked@example.test";
      assert.equal((await issueCode(lockedEmail)).status, 202);
      const lockedCode = codeFromLastEmail();
      for (let attempt = 0; attempt < 5; attempt++) {
        const response = await fetch(`${baseUrl}/v1/auth/session`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: lockedEmail, code: "00000000" }),
        });
        assert.equal(response.status, 401);
      }
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/auth/session`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: lockedEmail, code: lockedCode }),
          })
        ).status,
        401,
        "five incorrect attempts lock the code",
      );
      const lockedRow = await testPool.query<{ attempts: number; consumed_at: Date | null }>(
        "select attempts, consumed_at from email_codes where email = $1 order by created_at desc limit 1",
        [lockedEmail],
      );
      assert.equal(lockedRow.rows[0].attempts, 5);
      assert.ok(lockedRow.rows[0].consumed_at);

      const oneTimeEmail = "one-time@example.test";
      assert.equal((await issueCode(oneTimeEmail)).status, 202);
      const oneTimeCode = codeFromLastEmail();
      const loginBody = JSON.stringify({
        email: oneTimeEmail,
        code: oneTimeCode,
      });
      const firstLogin = await fetch(`${baseUrl}/v1/auth/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: loginBody,
      });
      assert.equal(firstLogin.status, 200);
      const session = (await firstLogin.json()) as {
        access_token: string;
        user: { id: string };
      };
      const replay = await fetch(`${baseUrl}/v1/auth/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: loginBody,
      });
      assert.equal(replay.status, 401, "a successful code cannot be reused");
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/auth/session`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${session.access_token}` },
          })
        ).status,
        204,
        "logout revokes the active session",
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/me`, {
            headers: { authorization: `Bearer ${session.access_token}` },
          })
        ).status,
        401,
      );

      const userA = await signIn("user-a@example.test");
      const userB = await signIn("user-b@example.test");
      const walletA = "A".repeat(32);
      const walletB = "B".repeat(32);
      const setWallet = async (token: string, wallet: string) =>
        fetch(`${baseUrl}/v1/me/wallet`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ wallet_address: wallet }),
        });
      assert.equal((await setWallet(userA.access_token, walletA)).status, 200);
      assert.equal((await setWallet(userB.access_token, walletB)).status, 200);

      const policyUrl = "https://demo.wax.test/products/aurora-anc-headphones";
      const normalizedPolicyUrl = normalizeUrl(policyUrl);
      const policyProductHash = productHash(normalizedPolicyUrl);
      const policyProduct = await testPool.query<{ id: string }>(
        `insert into products (url, product_hash, store, title)
         values ($1, $2, 'demo', 'Aurora ANC Wireless Headphones')
         returning id`,
        [normalizedPolicyUrl, policyProductHash],
      );
      await testPool.query(
        `insert into price_observations (product_id, price, currency, usd_cents, source)
         values ($1, 10000, 'USD', 10000, 'demo')`,
        [policyProduct.rows[0].id],
      );
      await assert.rejects(
        testPool.query(
          `insert into price_observations (product_id, price, currency, source)
           values ($1, 0, 'USD', 'demo')`,
          [policyProduct.rows[0].id],
        ),
        (error: { code?: string }) => error.code === "23514",
      );
      await assert.rejects(
        testPool.query(
          `insert into price_observations (product_id, price, currency, source)
           values ($1, 1, 'EUR', 'demo')`,
          [policyProduct.rows[0].id],
        ),
        (error: { code?: string }) => error.code === "23514",
      );
      const policyRequest = (token: string, orderRef: string, purchasePrice = 10_199, currency = "USD") =>
        fetch(`${baseUrl}/v1/policy-requests`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            product_url: policyUrl,
            order_ref: orderRef,
            purchase_price: purchasePrice,
            currency,
            purchased_at: new Date().toISOString(),
          }),
        });
      assert.equal((await policyRequest(userA.access_token, "within-tolerance")).status, 202);
      assert.equal(
        (await policyRequest(userA.access_token, "outside-tolerance", 10_201)).status,
        422,
        "a price 2.01% from the page price is rejected",
      );
      assert.equal(
        (await policyRequest(userA.access_token, "decimal-price", 10_199.5)).status,
        400,
        "policy prices must be integer cents",
      );
      assert.equal(
        (await policyRequest(userA.access_token, "unknown-currency", 10_199, "EUR")).status,
        400,
        "unknown currencies are rejected",
      );
      assert.equal(
        (await policyRequest(userA.access_token, "duplicate-order")).status,
        202,
      );
      assert.equal(
        (await policyRequest(userA.access_token, "duplicate-order")).status,
        409,
        "duplicate order references are rejected",
      );
      const duplicateRace = await Promise.all([
        policyRequest(userB.access_token, "parallel-order"),
        policyRequest(userB.access_token, "parallel-order"),
      ]);
      assert.deepEqual(
        duplicateRace.map((response) => response.status).sort(),
        [202, 409],
        "only one concurrent request for an order reference succeeds",
      );

      const handoffResponse = await fetch(`${baseUrl}/v1/session-handoff`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${userA.access_token}`,
        },
      });
      assert.equal(handoffResponse.status, 200);
      const handoff = (await handoffResponse.json()) as {
        email: string;
        code: string;
      };
      assert.equal(handoff.email, userA.user.email);
      assert.match(handoff.code, /^\d{8}$/);
      const handoffHash = hashEmailCode(handoff.email, handoff.code, pepper);
      const storedHandoff = await testPool.query<{ code_hash: Buffer }>(
        "select code_hash from session_handoffs where email = $1 order by created_at desc limit 1",
        [handoff.email],
      );
      assert.deepEqual(storedHandoff.rows[0]?.code_hash, handoffHash);
      const handoffExpiry = await testPool.query<{ expires_at: Date }>(
        "select expires_at from session_handoffs where email = $1 order by created_at desc limit 1",
        [handoff.email],
      );
      assert.ok(handoffExpiry.rows[0].expires_at > new Date());
      assert.ok(handoffExpiry.rows[0].expires_at.getTime() <= Date.now() + 5 * 60_000);
      const handoffLogin = await fetch(
        `${baseUrl}/v1/session-handoff/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(handoff),
        },
      );
      assert.equal(handoffLogin.status, 200);
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/session-handoff/verify`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(handoff),
          })
        ).status,
        401,
        "handoff codes work once",
      );
      const expiredHandoffResponse = await fetch(`${baseUrl}/v1/session-handoff`, {
        method: "POST",
        headers: { authorization: `Bearer ${userA.access_token}` },
      });
      assert.equal(expiredHandoffResponse.status, 200);
      const expiredHandoff = (await expiredHandoffResponse.json()) as {
        email: string;
        code: string;
      };
      await testPool.query(
        "update session_handoffs set expires_at = now() - interval '1 second' where email = $1",
        [expiredHandoff.email],
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/session-handoff/verify`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(expiredHandoff),
          })
        ).status,
        401,
        "expired handoff codes cannot create sessions",
      );
      const testProductHash = "a".repeat(64);
      const product = await testPool.query<{ id: string }>(
        `insert into products (url, product_hash, store, title)
         values ('https://demo.wax.pages.dev/products/test-product', $1, 'demo', 'Test product')
         returning id`,
        [testProductHash],
      );
      const policyA = "1".repeat(64);
      const policyB = "2".repeat(64);
      const policyRows = await testPool.query<{
        id: string;
        order_ref_hash: string;
      }>(
        `insert into policies
          (user_id, product_id, store, order_ref_hash, purchase_price, purchased_at, starts_at, expires_at, cap_cents, status)
         values
          ($1, $2, 'demo', $3, 1000, now(), now(), now() + interval '30 days', 500, 'active'),
          ($4, $2, 'demo', $5, 2000, now(), now(), now() + interval '30 days', 500, 'active')
         returning id, order_ref_hash`,
        [userA.user.id, product.rows[0].id, policyA, userB.user.id, policyB],
      );
      const dashboardA = await fetch(`${baseUrl}/v1/dashboard/items`, {
        headers: { authorization: `Bearer ${userA.access_token}` },
      });
      const dashboardB = await fetch(`${baseUrl}/v1/dashboard/items`, {
        headers: { authorization: `Bearer ${userB.access_token}` },
      });
      assert.equal(dashboardA.status, 200);
      assert.equal(dashboardB.status, 200);
      const dataA = (await dashboardA.json()) as {
        policies: Array<{ order_ref_hash: string }>;
      };
      const dataB = (await dashboardB.json()) as {
        policies: Array<{ order_ref_hash: string }>;
      };
      assert.deepEqual(
        dataA.policies.map((row) => row.order_ref_hash),
        [policyA],
      );
      assert.deepEqual(
        dataB.policies.map((row) => row.order_ref_hash),
        [policyB],
      );
      assert.equal(policyRows.rows.length, 2);

      const isolatedRequests = await testPool.query<{ id: string; user_id: string }>(
        `insert into policy_requests
          (user_id, store, product_url, product_hash, order_ref_hash, claimed_price, currency, purchased_at, wallet_address)
         values
          ($1, 'demo', $2, $3, $4, 10000, 'USD', now(), $5),
          ($6, 'demo', $2, $3, $7, 10000, 'USD', now(), $8)
         returning id, user_id`,
        [
          userA.user.id,
          normalizedPolicyUrl,
          policyProductHash,
          "3".repeat(64),
          walletA,
          userB.user.id,
          "4".repeat(64),
          walletB,
        ],
      );
      const userARequests = await fetch(`${baseUrl}/v1/policy-requests`, {
        headers: { authorization: `Bearer ${userA.access_token}` },
      });
      assert.equal(userARequests.status, 200);
      const requestsA = (await userARequests.json()) as Array<{ id: string }>;
      assert.ok(requestsA.some((row) => row.id === isolatedRequests.rows[0].id));
      assert.equal(
        requestsA.some((row) => row.id === isolatedRequests.rows[1].id),
        false,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/policy-requests/${isolatedRequests.rows[1].id}`, {
            headers: { authorization: `Bearer ${userA.access_token}` },
          })
        ).status,
        404,
        "users cannot retrieve another user's policy request",
      );

      const asApiUser = async <T>(userId: string, operation: (client: import("pg").PoolClient) => Promise<T>) => {
        const client = await directPool!.connect();
        try {
          await client.query("begin");
          await client.query("set local role wax_api");
          await client.query("select set_config('app.user_id', $1, true)", [userId]);
          const result = await operation(client);
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
      };
      const directPolicies = await asApiUser(userA.user.id, (client) =>
        client.query<{ user_id: string }>("select user_id from policies"),
      );
      assert.deepEqual(directPolicies.rows.map((row) => row.user_id), [userA.user.id]);
      const directRequests = await asApiUser(userA.user.id, (client) =>
        client.query<{ user_id: string }>("select user_id from policy_requests"),
      );
      assert.ok(directRequests.rows.every((row) => row.user_id === userA.user.id));
      const directWallets = await asApiUser(userA.user.id, (client) =>
        client.query<{ id: string; wallet_address: string | null }>(
          "select id, wallet_address from users",
        ),
      );
      assert.deepEqual(
        directWallets.rows.map((row) => row.id),
        [userA.user.id],
      );
      const directSessions = await asApiUser(userA.user.id, (client) =>
        client.query<{ user_id: string }>("select user_id from api_sessions"),
      );
      assert.ok(directSessions.rows.every((row) => row.user_id === userA.user.id));
      const updateOtherWallet = await asApiUser(userA.user.id, (client) =>
        client.query(
          "update users set wallet_address = $1 where id = $2 returning id",
          ["C".repeat(32), userB.user.id],
        ),
      );
      assert.equal(updateOtherWallet.rowCount, 0);
      const updateOtherSession = await asApiUser(userA.user.id, (client) =>
        client.query(
          "update api_sessions set revoked_at = now() where user_id = $1 returning id",
          [userB.user.id],
        ),
      );
      assert.equal(updateOtherSession.rowCount, 0);
      await assert.rejects(
        asApiUser(userA.user.id, (client) =>
          client.query("update policies set status = 'cancelled' where user_id = $1", [userB.user.id]),
        ),
        (error: { code?: string }) => error.code === "42501",
      );
      const updateOtherRequest = await asApiUser(userA.user.id, (client) =>
        client.query(
          "update policy_requests set status = 'rejected' where user_id = $1 returning id",
          [userB.user.id],
        ),
      );
      assert.equal(updateOtherRequest.rowCount, 0);
      assert.equal(
        (
          await setWallet(userA.access_token, "C".repeat(32)).then((response) =>
            response.json(),
          )
        ).wallet_address,
        "C".repeat(32),
        "wallet updates ignore another user's id",
      );
      assert.equal(
        (await setWallet(userA.access_token, walletA).then((response) => response.json())).wallet_address,
        walletA,
      );
      const userAWallet = await fetch(`${baseUrl}/v1/me/wallet`, {
        headers: { authorization: `Bearer ${userA.access_token}` },
      });
      assert.equal((await userAWallet.json() as { wallet_address: string }).wallet_address, walletA);
      const userBWallet = await fetch(`${baseUrl}/v1/me/wallet`, {
        headers: { authorization: `Bearer ${userB.access_token}` },
      });
      assert.equal((await userBWallet.json() as { wallet_address: string }).wallet_address, walletB);

      await testPool.query(
        "delete from api_rate_limits where bucket = 'policy_request_user' and key_hash = $1",
        [hashSecret(userA.user.id, pepper)],
      );
      for (let index = 0; index < 10; index++) {
        assert.equal(
          (await policyRequest(userA.access_token, `daily-limit-${index}`)).status,
          202,
        );
      }
      assert.equal(
        (await policyRequest(userA.access_token, "daily-limit-overflow")).status,
        429,
        "policy requests enforce a per-user daily limit",
      );

      const expiringEmail = "session-expiry@example.test";
      const expiringSession = await signIn(expiringEmail);
      await testPool.query(
        "update api_sessions set expires_at = now() - interval '1 second' where token_hash = $1",
        [hashSecret(expiringSession.access_token, pepper)],
      );
      const expiredSessionResponse = await fetch(`${baseUrl}/v1/me`, {
        headers: { authorization: `Bearer ${expiringSession.access_token}` },
      });
      assert.equal(
        expiredSessionResponse.status,
        401,
        "expired sessions cannot authenticate",
      );

      const limitedEmail = "limited@example.test";
      for (let i = 0; i < 3; i++)
        assert.equal((await issueCode(limitedEmail)).status, 202);
      assert.equal(
        (await issueCode(limitedEmail)).status,
        429,
        "email limit blocks a fourth code",
      );
      await testPool.query("delete from api_rate_limits where bucket = 'email_code_ip'");
      for (let i = 0; i < 10; i++)
        assert.equal(
          (await issueCode(`ip-limit-${i}@example.test`)).status,
          202,
        );
      assert.equal(
        (await issueCode("ip-limit-over@example.test")).status,
        429,
        "IP limit blocks the eleventh request",
      );

      const storedSession = await testPool.query<{
        token_hash: Buffer;
        expires_at: Date;
      }>(
        "select token_hash, expires_at from api_sessions where user_id = $1 order by created_at desc limit 1",
        [session.user.id],
      );
      assert.ok(storedSession.rows[0]);
      assert.deepEqual(
        storedSession.rows[0].token_hash,
        hashSecret(session.access_token, pepper),
      );
      assert.ok(storedSession.rows[0].expires_at > new Date());
    } finally {
      if (apiChild) await stopApi(apiChild);
      if (smtpStarted) await smtp.close();
      await directPool?.end();
      await testPool?.end();
      if (databaseCreated)
        await adminPool.query(`drop database "${dbName}" with (force)`);
      if (roleCreated) {
        await adminPool.query(`revoke wax_api from "${loginRole}"`);
        await adminPool.query(`drop role "${loginRole}"`);
      }
      await adminPool.end();
    }
  },
);
