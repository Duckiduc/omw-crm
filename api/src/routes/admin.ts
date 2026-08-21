import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { requireAdmin } from "../middleware/admin.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { hashPassword } from "../utils/password.ts";
import {
  createUserSchema,
  listUsersQuerySchema,
  updateSettingSchema,
  updateUserSchema,
} from "../schemas/admin.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { SystemSettingRow, UserRow } from "../types/db.ts";

const admin = new Hono<{ Variables: AppVariables }>();
admin.use(authenticateToken);
admin.use(requireAdmin);

const FIELD_MAP: Record<string, string> = { firstName: "first_name", lastName: "last_name" };

function toDto(user: Omit<UserRow, "password">) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

const USER_COLUMNS = "id, email, first_name, last_name, role, created_at, updated_at";

admin.get("/users", queryValidator(listUsersQuerySchema), async (c) => {
  const { page = 1, limit = 20, search, role } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let countSql = "SELECT COUNT(*) AS count FROM users WHERE 1=1";
  let dataSql = `SELECT ${USER_COLUMNS} FROM users WHERE 1=1`;
  const params: unknown[] = [];

  if (search) {
    const condition = ` AND (first_name ILIKE $${params.length + 1} OR last_name ILIKE $${
      params.length + 1
    } OR email ILIKE $${params.length + 1})`;
    countSql += condition;
    dataSql += condition;
    params.push(`%${search}%`);
  }
  if (role) {
    const condition = ` AND role = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(role);
  }

  const countParams = [...params];
  dataSql += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const [countRows, dataRows] = await Promise.all([
    query<{ count: string }>(countSql, countParams),
    query<Omit<UserRow, "password">>(dataSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    users: dataRows.map(toDto),
    pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
  });
});

admin.get("/users/stats/overview", async (c) => {
  const [[total], [admins], [regular], [newThisMonth]] = await Promise.all([
    query<{ total: string }>("SELECT COUNT(*) AS total FROM users"),
    query<{ admins: string }>("SELECT COUNT(*) AS admins FROM users WHERE role = 'admin'"),
    query<{ regular_users: string }>("SELECT COUNT(*) AS regular_users FROM users WHERE role = 'user'"),
    query<{ new_this_month: string }>(
      "SELECT COUNT(*) AS new_this_month FROM users WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE)",
    ),
  ]);

  return c.json({
    total: Number(total.total),
    admins: Number(admins.admins),
    regularUsers: Number(regular.regular_users),
    newThisMonth: Number(newThisMonth.new_this_month),
  });
});

admin.get("/users/:id", async (c) => {
  const id = c.req.param("id");
  const rows = await query<Omit<UserRow, "password">>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  if (rows.length === 0) {
    return c.json({ message: "User not found" }, 404);
  }
  return c.json(toDto(rows[0]));
});

admin.post("/users", jsonValidator(createUserSchema), async (c) => {
  const body = c.req.valid("json");

  const existing = await query<{ id: number }>("SELECT id FROM users WHERE email = $1", [body.email]);
  if (existing.length > 0) {
    return c.json({ message: "User already exists" }, 400);
  }

  const hashedPassword = await hashPassword(body.password);
  const [created] = await query<Omit<UserRow, "password">>(
    `INSERT INTO users (email, password, first_name, last_name, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${USER_COLUMNS}`,
    [body.email, hashedPassword, body.firstName, body.lastName, body.role ?? "user"],
  );

  return c.json(toDto(created), 201);
});

admin.put("/users/:id", jsonValidator(updateUserSchema), async (c) => {
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const existing = await query<{ id: number }>("SELECT id FROM users WHERE id = $1", [id]);
  if (existing.length === 0) {
    return c.json({ message: "User not found" }, 404);
  }

  if (currentUser.id === Number(id) && updates.role === "user") {
    return c.json({ message: "Cannot change your own admin role" }, 400);
  }

  if (updates.email) {
    const emailCheck = await query<{ id: number }>("SELECT id FROM users WHERE email = $1 AND id != $2", [
      updates.email,
      id,
    ]);
    if (emailCheck.length > 0) {
      return c.json({ message: "Email already in use" }, 400);
    }
  }

  const normalizedUpdates: Record<string, unknown> = { ...updates };
  if (updates.password) {
    normalizedUpdates.password = await hashPassword(updates.password);
  }
  if (Object.keys(normalizedUpdates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  const { sql, values } = buildUpdateQuery("users", normalizedUpdates, FIELD_MAP, Number(id), USER_COLUMNS);
  const [updated] = await query<Omit<UserRow, "password">>(sql, values);

  return c.json(toDto(updated));
});

admin.delete("/users/:id", async (c) => {
  const currentUser = c.get("user");
  const id = c.req.param("id");

  if (currentUser.id === Number(id)) {
    return c.json({ message: "Cannot delete your own account" }, 400);
  }

  const rows = await query<{ id: number }>("DELETE FROM users WHERE id = $1 RETURNING id", [id]);
  if (rows.length === 0) {
    return c.json({ message: "User not found" }, 404);
  }
  return c.json({ message: "User deleted successfully" });
});

admin.get("/settings", async (c) => {
  const rows = await query<Pick<SystemSettingRow, "setting_key" | "setting_value" | "description">>(
    "SELECT setting_key, setting_value, description FROM system_settings ORDER BY setting_key",
  );

  const settings: Record<string, { value: string; description: string }> = {};
  for (const row of rows) {
    settings[row.setting_key] = { value: row.setting_value, description: row.description ?? "" };
  }
  return c.json({ settings });
});

admin.put("/settings/:key", jsonValidator(updateSettingSchema), async (c) => {
  const key = c.req.param("key");
  const { value } = c.req.valid("json");

  if (key === "registration_enabled" && !["true", "false"].includes(value)) {
    return c.json({ message: "registration_enabled must be 'true' or 'false'" }, 400);
  }
  if (key === "max_users" && (isNaN(Number(value)) || parseInt(value, 10) < 0)) {
    return c.json({ message: "max_users must be a non-negative number" }, 400);
  }

  const rows = await query<Pick<SystemSettingRow, "setting_key" | "setting_value" | "description">>(
    `UPDATE system_settings SET setting_value = $1, updated_at = CURRENT_TIMESTAMP
     WHERE setting_key = $2
     RETURNING setting_key, setting_value, description`,
    [value, key],
  );

  if (rows.length === 0) {
    return c.json({ message: "Setting not found" }, 404);
  }
  return c.json(rows[0]);
});

export default admin;
