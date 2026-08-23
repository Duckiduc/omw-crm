import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import {
  createContactGiftIdeaSchema,
  updateContactGiftIdeaSchema,
} from "../schemas/contactGiftIdeas.schema.ts";
import type { AppVariables } from "../types/hono.ts";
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

async function checkGiftIdeaAccess(id: string | number, userId: number) {
  const rows = await query<
    { id: number; contact_id: number; user_id: number; permissions: string | null }
  >(
    `SELECT g.id, g.contact_id, c.user_id, s.permissions
     FROM contact_gift_ideas g
     JOIN contacts c ON c.id = g.contact_id
     LEFT JOIN shares s ON s.item_type = 'contact' AND s.item_id = c.id AND s.shared_with_user_id = $2
     WHERE g.id = $1 AND (c.user_id = $2 OR s.id IS NOT NULL)`,
    [id, userId],
  );
  return rows[0] ?? null;
}

contactGiftIdeas.get("/contact/:contactId", async (c) => {
  const user = c.get("user");
  const contactId = c.req.param("contactId");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }

  const rows = await query<ContactGiftIdeaRow>(
    `SELECT * FROM contact_gift_ideas WHERE contact_id = $1 ORDER BY purchased ASC, created_at DESC`,
    [contactId],
  );

  return c.json({ giftIdeas: rows.map(toDto) });
});

contactGiftIdeas.post("/", jsonValidator(createContactGiftIdeaSchema), async (c) => {
  const user = c.get("user");
  const { contactId, description, occasion } = c.req.valid("json");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to add gift ideas for this contact" }, 403);
  }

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
  const id = c.req.param("id");
  const updates = c.req.valid("json");

  const access = await checkGiftIdeaAccess(id, user.id);
  if (!access) {
    return c.json({ message: "Gift idea not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to edit this gift idea" }, 403);
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ message: "No valid fields to update" }, 400);
  }

  const { sql, values } = buildUpdateQuery("contact_gift_ideas", updates, {}, Number(id));
  const [updated] = await query<ContactGiftIdeaRow>(sql, values);

  return c.json(toDto(updated));
});

contactGiftIdeas.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const access = await checkGiftIdeaAccess(id, user.id);
  if (!access) {
    return c.json({ message: "Gift idea not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to delete this gift idea" }, 403);
  }

  await query("DELETE FROM contact_gift_ideas WHERE id = $1", [id]);
  return c.json({ message: "Gift idea deleted successfully" });
});

export default contactGiftIdeas;
