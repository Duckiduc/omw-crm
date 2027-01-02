import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { createActivityNoteSchema, updateNoteSchema } from "../schemas/notes.schema.ts";
import type { ActivityNoteRow } from "../types/db.ts";
import type { AppVariables } from "../types/hono.ts";
import { getActivity } from "../utils/access.ts";
import { idParam, notFound } from "../utils/errors.ts";
import { jsonValidator } from "../utils/validate.ts";

/** Comments under an activity. Anyone who sees it can add one, and edits only their own. */
const activityNotes = new Hono<{ Variables: AppVariables }>();
activityNotes.use(authenticateToken);

const toDto = (note: ActivityNoteRow & { author_name: string }) => ({
  id: note.id,
  content: note.content,
  activityId: note.activity_id,
  userId: note.user_id,
  authorName: note.author_name,
  createdAt: note.created_at,
  updatedAt: note.updated_at,
});

activityNotes.get("/activity/:activityId", async (c) => {
  const activity = await getActivity(c.get("user"), idParam(c, "activityId"));
  const rows = await query<ActivityNoteRow & { author_name: string }>(
    `SELECT n.*, u.first_name || ' ' || u.last_name AS author_name
     FROM activity_notes n JOIN users u ON u.id = n.user_id WHERE n.activity_id = $1 ORDER BY n.created_at DESC`,
    [activity.id],
  );
  return c.json({ notes: rows.map(toDto) });
});

activityNotes.post("/", jsonValidator(createActivityNoteSchema), async (c) => {
  const user = c.get("user");
  const { activityId, content } = c.req.valid("json");
  const activity = await getActivity(user, activityId);
  const [created] = await query<ActivityNoteRow>(
    "INSERT INTO activity_notes (activity_id, content, user_id) VALUES ($1, $2, $3) RETURNING *",
    [activity.id, content, user.id],
  );
  return c.json(toDto({ ...created, author_name: `${user.first_name} ${user.last_name}` }), 201);
});

activityNotes.put("/:id", jsonValidator(updateNoteSchema), async (c) => {
  const user = c.get("user");
  const [updated] = await query<ActivityNoteRow>(
    "UPDATE activity_notes SET content = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3 RETURNING *",
    [c.req.valid("json").content, idParam(c), user.id],
  );
  if (!updated) throw notFound("Note");
  return c.json(toDto({ ...updated, author_name: `${user.first_name} ${user.last_name}` }));
});

activityNotes.delete("/:id", async (c) => {
  const rows = await query("DELETE FROM activity_notes WHERE id = $1 AND user_id = $2 RETURNING id", [
    idParam(c),
    c.get("user").id,
  ]);
  if (rows.length === 0) throw notFound("Note");
  return c.json({ message: "Note deleted successfully" });
});

export default activityNotes;
