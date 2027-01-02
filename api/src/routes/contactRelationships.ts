import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { createContactRelationshipSchema } from "../schemas/contactRelationships.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import { assertCanEdit, getContact } from "../utils/access.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
import type { ContactRelationshipRow } from "../types/db.ts";

const contactRelationships = new Hono<{ Variables: AppVariables }>();
contactRelationships.use(authenticateToken);

interface ContactRelationshipWithNames extends ContactRelationshipRow {
  contact_first_name: string;
  contact_last_name: string;
  related_first_name: string;
  related_last_name: string;
}

function toDto(row: ContactRelationshipWithNames) {
  return {
    id: row.id,
    contactId: row.contact_id,
    relatedContactId: row.related_contact_id,
    label: row.label,
    contactName: `${row.contact_first_name} ${row.contact_last_name}`,
    relatedContactName: `${row.related_first_name} ${row.related_last_name}`,
    createdAt: row.created_at,
  };
}

contactRelationships.get("/contact/:contactId", async (c) => {
  const user = c.get("user");
  const contactId = (await getContact(user, idParam(c, "contactId"))).id;

  const rows = await query<ContactRelationshipWithNames>(
    `SELECT r.*,
       c1.first_name AS contact_first_name, c1.last_name AS contact_last_name,
       c2.first_name AS related_first_name, c2.last_name AS related_last_name
     FROM contact_relationships r
     JOIN contacts c1 ON c1.id = r.contact_id
     JOIN contacts c2 ON c2.id = r.related_contact_id
     WHERE r.contact_id = $1 OR r.related_contact_id = $1
     ORDER BY r.created_at ASC`,
    [contactId],
  );

  return c.json({ relationships: rows.map(toDto) });
});

contactRelationships.post("/", jsonValidator(createContactRelationshipSchema), async (c) => {
  const user = c.get("user");
  const { contactId, relatedContactId, label } = c.req.valid("json");

  if (contactId === relatedContactId) {
    throw badRequest("same_contact", "A contact cannot be related to itself");
  }
  for (const id of [contactId, relatedContactId]) assertCanEdit(await getContact(user, id));

  const [created] = await query<ContactRelationshipWithNames>(
    `WITH inserted AS (
       INSERT INTO contact_relationships (contact_id, related_contact_id, label)
       VALUES ($1, $2, $3)
       RETURNING *
     )
     SELECT inserted.*,
       c1.first_name AS contact_first_name, c1.last_name AS contact_last_name,
       c2.first_name AS related_first_name, c2.last_name AS related_last_name
     FROM inserted
     JOIN contacts c1 ON c1.id = inserted.contact_id
     JOIN contacts c2 ON c2.id = inserted.related_contact_id`,
    [contactId, relatedContactId, label],
  );

  return c.json(toDto(created), 201);
});

contactRelationships.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = idParam(c);
  const [row] = await query<{ contact_id: number }>("SELECT contact_id FROM contact_relationships WHERE id = $1", [id]);
  if (!row) throw notFound("Relationship");
  assertCanEdit(await getContact(user, row.contact_id));
  await query("DELETE FROM contact_relationships WHERE id = $1", [id]);
  return c.json({ message: "Relationship deleted successfully" });
});

export default contactRelationships;
