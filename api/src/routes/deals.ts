import { Hono } from "hono";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { authenticateToken, requireAdmin } from "../middleware/auth.ts";
import {
  archiveStageSchema,
  boardQuerySchema,
  createDealSchema,
  createStageSchema,
  forecastQuerySchema,
  listDealsQuerySchema,
  lostReasonsSchema,
  reorderStagesSchema,
  updateDealSchema,
  updateStageSchema,
} from "../schemas/deals.schema.ts";
import type { DealRow, DealStageRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import {
  assertCanEdit,
  checkLinks,
  checkNewOwner,
  getDeal,
  inScope,
  manages,
  visibleDeals,
} from "../utils/access.ts";
import { audit, changes } from "../utils/audit.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
import { matches, paginate, Params } from "../utils/list.ts";
import { deleteStoredFiles } from "../utils/storage.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";

const deals = new Hono<{ Variables: AppVariables }>();
deals.use(authenticateToken);

const FIELD_MAP: Record<string, string> = {
  stageId: "stage_id",
  contactId: "contact_id",
  organizationId: "organization_id",
  expectedCloseDate: "expected_close_date",
  lostReasonId: "lost_reason_id",
  isPrivate: "is_private",
  ownerId: "owner_id",
};

/** SQL: how likely the deal is, whether or not someone set it by hand. */
export const PROBABILITY = `(CASE s.kind WHEN 'won' THEN 100 WHEN 'lost' THEN 0
  ELSE COALESCE(d.probability, s.default_probability) END)`;
/** SQL: an open deal nobody has planned anything for. */
export const NO_NEXT_STEP = `(s.kind = 'open' AND NOT EXISTS (
  SELECT 1 FROM activities n WHERE n.deal_id = d.id AND NOT n.completed AND n.due_date IS NOT NULL))`;

const JOINS = `JOIN deal_stages s ON s.id = d.stage_id JOIN users u ON u.id = d.owner_id
  LEFT JOIN contacts c ON c.id = d.contact_id LEFT JOIN organizations o ON o.id = d.organization_id
  LEFT JOIN lost_reasons lr ON lr.id = d.lost_reason_id`;
const FROM = `deals d ${JOINS}`;
const COLUMNS = `d.id, d.title, d.value, d.currency, d.stage_id, d.contact_id, d.organization_id,
  d.expected_close_date::text AS expected_close_date, d.probability, d.notes, d.owner_id, d.is_private, d.closed_at,
  d.lost_reason_id, d.created_at, d.updated_at, s.name AS stage_name, s.kind AS stage_kind,
  ${PROBABILITY} AS effective_probability, ${NO_NEXT_STEP} AS no_next_step,
  trim(c.first_name || ' ' || c.last_name) AS contact_name, c.photo_url AS contact_photo_url,
  o.name AS organization_name, u.first_name || ' ' || u.last_name AS owner_name, lr.label AS lost_reason`;
const columnsFor = (user: SessionUser) => `${COLUMNS}, ${manages(user, "d.owner_id")} AS can_edit`;

interface Filters {
  search?: string;
  scope?: "me" | "team" | "all";
  ownerId?: number;
  organizationId?: number;
  contactId?: number;
}

function conditions(user: SessionUser, filters: Filters, params: Params): string[] {
  const where = [visibleDeals(user), inScope(user, filters.scope, "d.owner_id")];
  if (filters.search) {
    where.push(
      `(${matches(filters.search, "d", params, false)} OR d.organization_id IN (
        SELECT so.id FROM organizations so WHERE ${matches(filters.search, "so", params, false)}))`,
    );
  }
  if (filters.ownerId) where.push(`d.owner_id = ${params.add(filters.ownerId)}`);
  if (filters.organizationId) where.push(`d.organization_id = ${params.add(filters.organizationId)}`);
  if (filters.contactId) where.push(`d.contact_id = ${params.add(filters.contactId)}`);
  return where;
}

// ------------------------------------------------------------------ stages
const listStages = (user: SessionUser) =>
  query<DealStageRow>(
    "SELECT * FROM deal_stages WHERE workspace_id = $1 AND archived_at IS NULL ORDER BY order_index, id",
    [user.workspace_id],
  );

deals.get("/stages", async (c) => c.json(await listStages(c.get("user"))));

async function getStage(user: SessionUser, id: number, run: TxQuery = query): Promise<DealStageRow> {
  const [stage] = await run<DealStageRow>(
    "SELECT * FROM deal_stages WHERE id = $1 AND workspace_id = $2 AND archived_at IS NULL",
    [id, user.workspace_id],
  );
  if (!stage) throw badRequest("invalid_link", "Invalid stage ID");
  return stage;
}

deals.post("/stages", requireAdmin, jsonValidator(createStageSchema), async (c) => {
  const user = c.get("user");
  const { name, kind, defaultProbability } = c.req.valid("json");
  const created = await withTransaction(async (tx) => {
    // New open stages go before the first closed one, so the board still ends with won and lost.
    const [{ position }] = await tx<{ position: number }>(
      `SELECT COALESCE(MIN(order_index) FILTER (WHERE $2 = 'open' AND kind <> 'open'), MAX(order_index) + 1, 1) AS position
       FROM deal_stages WHERE workspace_id = $1 AND archived_at IS NULL`,
      [user.workspace_id, kind],
    );
    await tx("UPDATE deal_stages SET order_index = order_index + 1 WHERE workspace_id = $1 AND order_index >= $2", [
      user.workspace_id,
      position,
    ]);
    const probability = kind === "won" ? 100 : kind === "lost" ? 0 : defaultProbability ?? 50;
    const [stage] = await tx<DealStageRow>(
      `INSERT INTO deal_stages (workspace_id, name, kind, default_probability, order_index)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [user.workspace_id, name, kind, probability, position],
    );
    await audit(user, { action: "settings_changed", type: "stage", id: stage.id, new: { name, kind } }, tx);
    return stage;
  });
  return c.json(created, 201);
});

deals.put("/stages/order", requireAdmin, jsonValidator(reorderStagesSchema), async (c) => {
  const user = c.get("user");
  const { ids } = c.req.valid("json");
  const current = (await listStages(user)).map((s) => s.id);
  if (new Set(ids).size !== current.length || ids.length !== current.length || !current.every((id) => ids.includes(id))) {
    throw badRequest("stages_changed", "The stages have changed. Reload and try again.");
  }
  await query(
    "UPDATE deal_stages s SET order_index = o.position FROM unnest($1::int[]) WITH ORDINALITY AS o(id, position) WHERE o.id = s.id",
    [ids],
  );
  return c.json(await listStages(user));
});

deals.put("/stages/:id", requireAdmin, jsonValidator(updateStageSchema), async (c) => {
  const user = c.get("user");
  const stage = await getStage(user, idParam(c));
  const { name, defaultProbability } = c.req.valid("json");
  const [updated] = await query<DealStageRow>(
    "UPDATE deal_stages SET name = $1, default_probability = $2 WHERE id = $3 RETURNING *",
    [name ?? stage.name, stage.kind === "open" ? defaultProbability ?? stage.default_probability : stage.default_probability, stage.id],
  );
  const diff = changes(stage, updated);
  if (diff) await audit(user, { action: "settings_changed", type: "stage", id: stage.id, ...diff });
  return c.json(updated);
});

/** Hides a stage. Deals still in it move to another stage of the same kind first. */
deals.post("/stages/:id/archive", requireAdmin, jsonValidator(archiveStageSchema), async (c) => {
  const user = c.get("user");
  const stage = await getStage(user, idParam(c));
  const { moveTo } = c.req.valid("json");
  const others = (await listStages(user)).filter((s) => s.kind === stage.kind && s.id !== stage.id);
  if (others.length === 0) {
    throw badRequest("last_stage_of_kind", "The pipeline needs at least one open, one won and one lost stage");
  }
  await withTransaction(async (tx) => {
    const [{ count }] = await tx<{ count: bigint }>("SELECT COUNT(*) AS count FROM deals WHERE stage_id = $1", [stage.id]);
    if (count > 0n) {
      if (!moveTo || !others.some((s) => s.id === moveTo)) {
        throw badRequest("stage_has_deals", "Choose where this stage's deals go", { count: Number(count) });
      }
      await tx(
        `INSERT INTO deal_stage_changes (deal_id, from_stage_id, to_stage_id, user_id)
         SELECT id, $1, $2, $3 FROM deals WHERE stage_id = $1`,
        [stage.id, moveTo, user.id],
      );
      await tx("UPDATE deals SET stage_id = $2 WHERE stage_id = $1", [stage.id, moveTo]);
    }
    await tx("UPDATE deal_stages SET archived_at = NOW() WHERE id = $1", [stage.id]);
    await audit(user, { action: "settings_changed", type: "stage", id: stage.id, old: { name: stage.name }, new: { archived: true } }, tx);
  });
  return c.json(await listStages(user));
});

const listReasons = (user: SessionUser) =>
  query<{ id: number; label: string }>(
    "SELECT id, label FROM lost_reasons WHERE workspace_id = $1 AND archived_at IS NULL ORDER BY order_index, id",
    [user.workspace_id],
  );

deals.get("/lost-reasons", async (c) => c.json(await listReasons(c.get("user"))));

/** Replaces the list. Reasons left out are hidden, and deals that used them keep them. */
deals.put("/lost-reasons", requireAdmin, jsonValidator(lostReasonsSchema), async (c) => {
  const user = c.get("user");
  const { reasons } = c.req.valid("json");
  await withTransaction(async (tx) => {
    await tx("UPDATE lost_reasons SET archived_at = NOW() WHERE workspace_id = $1 AND archived_at IS NULL", [
      user.workspace_id,
    ]);
    for (const [i, reason] of reasons.entries()) {
      if (reason.id) {
        await tx(
          "UPDATE lost_reasons SET label = $1, order_index = $2, archived_at = NULL WHERE id = $3 AND workspace_id = $4",
          [reason.label, i, reason.id, user.workspace_id],
        );
      } else {
        await tx("INSERT INTO lost_reasons (workspace_id, label, order_index) VALUES ($1, $2, $3)", [
          user.workspace_id,
          reason.label,
          i,
        ]);
      }
    }
    await audit(user, { action: "settings_changed", type: "lost_reasons", new: { reasons: reasons.map((r) => r.label) } }, tx);
  });
  return c.json(await listReasons(user));
});

// ------------------------------------------------------------------- deals
deals.get("/", queryValidator(listDealsQuerySchema), async (c) => {
  const user = c.get("user");
  const { page, limit, stageId, ...filters } = c.req.valid("query");
  const params = new Params();
  const where = conditions(user, filters, params);
  if (stageId) where.push(`d.stage_id = ${params.add(stageId)}`);
  const { rows, pagination } = await paginate({
    select: columnsFor(user),
    table: "deals d",
    joins: JOINS,
    where,
    orderBy: "d.closed_at DESC NULLS FIRST, d.created_at DESC, d.id DESC",
    params,
  }, { page, limit });
  return c.json({ deals: rows, pagination });
});

const BOARD_CARDS = 50;
const BOARD_ORDER = "d.closed_at DESC NULLS FIRST, d.expected_close_date NULLS LAST, d.id DESC";

/** One column per stage: totals for every deal in it, and the first cards. */
deals.get("/board", queryValidator(boardQuerySchema), async (c) => {
  const user = c.get("user");
  const params = new Params();
  const where = conditions(user, c.req.valid("query"), params).join(" AND ");
  const [stages, totals, cards] = await Promise.all([
    listStages(user),
    query<{ stage_id: number; currency: string; count: number; value: number; weighted: number }>(
      `SELECT d.stage_id, d.currency, COUNT(*)::int AS count, SUM(d.value)::float8 AS value,
         SUM(d.value * ${PROBABILITY} / 100.0)::float8 AS weighted
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id WHERE ${where} GROUP BY 1, 2`,
      params.values,
    ),
    query<{ stage_id: number }>(
      `SELECT ${columnsFor(user)} FROM ${FROM}
       WHERE d.id IN (SELECT first.id FROM deal_stages column_stage CROSS JOIN LATERAL (
         SELECT d.id FROM deals d WHERE d.stage_id = column_stage.id AND ${where}
         ORDER BY ${BOARD_ORDER} LIMIT ${BOARD_CARDS}) first
         WHERE column_stage.workspace_id = ${user.workspace_id} AND column_stage.archived_at IS NULL)
       ORDER BY ${BOARD_ORDER}`,
      params.values,
    ),
  ]);
  return c.json({
    columns: stages.map((stage) => ({
      stage,
      totals: totals.filter((t) => t.stage_id === stage.id)
        .map(({ currency, count, value, weighted }) => ({ currency, count, value, weighted })),
      deals: cards.filter((d) => d.stage_id === stage.id),
    })),
  });
});

/** Open deals: amount times probability, by expected close month, person or team. */
deals.get("/forecast", queryValidator(forecastQuerySchema), async (c) => {
  const user = c.get("user");
  const { scope, by = "month" } = c.req.valid("query");
  const key = {
    month: "to_char(d.expected_close_date, 'YYYY-MM')",
    owner: "u.first_name || ' ' || u.last_name",
    team: "t.name",
  }[by];
  const rows = await query(
    `SELECT ${key} AS key, d.currency, COUNT(*)::int AS count, SUM(d.value)::float8 AS value,
       SUM(d.value * ${PROBABILITY} / 100.0)::float8 AS weighted
     FROM deals d JOIN deal_stages s ON s.id = d.stage_id JOIN users u ON u.id = d.owner_id
     JOIN workspace_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id
     WHERE s.kind = 'open' AND ${visibleDeals(user)} AND ${inScope(user, scope, "d.owner_id")}
     GROUP BY 1, 2 ORDER BY ${by === "month" ? "1 NULLS LAST" : "5 DESC"}`,
  );
  return c.json({ rows });
});

async function readDeal(user: SessionUser, id: number) {
  const [row] = await query<DealRow & { can_edit: boolean }>(
    `SELECT ${columnsFor(user)} FROM ${FROM} WHERE d.id = $1 AND ${visibleDeals(user)}`,
    [id],
  );
  if (!row) throw notFound("Deal");
  return row;
}

deals.get("/:id", async (c) => {
  const user = c.get("user");
  const deal = await readDeal(user, idParam(c));
  const stageHistory = await query(
    `SELECT s.name AS stage, ch.changed_at AS "changedAt", u.first_name || ' ' || u.last_name AS "userName",
       EXTRACT(EPOCH FROM COALESCE(LEAD(ch.changed_at) OVER (ORDER BY ch.changed_at, ch.id), NOW()) - ch.changed_at)::float8 / 86400
         AS days
     FROM deal_stage_changes ch JOIN deal_stages s ON s.id = ch.to_stage_id LEFT JOIN users u ON u.id = ch.user_id
     WHERE ch.deal_id = $1 ORDER BY ch.changed_at, ch.id`,
    [deal.id],
  );
  return c.json({ ...deal, stageHistory });
});

async function assertReason(user: SessionUser, id: number | null | undefined) {
  if (!id) throw badRequest("lost_reason_required", "Say why this deal was lost");
  if (!(await listReasons(user)).some((reason) => reason.id === id)) {
    throw badRequest("invalid_link", "Invalid lost reason");
  }
}

/** Keeps what depends on the stage in step: history, closing date and the company's type. */
async function enterStage(tx: TxQuery, user: SessionUser, deal: DealRow, from: number | null, stage: DealStageRow) {
  await tx("INSERT INTO deal_stage_changes (deal_id, from_stage_id, to_stage_id, user_id) VALUES ($1, $2, $3, $4)", [
    deal.id,
    from,
    stage.id,
    user.id,
  ]);
  await tx(
    `UPDATE deals SET closed_at = CASE WHEN $2 = 'open' THEN NULL ELSE NOW() END,
       lost_reason_id = CASE WHEN $2 = 'lost' THEN lost_reason_id END WHERE id = $1`,
    [deal.id, stage.kind],
  );
  if (stage.kind === "won" && deal.organization_id) {
    await tx(
      `UPDATE organizations SET type = 'customer', customer_since = COALESCE(customer_since, CURRENT_DATE),
         customer_until = NULL, updated_at = NOW()
       WHERE id = $1 AND type IN ('prospect', 'former_customer')`,
      [deal.organization_id],
    );
  }
}

/** A deal needs a contact's company, unless another one was chosen. */
function resolveLinks(links: Awaited<ReturnType<typeof checkLinks>>, organizationId: number | null | undefined) {
  if (links.contact?.category === "personal") throw badRequest("personal_contact", "Deals can't use a personal contact");
  return organizationId === undefined ? links.contact?.organization_id ?? null : organizationId;
}

deals.post("/", jsonValidator(createDealSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");
  const links = await checkLinks(user, body);
  await checkNewOwner(user, body.ownerId);
  const stage = body.stageId
    ? await getStage(user, body.stageId)
    : (await listStages(user)).find((s) => s.kind === "open")!;
  if (stage.kind === "lost") await assertReason(user, body.lostReasonId);

  const id = await withTransaction(async (tx) => {
    const [created] = await tx<DealRow>(
      `INSERT INTO deals (title, value, currency, stage_id, contact_id, organization_id, expected_close_date,
         probability, notes, is_private, lost_reason_id, owner_id, workspace_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [
        body.title,
        body.value ?? 0,
        body.currency ?? user.workspace.currency,
        stage.id,
        body.contactId ?? null,
        resolveLinks(links, body.organizationId),
        body.expectedCloseDate || null,
        body.probability ?? null,
        body.notes || null,
        body.isPrivate ?? false,
        body.lostReasonId ?? null,
        body.ownerId ?? user.id,
        user.workspace_id,
      ],
    );
    await enterStage(tx, user, created, null, stage);
    await audit(user, { action: "create", type: "deal", id: created.id, new: { title: created.title } }, tx);
    return created.id;
  });
  // Someone who creates a private deal for a colleague may no longer see it.
  return c.json(await readDeal(user, id).catch(() => ({ id })), 201);
});

deals.put("/:id", jsonValidator(updateDealSchema), async (c) => {
  const user = c.get("user");
  const existing = await getDeal(user, idParam(c));
  assertCanEdit(existing);
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  const links = await checkLinks(user, {
    contactId: updates.contactId === existing.contact_id ? null : updates.contactId,
    organizationId: updates.organizationId === existing.organization_id ? null : updates.organizationId,
  });
  if (links.contact) resolveLinks(links, null);
  await checkNewOwner(user, updates.ownerId);
  const stage = updates.stageId && updates.stageId !== existing.stage_id ? await getStage(user, updates.stageId) : null;
  if (stage?.kind === "lost") await assertReason(user, updates.lostReasonId);

  const normalized: Record<string, unknown> = { ...updates };
  // The form sends "" for a cleared date, which Postgres can't store as a date.
  if ("expectedCloseDate" in updates) normalized.expectedCloseDate = updates.expectedCloseDate || null;
  await withTransaction(async (tx) => {
    const { sql, values } = buildUpdateQuery("deals", normalized, FIELD_MAP, existing.id);
    const [updated] = await tx<DealRow>(sql, values);
    if (stage) await enterStage(tx, user, updated, existing.stage_id, stage);
    const diff = changes(existing, updated);
    if (diff) await audit(user, { action: "update", type: "deal", id: existing.id, ...diff }, tx);
  });
  return c.json(await readDeal(user, existing.id).catch(() => ({ id: existing.id })));
});

deals.delete("/:id", async (c) => {
  const user = c.get("user");
  const deal = await getDeal(user, idParam(c));
  assertCanEdit(deal);
  const files = await withTransaction(async (tx) => {
    const stored = await tx<{ stored_name: string }>("SELECT stored_name FROM attachments WHERE deal_id = $1", [deal.id]);
    // Without the deal nothing would hide what was attached to it any more.
    if (deal.is_private) await tx("UPDATE activities SET is_private = TRUE WHERE deal_id = $1", [deal.id]);
    await tx("DELETE FROM deals WHERE id = $1", [deal.id]);
    await audit(user, { action: "delete", type: "deal", id: deal.id, old: { ...deal } }, tx);
    return stored;
  });
  await deleteStoredFiles(files.map((f) => f.stored_name));
  return c.json({ message: "Deal deleted successfully" });
});

export default deals;
