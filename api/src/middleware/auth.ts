import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { verifyToken } from "../utils/jwt.ts";
import { query } from "../db/client.ts";
import { COOKIE_NAME } from "../utils/authCookie.ts";
import { ApiError, forbidden } from "../utils/errors.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";

export function readToken(c: Context): string | undefined {
  return getCookie(c, COOKIE_NAME) ?? c.req.header("Authorization")?.split(" ")[1];
}

export async function loadSessionUser(userId: number, sessionVersion: number): Promise<SessionUser | null> {
  const rows = await query<SessionUser>(
    `SELECT u.id, u.email, u.first_name, u.last_name, u.language, u.morning_email, u.totp_enabled,
       u.created_at, u.updated_at, m.role, m.team_id, t.name AS team_name, m.workspace_id,
       row_to_json(w) AS workspace
     FROM users u
     JOIN workspace_members m ON m.user_id = u.id
     JOIN workspaces w ON w.id = m.workspace_id
     LEFT JOIN teams t ON t.id = m.team_id
     WHERE u.id = $1 AND u.session_version = $2 AND u.deactivated_at IS NULL`,
    [userId, sessionVersion],
  );
  return rows[0] ?? null;
}

// Readers can still manage their own account and notifications.
const OWN_ACCOUNT = /^\/api\/(auth|notifications)(\/|$)/;

export async function authenticateToken(c: Context<{ Variables: AppVariables }>, next: Next) {
  const token = readToken(c);
  if (!token) throw new ApiError(401, "sign_in_required", "Access token required");

  const payload = await verifyToken(token).catch(() => null);
  const user = payload && payload.purpose === "session"
    ? await loadSessionUser(payload.userId, payload.sessionVersion)
    : null;
  if (!user) throw new ApiError(401, "session_ended", "Your session has ended. Sign in again.");

  const readsOnly = c.req.method === "GET" || c.req.method === "HEAD";
  if (user.role === "reader" && !readsOnly && !OWN_ACCOUNT.test(c.req.path)) {
    throw forbidden("Your account can only read");
  }
  c.set("user", user);
  await next();
}

export async function requireAdmin(c: Context<{ Variables: AppVariables }>, next: Next) {
  if (c.get("user").role !== "admin") throw forbidden("Admin access required");
  await next();
}
