/**
 * Adds a demo administrator and the sample data, for local development.
 * Running it again changes nothing. Other accounts are never touched.
 */
import { env } from "../config/env.ts";
import { loadSessionUser } from "../middleware/auth.ts";
import { hashPassword } from "../utils/password.ts";
import { pool, query, withTransaction } from "./client.ts";
import { insertSample } from "./sample.ts";
import { createWorkspace } from "./seedDefaults.ts";

const DEMO_EMAIL = "demo@omwcrm.local";
const DEMO_PASSWORD = "demo-password";

export async function seedDemo(): Promise<void> {
  // The demo password is public, so this must never reach a real server.
  if (env.environment !== "development" || !["localhost", "127.0.0.1", "::1"].includes(env.dbHost)) {
    throw new Error("Demo data can only be added to a local development database.");
  }
  const password = await hashPassword(DEMO_PASSWORD);
  const existing = await query("SELECT 1 FROM users WHERE email = $1", [DEMO_EMAIL]);
  if (existing.length > 0) {
    console.log(`${DEMO_EMAIL} already exists, nothing to do.`);
    return;
  }
  const userId = await withTransaction(async (tx) => {
    const [workspace] = await tx<{ id: number }>("SELECT id FROM workspaces LIMIT 1");
    const workspaceId = workspace?.id ?? await createWorkspace(tx, "Démo", "fr");
    const [user] = await tx<{ id: number }>(
      "INSERT INTO users (email, password, first_name, last_name) VALUES ($1, $2, 'Demo', 'User') RETURNING id",
      [DEMO_EMAIL, password],
    );
    await tx("INSERT INTO workspace_members (user_id, workspace_id, role) VALUES ($1, $2, 'admin')", [
      user.id,
      workspaceId,
    ]);
    return user.id;
  });
  const user = (await loadSessionUser(userId, 1))!;
  await withTransaction((tx) => insertSample(tx, user, user.workspace.language));
  console.log(`Demo data added to ${env.dbName}. Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

if (import.meta.main) {
  try {
    await seedDemo();
  } catch (error) {
    console.error(error);
    Deno.exitCode = 1;
  } finally {
    await pool.end();
  }
}
