import { Hono } from "hono";
import { z } from "zod";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";
import { Params } from "../utils/list.ts";
import { queryValidator } from "../utils/validate.ts";

/** Colleagues, for choosing an owner or who does something. */
const members = new Hono<{ Variables: AppVariables }>();
members.use(authenticateToken);

members.get("/", queryValidator(z.object({ search: z.string().trim().optional() })), async (c) => {
  const user = c.get("user");
  const params = new Params();
  const { search } = c.req.valid("query");
  const filter = search
    ? `AND search_text(u.first_name, u.last_name, u.email) LIKE '%' || search_text(${params.add(search)}) || '%'`
    : "";
  const rows = await query<{ id: number; name: string; team_name: string | null }>(
    `SELECT u.id, u.first_name || ' ' || u.last_name AS name, t.name AS team_name
     FROM users u JOIN workspace_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id
     WHERE m.workspace_id = ${user.workspace_id} AND m.role <> 'reader' AND u.deactivated_at IS NULL ${filter}
     ORDER BY (u.id = ${user.id}) DESC, u.first_name, u.last_name LIMIT 20`,
    params.values,
  );
  return c.json(rows.map((r) => ({ id: r.id, name: r.name, teamName: r.team_name })));
});

members.get("/teams", async (c) => {
  const rows = await query<{ id: number; name: string; members: number }>(
    `SELECT t.id, t.name, COUNT(u.id)::int AS members FROM teams t
     LEFT JOIN workspace_members m ON m.team_id = t.id
     LEFT JOIN users u ON u.id = m.user_id AND u.deactivated_at IS NULL
     WHERE t.workspace_id = $1 GROUP BY t.id ORDER BY t.name`,
    [c.get("user").workspace_id],
  );
  return c.json(rows);
});

export default members;
