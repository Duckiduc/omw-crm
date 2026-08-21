import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { JwtTokenExpired } from "hono/utils/jwt/types";
import { verifyToken } from "../utils/jwt.ts";
import { query } from "../db/client.ts";
import { COOKIE_NAME } from "../utils/authCookie.ts";
import type { UserRow } from "../types/db.ts";
import type { AppVariables } from "../types/hono.ts";

export async function authenticateToken(
  c: Context<{ Variables: AppVariables }>,
  next: Next,
) {
  const token = getCookie(c, COOKIE_NAME) ??
    c.req.header("Authorization")?.split(" ")[1];

  if (!token) {
    return c.json({ message: "Access token required" }, 401);
  }

  let decoded;
  try {
    decoded = await verifyToken(token);
  } catch (error) {
    if (error instanceof JwtTokenExpired) {
      return c.json({ message: "Token expired" }, 403);
    }
    return c.json({ message: "Invalid token" }, 403);
  }

  const rows = await query<UserRow>(
    "SELECT id, email, first_name, last_name, role, created_at, updated_at FROM users WHERE id = $1",
    [decoded.userId],
  );

  if (rows.length === 0) {
    return c.json({ message: "User not found" }, 401);
  }

  const { password: _password, ...user } = rows[0];
  c.set("user", user);
  await next();
}
