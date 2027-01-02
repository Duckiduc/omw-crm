import { Hono } from "hono";
import { z } from "zod";
import { query, withTransaction } from "../db/client.ts";
import { authenticateToken, requireAdmin } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";
import { getContact } from "../utils/access.ts";
import { badRequest } from "../utils/errors.ts";
import { erasePerson, RETENTION_FROM } from "../utils/privacy.ts";
import { jsonValidator } from "../utils/validate.ts";

const privacy = new Hono<{ Variables: AppVariables }>();
privacy.use(authenticateToken);
privacy.use(requireAdmin);

const LIST_LIMIT = 200;

/** People kept longer than the rules allow. */
privacy.get("/retention", async (c) => {
  const rows = await query<{ total: number }>(
    `SELECT c.id, trim(c.first_name || ' ' || c.last_name) AS name, o.name AS "organizationName",
       COALESCE(o.type, 'prospect') AS type, heard.at AS "lastHeardAt", c.created_at AS "createdAt",
       COUNT(*) OVER ()::int AS total
     FROM ${RETENTION_FROM} AND c.workspace_id = $1 ORDER BY heard.at LIMIT ${LIST_LIMIT}`,
    [c.get("user").workspace_id],
  );
  return c.json({ total: rows[0]?.total ?? 0, people: rows.map(({ total: _total, ...row }) => row) });
});

const eraseSchema = z.object({
  ids: z.array(z.number().int()).min(1).max(LIST_LIMIT),
  mode: z.enum(["delete", "anonymise"]),
});

privacy.post("/retention", jsonValidator(eraseSchema), async (c) => {
  const user = c.get("user");
  const { ids, mode } = c.req.valid("json");
  // Checked again: someone may have written back since the list was opened.
  const due = await query<{ id: number }>(
    `SELECT c.id FROM ${RETENTION_FROM} AND c.workspace_id = $1 AND c.id = ANY($2)`,
    [user.workspace_id, ids],
  );
  if (due.length !== new Set(ids).size) {
    throw badRequest("list_changed", "The list has changed. Reload and try again.");
  }
  const contacts = await Promise.all(due.map(({ id }) => getContact(user, id)));
  const cleanUps = await withTransaction(async (tx) => {
    const done = [];
    for (const contact of contacts) done.push(await erasePerson(tx, user, contact, mode));
    return done;
  });
  for (const cleanUp of cleanUps) await cleanUp();
  return c.json({ erased: due.length });
});

export default privacy;
