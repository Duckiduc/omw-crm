import { pool } from "./client.ts";

const MIGRATIONS_DIR = new URL("./migrations/", import.meta.url);

async function ensureMigrationsTable(): Promise<void> {
  const connection = await pool.connect();
  try {
    await connection.queryArray(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
  } finally {
    connection.release();
  }
}

async function getAppliedVersions(): Promise<Set<string>> {
  const connection = await pool.connect();
  try {
    const result = await connection.queryObject<{ version: string }>(
      "SELECT version FROM schema_migrations",
    );
    return new Set(result.rows.map((row) => row.version));
  } finally {
    connection.release();
  }
}

async function listMigrationFiles(): Promise<string[]> {
  const files: string[] = [];
  for await (const entry of Deno.readDir(MIGRATIONS_DIR)) {
    if (entry.isFile && entry.name.endsWith(".sql")) {
      files.push(entry.name);
    }
  }
  return files.sort();
}

async function applyMigration(fileName: string): Promise<void> {
  const sql = await Deno.readTextFile(new URL(fileName, MIGRATIONS_DIR));
  const connection = await pool.connect();
  const transaction = connection.createTransaction(`migrate_${fileName.replace(/\W/g, "_")}`);
  try {
    await transaction.begin();
    await transaction.queryArray(sql);
    await transaction.queryArray(
      "INSERT INTO schema_migrations (version) VALUES ($1)",
      [fileName],
    );
    await transaction.commit();
    console.log(`  applied ${fileName}`);
  } catch (error) {
    // A failed statement has already ended the transaction; the error below is the one to show.
    await transaction.rollback().catch(() => {});
    throw new Error(`Migration ${fileName} failed: ${error instanceof Error ? error.message : error}`);
  } finally {
    connection.release();
  }
}

export async function runMigrations(): Promise<void> {
  await ensureMigrationsTable();
  const applied = await getAppliedVersions();
  const files = await listMigrationFiles();
  const pending = files.filter((f) => !applied.has(f));

  if (pending.length === 0) {
    console.log("No pending migrations.");
    return;
  }

  console.log(`Applying ${pending.length} migration(s)...`);
  for (const file of pending) {
    await applyMigration(file);
  }
  console.log("Migrations complete.");
}

if (import.meta.main) {
  try {
    await runMigrations();
  } catch (error) {
    console.error(error);
    Deno.exit(1);
  } finally {
    await pool.end();
  }
}
