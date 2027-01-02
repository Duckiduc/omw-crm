import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import {
  createContactGiftIdeaSchema,
  updateContactGiftIdeaSchema,
} from "../schemas/contactGiftIdeas.schema.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import { assertCanEdit, getContact } from "../utils/access.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
import type { ContactGiftIdeaRow } from "../types/db.ts";

const contactGiftIdeas = new Hono<{ Variables: AppVariables }>();
contactGiftIdeas.use(authenticateToken);

function toDto(row: ContactGiftIdeaRow) {
  return {
    id: row.id,
    contactId: row.contact_id,
    description: row.description,
    occasion: row.occasion,
    purchased: row.purchased,
    createdAt: row.created_at,
  };
}

/** The contact a gift idea belongs to. Hidden contacts hide their gift ideas. */
async function getParent(user: SessionUser, id: number) {
  const [row] = await query<{ contact_id: number }>("SELECT contact_id FROM contact_gift_ideas WHERE id = $1", [id]);
  if (!row) throw notFound("Gift idea");
  const contact = await getContact(user, row.contact_id);
  assertCanEdit(contact);
}

contactGiftIdeas.get("/contact/:contactId", async (c) => {
  const user = c.get("user");
  const contactId = (await getContact(user, idParam(c, "contactId"))).id;

  const rows = await query<ContactGiftIdeaRow>(
    `SELECT * FROM contact_gift_ideas WHERE contact_id = $1 ORDER BY purchased ASC, created_at DESC`,
    [contactId],
  );

  return c.json({ giftIdeas: rows.map(toDto) });
});

contactGiftIdeas.post("/", jsonValidator(createContactGiftIdeaSchema), async (c) => {
  const user = c.get("user");
  const { contactId, description, occasion } = c.req.valid("json");

  assertCanEdit(await getContact(user, contactId));

  const [created] = await query<ContactGiftIdeaRow>(
    `INSERT INTO contact_gift_ideas (contact_id, description, occasion)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [contactId, description, occasion || null],
  );

  return c.json(toDto(created), 201);
});

contactGiftIdeas.put("/:id", jsonValidator(updateContactGiftIdeaSchema), async (c) => {
  const user = c.get("user");
  const id = idParam(c);
  const updates = c.req.valid("json");

  await getParent(user, id);

  if (Object.keys(updates).length === 0) {
    throw badRequest("nothing_to_update", "No valid fields to update");
  }

  const { sql, values } = buildUpdateQuery("contact_gift_ideas", updates, {}, id);
  const [updated] = await query<ContactGiftIdeaRow>(sql, values);

  return c.json(toDto(updated));
});

contactGiftIdeas.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = idParam(c);

  await getParent(user, id);

  await query("DELETE FROM contact_gift_ideas WHERE id = $1", [id]);
  return c.json({ message: "Gift idea deleted successfully" });
});

export default contactGiftIdeas;
