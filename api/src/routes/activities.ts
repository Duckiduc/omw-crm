import { Hono } from "hono";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import {
  completeActivitySchema,
  createActivitySchema,
  listActivitiesQuerySchema,
  updateActivitySchema,
} from "../schemas/activities.schema.ts";
import type { ActivityRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import {
  activityEditable,
  assertCanEdit,
  checkColleague,
  checkLinks,
  getActivity,
  inScope,
  visibleActivities,
} from "../utils/access.ts";
import { audit } from "../utils/audit.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
import { paginate, Params } from "../utils/list.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";

const activities = new Hono<{ Variables: AppVariables }>();
activities.use(authenticateToken);

const FIELD_MAP: Record<string, string> = {
  dueDate: "due_date",
  endAt: "end_at",
  contactId: "contact_id",
  organizationId: "organization_id",
  dealId: "deal_id",
  assigneeId: "assignee_id",
  isPrivate: "is_private",
};

const JOINS = `LEFT JOIN contacts c ON c.id = a.contact_id
  LEFT JOIN organizations o ON o.id = a.organization_id LEFT JOIN deals d ON d.id = a.deal_id
  LEFT JOIN users u ON u.id = a.assignee_id JOIN users au ON au.id = a.owner_id`;
export const ACTIVITY_FROM = `activities a ${JOINS}`;
export const activityColumns = (user: SessionUser) => `a.id, a.type, a.subject, a.description, a.due_date, a.end_at,
  a.completed, a.completed_at, a.direction, a.is_private, a.contact_id, a.organization_id, a.deal_id, a.owner_id,
  a.assignee_id, a.created_at, a.updated_at, trim(c.first_name || ' ' || c.last_name) AS contact_name,
  c.photo_url AS contact_photo_url, o.name AS organization_name, d.title AS deal_title,
  u.first_name || ' ' || u.last_name AS assignee_name, au.first_name || ' ' || au.last_name AS owner_name,
  ${activityEditable(user)} AS can_edit`;

activities.get("/", queryValidator(listActivitiesQuerySchema), async (c) => {
  const user = c.get("user");
  const { search, type, completed, scope, contactId, organizationId, dealId, ...page } = c.req.valid("query");
  const params = new Params();
  const where = [visibleActivities(user), inScope(user, scope, "COALESCE(a.assignee_id, a.owner_id)")];
  if (search) {
    where.push(
      `search_text(a.subject, a.description) LIKE '%' || search_text(${params.add(search.replace(/[\\%_]/g, "\\$&"))}) || '%'`,
    );
  }
  if (type) where.push(`a.type = ${params.add(type)}`);
  if (completed !== undefined) where.push(completed ? "a.completed" : "NOT a.completed");
  if (contactId) where.push(`a.contact_id = ${params.add(contactId)}`);
  if (organizationId) where.push(`a.organization_id = ${params.add(organizationId)}`);
  if (dealId) where.push(`a.deal_id = ${params.add(dealId)}`);
  const { rows, pagination } = await paginate({
    select: activityColumns(user),
    table: "activities a",
    joins: JOINS,
    where,
    orderBy: completed
      ? "a.completed_at DESC, a.id DESC"
      : "a.completed, a.due_date NULLS LAST, a.completed_at DESC, a.id DESC",
    params,
  }, page);
  return c.json({ activities: rows, pagination });
});

async function readActivity(user: SessionUser, id: number) {
  const [row] = await query(
    `SELECT ${activityColumns(user)} FROM ${ACTIVITY_FROM} WHERE a.id = $1 AND ${visibleActivities(user)}`,
    [id],
  );
  if (!row) throw notFound("Activity");
  return row;
}

activities.get("/:id", async (c) => c.json(await readActivity(c.get("user"), idParam(c))));

async function notifyAssignee(tx: TxQuery, user: SessionUser, activityId: number, assigneeId: number | null) {
  if (!assigneeId || assigneeId === user.id) return;
  await tx("INSERT INTO notifications (user_id, kind, activity_id, data) VALUES ($1, 'assigned', $2, $3::jsonb)", [
    assigneeId,
    activityId,
    JSON.stringify({ by: `${user.first_name} ${user.last_name}` }),
  ]);
}

/** "Last contacted" only counts exchanges, not notes or tasks. */
async function touchContact(tx: TxQuery, activity: Pick<ActivityRow, "type" | "contact_id" | "completed_at">) {
  if (!activity.contact_id || !["call", "email", "meeting"].includes(activity.type)) return;
  await tx(
    "UPDATE contacts SET last_contacted_at = GREATEST(last_contacted_at, $2) WHERE id = $1",
    [activity.contact_id, activity.completed_at],
  );
}

activities.post("/", jsonValidator(createActivitySchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");
  const { contact, organization, deal } = await checkLinks(user, body);
  const assigneeId = body.assigneeId ?? user.id;
  const personal = contact?.category === "personal";
  if (assigneeId !== user.id) {
    if (personal) throw badRequest("personal_contact", "Something about a personal contact stays with you");
    await checkColleague(user, assigneeId);
  }
  // A note is a record of something, never something left to do.
  const completed = body.completed ?? body.type === "note";

  const id = await withTransaction(async (tx) => {
    const [created] = await tx<ActivityRow>(
      `INSERT INTO activities (type, subject, description, due_date, end_at, direction, completed, completed_at,
         contact_id, organization_id, deal_id, is_private, owner_id, assignee_id, workspace_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN COALESCE($8::timestamptz, NOW()) END,
         $9, $10, $11, $12, $13, $14, $15) RETURNING *`,
      [
        body.type,
        body.subject,
        body.description || null,
        body.dueDate || null,
        body.endAt || null,
        body.direction ?? null,
        completed,
        body.completedAt || null,
        contact?.id ?? deal?.contact_id ?? null,
        // The company of the moment, so history stays put when the contact moves on.
        organization?.id ?? deal?.organization_id ?? contact?.organization_id ?? null,
        deal?.id ?? null,
        personal || (body.isPrivate ?? false),
        user.id,
        assigneeId,
        user.workspace_id,
      ],
    );
    if (completed) await touchContact(tx, created);
    else await notifyAssignee(tx, user, created.id, assigneeId);
    return created.id;
  });
  return c.json(await readActivity(user, id), 201);
});

activities.put("/:id", jsonValidator(updateActivitySchema), async (c) => {
  const user = c.get("user");
  const existing = await getActivity(user, idParam(c));
  assertCanEdit(existing);
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  const changed = <T>(value: T | undefined, current: T) => (value === current ? null : value);
  const { contact } = await checkLinks(user, {
    contactId: changed(updates.contactId, existing.contact_id),
    organizationId: changed(updates.organizationId, existing.organization_id),
    dealId: changed(updates.dealId, existing.deal_id),
  });
  const reassigned = updates.assigneeId !== undefined && updates.assigneeId !== existing.assignee_id;
  if (reassigned && updates.assigneeId !== user.id) await checkColleague(user, updates.assigneeId!);

  const normalized: Record<string, unknown> = { ...updates };
  for (const key of ["dueDate", "endAt", "description"] as const) {
    if (key in updates) normalized[key] = updates[key] || null;
  }
  if (contact?.category === "personal") normalized.isPrivate = true;
  await withTransaction(async (tx) => {
    const { sql, values } = buildUpdateQuery("activities", normalized, FIELD_MAP, existing.id, "id");
    await tx(sql, values);
    if (reassigned && !existing.completed) await notifyAssignee(tx, user, existing.id, updates.assigneeId!);
  });
  // Handing a private task to someone else can take it out of sight.
  return c.json(await readActivity(user, existing.id).catch(() => ({ id: existing.id })));
});

activities.patch("/:id/complete", jsonValidator(completeActivitySchema), async (c) => {
  const user = c.get("user");
  const existing = await getActivity(user, idParam(c));
  assertCanEdit(existing);
  const { completed, direction } = c.req.valid("json");
  await withTransaction(async (tx) => {
    const [updated] = await tx<ActivityRow>(
      `UPDATE activities SET completed = $2, completed_at = CASE WHEN $2 THEN COALESCE(completed_at, NOW()) END,
         direction = COALESCE($3, direction), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [existing.id, completed, direction ?? null],
    );
    if (completed) await touchContact(tx, updated);
  });
  return c.json(await readActivity(user, existing.id));
});

activities.delete("/:id", async (c) => {
  const user = c.get("user");
  const activity = await getActivity(user, idParam(c));
  assertCanEdit(activity);
  await withTransaction(async (tx) => {
    await tx("DELETE FROM activities WHERE id = $1", [activity.id]);
    // What a private activity said stays out of a log administrators can read.
    const old = activity.is_private ? null : { type: activity.type, subject: activity.subject };
    await audit(user, { action: "delete", type: "activity", id: activity.id, old }, tx);
  });
  return c.json({ message: "Activity deleted successfully" });
});

export default activities;
