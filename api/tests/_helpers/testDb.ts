import { env } from "../../src/config/env.ts";
import { pool, query } from "../../src/db/client.ts";
import { addressFailures, signInFailures } from "../../src/middleware/rateLimit.ts";

/** Empties every table. Refuses to run on a database that isn't meant for tests. */
export async function resetDb(): Promise<void> {
  if (!env.dbName.includes("test")) throw new Error(`${env.dbName} is not a test database`);
  const tables = await query<{ name: string }>(
    "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  await query(`TRUNCATE TABLE ${tables.map((t) => `"${t.name}"`).join(", ")} RESTART IDENTITY CASCADE`);
  signInFailures.clear();
  addressFailures.clear();
}

export async function closeTestDb(): Promise<void> {
  await pool.end();
}
