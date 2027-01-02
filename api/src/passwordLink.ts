/**
 * For someone locked out with no administrator left to help. On the server:
 *   docker compose exec app deno run -A src/passwordLink.ts someone@example.com
 * Prints a link to choose a new password, and turns two-step sign-in off.
 */
import { closePool, withTransaction } from "./db/client.ts";
import { createAccountLink } from "./utils/accountLinks.ts";
import { appUrl } from "./utils/mailer.ts";

const email = (Deno.args[0] ?? "").trim().toLowerCase();
const path = await withTransaction(async (tx) => {
  const [user] = await tx<{ id: number; workspace_id: number }>(
    `UPDATE users u SET totp_enabled = FALSE, totp_secret = NULL, recovery_codes = '{}' FROM workspace_members m
     WHERE m.user_id = u.id AND lower(u.email) = $1 AND u.deactivated_at IS NULL RETURNING u.id, m.workspace_id`,
    [email],
  );
  return user && await createAccountLink(tx, {
    kind: "password_reset",
    workspaceId: user.workspace_id,
    email,
    userId: user.id,
  });
});
if (path) console.log(`Works once, for 1 hour: ${await appUrl() ?? ""}${path}`);
else console.error(`No active account uses "${email}".`);
await closePool();
if (!path) Deno.exit(1);
