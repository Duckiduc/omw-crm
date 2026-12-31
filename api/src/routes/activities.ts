import { Hono } from "hono";
import { query, withTransaction } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import {
  createActivitySchema,
  listActivitiesQuerySchema,
  updateActivitySchema,
} from "../schemas/activities.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ActivityRow } from "../types/db.ts";

const activities = new Hono<{ Variables: AppVariables }>();
activities.use(authenticateToken);

interface ActivityWithJoins extends ActivityRow {
  contact_name?: string | null;
  organization_name?: string | null;
  deal_title?: string | null;
  is_shared_with_me?: boolean;
  permissions?: string | null;
}

const FIELD_MAP: Record<string, string> = {
  dueDate: "due_date",
  contactId: "contact_id",
  organizationId: "organization_id",
  dealId: "deal_id",
};

const ORDER_BY_DUE_DATE = `
  ORDER BY
    CASE WHEN a.due_date IS NULL THEN 2 ELSE 1 END,
    ABS(EXTRACT(EPOCH FROM (a.due_date - CURRENT_DATE))) ASC,
    a.created_at DESC
`;

activities.get("/", queryValidator(listActivitiesQuerySchema), async (c) => {
  const user = c.get("user");
  const { page = 1, limit = 20, search, type, completed, contactId, organizationId, dealId } =
    c.req.valid("query");
  const offset = (page - 1) * limit;

  let countSql = `
    SELECT COUNT(*) AS count
    FROM activities a
    LEFT JOIN shares s ON s.item_type = 'activity' AND s.item_id = a.id AND s.shared_with_user_id = $1
    WHERE (a.user_id = $1 OR s.id IS NOT NULL)
  `;
  let dataSql = `
    SELECT a.*,
      c.first_name || ' ' || c.last_name AS contact_name,
      org.name AS organization_name,
      d.title AS deal_title
    FROM activities a
    LEFT JOIN contacts c ON a.contact_id = c.id
    LEFT JOIN organizations org ON a.organization_id = org.id
    LEFT JOIN deals d ON a.deal_id = d.id
    LEFT JOIN shares s ON s.item_type = 'activity' AND s.item_id = a.id AND s.shared_with_user_id = $1
    WHERE (a.user_id = $1 OR s.id IS NOT NULL)
  `;
  const params: unknown[] = [user.id];

  if (search) {
    const condition = ` AND (a.subject ILIKE $${params.length + 1} OR a.description ILIKE $${
      params.length + 1
    } OR a.type ILIKE $${params.length + 1})`;
    countSql += condition;
    dataSql += condition;
    params.push(`%${search}%`);
  }
  if (type) {
    const condition = ` AND a.type = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(type);
  }
  if (completed !== undefined) {
    const condition = ` AND a.completed = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(completed);
  }
  if (contactId !== undefined) {
    const condition = ` AND a.contact_id = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(contactId);
  }
  if (organizationId !== undefined) {
    const condition = ` AND a.organization_id = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(organizationId);
  }
  if (dealId !== undefined) {
    const condition = ` AND a.deal_id = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(dealId);
  }

  const countParams = [...params];
  dataSql += `${ORDER_BY_DUE_DATE} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const [countRows, dataRows] = await Promise.all([
    query<{ count: string }>(countSql, countParams),
    query<ActivityWithJoins>(dataSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    activities: dataRows,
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

activities.get("/upcoming", async (c) => {
  const user = c.get("user");
  const rows = await query<ActivityWithJoins>(
    `SELECT a.*,
      c.first_name || ' ' || c.last_name AS contact_name,
      org.name AS organization_name,
      d.title AS deal_title
    FROM activities a
    LEFT JOIN contacts c ON a.contact_id = c.id
    LEFT JOIN organizations org ON a.organization_id = org.id
    LEFT JOIN deals d ON a.deal_id = d.id
    WHERE a.user_id = $1 AND a.completed = false
      AND (a.due_date IS NULL OR a.due_date >= CURRENT_DATE)
    ${ORDER_BY_DUE_DATE}
    LIMIT 10`,
    [user.id],
  );
  return c.json(rows);
});

activities.get("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<ActivityWithJoins>(
    `SELECT a.*,
      c.first_name || ' ' || c.last_name AS contact_name,
      org.name AS organization_name,
      d.title AS deal_title,
      CASE WHEN a.user_id = $1 THEN false ELSE true END AS is_shared_with_me,
      s.permissions
    FROM activities a
    LEFT JOIN contacts c ON a.contact_id = c.id
    LEFT JOIN organizations org ON a.organization_id = org.id
    LEFT JOIN deals d ON a.deal_id = d.id
    LEFT JOIN shares s ON s.item_type = 'activity' AND s.item_id = a.id AND s.shared_with_user_id = $1
    WHERE a.id = $2 AND (a.user_id = $1 OR s.id IS NOT NULL)`,
    [user.id, id],
  );

  if (rows.length === 0) {
    return c.json({ message: "Activity not found" }, 404);
  }
  return c.json(rows[0]);
});

async function validateForeignKeys(
  body: { contactId?: number | null; organizationId?: number | null; dealId?: number | null },
  ownerId: number,
): Promise<string | null> {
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
  if (body.dealId != null) {
    const rows = await query<{ id: number }>(
      `SELECT d.id FROM deals d
       LEFT JOIN shares s ON s.item_type = 'deal' AND s.item_id = d.id AND s.shared_with_user_id = $2
       WHERE d.id = $1 AND (d.user_id = $2 OR s.id IS NOT NULL)`,
      [body.dealId, ownerId],
    );
    if (rows.length === 0) return "Invalid deal ID";
  }
  return null;
}

activities.post("/", jsonValidator(createActivitySchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");

  const validationError = await validateForeignKeys(body, user.id);
  if (validationError) {
    return c.json({ message: validationError }, 400);
  }

  const [created] = await query<ActivityRow>(
    `INSERT INTO activities (type, subject, description, due_date, contact_id, organization_id, deal_id, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      body.type,
      body.subject,
      body.description || null,
      body.dueDate || null,
      body.contactId ?? null,
      body.organizationId ?? null,
      body.dealId ?? null,
      user.id,
    ],
  );

  return c.json(created, 201);
});

activities.put("/:id", jsonValidator(updateActivitySchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const existing = await query<{ id: number; user_id: number; permissions: string | null }>(
    `SELECT a.id, a.user_id, s.permissions
     FROM activities a
     LEFT JOIN shares s ON s.item_type = 'activity' AND s.item_id = a.id AND s.shared_with_user_id = $2
     WHERE a.id = $1 AND (a.user_id = $2 OR s.id IS NOT NULL)`,
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Activity not found" }, 404);
  }
  const canEdit = existing[0].user_id === user.id || existing[0].permissions === "write";
  if (!canEdit) {
    return c.json({ message: "You don't have permission to edit this activity" }, 403);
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
  if ("dueDate" in updates) {
    normalizedUpdates.dueDate = updates.dueDate || null;
  }

  const { sql, values } = buildUpdateQuery("activities", normalizedUpdates, FIELD_MAP, Number(id));
  const [updated] = await query<ActivityRow>(sql, values);

  return c.json(updated);
});

activities.patch("/:id/toggle-complete", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const updated = await withTransaction(async (tx) => {
    const rows = await tx<ActivityRow>(
      `UPDATE activities SET completed = NOT completed, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, user.id],
    );
    const activity = rows[0];
    if (activity?.completed && activity.contact_id) {
      await tx(
        `UPDATE contacts SET last_contacted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [activity.contact_id],
      );
    }
    return activity;
  });

  if (!updated) {
    return c.json({ message: "Activity not found" }, 404);
  }
  return c.json(updated);
});

activities.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM activities WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );
  if (rows.length === 0) {
    return c.json({ message: "Activity not found or you don't have permission to delete it" }, 404);
  }
  return c.json({ message: "Activity deleted successfully" });
});

export default activities;
