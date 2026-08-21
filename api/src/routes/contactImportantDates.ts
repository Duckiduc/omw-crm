import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { toDateOnly } from "../utils/formatDate.ts";
import {
  createContactImportantDateSchema,
  updateContactImportantDateSchema,
} from "../schemas/contactImportantDates.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ContactImportantDateRow } from "../types/db.ts";

const contactImportantDates = new Hono<{ Variables: AppVariables }>();
contactImportantDates.use(authenticateToken);

function toDto(row: ContactImportantDateRow) {
  return {
    id: row.id,
    contactId: row.contact_id,
    label: row.label,
    date: toDateOnly(row.date),
    recurring: row.recurring,
    createdAt: row.created_at,
  };
}

async function checkContactAccess(contactId: string | number, userId: number) {
  const rows = await query<{ id: number; user_id: number; permissions: string | null }>(
    `SELECT c.id, c.user_id, s.permissions
     FROM contacts c
     LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $2
     WHERE c.id = $1 AND (c.user_id = $2 OR s.id IS NOT NULL)`,
    [contactId, userId],
  );
  return rows[0] ?? null;
}

async function checkImportantDateAccess(id: string | number, userId: number) {
  const rows = await query<
    { id: number; contact_id: number; user_id: number; permissions: string | null }
  >(
    `SELECT d.id, d.contact_id, c.user_id, s.permissions
     FROM contact_important_dates d
     JOIN contacts c ON c.id = d.contact_id
     LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $2
     WHERE d.id = $1 AND (c.user_id = $2 OR s.id IS NOT NULL)`,
    [id, userId],
  );
  return rows[0] ?? null;
}

function nextOccurrence(date: Date, recurring: boolean): Date {
  if (!recurring) return date;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  let next = new Date(Date.UTC(today.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (next < today) {
    next = new Date(Date.UTC(today.getUTCFullYear() + 1, date.getUTCMonth(), date.getUTCDate()));
  }
  return next;
}

interface ImportantDateWithContact extends ContactImportantDateRow {
  contact_first_name: string;
  contact_last_name: string;
}

contactImportantDates.get("/upcoming", async (c) => {
  const user = c.get("user");
  const rows = await query<ImportantDateWithContact>(
    `SELECT d.*, c.first_name AS contact_first_name, c.last_name AS contact_last_name
     FROM contact_important_dates d
     JOIN contacts c ON c.id = d.contact_id
     WHERE c.user_id = $1 AND c.category = 'personal'`,
    [user.id],
  );

  const upcoming = rows
    .map((row) => ({
      ...toDto(row),
      contactName: `${row.contact_first_name} ${row.contact_last_name}`,
      nextOccurrence: toDateOnly(nextOccurrence(row.date, row.recurring)),
    }))
    .filter((row) => row.nextOccurrence && row.nextOccurrence >= toDateOnly(new Date())!)
    .sort((a, b) => a.nextOccurrence!.localeCompare(b.nextOccurrence!))
    .slice(0, 10);

  return c.json(upcoming);
});

contactImportantDates.get("/contact/:contactId", async (c) => {
  const user = c.get("user");
  const contactId = c.req.param("contactId");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }

  const rows = await query<ContactImportantDateRow>(
    `SELECT * FROM contact_important_dates WHERE contact_id = $1 ORDER BY date ASC`,
    [contactId],
  );

  return c.json({ importantDates: rows.map(toDto) });
});

contactImportantDates.post("/", jsonValidator(createContactImportantDateSchema), async (c) => {
  const user = c.get("user");
  const { contactId, label, date, recurring } = c.req.valid("json");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to add dates to this contact" }, 403);
  }

  const [created] = await query<ContactImportantDateRow>(
    `INSERT INTO contact_important_dates (contact_id, label, date, recurring)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [contactId, label, date, recurring ?? true],
  );

  return c.json(toDto(created), 201);
});

contactImportantDates.put("/:id", jsonValidator(updateContactImportantDateSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const access = await checkImportantDateAccess(id, user.id);
  if (!access) {
    return c.json({ message: "Important date not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to edit this date" }, 403);
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  const { sql, values } = buildUpdateQuery("contact_important_dates", updates, {}, Number(id));
  const [updated] = await query<ContactImportantDateRow>(sql, values);

  return c.json(toDto(updated));
});

contactImportantDates.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const access = await checkImportantDateAccess(id, user.id);
  if (!access) {
    return c.json({ message: "Important date not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to delete this date" }, 403);
  }

  await query("DELETE FROM contact_important_dates WHERE id = $1", [id]);
  return c.json({ message: "Important date deleted successfully" });
});

export default contactImportantDates;
