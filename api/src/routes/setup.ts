import { Hono } from "hono";
import { env } from "../config/env.ts";
import { query, withTransaction } from "../db/client.ts";
import { createWorkspace } from "../db/seedDefaults.ts";
import { addressFailures, clientAddress } from "../middleware/rateLimit.ts";
import { setupSchema } from "../schemas/auth.schema.ts";
import { audit } from "../utils/audit.ts";
import { sameText } from "../utils/crypto.ts";
import { ApiError, badRequest } from "../utils/errors.ts";
import { hashPassword } from "../utils/password.ts";
import { jsonValidator } from "../utils/validate.ts";
import { startSession } from "./auth.ts";

const setup = new Hono();

async function needsSetup(): Promise<boolean> {
  return (await query("SELECT 1 FROM users LIMIT 1")).length === 0;
}

setup.get("/", async (c) => {
  const needed = await needsSetup();
  return c.json({ needed, codeRequired: needed && env.setupCode !== null });
});

/** First visit: creates the workspace and its administrator. Works once. */
setup.post("/", jsonValidator(setupSchema), async (c) => {
  const body = c.req.valid("json");
  const address = clientAddress(c);
  if (addressFailures.isBlocked(address)) throw new ApiError(429, "too_many_attempts", "Too many attempts");
  if (env.setupCode !== null && !sameText(env.setupCode, body.code ?? "")) {
    addressFailures.hit(address);
    throw badRequest("wrong_setup_code", "This setup code is not correct");
  }
  const password = await hashPassword(body.password);
  const userId = await withTransaction(async (tx) => {
    // Two browsers finishing at the same time must not create two administrators.
    await tx("LOCK TABLE users IN EXCLUSIVE MODE");
    if ((await tx("SELECT 1 FROM users LIMIT 1")).length > 0) {
      throw new ApiError(409, "already_set_up", "This installation already has an administrator");
    }
    const workspaceId = await createWorkspace(tx, body.workspaceName, body.language);
    const [user] = await tx<{ id: number }>(
      "INSERT INTO users (email, password, first_name, last_name) VALUES ($1, $2, $3, $4) RETURNING id",
      [body.email, password, body.firstName, body.lastName],
    );
    await tx("INSERT INTO workspace_members (user_id, workspace_id, role) VALUES ($1, $2, 'admin')", [
      user.id,
      workspaceId,
    ]);
    await audit({ id: user.id, workspace_id: workspaceId }, { action: "user_joined", type: "user", id: user.id }, tx);
    return user.id;
  });
  return c.json({ user: await startSession(c, userId) }, 201);
});

export default setup;
