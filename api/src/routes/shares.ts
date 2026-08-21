import { Hono } from "hono";
import { PostgresError } from "@db/postgres";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { createShareSchema, listSharesQuerySchema, updateShareSchema } from "../schemas/shares.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ShareRow } from "../types/db.ts";

const shares = new Hono<{ Variables: AppVariables }>();
shares.use(authenticateToken);

const UNIQUE_VIOLATION = "23505";

const RESOURCE_TABLES: Record<string, string> = {
  contact: "contacts",
  activity: "activities",
  deal: "deals",
};

interface ShareWithSharedBy extends ShareRow {
  shared_by_first_name: string;
  shared_by_last_name: string;
  shared_by_email: string;
}

interface ShareWithSharedWith extends ShareRow {
  shared_with_first_name: string;
  shared_with_last_name: string;
  shared_with_email: string;
}

shares.get("/shared-with-me", queryValidator(listSharesQuerySchema), async (c) => {
  const user = c.get("user");
  const { type, page = 1, limit = 20 } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let whereClause = "WHERE s.shared_with_user_id = $1";
  const params: unknown[] = [user.id];
  if (type) {
    whereClause += ` AND s.item_type = $${params.length + 1}`;
    params.push(type);
  }

  const dataSql = `
    SELECT s.*,
      u.first_name AS shared_by_first_name, u.last_name AS shared_by_last_name, u.email AS shared_by_email,
      CASE
        WHEN s.item_type = 'contact' THEN
          (SELECT json_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'email', email, 'phone', phone,
            'organization_name', (SELECT name FROM organizations WHERE id = contacts.organization_id))
           FROM contacts WHERE id = s.item_id)
        WHEN s.item_type = 'activity' THEN
          (SELECT json_build_object('id', id, 'subject', subject, 'description', description, 'due_date', due_date)
           FROM activities WHERE id = s.item_id)
        WHEN s.item_type = 'deal' THEN
          (SELECT json_build_object('id', id, 'title', title, 'value', value, 'currency', currency, 'probability', probability, 'notes', notes)
           FROM deals WHERE id = s.item_id)
      END AS resource_data
    FROM shares s
    JOIN users u ON s.shared_by_user_id = u.id
    ${whereClause}
    ORDER BY s.created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;
  const countSql = `SELECT COUNT(*) AS count FROM shares s ${whereClause}`;

  const [dataRows, countRows] = await Promise.all([
    query<ShareWithSharedBy>(dataSql, [...params, limit, offset]),
    query<{ count: string }>(countSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    shares: dataRows,
    pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
  });
});

shares.get("/shared-by-me", queryValidator(listSharesQuerySchema), async (c) => {
  const user = c.get("user");
  const { type, page = 1, limit = 20 } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let whereClause = "WHERE s.shared_by_user_id = $1";
  const params: unknown[] = [user.id];
  if (type) {
    whereClause += ` AND s.item_type = $${params.length + 1}`;
    params.push(type);
  }

  const dataSql = `
    SELECT s.*, u.first_name AS shared_with_first_name, u.last_name AS shared_with_last_name, u.email AS shared_with_email
    FROM shares s
    JOIN users u ON s.shared_with_user_id = u.id
    ${whereClause}
    ORDER BY s.created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;
  const countSql = `SELECT COUNT(*) AS count FROM shares s ${whereClause}`;

  const [dataRows, countRows] = await Promise.all([
    query<ShareWithSharedWith>(dataSql, [...params, limit, offset]),
    query<{ count: string }>(countSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    shares: dataRows,
    pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
  });
});

shares.get("/users", async (c) => {
  const user = c.get("user");
  const rows = await query<{ id: number; first_name: string; last_name: string; email: string }>(
    "SELECT id, first_name, last_name, email FROM users WHERE id != $1 ORDER BY first_name, last_name",
    [user.id],
  );
  return c.json(rows.map((u) => ({ id: u.id, firstName: u.first_name, lastName: u.last_name, email: u.email })));
});

shares.get("/", queryValidator(listSharesQuerySchema), async (c) => {
  const user = c.get("user");
  const { resource_type, page = 1, limit = 20 } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let whereClause = "WHERE (s.shared_with_user_id = $1 OR s.shared_by_user_id = $1)";
  const params: unknown[] = [user.id];
  if (resource_type) {
    whereClause += ` AND s.item_type = $${params.length + 1}`;
    params.push(resource_type);
  }
  params.push(limit, offset);

  interface CombinedShareRow extends ShareRow {
    shared_by_first_name: string | null;
    shared_by_last_name: string | null;
    shared_by_email: string | null;
    shared_with_first_name: string | null;
    shared_with_last_name: string | null;
    shared_with_email: string | null;
    resource_data: Record<string, unknown> | null;
  }

  const rows = await query<CombinedShareRow>(
    `SELECT s.*,
      u_by.first_name AS shared_by_first_name, u_by.last_name AS shared_by_last_name, u_by.email AS shared_by_email,
      u_with.first_name AS shared_with_first_name, u_with.last_name AS shared_with_last_name, u_with.email AS shared_with_email,
      CASE
        WHEN s.item_type = 'contact' THEN
          (SELECT row_to_json(t) FROM (SELECT id, first_name, last_name, email, phone, position, status FROM contacts WHERE id = s.item_id) t)
        WHEN s.item_type = 'activity' THEN
          (SELECT row_to_json(t) FROM (SELECT id, type, subject, description, due_date, completed FROM activities WHERE id = s.item_id) t)
        WHEN s.item_type = 'deal' THEN
          (SELECT row_to_json(t) FROM (SELECT id, title, value, currency, probability, stage_id, contact_id, organization_id FROM deals WHERE id = s.item_id) t)
      END AS resource_data
    FROM shares s
    LEFT JOIN users u_by ON s.shared_by_user_id = u_by.id
    LEFT JOIN users u_with ON s.shared_with_user_id = u_with.id
    ${whereClause}
    ORDER BY s.created_at DESC
    LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  const result = rows.map((share) => {
    const data = share.resource_data;
    let resourceTitle = `${share.item_type} #${share.item_id}`;
    if (data) {
      if (share.item_type === "contact") resourceTitle = `${data.first_name} ${data.last_name}`;
      else if (share.item_type === "activity") resourceTitle = String(data.subject ?? data.type);
      else if (share.item_type === "deal") resourceTitle = String(data.title);
    }
    return {
      ...share,
      resourceType: share.item_type,
      resourceId: share.item_id,
      createdAt: share.created_at,
      sharedWithFirstName: share.shared_with_first_name,
      sharedWithLastName: share.shared_with_last_name,
      ownerFirstName: share.shared_by_first_name,
      ownerLastName: share.shared_by_last_name,
      isSharedWithMe: share.shared_with_user_id === user.id,
      resourceTitle,
    };
  });

  return c.json(result);
});

shares.post("/", jsonValidator(createShareSchema), async (c) => {
  const user = c.get("user");
  const { resourceType, resourceId, sharedWithUserId, permission = "read" } = c.req.valid("json");

  const userExists = await query<{ id: number }>("SELECT id FROM users WHERE id = $1", [sharedWithUserId]);
  if (userExists.length === 0) {
    return c.json({ message: "User to share with not found" }, 400);
  }

  const resourceTable = RESOURCE_TABLES[resourceType];
  const resourceExists = await query<{ id: number }>(
    `SELECT id FROM ${resourceTable} WHERE id = $1 AND user_id = $2`,
    [resourceId, user.id],
  );
  if (resourceExists.length === 0) {
    return c.json({ message: `${resourceType} not found or you don't have permission to share it` }, 404);
  }

  try {
    const [created] = await query<ShareRow>(
      `INSERT INTO shares (shared_by_user_id, shared_with_user_id, item_type, item_id, permissions)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [user.id, sharedWithUserId, resourceType, resourceId, permission],
    );
    return c.json(created, 201);
  } catch (error) {
    if (error instanceof PostgresError && error.fields.code === UNIQUE_VIOLATION) {
      return c.json({ message: `${resourceType} is already shared with this user` }, 400);
    }
    throw error;
  }
});

shares.put("/:id", jsonValidator(updateShareSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const { permission } = c.req.valid("json");

  const existing = await query<{ id: number }>(
    "SELECT id FROM shares WHERE id = $1 AND shared_by_user_id = $2",
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Share not found or you don't have permission to modify it" }, 404);
  }

  const [updated] = await query<ShareRow>(
    "UPDATE shares SET permissions = $1 WHERE id = $2 RETURNING *",
    [permission, id],
  );
  return c.json(updated);
});

shares.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM shares WHERE id = $1 AND shared_by_user_id = $2 RETURNING id",
    [id, user.id],
  );
  if (rows.length === 0) {
    return c.json({ message: "Share not found or you don't have permission to remove it" }, 404);
  }
  return c.json({ message: "Share removed successfully" });
});

export default shares;
