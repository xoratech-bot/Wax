import { Pool } from "pg";

export type DbRow = Record<string, unknown>;

export type DbResult<Row extends DbRow = DbRow> = {
  rows: Row[];
  rowCount: number | null;
};

export interface QueryExecutor {
  query<Row extends DbRow = DbRow>(
    text: string,
    values?: unknown[],
  ): Promise<DbResult<Row>>;
}

export interface DbConnection extends QueryExecutor {
  release(): void;
}

export interface AgentDatabase extends QueryExecutor {
  connect(): Promise<DbConnection>;
  end(): Promise<void>;
}

export function createAgentDatabase(
  env: NodeJS.ProcessEnv = process.env,
): AgentDatabase {
  const connectionString = env.DATABASE_URL;
  if (!connectionString)
    throw new Error("DATABASE_URL is required for the Wax agent");
  return new Pool({ connectionString, max: 10, application_name: "wax-agent" });
}

export async function inTransaction<T>(
  db: AgentDatabase,
  operation: (client: DbConnection) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("begin");
    const result = await operation(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch (rollbackError) {
      console.error("database rollback failed", rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}
