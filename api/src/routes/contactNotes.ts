import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { createContactNoteSchema, updateNoteSchema } from "../schemas/notes.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ContactNoteRow } from "../types/db.ts";

const contactNotes = new Hono<{ Variables: AppVariables }>();
contactNotes.use(authenticateToken);

interface ContactNoteWithAuthor extends ContactNoteRow {
  author_first_name: string;
  author_last_name: string;
}

function toDto(note: ContactNoteWithAuthor) {
  return {
    id: note.id,
    content: note.content,
    contactId: note.contact_id,
    authorName: `${note.author_first_name} ${note.author_last_name}`,
    createdAt: note.created_at,
    updatedAt: note.updated_at,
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

contactNotes.get("/contact/:contactId", async (c) => {
  const user = c.get("user");
  const contactId = c.req.param("contactId");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }

  const rows = await query<ContactNoteWithAuthor>(
    `SELECT cn.*, u.first_name AS author_first_name, u.last_name AS author_last_name
     FROM contact_notes cn
     JOIN users u ON cn.user_id = u.id
     WHERE cn.contact_id = $1
     ORDER BY cn.created_at DESC`,
    [contactId],
  );

  return c.json({ notes: rows.map(toDto) });
});

contactNotes.post("/", jsonValidator(createContactNoteSchema), async (c) => {
  const user = c.get("user");
  const { contactId, content } = c.req.valid("json");

  const access = await checkContactAccess(contactId, user.id);
  if (!access) {
    return c.json({ message: "Contact not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to add notes to this contact" }, 403);
  }

  const [created] = await query<ContactNoteRow>(
    `INSERT INTO contact_notes (contact_id, content, user_id, title)
     VALUES ($1, $2, $3, NULL)
     RETURNING *`,
    [contactId, content, user.id],
  );

  return c.json(
    toDto({ ...created, author_first_name: user.first_name, author_last_name: user.last_name }),
    201,
  );
});

contactNotes.put("/:id", jsonValidator(updateNoteSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const { content } = c.req.valid("json");

  const existing = await query<{ id: number }>(
    "SELECT id FROM contact_notes WHERE id = $1 AND user_id = $2",
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Note not found" }, 404);
  }

  const [updated] = await query<ContactNoteRow>(
    `UPDATE contact_notes SET content = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND user_id = $3
     RETURNING *`,
    [content, id, user.id],
  );

  return c.json(
    toDto({ ...updated, author_first_name: user.first_name, author_last_name: user.last_name }),
  );
});

contactNotes.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM contact_notes WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );
  if (rows.length === 0) {
    return c.json({ message: "Note not found" }, 404);
  }
  return c.json({ message: "Note deleted successfully" });
});

export default contactNotes;
