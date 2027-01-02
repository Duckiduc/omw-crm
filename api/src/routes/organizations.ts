import { Hono } from "hono";
import { z } from "zod";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from "../schemas/organizations.schema.ts";
import type { OrganizationRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import {
  assertCanEdit,
  checkNewOwner,
  getOrganization,
  inScope,
  manages,
  visibleActivities,
  visibleContacts,
  visibleDeals,
  visibleOrganizations,
} from "../utils/access.ts";
import { audit, changes } from "../utils/audit.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { lookupCompanies } from "../utils/companyLookup.ts";
import { organizationDuplicates, rejectDuplicates } from "../utils/duplicates.ts";
import { badRequest, idParam } from "../utils/errors.ts";
import { toDateOnly } from "../utils/formatDate.ts";
import { EXCHANGE } from "../utils/history.ts";
import { matches, paginate, Params } from "../utils/list.ts";
import { deleteStoredFiles } from "../utils/storage.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";

const organizations = new Hono<{ Variables: AppVariables }>();
organizations.use(authenticateToken);

export const ORGANIZATION_FIELDS: Record<string, string> = {
  name: "name",
  legalName: "legal_name",
  siren: "siren",
  siret: "siret",
  vatNumber: "vat_number",
  activityCode: "activity_code",
  type: "type",
  industry: "industry",
  website: "website",
  phone: "phone",
  email: "email",
  address: "address",
  postalCode: "postal_code",
  city: "city",
  country: "country",
  deliveryAddress: "delivery_address",
  deliveryPostalCode: "delivery_postal_code",
  deliveryCity: "delivery_city",
  deliveryCountry: "delivery_country",
  notes: "notes",
  isPrivate: "is_private",
  ownerId: "owner_id",
};

type Listed = OrganizationRow & {
  can_edit?: boolean;
  owner_name?: string;
  contact_count?: bigint;
  deal_count?: bigint;
  last_exchange_at?: Date | null;
};

export function organizationDto(org: Listed) {
  const values = org as unknown as Record<string, unknown>;
  return {
    id: org.id,
    ...Object.fromEntries(Object.entries(ORGANIZATION_FIELDS).map(([key, column]) => [key, values[column]])),
    customerSince: toDateOnly(org.customer_since),
    customerUntil: toDateOnly(org.customer_until),
    ownerName: org.owner_name,
    canEdit: org.can_edit,
    ...(org.contact_count !== undefined && { contactCount: Number(org.contact_count) }),
    ...(org.deal_count !== undefined && { dealCount: Number(org.deal_count) }),
    ...(org.last_exchange_at !== undefined && { lastExchangeAt: org.last_exchange_at }),
    createdAt: org.created_at,
    updatedAt: org.updated_at,
  };
}

organizations.get("/", queryValidator(listOrganizationsQuerySchema), async (c) => {
  const user = c.get("user");
  const { search, type, scope, ownerId, ...page } = c.req.valid("query");
  const params = new Params();
  const where = [visibleOrganizations(user), inScope(user, scope, "o.owner_id")];
  if (search) where.push(matches(search, "o", params));
  if (type) where.push(`o.type = ${params.add(type)}`);
  if (ownerId) where.push(`o.owner_id = ${params.add(ownerId)}`);
  const { rows, pagination } = await paginate<Listed>({
    select: `o.*, ${manages(user, "o.owner_id")} AS can_edit, u.first_name || ' ' || u.last_name AS owner_name,
      (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id AND c.category = 'professional') AS contact_count,
      (SELECT COUNT(*) FROM deals d WHERE d.organization_id = o.id AND ${visibleDeals(user)}) AS deal_count,
      (SELECT MAX(a.completed_at) FROM activities a
        WHERE a.organization_id = o.id AND a.completed AND a.type IN ${EXCHANGE}) AS last_exchange_at`,
    table: "organizations o",
    joins: "JOIN users u ON u.id = o.owner_id",
    where,
    orderBy: search ? "o.name, o.id" : "o.created_at DESC, o.id DESC",
    params,
  }, page);
  return c.json({ organizations: rows.map(organizationDto), pagination });
});

organizations.get("/lookup", queryValidator(z.object({ q: z.string().trim().max(200) })), async (c) => {
  if (!c.get("user").workspace.company_lookup) return c.json({ available: false, companies: [] });
  const companies = await lookupCompanies(c.req.valid("query").q);
  return c.json({ available: companies !== null, companies: companies ?? [] });
});

organizations.get("/:id", async (c) => {
  const user = c.get("user");
  const org = await getOrganization(user, idParam(c));
  const [[owner], [lastExchange], [nextStep], openDeals, people, deals] = await Promise.all([
    query<{ name: string; team: string | null }>(
      `SELECT u.first_name || ' ' || u.last_name AS name, t.name AS team FROM users u
       JOIN workspace_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id WHERE u.id = $1`,
      [org.owner_id],
    ),
    query(
      `SELECT a.type, a.completed_at AS at, a.direction, trim(c.first_name || ' ' || c.last_name) AS "contactName"
       FROM activities a LEFT JOIN contacts c ON c.id = a.contact_id
       WHERE a.organization_id = $1 AND a.completed AND a.type IN ${EXCHANGE} AND ${visibleActivities(user)}
       ORDER BY a.completed_at DESC LIMIT 1`,
      [org.id],
    ),
    query(
      `SELECT a.id, a.type, a.subject, a.due_date AS "dueDate", u.first_name || ' ' || u.last_name AS "assigneeName"
       FROM activities a LEFT JOIN users u ON u.id = a.assignee_id
       WHERE a.organization_id = $1 AND NOT a.completed AND a.due_date IS NOT NULL AND ${visibleActivities(user)}
       ORDER BY a.due_date LIMIT 1`,
      [org.id],
    ),
    query(
      `SELECT d.currency, SUM(d.value)::float8 AS value, COUNT(*)::int AS count
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id
       WHERE d.organization_id = $1 AND s.kind = 'open' AND ${visibleDeals(user)} GROUP BY 1`,
      [org.id],
    ),
    query(
      `SELECT c.id, trim(c.first_name || ' ' || c.last_name) AS name, COALESCE(e."position", c."position") AS position,
         c.email, c.phone, c.photo_url AS "photoUrl", c.organization_id IS DISTINCT FROM $1 AS former,
         e.started_on::text AS "startedOn", e.ended_on::text AS "endedOn"
       FROM contacts c
       LEFT JOIN LATERAL (SELECT * FROM contact_employments e WHERE e.contact_id = c.id AND e.organization_id = $1
         ORDER BY e.ended_on DESC NULLS FIRST, e.id DESC LIMIT 1) e ON TRUE
       WHERE c.id IN (SELECT id FROM contacts WHERE organization_id = $1
           UNION SELECT contact_id FROM contact_employments WHERE organization_id = $1) AND ${visibleContacts(user)}
       ORDER BY former, c.last_name, c.first_name LIMIT 200`,
      [org.id],
    ),
    query(
      `SELECT d.id, d.title, d.value::float8 AS value, d.currency, d.expected_close_date::text AS "expectedCloseDate",
         s.name AS "stageName", s.kind AS "stageKind"
       FROM deals d JOIN deal_stages s ON s.id = d.stage_id
       WHERE d.organization_id = $1 AND ${visibleDeals(user)}
       ORDER BY s.kind <> 'open', d.created_at DESC LIMIT 200`,
      [org.id],
    ),
  ]);
  return c.json({
    ...organizationDto({ ...org, owner_name: owner.name }),
    ownerTeam: owner.team,
    lastExchange: lastExchange ?? null,
    nextStep: nextStep ?? null,
    openDeals,
    contacts: people,
    deals,
  });
});

const orNull = (value: unknown) => (value === "" ? null : value);

/** Inserts a company. Fields left out keep their database default. */
export async function insertOrganization(
  tx: TxQuery,
  user: SessionUser,
  values: Record<string, unknown>,
  batchId: number | null = null,
): Promise<OrganizationRow> {
  const entries = Object.entries(values)
    .filter(([key, value]) => ORGANIZATION_FIELDS[key] && key !== "ownerId" && value !== undefined)
    .map(([key, value]) => [ORGANIZATION_FIELDS[key], orNull(value)] as const);
  const customerSince = values.type === "customer" ? new Date().toISOString().slice(0, 10) : null;
  const columns = [...entries.map(([column]) => column), "customer_since", "workspace_id", "owner_id", "import_batch_id"];
  const params = [
    ...entries.map(([, value]) => value),
    customerSince,
    user.workspace_id,
    values.ownerId ?? user.id,
    batchId,
  ];
  const [created] = await tx<OrganizationRow>(
    `INSERT INTO organizations (${columns.join(", ")}) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")})
     RETURNING *`,
    params,
  );
  return created;
}

organizations.post("/", jsonValidator(createOrganizationSchema), async (c) => {
  const user = c.get("user");
  const { allowDuplicate, ...body } = c.req.valid("json");
  await checkNewOwner(user, body.ownerId);
  if (!allowDuplicate) rejectDuplicates(await organizationDuplicates(user, body));
  const created = await withTransaction(async (tx) => {
    const row = await insertOrganization(tx, user, body);
    await audit(user, { action: "create", type: "organization", id: row.id, new: { name: row.name } }, tx);
    return row;
  });
  return c.json(organizationDto({ ...created, can_edit: true }), 201);
});

organizations.put("/:id", jsonValidator(updateOrganizationSchema), async (c) => {
  const user = c.get("user");
  const existing = await getOrganization(user, idParam(c));
  assertCanEdit(existing);
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  await checkNewOwner(user, updates.ownerId);

  const normalized: Record<string, unknown> = Object.fromEntries(
    Object.entries(updates).map(([key, value]) => [key, orNull(value)]),
  );
  // These dates start and end the retention period, so they follow the type.
  if (updates.type && updates.type !== existing.type) {
    const today = new Date().toISOString().slice(0, 10);
    if (updates.type === "customer") {
      normalized.customer_since = toDateOnly(existing.customer_since) ?? today;
      normalized.customer_until = null;
    } else if (updates.type === "former_customer") normalized.customer_until = today;
  }
  const updated = await withTransaction(async (tx) => {
    const { sql, values } = buildUpdateQuery("organizations", normalized, ORGANIZATION_FIELDS, existing.id);
    const [row] = await tx<OrganizationRow>(sql, values);
    const diff = changes(existing, row);
    if (diff) await audit(user, { action: "update", type: "organization", id: row.id, ...diff }, tx);
    return row;
  });
  return c.json(organizationDto({ ...updated, can_edit: true }));
});

organizations.delete("/:id", async (c) => {
  const user = c.get("user");
  const org = await getOrganization(user, idParam(c));
  assertCanEdit(org);
  const files = await withTransaction(async (tx) => {
    const stored = await tx<{ stored_name: string }>("SELECT stored_name FROM attachments WHERE organization_id = $1", [
      org.id,
    ]);
    if (org.is_private) {
      // Without the company nothing would hide what was attached to it any more.
      const people = await tx("SELECT 1 FROM contacts WHERE organization_id = $1 LIMIT 1", [org.id]);
      if (people.length > 0) {
        throw badRequest("private_has_contacts", "Move or delete this private company's contacts first");
      }
      await tx("UPDATE deals SET is_private = TRUE WHERE organization_id = $1", [org.id]);
      await tx("UPDATE activities SET is_private = TRUE WHERE organization_id = $1", [org.id]);
    }
    await tx("DELETE FROM organizations WHERE id = $1", [org.id]);
    const { can_edit: _can, search: _search, ...old } = org as typeof org & { search: string };
    await audit(user, { action: "delete", type: "organization", id: org.id, old }, tx);
    return stored;
  });
  await deleteStoredFiles(files.map((f) => f.stored_name));
  return c.json({ message: "Organization deleted successfully" });
});

export default organizations;
