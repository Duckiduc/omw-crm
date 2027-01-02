import { Hono } from "hono";
import { z } from "zod";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import {
  getContact,
  getDeal,
  getOrganization,
  inScope,
  type ListScope,
  visibleActivities,
  visibleContacts,
  visibleDeals,
  visibleOrganizations,
} from "../utils/access.ts";
import { badRequest } from "../utils/errors.ts";
import { EXCHANGE, type HistoryColumn, historySql } from "../utils/history.ts";
import { countOf, matches, Params, scopeSchema } from "../utils/list.ts";
import { queryValidator } from "../utils/validate.ts";
import { ACTIVITY_FROM, activityColumns } from "./activities.ts";
import { NO_NEXT_STEP, PROBABILITY } from "./deals.ts";

/** Reads that cut across records: My day, the shared history and the search box. */
const workday = new Hono<{ Variables: AppVariables }>();
// Mounted at /api itself, so only these paths are claimed.
for (const path of ["/my-day", "/recent-people", "/history", "/search"]) workday.use(path, authenticateToken);

const LIMIT = 50;

// ------------------------------------------------------------------ my day
export async function loadMyDay(user: SessionUser, scope: ListScope = "me") {
  const today = "(NOW() AT TIME ZONE $1)::date";
  // Compared with the column as it is, so its index can be used.
  const midnight = (days: number) => `((${today} + ${days})::timestamp AT TIME ZONE $1)`;
  const timezone = [user.workspace.timezone];
  const mine = `NOT a.completed AND ${inScope(user, scope, "a.assignee_id")} AND ${visibleActivities(user)}`;
  const activities = (condition: string) => {
    const chosen = `activities a WHERE ${mine} AND ${condition}`;
    return query<Record<string, unknown> & { total: number }>(
      `SELECT ${activityColumns(user)}, ${countOf(chosen)} AS total FROM ${ACTIVITY_FROM}
       WHERE a.id IN (SELECT a.id FROM ${chosen} ORDER BY a.due_date, a.id LIMIT ${LIMIT})
       ORDER BY a.due_date, a.id`,
      timezone,
    );
  };

  const [overdue, dueToday, noNextStep, contactAgain, figures] = await Promise.all([
    activities(`a.due_date < ${midnight(0)}`),
    activities(`a.due_date >= ${midnight(0)} AND a.due_date < ${midnight(1)}`),
    query<Record<string, unknown> & { total: number }>(
      `SELECT d.id, d.title, d.value::float8 AS value, d.currency, d.expected_close_date::text AS expected_close_date,
         s.name AS stage_name, o.name AS organization_name, d.organization_id, d.contact_id,
         trim(c.first_name || ' ' || c.last_name) AS contact_name, COUNT(*) OVER ()::int AS total
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id
       LEFT JOIN organizations o ON o.id = d.organization_id LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE ${NO_NEXT_STEP} AND ${inScope(user, scope, "d.owner_id")} AND ${visibleDeals(user)}
       ORDER BY d.expected_close_date NULLS LAST, d.value DESC LIMIT ${LIMIT}`,
    ),
    query<Record<string, unknown> & { total: number }>(
      `SELECT o.id, o.name, o.city, last.at AS last_exchange_at, COUNT(*) OVER ()::int AS total
       FROM organizations o
       LEFT JOIN LATERAL (SELECT MAX(a.completed_at) AS at FROM activities a
         WHERE a.organization_id = o.id AND a.completed AND a.type IN ${EXCHANGE}) last ON TRUE
       WHERE o.type = 'customer' AND COALESCE(last.at, o.created_at) < NOW() - make_interval(days => $1)
         AND ${inScope(user, scope, "o.owner_id")} AND ${visibleOrganizations(user)}
       ORDER BY last.at NULLS FIRST, o.id LIMIT ${LIMIT}`,
      [user.workspace.contact_again_days],
    ),
    query(
      `SELECT d.currency,
         SUM(d.value) FILTER (WHERE s.kind = 'open')::float8 AS open_value,
         COUNT(*) FILTER (WHERE s.kind = 'open')::int AS open_count,
         SUM(d.value * ${PROBABILITY} / 100.0) FILTER (WHERE s.kind = 'open'
           AND date_trunc('month', d.expected_close_date) = date_trunc('month', ${today}))::float8 AS month_forecast,
         SUM(d.value) FILTER (WHERE s.kind = 'won'
           AND date_trunc('month', d.closed_at AT TIME ZONE $1) = date_trunc('month', NOW() AT TIME ZONE $1))::float8 AS month_won
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id
       WHERE ${inScope(user, scope, "d.owner_id")} AND ${visibleDeals(user)} GROUP BY 1 ORDER BY 2 DESC NULLS LAST`,
      timezone,
    ),
  ]);
  const section = (rows: (Record<string, unknown> & { total: number })[]) => ({
    total: rows[0]?.total ?? 0,
    items: rows.map(({ total: _total, ...row }) => row),
  });
  return {
    overdue: section(overdue),
    today: section(dueToday),
    noNextStep: section(noNextStep),
    contactAgain: section(contactAgain),
    figures,
  };
}

workday.get("/my-day", queryValidator(z.object({ scope: scopeSchema })), async (c) => {
  return c.json(await loadMyDay(c.get("user"), c.req.valid("query").scope));
});

// ----------------------------------------------------------- recent people
const RECENT_PEOPLE = 8;
/** Exchanges read to find them, as several are often with the same person. */
const RECENT_EXCHANGES = 200;

const recentPeopleSchema = z.object({
  scope: scopeSchema,
  category: z.enum(["professional", "personal"]).default("professional"),
});

/** The contacts last spoken with, and what is left to do with each. */
workday.get("/recent-people", queryValidator(recentPeopleSchema), async (c) => {
  const user = c.get("user");
  const { scope = "me", category } = c.req.valid("query");
  // Someone's own contacts are few, and can be marked as contacted without an activity.
  const latest = category === "personal"
    ? `SELECT c.id, c.last_contacted_at AS at FROM contacts c
       WHERE c.owner_id = ${user.id} AND c.category = 'personal' AND c.last_contacted_at IS NOT NULL
         AND ${visibleContacts(user)}`
    : `SELECT e.id, MAX(e.at) AS at FROM (
         SELECT c.id, a.completed_at AS at FROM activities a JOIN contacts c ON c.id = a.contact_id
         WHERE a.completed AND a.type IN ${EXCHANGE} AND c.category = 'professional'
           AND ${inScope(user, scope, "COALESCE(a.assignee_id, a.owner_id)")}
           AND ${visibleActivities(user)} AND ${visibleContacts(user)}
         ORDER BY a.completed_at DESC LIMIT ${RECENT_EXCHANGES}) e GROUP BY e.id`;
  const people = await query(
    `SELECT c.id, trim(c.first_name || ' ' || c.last_name) AS name, c.photo_url AS "photoUrl",
       o.name AS "organizationName", latest.at AS "lastExchangeAt", todo.count AS "openCount", todo.overdue
     FROM (SELECT * FROM (${latest}) l ORDER BY l.at DESC, l.id LIMIT ${RECENT_PEOPLE}) latest
     JOIN contacts c ON c.id = latest.id LEFT JOIN organizations o ON o.id = c.organization_id
     CROSS JOIN LATERAL (
       SELECT COUNT(*)::int AS count,
         COALESCE(BOOL_OR(a.due_date < (NOW() AT TIME ZONE $1)::date::timestamp AT TIME ZONE $1), FALSE) AS overdue
       FROM activities a WHERE a.contact_id = c.id AND NOT a.completed AND ${visibleActivities(user)}) todo
     ORDER BY latest.at DESC, c.id`,
    [user.workspace.timezone],
  );
  return c.json({ people });
});

// ----------------------------------------------------------------- history
const historyQuerySchema = z.object({
  organizationId: z.coerce.number().int().optional(),
  contactId: z.coerce.number().int().optional(),
  dealId: z.coerce.number().int().optional(),
  kind: z.enum(["call", "email", "meeting", "note", "task", "deal", "file"]).optional(),
  offset: z.coerce.number().int().min(0).default(0),
});
const HISTORY_PAGE = 30;

workday.get("/history", queryValidator(historyQuerySchema), async (c) => {
  const user = c.get("user");
  const { organizationId, contactId, dealId, kind, offset } = c.req.valid("query");
  let column: HistoryColumn;
  let id: number;
  if (organizationId) [column, id] = ["organization_id", (await getOrganization(user, organizationId)).id];
  else if (contactId) [column, id] = ["contact_id", (await getContact(user, contactId)).id];
  else if (dealId) [column, id] = ["deal_id", (await getDeal(user, dealId)).id];
  else throw badRequest("link_required", "Choose a record");

  const [entries, planned] = await Promise.all([
    query(
      `SELECT h.kind, h.id, h.at, h.title, h.body, h.details, h.contact_id AS "contactId", h.deal_id AS "dealId",
         u.first_name || ' ' || u.last_name AS "userName", trim(c.first_name || ' ' || c.last_name) AS "contactName",
         d.title AS "dealTitle"
       FROM (${historySql(user, column)}) h
       LEFT JOIN users u ON u.id = h.user_id LEFT JOIN contacts c ON c.id = h.contact_id
       LEFT JOIN deals d ON d.id = h.deal_id
       WHERE $2::text IS NULL OR h.kind = $2 ORDER BY h.at DESC, h.id DESC LIMIT ${HISTORY_PAGE + 1} OFFSET $3`,
      [id, kind ?? null, offset],
    ),
    offset > 0 ? [] : query(
      `SELECT ${activityColumns(user)} FROM ${ACTIVITY_FROM}
       WHERE a.${column} = $1 AND NOT a.completed AND ${visibleActivities(user)}
       ORDER BY a.due_date NULLS LAST, a.id LIMIT 50`,
      [id],
    ),
  ]);
  return c.json({ entries: entries.slice(0, HISTORY_PAGE), hasMore: entries.length > HISTORY_PAGE, planned });
});

// ------------------------------------------------------------------ search
workday.get("/search", queryValidator(z.object({ q: z.string().trim().max(200) })), async (c) => {
  const user = c.get("user");
  const { q } = c.req.valid("query");
  if (q.length < 2) return c.json({ organizations: [], contacts: [], deals: [] });
  const run = (build: (params: Params) => string) => {
    const params = new Params();
    return query(build(params), params.values);
  };
  const [organizations, contacts, deals] = await Promise.all([
    run((p) =>
      `SELECT o.id, o.name, o.city, o.type FROM organizations o
       WHERE ${matches(q, "o", p)} AND ${visibleOrganizations(user)} ORDER BY o.name LIMIT 6`
    ),
    run((p) =>
      `SELECT c.id, trim(c.first_name || ' ' || c.last_name) AS name, c.photo_url AS "photoUrl", c.phone, c.email,
         o.name AS "organizationName" FROM contacts c LEFT JOIN organizations o ON o.id = c.organization_id
       WHERE ${matches(q, "c", p)} AND ${visibleContacts(user)} ORDER BY c.last_name, c.first_name LIMIT 6`
    ),
    run((p) =>
      `SELECT d.id, d.title, d.value::float8 AS value, d.currency, s.name AS "stageName", o.name AS "organizationName"
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id LEFT JOIN organizations o ON o.id = d.organization_id
       WHERE ${matches(q, "d", p, false)} AND ${visibleDeals(user)} ORDER BY d.created_at DESC LIMIT 6`
    ),
  ]);
  return c.json({ organizations, contacts, deals });
});

export default workday;
