import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from "../schemas/organizations.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ContactRow, DealRow, OrganizationRow } from "../types/db.ts";

const organizations = new Hono<{ Variables: AppVariables }>();
organizations.use(authenticateToken);

interface OrganizationWithCounts extends OrganizationRow {
  contact_count: bigint;
  deal_count: bigint;
}

function toDto(org: OrganizationRow & { contact_count?: bigint; deal_count?: bigint }) {
  return {
    id: org.id,
    name: org.name,
    industry: org.industry,
    website: org.website,
    phone: org.phone,
    email: org.email,
    address: org.address,
    notes: org.notes,
    ...(org.contact_count !== undefined && { contactCount: Number(org.contact_count) }),
    ...(org.deal_count !== undefined && { dealCount: Number(org.deal_count) }),
    createdAt: org.created_at,
    updatedAt: org.updated_at,
  };
}

organizations.get("/", queryValidator(listOrganizationsQuerySchema), async (c) => {
  const user = c.get("user");
  const { page = 1, limit = 20, search } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let countSql = "SELECT COUNT(*) AS count FROM organizations WHERE user_id = $1";
  let dataSql = `
    SELECT o.*,
      (SELECT COUNT(*) FROM contacts WHERE organization_id = o.id) AS contact_count,
      (SELECT COUNT(*) FROM deals WHERE organization_id = o.id) AS deal_count
    FROM organizations o
    WHERE o.user_id = $1
  `;
  const params: unknown[] = [user.id];

  if (search) {
    const condition = ` AND (
      o.name ILIKE $${params.length + 1} OR
      o.industry ILIKE $${params.length + 1} OR
      o.email ILIKE $${params.length + 1} OR
      o.website ILIKE $${params.length + 1}
    )`;
    countSql += condition;
    dataSql += condition;
    params.push(`%${search}%`);
  }

  const countParams = [...params];
  dataSql += ` ORDER BY o.created_at DESC, o.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const [countRows, dataRows] = await Promise.all([
    query<{ count: string }>(countSql, countParams),
    query<OrganizationWithCounts>(dataSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    organizations: dataRows.map(toDto),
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

organizations.get("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const [orgRows, contactRows, dealRows] = await Promise.all([
    query<OrganizationRow>("SELECT * FROM organizations WHERE id = $1 AND user_id = $2", [
      id,
      user.id,
    ]),
    query<ContactRow>(
      "SELECT * FROM contacts WHERE organization_id = $1 AND user_id = $2 ORDER BY created_at DESC",
      [id, user.id],
    ),
    query<DealRow & { stage_name: string | null }>(
      `SELECT d.*, ds.name AS stage_name
       FROM deals d
       LEFT JOIN deal_stages ds ON d.stage_id = ds.id
       WHERE d.organization_id = $1 AND d.user_id = $2
       ORDER BY d.created_at DESC`,
      [id, user.id],
    ),
  ]);

  if (orgRows.length === 0) {
    return c.json({ message: "Organization not found" }, 404);
  }

  return c.json({ ...toDto(orgRows[0]), contacts: contactRows, deals: dealRows });
});

organizations.post("/", jsonValidator(createOrganizationSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");

  const [created] = await query<OrganizationRow>(
    `INSERT INTO organizations (name, industry, website, phone, email, address, notes, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      body.name,
      body.industry || null,
      body.website || null,
      body.phone || null,
      body.email || null,
      body.address || null,
      body.notes || null,
      user.id,
    ],
  );

  return c.json(toDto(created), 201);
});

organizations.put("/:id", jsonValidator(updateOrganizationSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const existing = await query<{ id: number }>(
    "SELECT id FROM organizations WHERE id = $1 AND user_id = $2",
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Organization not found" }, 404);
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  const { sql, values } = buildUpdateQuery("organizations", updates, {}, Number(id));
  const [updated] = await query<OrganizationRow>(sql, values);

  return c.json(toDto(updated));
});

organizations.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM organizations WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );

  if (rows.length === 0) {
    return c.json({ message: "Organization not found" }, 404);
  }
  return c.json({ message: "Organization deleted successfully" });
});

export default organizations;
