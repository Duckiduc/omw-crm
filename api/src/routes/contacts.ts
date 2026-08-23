import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { toDateOnly } from "../utils/formatDate.ts";
import {
  createContactSchema,
  listContactsQuerySchema,
  updateContactSchema,
} from "../schemas/contacts.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ContactRow } from "../types/db.ts";

const contacts = new Hono<{ Variables: AppVariables }>();
contacts.use(authenticateToken);

interface ContactWithShareRow extends ContactRow {
  organization_name?: string | null;
  is_shared_with_me: boolean;
  permission?: string | null;
}

const FIELD_MAP: Record<string, string> = {
  firstName: "first_name",
  lastName: "last_name",
  organizationId: "organization_id",
  howWeMet: "how_we_met",
  checkInFrequencyDays: "check_in_frequency_days",
};

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const UPLOADS_DIR = new URL("../../uploads/contacts", import.meta.url).pathname;

async function getEditableContact(id: string, userId: number) {
  const rows = await query<
    { id: number; user_id: number; permission: string | null; photo_url: string | null }
  >(
    `SELECT c.id, c.user_id, c.photo_url, s.permissions AS permission
     FROM contacts c
     LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $2
     WHERE c.id = $1 AND (c.user_id = $2 OR s.id IS NOT NULL)`,
    [id, userId],
  );
  return rows[0] ?? null;
}

function canEditContact(contact: { user_id: number; permission: string | null }, userId: number) {
  return contact.user_id === userId || contact.permission === "write";
}

function toDto(contact: ContactWithShareRow | ContactRow) {
  const shareFields = "is_shared_with_me" in contact
    ? {
      isSharedWithMe: contact.is_shared_with_me,
      permission: contact.permission ?? undefined,
    }
    : {};
  return {
    id: contact.id,
    firstName: contact.first_name,
    lastName: contact.last_name,
    email: contact.email,
    phone: contact.phone,
    position: contact.position,
    organizationId: contact.organization_id,
    organizationName: "organization_name" in contact ? contact.organization_name : undefined,
    notes: contact.notes,
    tags: contact.tags ?? [],
    status: contact.status ?? "all_good",
    category: contact.category ?? "professional",
    relationship: contact.relationship,
    birthday: toDateOnly(contact.birthday),
    howWeMet: contact.how_we_met,
    lastContactedAt: contact.last_contacted_at,
    checkInFrequencyDays: contact.check_in_frequency_days,
    photoUrl: contact.photo_url,
    createdAt: contact.created_at,
    updatedAt: contact.updated_at,
    ...shareFields,
  };
}

function processTags(tags: string[] | undefined): string[] {
  if (!tags) return [];
  return [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
}

contacts.get("/", queryValidator(listContactsQuerySchema), async (c) => {
  const user = c.get("user");
  const { page = 1, limit = 20, search, tags, status, category } = c.req.valid("query");
  const offset = (page - 1) * limit;

  let countSql = `
    SELECT COUNT(*) AS count
    FROM contacts c
    LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $1
    WHERE (c.user_id = $1 OR s.id IS NOT NULL)
  `;
  let dataSql = `
    SELECT c.*, org.name AS organization_name,
           CASE WHEN c.user_id = $1 THEN false ELSE true END AS is_shared_with_me,
           s.permissions AS permission
    FROM contacts c
    LEFT JOIN organizations org ON c.organization_id = org.id
    LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $1
    WHERE (c.user_id = $1 OR s.id IS NOT NULL)
  `;

  const params: unknown[] = [user.id];

  if (search) {
    const condition = ` AND (
      c.first_name ILIKE $${params.length + 1} OR
      c.last_name ILIKE $${params.length + 1} OR
      c.email ILIKE $${params.length + 1} OR
      c.phone ILIKE $${params.length + 1} OR
      array_to_string(c.tags, ' ') ILIKE $${params.length + 1}
    )`;
    countSql += condition;
    dataSql += condition;
    params.push(`%${search}%`);
  }

  if (tags) {
    const tagArray = tags.split(",").map((t) => t.trim()).filter(Boolean);
    const condition = ` AND c.tags && $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(tagArray);
  }

  if (status) {
    const condition = ` AND c.status = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(status);
  }

  if (category) {
    const condition = ` AND c.category = $${params.length + 1}`;
    countSql += condition;
    dataSql += condition;
    params.push(category);
  }

  const countParams = [...params];
  dataSql += ` ORDER BY c.created_at DESC LIMIT $${params.length + 1} OFFSET $${
    params.length + 2
  }`;
  params.push(limit, offset);

  const [countRows, dataRows] = await Promise.all([
    query<{ count: string }>(countSql, countParams),
    query<ContactWithShareRow>(dataSql, params),
  ]);

  const total = parseInt(countRows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return c.json({
    contacts: dataRows.map(toDto),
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

contacts.get("/tags/all", async (c) => {
  const user = c.get("user");
  const rows = await query<{ tag: string }>(
    `SELECT DISTINCT unnest(tags) AS tag FROM contacts WHERE user_id = $1 AND tags IS NOT NULL ORDER BY tag`,
    [user.id],
  );
  return c.json({ tags: rows.map((r) => r.tag).filter(Boolean) });
});

contacts.get("/overdue-check-ins", async (c) => {
  const user = c.get("user");
  const rows = await query<ContactRow>(
    `SELECT * FROM contacts
     WHERE user_id = $1 AND category = 'personal' AND check_in_frequency_days IS NOT NULL
       AND (last_contacted_at IS NULL OR last_contacted_at < NOW() - (check_in_frequency_days || ' days')::interval)
     ORDER BY last_contacted_at ASC NULLS FIRST
     LIMIT 10`,
    [user.id],
  );
  return c.json(rows.map(toDto));
});

contacts.post("/", jsonValidator(createContactSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");

  if (body.organizationId) {
    const org = await query<{ id: number }>(
      "SELECT id FROM organizations WHERE id = $1 AND user_id = $2",
      [body.organizationId, user.id],
    );
    if (org.length === 0) {
      return c.json({ message: "Invalid organization ID" }, 400);
    }
  }

  const [created] = await query<ContactRow>(
    `INSERT INTO contacts (
       first_name, last_name, email, phone, position, organization_id, notes, tags, status,
       category, relationship, birthday, how_we_met, check_in_frequency_days, user_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING *`,
    [
      body.firstName,
      body.lastName,
      body.email || null,
      body.phone || null,
      body.position || null,
      body.organizationId || null,
      body.notes || null,
      processTags(body.tags),
      body.status ?? "all_good",
      body.category ?? "professional",
      body.relationship || null,
      body.birthday || null,
      body.howWeMet || null,
      body.checkInFrequencyDays ?? null,
      user.id,
    ],
  );

  return c.json(toDto(created), 201);
});

contacts.get("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<ContactWithShareRow>(
    `SELECT c.*, org.name AS organization_name,
            CASE WHEN c.user_id = $1 THEN false ELSE true END AS is_shared_with_me,
            s.permissions AS permission
     FROM contacts c
     LEFT JOIN organizations org ON c.organization_id = org.id
     LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $1
     WHERE c.id = $2 AND (c.user_id = $1 OR s.id IS NOT NULL)`,
    [user.id, id],
  );

  if (rows.length === 0) {
    return c.json({ message: "Contact not found" }, 404);
  }
  return c.json(toDto(rows[0]));
});

contacts.put("/:id", jsonValidator(updateContactSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const existing = await getEditableContact(id, user.id);
  if (!existing) {
    return c.json({ message: "Contact not found" }, 404);
  }
  if (!canEditContact(existing, user.id)) {
    return c.json({ message: "You don't have permission to edit this contact" }, 403);
  }

  if (updates.organizationId) {
    const org = await query<{ id: number }>(
      "SELECT id FROM organizations WHERE id = $1 AND user_id = $2",
      [updates.organizationId, existing.user_id],
    );
    if (org.length === 0) {
      return c.json({ message: "Invalid organization ID" }, 400);
    }
  }

  const normalizedUpdates: Record<string, unknown> = { ...updates };
  if ("tags" in updates) {
    normalizedUpdates.tags = processTags(updates.tags);
  }
  if ("birthday" in updates) {
    normalizedUpdates.birthday = updates.birthday || null;
  }
  if (Object.keys(normalizedUpdates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  const { sql, values } = buildUpdateQuery("contacts", normalizedUpdates, FIELD_MAP, Number(id));
  const [updated] = await query<ContactRow>(sql, values);

  return c.json(toDto(updated));
});

contacts.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM contacts WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );

  if (rows.length === 0) {
    return c.json({ message: "Contact not found or you don't have permission to delete it" }, 404);
  }
  return c.json({ message: "Contact deleted successfully" });
});

contacts.patch("/:id/log-contact", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await getEditableContact(id, user.id);
  if (!existing) {
    return c.json({ message: "Contact not found" }, 404);
  }
  if (!canEditContact(existing, user.id)) {
    return c.json({ message: "You don't have permission to edit this contact" }, 403);
  }

  const [updated] = await query<ContactRow>(
    `UPDATE contacts SET last_contacted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1 RETURNING *`,
    [id],
  );

  return c.json(toDto(updated));
});

contacts.post("/:id/photo", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await getEditableContact(id, user.id);
  if (!existing) {
    return c.json({ message: "Contact not found" }, 404);
  }
  if (!canEditContact(existing, user.id)) {
    return c.json({ message: "You don't have permission to edit this contact" }, 403);
  }

  const body = await c.req.parseBody();
  const file = body.photo;
  if (!(file instanceof File)) {
    return c.json({ message: "A photo file is required" }, 400);
  }
  const ext = PHOTO_TYPES[file.type];
  if (!ext) {
    return c.json({ message: "Unsupported image type. Use JPEG, PNG, WebP, or GIF." }, 400);
  }
  if (file.size > MAX_PHOTO_SIZE) {
    return c.json({ message: "Image must be 5MB or smaller" }, 400);
  }

  await Deno.mkdir(UPLOADS_DIR, { recursive: true });
  const filename = `${id}-${crypto.randomUUID()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  await Deno.writeFile(`${UPLOADS_DIR}/${filename}`, bytes);

  if (existing.photo_url) {
    const previousFilename = existing.photo_url.split("/").pop();
    if (previousFilename) {
      await Deno.remove(`${UPLOADS_DIR}/${previousFilename}`).catch(() => {});
    }
  }

  const [updated] = await query<ContactRow>(
    `UPDATE contacts SET photo_url = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
    [`/api/uploads/contacts/${filename}`, id],
  );

  return c.json(toDto(updated));
});

contacts.delete("/:id/photo", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await getEditableContact(id, user.id);
  if (!existing) {
    return c.json({ message: "Contact not found" }, 404);
  }
  if (!canEditContact(existing, user.id)) {
    return c.json({ message: "You don't have permission to edit this contact" }, 403);
  }

  if (existing.photo_url) {
    const previousFilename = existing.photo_url.split("/").pop();
    if (previousFilename) {
      await Deno.remove(`${UPLOADS_DIR}/${previousFilename}`).catch(() => {});
    }
  }

  const [updated] = await query<ContactRow>(
    `UPDATE contacts SET photo_url = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
    [id],
  );

  return c.json(toDto(updated));
});

export default contacts;
