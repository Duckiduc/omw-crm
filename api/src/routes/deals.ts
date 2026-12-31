import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { createDealSchema, listDealsQuerySchema, updateDealSchema } from "../schemas/deals.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { DealRow, DealStageRow } from "../types/db.ts";

const deals = new Hono<{ Variables: AppVariables }>();
deals.use(authenticateToken);

interface DealWithJoins extends DealRow {
  stage_name?: string | null;
  contact_name?: string | null;
  organization_name?: string | null;
  is_shared_with_me?: boolean;
  permissions?: string | null;
}

const FIELD_MAP: Record<string, string> = {
  stageId: "stage_id",
  contactId: "contact_id",
  organizationId: "organization_id",
  expectedCloseDate: "expected_close_date",
};

deals.get("/stages", async (c) => {
  const user = c.get("user");
  const rows = await query<DealStageRow>(
    "SELECT * FROM deal_stages WHERE user_id = $1 ORDER BY order_index",
    [user.id],
  );
  return c.json(rows);
});

deals.get("/", queryValidator(listDealsQuerySchema), async (c) => {
  const user = c.get("user");
  const { page = 1, limit = 20, search, stageId, organizationId } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let countSql = `
    SELECT COUNT(*) AS count
    FROM deals d
    LEFT JOIN shares s ON s.item_type = 'deal' AND s.item_id = d.id AND s.shared_with_user_id = $1
    WHERE (d.user_id = $1 OR s.id IS NOT NULL)
  `;
  let dataSql = `
    SELECT d.*,
      ds.name AS stage_name,
      c.first_name || ' ' || c.last_name AS contact_name,
      org.name AS organization_name,
      CASE WHEN d.user_id = $1 THEN false ELSE true END AS is_shared_with_me,
      s.permissions
    FROM deals d
    LEFT JOIN deal_stages ds ON d.stage_id = ds.id
    LEFT JOIN contacts c ON d.contact_id = c.id
    LEFT JOIN organizations org ON d.organization_id = org.id
    LEFT JOIN shares s ON s.item_type = 'deal' AND s.item_id = d.id AND s.shared_with_user_id = $1
    WHERE (d.user_id = $1 OR s.id IS NOT NULL)
  `;
  const params: unknown[] = [user.id];

  if (search) {
    const condition = ` AND (d.title ILIKE $${params.length + 1} OR org.name ILIKE $${params.length + 1})`;
    countSql += condition;
    dataSql += condition;
    params.push(`%${search}%`);
  }
  if (stageId !== undefined) {
    const condition = ` AND d.stage_id = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(stageId);
  }
  if (organizationId !== undefined) {
    const condition = ` AND d.organization_id = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(organizationId);
  }

  const countParams = [...params];
  dataSql += ` ORDER BY d.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const [countRows, dataRows] = await Promise.all([
    query<{ count: string }>(countSql, countParams),
    query<DealWithJoins>(dataSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    deals: dataRows,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  });
});

deals.get("/by-stage", async (c) => {
  const user = c.get("user");
  const stages = await query<DealStageRow>(
    "SELECT * FROM deal_stages WHERE user_id = $1 ORDER BY order_index",
    [user.id],
  );

  const result: Record<number, { stage: DealStageRow; deals: DealWithJoins[] }> = {};
  for (const stage of stages) {
    const stageDeals = await query<DealWithJoins>(
      `SELECT d.*, c.first_name || ' ' || c.last_name AS contact_name, org.name AS organization_name
       FROM deals d
       LEFT JOIN contacts c ON d.contact_id = c.id
       LEFT JOIN organizations org ON d.organization_id = org.id
       WHERE d.stage_id = $1 AND d.user_id = $2
       ORDER BY d.created_at DESC`,
      [stage.id, user.id],
    );
    result[stage.id] = { stage, deals: stageDeals };
  }

  return c.json(result);
});

deals.get("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<DealWithJoins>(
    `SELECT d.*,
      ds.name AS stage_name,
      c.first_name || ' ' || c.last_name AS contact_name,
      org.name AS organization_name,
      CASE WHEN d.user_id = $1 THEN false ELSE true END AS is_shared_with_me,
      s.permissions
    FROM deals d
    LEFT JOIN deal_stages ds ON d.stage_id = ds.id
    LEFT JOIN contacts c ON d.contact_id = c.id
    LEFT JOIN organizations org ON d.organization_id = org.id
    LEFT JOIN shares s ON s.item_type = 'deal' AND s.item_id = d.id AND s.shared_with_user_id = $1
    WHERE d.id = $2 AND (d.user_id = $1 OR s.id IS NOT NULL)`,
    [user.id, id],
  );

  if (rows.length === 0) {
    return c.json({ message: "Deal not found" }, 404);
  }
  return c.json(rows[0]);
});

async function validateForeignKeys(
  body: { stageId?: number | null; contactId?: number | null; organizationId?: number | null },
  ownerId: number,
): Promise<string | null> {
  if (body.stageId != null) {
    const rows = await query<{ id: number }>(
      "SELECT id FROM deal_stages WHERE id = $1 AND user_id = $2",
      [body.stageId, ownerId],
    );
    if (rows.length === 0) return "Invalid stage ID";
  }
  if (body.contactId != null) {
    const rows = await query<{ id: number }>(
      `SELECT c.id FROM contacts c
       LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $2
       WHERE c.id = $1 AND (c.user_id = $2 OR s.id IS NOT NULL)`,
      [body.contactId, ownerId],
    );
    if (rows.length === 0) return "Invalid contact ID";
  }
  if (body.organizationId != null) {
    const rows = await query<{ id: number }>(
      "SELECT id FROM organizations WHERE id = $1 AND user_id = $2",
      [body.organizationId, ownerId],
    );
    if (rows.length === 0) return "Invalid organization ID";
  }
  return null;
}

deals.post("/", jsonValidator(createDealSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");

  const validationError = await validateForeignKeys(body, user.id);
  if (validationError) {
    return c.json({ message: validationError }, 400);
  }

  const [created] = await query<DealRow>(
    `INSERT INTO deals (title, value, currency, stage_id, contact_id, organization_id, expected_close_date, probability, notes, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      body.title,
      body.value ?? 0,
      body.currency ?? "USD",
      body.stageId ?? null,
      body.contactId ?? null,
      body.organizationId ?? null,
      body.expectedCloseDate || null,
      body.probability ?? 0,
      body.notes || null,
      user.id,
    ],
  );

  return c.json(created, 201);
});

deals.put("/:id", jsonValidator(updateDealSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const existing = await query<{ id: number; user_id: number; permissions: string | null }>(
    `SELECT d.id, d.user_id, s.permissions
     FROM deals d
     LEFT JOIN shares s ON s.item_type = 'deal' AND s.item_id = d.id AND s.shared_with_user_id = $2
     WHERE d.id = $1 AND (d.user_id = $2 OR s.id IS NOT NULL)`,
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Deal not found" }, 404);
  }
  const canEdit = existing[0].user_id === user.id || existing[0].permissions === "write";
  if (!canEdit) {
    return c.json({ message: "You don't have permission to edit this deal" }, 403);
  }

  const validationError = await validateForeignKeys(updates, existing[0].user_id);
  if (validationError) {
    return c.json({ message: validationError }, 400);
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  // The form sends "" for a cleared date, which Postgres can't store as a date.
  const normalizedUpdates: Record<string, unknown> = { ...updates };
  if ("expectedCloseDate" in updates) {
    normalizedUpdates.expectedCloseDate = updates.expectedCloseDate || null;
  }

  const { sql, values } = buildUpdateQuery("deals", normalizedUpdates, FIELD_MAP, Number(id));
  const [updated] = await query<DealRow>(sql, values);

  return c.json(updated);
});

deals.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM deals WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );
  if (rows.length === 0) {
    return c.json({ message: "Deal not found or you don't have permission to delete it" }, 404);
  }
  return c.json({ message: "Deal deleted successfully" });
});

export default deals;
