import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { jsonValidator } from "../utils/validate.ts";
import { createActivityNoteSchema, updateNoteSchema } from "../schemas/notes.schema.ts";
import type { AppVariables } from "../types/hono.ts";
import type { ActivityNoteRow } from "../types/db.ts";

const activityNotes = new Hono<{ Variables: AppVariables }>();
activityNotes.use(authenticateToken);

interface ActivityNoteWithAuthor extends ActivityNoteRow {
  author_first_name: string;
  author_last_name: string;
}

function toDto(note: ActivityNoteWithAuthor) {
  return {
    id: note.id,
    content: note.content,
    activityId: note.activity_id,
    authorName: `${note.author_first_name} ${note.author_last_name}`,
    createdAt: note.created_at,
    updatedAt: note.updated_at,
  };
}

function generateTitle(content: string): string {
  const words = content.split(" ");
  return words.slice(0, 5).join(" ") + (words.length > 5 ? "..." : "");
}

async function checkActivityAccess(activityId: string | number, userId: number) {
  const rows = await query<{ id: number; user_id: number; permissions: string | null }>(
    `SELECT a.id, a.user_id, s.permissions
     FROM activities a
     LEFT JOIN shares s ON s.item_type = 'activity' AND s.item_id = a.id AND s.shared_with_user_id = $2
     WHERE a.id = $1 AND (a.user_id = $2 OR s.id IS NOT NULL)`,
    [activityId, userId],
  );
  return rows[0] ?? null;
}

activityNotes.get("/activity/:activityId", async (c) => {
  const user = c.get("user");
  const activityId = c.req.param("activityId");

  const access = await checkActivityAccess(activityId, user.id);
  if (!access) {
    return c.json({ message: "Activity not found" }, 404);
  }

  const rows = await query<ActivityNoteWithAuthor>(
    `SELECT an.*, u.first_name AS author_first_name, u.last_name AS author_last_name
     FROM activity_notes an
     JOIN users u ON an.user_id = u.id
     WHERE an.activity_id = $1
     ORDER BY an.created_at DESC`,
    [activityId],
  );

  return c.json({ notes: rows.map(toDto) });
});

activityNotes.post("/", jsonValidator(createActivityNoteSchema), async (c) => {
  const user = c.get("user");
  const { activityId, content } = c.req.valid("json");

  const access = await checkActivityAccess(activityId, user.id);
  if (!access) {
    return c.json({ message: "Activity not found" }, 404);
  }
  const canWrite = access.user_id === user.id || access.permissions === "write";
  if (!canWrite) {
    return c.json({ message: "You don't have permission to add notes to this activity" }, 403);
  }

  const [created] = await query<ActivityNoteRow>(
    `INSERT INTO activity_notes (activity_id, content, user_id, title)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [activityId, content, user.id, generateTitle(content)],
  );

  return c.json(
    toDto({ ...created, author_first_name: user.first_name, author_last_name: user.last_name }),
    201,
  );
});

activityNotes.put("/:id", jsonValidator(updateNoteSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const { content } = c.req.valid("json");

  const existing = await query<{ id: number }>(
    "SELECT id FROM activity_notes WHERE id = $1 AND user_id = $2",
    [id, user.id],
  );
  if (existing.length === 0) {
    return c.json({ message: "Note not found" }, 404);
  }

  const [updated] = await query<ActivityNoteRow>(
    `UPDATE activity_notes SET content = $1, title = $2, updated_at = CURRENT_TIMESTAMP
     WHERE id = $3 AND user_id = $4
     RETURNING *`,
    [content, generateTitle(content), id, user.id],
  );

  return c.json(
    toDto({ ...updated, author_first_name: user.first_name, author_last_name: user.last_name }),
  );
});

activityNotes.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");

  const rows = await query<{ id: number }>(
    "DELETE FROM activity_notes WHERE id = $1 AND user_id = $2 RETURNING id",
    [id, user.id],
  );
  if (rows.length === 0) {
    return c.json({ message: "Note not found" }, 404);
  }
  return c.json({ message: "Note deleted successfully" });
});

export default activityNotes;
