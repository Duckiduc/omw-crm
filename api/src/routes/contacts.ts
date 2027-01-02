import { Hono } from "hono";
import { query, withTransaction } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { toDateOnly } from "../utils/formatDate.ts";
import {
  createContactSchema,
  importContactsSchema,
  listContactsQuerySchema,
  updateContactSchema,
} from "../schemas/contacts.schema.ts";
import {
  decodeText,
  ImportFileError,
  nameKey,
  parseContactsFile,
  phoneKey,
} from "../utils/importContacts.ts";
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
  dataSql += ` ORDER BY c.created_at DESC, c.id DESC LIMIT $${params.length + 1} OFFSET $${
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
      body.lastName ?? "",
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

/** Reads an export file and returns its contacts for review. Saves nothing. */
contacts.post("/import/preview", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) {
    return c.json({ message: "Choose a file to import" }, 400);
  }

  let parsed;
  try {
    parsed = parseContactsFile(decodeText(new Uint8Array(await file.arrayBuffer())));
  } catch (error) {
    if (error instanceof ImportFileError) return c.json({ message: error.message }, 400);
    throw error;
  }

  const existing = await query<
    Pick<ContactRow, "first_name" | "last_name" | "email" | "phone">
  >(
    `SELECT first_name, last_name, email, phone FROM contacts
     WHERE user_id = $1 OR id IN (
       SELECT item_id FROM shares WHERE item_type = 'contact' AND shared_with_user_id = $1
     )`,
    [user.id],
  );

  // Everyone seen so far: saved contacts first, then the file's own rows.
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  const byName = new Map<string, string>();
  const remember = (
    contact: { firstName: string; lastName: string; email?: string | null; phone?: string | null },
    source: string,
  ) => {
    const label = `${`${contact.firstName} ${contact.lastName}`.trim()} ${source}`;
    const phone = phoneKey(contact.phone);
    const name = nameKey(contact.firstName, contact.lastName);
    if (contact.email && !byEmail.has(contact.email.toLowerCase())) {
      byEmail.set(contact.email.toLowerCase(), label);
    }
    if (phone && !byPhone.has(phone)) byPhone.set(phone, label);
    if (!byName.has(name)) byName.set(name, label);
  };
  for (const row of existing) {
    remember({ ...row, firstName: row.first_name, lastName: row.last_name }, "in your contacts");
  }

  const rows = parsed.contacts.map((contact) => {
    const email = contact.email && byEmail.get(contact.email);
    const phone = byPhone.get(phoneKey(contact.phone) ?? "");
    const name = byName.get(nameKey(contact.firstName, contact.lastName));
    const duplicate = email
      ? `Same email as ${email}`
      : phone
      ? `Same phone as ${phone}`
      : name
      ? `Same name as ${name}`
      : null;
    remember(contact, "in this file");
    return { ...contact, duplicate };
  });

  return c.json({ contacts: rows, skipped: parsed.skipped });
});

contacts.post("/import", jsonValidator(importContactsSchema), async (c) => {
  const user = c.get("user");
  const { category, createOrganizations, contacts: rows } = c.req.valid("json");

  const result = await withTransaction(async (tx) => {
    const known = await tx<{ id: number; name: string }>(
      "SELECT id, name FROM organizations WHERE user_id = $1 ORDER BY id DESC",
      [user.id],
    );
    const organizationIds = new Map(known.map((org) => [org.name.trim().toLowerCase(), org.id]));

    const missing = new Map<string, string>();
    for (const { organization } of rows) {
      const key = organization?.toLowerCase();
      if (organization && key && !organizationIds.has(key) && !missing.has(key)) {
        missing.set(key, organization);
      }
    }
    if (createOrganizations && missing.size > 0) {
      const created = await tx<{ id: number; name: string }>(
        `INSERT INTO organizations (name, user_id)
         SELECT name, $2 FROM jsonb_array_elements_text($1::jsonb) AS name
         RETURNING id, name`,
        [JSON.stringify([...missing.values()]), user.id],
      );
      for (const org of created) organizationIds.set(org.name.toLowerCase(), org.id);
    }

    const records = rows.map((row) => {
      const organizationId = organizationIds.get(row.organization?.toLowerCase() ?? "") ?? null;
      const notes = [
        row.notes,
        // Not linked to an organization, so keep the name somewhere.
        row.organization && organizationId === null && `Company: ${row.organization}`,
      ].filter(Boolean).join("\n");
      return {
        first_name: row.firstName,
        last_name: row.lastName,
        email: row.email || null,
        phone: row.phone || null,
        position: row.position || null,
        organization_id: organizationId,
        notes: notes || null,
        tags: processTags(row.tags),
        status: row.status ?? "all_good",
        relationship: row.relationship ?? null,
        birthday: row.birthday ?? null,
        how_we_met: row.howWeMet || null,
      };
    });

    const columns = `first_name, last_name, email, phone, "position", organization_id, notes, tags,
      status, relationship, birthday, how_we_met`;
    const inserted = await tx<{ id: number }>(
      `INSERT INTO contacts (${columns}, category, user_id)
       SELECT ${columns}, $2, $3
       FROM jsonb_to_recordset($1::jsonb) AS r(
         first_name text, last_name text, email text, phone text, "position" text,
         organization_id int, notes text, tags text[], status text, relationship text,
         birthday date, how_we_met text
       )
       RETURNING id`,
      [JSON.stringify(records), category, user.id],
    );

    return {
      imported: inserted.length,
      organizationsCreated: createOrganizations ? missing.size : 0,
    };
  });

  return c.json(result, 201);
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
