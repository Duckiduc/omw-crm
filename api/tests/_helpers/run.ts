/**
 * Runs the test files in groups, each on its own database, so they don't wait
 * for each other. Creates and migrates the databases first.
 * Give file names to run only those: deno task test deals contacts
 */
import { Client } from "@db/postgres";
import { env } from "../../src/config/env.ts";

const GROUPS = Number(Deno.env.get("TEST_GROUPS") ?? "4");
const TESTS = new URL("..", import.meta.url).pathname;
if (!env.dbName.includes("test")) throw new Error(`${env.dbName} is not a test database`);

const wanted = Deno.args;
const files = [...Deno.readDirSync(TESTS)]
  .filter((f) => f.name.endsWith(".test.ts") && (wanted.length === 0 || wanted.some((w) => f.name.startsWith(`${w}.`))))
  .map((f) => ({ path: TESTS + f.name, size: Deno.statSync(TESTS + f.name).size }))
  .sort((a, b) => b.size - a.size);

const groups = Array.from({ length: Math.min(GROUPS, files.length) }, (_, i) => ({
  db: i === 0 ? env.dbName : `${env.dbName}_${i + 1}`,
  files: [] as string[],
  size: 0,
}));
for (const file of files) {
  const smallest = groups.reduce((a, b) => (b.size < a.size ? b : a));
  smallest.files.push(file.path);
  smallest.size += file.size;
}

const admin = new Client({
  hostname: env.dbHost,
  port: env.dbPort,
  user: env.dbUser,
  password: env.dbPassword,
  database: "postgres",
});
await admin.connect();
for (const { db } of groups) {
  const { rows } = await admin.queryArray("SELECT 1 FROM pg_database WHERE datname = $1", [db]);
  if (rows.length === 0) await admin.queryArray(`CREATE DATABASE "${db}"`);
}
await admin.end();

const uploads = await Deno.makeTempDir({ prefix: "omw-crm-test-" });
const decoder = new TextDecoder();
const results = await Promise.all(groups.map(async ({ db, files }) => {
  const run = (args: string[]) =>
    new Deno.Command(Deno.execPath(), { args, env: { DB_NAME: db, UPLOADS_DIR: uploads }, stdout: "piped", stderr: "piped" })
      .output();
  const migrated = await run(["run", "-A", new URL("../../src/db/migrate.ts", import.meta.url).pathname]);
  const result = migrated.success ? await run(["test", "-A", ...files]) : migrated;
  return { success: result.success, text: decoder.decode(result.stdout) + decoder.decode(result.stderr) };
}));
await Deno.remove(uploads, { recursive: true });
for (const { text } of results) console.log(text);
if (results.some((r) => !r.success)) Deno.exit(1);
