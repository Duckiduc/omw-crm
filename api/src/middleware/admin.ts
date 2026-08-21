import type { Context, Next } from "hono";
import type { AppVariables } from "../types/hono.ts";

export async function requireAdmin(c: Context<{ Variables: AppVariables }>, next: Next) {
  const user = c.get("user");
  if (!user) {
    return c.json({ message: "Authentication required" }, 401);
  }
  if (user.role !== "admin") {
    return c.json({ message: "Admin access required" }, 403);
  }
  await next();
}
