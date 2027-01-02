import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";

const notifications = new Hono<{ Variables: AppVariables }>();
notifications.use(authenticateToken);

notifications.get("/", async (c) => {
  const [items, [{ unread }]] = await Promise.all([
    query(
      `SELECT n.id, n.kind, n.activity_id AS "activityId", n.data, n.created_at AS "createdAt", n.read_at AS "readAt",
         a.subject, a.type AS "activityType", a.due_date AS "dueDate"
       FROM notifications n LEFT JOIN activities a ON a.id = n.activity_id
       WHERE n.user_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT 30`,
      [c.get("user").id],
    ),
    query<{ unread: number }>(
      "SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [c.get("user").id],
    ),
  ]);
  return c.json({ items, unread });
});

notifications.post("/read", async (c) => {
  await query("UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL", [c.get("user").id]);
  return c.json({ unread: 0 });
});

export default notifications;
