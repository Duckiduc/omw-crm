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
import type { AppVariables, SessionUser } from "../types/hono.ts";
import { assertCanEdit, getContact, visibleContacts } from "../utils/access.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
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

/** The contact a date belongs to. Hidden contacts hide their dates. */
async function getParent(user: SessionUser, id: number) {
  const [row] = await query<{ contact_id: number }>("SELECT contact_id FROM contact_important_dates WHERE id = $1", [id]);
  if (!row) throw notFound("Important date");
  const contact = await getContact(user, row.contact_id);
  assertCanEdit(contact);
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
     WHERE ${visibleContacts(user)} AND c.category = 'personal'`,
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
  const contactId = (await getContact(user, idParam(c, "contactId"))).id;

  const rows = await query<ContactImportantDateRow>(
    `SELECT * FROM contact_important_dates WHERE contact_id = $1 ORDER BY date ASC`,
    [contactId],
  );

  return c.json({ importantDates: rows.map(toDto) });
});

contactImportantDates.post("/", jsonValidator(createContactImportantDateSchema), async (c) => {
  const user = c.get("user");
  const { contactId, label, date, recurring } = c.req.valid("json");

  assertCanEdit(await getContact(user, contactId));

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
  const id = idParam(c);
  const updates = c.req.valid("json");

  await getParent(user, id);

  if (Object.keys(updates).length === 0) {
    throw badRequest("nothing_to_update", "No valid fields to update");
  }

  const { sql, values } = buildUpdateQuery("contact_important_dates", updates, {}, id);
  const [updated] = await query<ContactImportantDateRow>(sql, values);

  return c.json(toDto(updated));
});

contactImportantDates.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = idParam(c);

  await getParent(user, id);

  await query("DELETE FROM contact_important_dates WHERE id = $1", [id]);
  return c.json({ message: "Important date deleted successfully" });
});

export default contactImportantDates;
