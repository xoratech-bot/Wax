import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("PostgreSQL test server did not receive a TCP port");
  }
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

const tempDir = await mkdtemp(path.join(tmpdir(), "wax-postgres-test-"));
const port = await unusedPort();
const password = randomBytes(32).toString("hex");
const postgres = new EmbeddedPostgres({
  databaseDir: path.join(tempDir, "data"),
  port,
  user: "postgres",
  password,
  persistent: false,
  autoRehydrateSymlinks: true,
  onError: (error) => console.error(error),
});
let testProcess;

try {
  await postgres.initialise();
  await postgres.start();
  const client = postgres.getPgClient();
  await client.connect();
  const { rows } = await client.query("show server_version_num");
  await client.end();
  if (!String(rows[0].server_version_num).startsWith("16")) {
    throw new Error(`Expected PostgreSQL 16, got ${rows[0].server_version_num}`);
  }

  const adminUrl = new URL(
    `postgresql://${encodeURIComponent("postgres")}:${encodeURIComponent(password)}@127.0.0.1:${port}/postgres`,
  );
  testProcess = spawn(
    "npm",
    ["--prefix", "api", "run", "test:integration"],
    {
      env: {
        ...process.env,
        WAX_TEST_ADMIN_DATABASE_URL: adminUrl.toString(),
      },
      stdio: "inherit",
    },
  );
  const exitCode = await new Promise((resolve, reject) => {
    testProcess.once("error", reject);
    testProcess.once("close", resolve);
  });
  if (exitCode !== 0) process.exitCode = exitCode ?? 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (testProcess && testProcess.exitCode === null) {
    testProcess.kill("SIGTERM");
  }
  await postgres.stop();
  await rm(tempDir, { recursive: true, force: true });
}
