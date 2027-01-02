import { Hono } from "hono";
import { z } from "zod";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { authenticateToken, requireAdmin } from "../middleware/auth.ts";
import { createContactSchema, listContactsQuerySchema, updateContactSchema } from "../schemas/contacts.schema.ts";
import type { ContactRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import {
  assertCanEdit,
  assertRole,
  checkLinks,
  checkNewOwner,
  contactEditable,
  getContact,
  inScope,
  visibleContacts,
} from "../utils/access.ts";
import { audit, changes } from "../utils/audit.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { BOM, csvLine, separatorFor } from "../utils/csv.ts";
import { contactDuplicates, rejectDuplicates } from "../utils/duplicates.ts";
import { badRequest, idParam, notFound } from "../utils/errors.ts";
import { toDateOnly } from "../utils/formatDate.ts";
import { matches, paginate, Params } from "../utils/list.ts";
import { applyObjections, erasePerson, rememberObjection } from "../utils/privacy.ts";
import { deleteStoredFiles, photosDir, storeFile } from "../utils/storage.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";

const contacts = new Hono<{ Variables: AppVariables }>();
contacts.use(authenticateToken);

const FIELD_MAP: Record<string, string> = {
  firstName: "first_name",
  lastName: "last_name",
  organizationId: "organization_id",
  howWeMet: "how_we_met",
  checkInFrequencyDays: "check_in_frequency_days",
  dataSource: "data_source",
  ownerId: "owner_id",
  position: '"position"',
};

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;

type Listed = ContactRow & {
  can_edit?: boolean;
  owner_name?: string;
  organization_name?: string | null;
  email_permission?: string;
  phone_permission?: string;
};

const JOINS = `LEFT JOIN organizations o ON o.id = c.organization_id JOIN users u ON u.id = c.owner_id`;
const FROM = `contacts c ${JOINS}`;
const columnsFor = (user: SessionUser) => `c.*, o.name AS organization_name,
  u.first_name || ' ' || u.last_name AS owner_name, ${contactEditable(user)} AS can_edit,
  contact_permission(c.id, c.audience, 'email') AS email_permission,
  contact_permission(c.id, c.audience, 'phone') AS phone_permission`;

function toDto(contact: Listed) {
  return {
    id: contact.id,
    firstName: contact.first_name,
    lastName: contact.last_name,
    email: contact.email,
    phone: contact.phone,
    position: contact.position,
    organizationId: contact.organization_id,
    organizationName: contact.organization_name,
    notes: contact.notes,
    tags: contact.tags,
    status: contact.status,
    category: contact.category,
    relationship: contact.relationship,
    birthday: toDateOnly(contact.birthday),
    howWeMet: contact.how_we_met,
    lastContactedAt: contact.last_contacted_at,
    checkInFrequencyDays: contact.check_in_frequency_days,
    photoUrl: contact.photo_url,
    dataSource: contact.data_source,
    audience: contact.audience,
    emailPermission: contact.email_permission,
    phonePermission: contact.phone_permission,
    anonymisedAt: contact.anonymised_at,
    ownerId: contact.owner_id,
    ownerName: contact.owner_name,
    canEdit: contact.can_edit,
    createdAt: contact.created_at,
    updatedAt: contact.updated_at,
  };
}

async function readContact(user: SessionUser, id: number) {
  const [row] = await query<Listed>(
    `SELECT ${columnsFor(user)} FROM ${FROM} WHERE c.id = $1 AND ${visibleContacts(user)}`,
    [id],
  );
  if (!row) throw notFound("Contact");
  return toDto(row);
}

export function processTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))];
}

type Filters = Omit<z.infer<typeof listContactsQuerySchema>, "page" | "limit">;

function conditions(user: SessionUser, filters: Filters, params: Params): string[] {
  const where = [visibleContacts(user), inScope(user, filters.scope, "c.owner_id")];
  if (filters.search) where.push(matches(filters.search, "c", params));
  if (filters.tags) where.push(`c.tags && ${params.add(filters.tags.split(",").map((t) => t.trim()).filter(Boolean))}`);
  if (filters.status) where.push(`c.status = ${params.add(filters.status)}`);
  if (filters.category) where.push(`c.category = ${params.add(filters.category)}`);
  if (filters.ownerId) where.push(`c.owner_id = ${params.add(filters.ownerId)}`);
  if (filters.organizationId) where.push(`c.organization_id = ${params.add(filters.organizationId)}`);
  if (filters.reachableBy) {
    const channel = filters.reachableBy;
    where.push(
      `c.${channel} IS NOT NULL AND c.anonymised_at IS NULL
       AND contact_permission(c.id, c.audience, '${channel}') IN ('allowed', 'consented')`,
    );
  }
  return where;
}

contacts.get("/", queryValidator(listContactsQuerySchema), async (c) => {
  const user = c.get("user");
  const { page, limit, ...filters } = c.req.valid("query");
  const params = new Params();
  const { rows, pagination } = await paginate<Listed>({
    select: columnsFor(user),
    table: "contacts c",
    joins: JOINS,
    where: conditions(user, filters, params),
    orderBy: filters.search ? "c.last_name, c.first_name, c.id" : "c.created_at DESC, c.id DESC",
    params,
  }, { page, limit });
  return c.json({ contacts: rows.map(toDto), pagination });
});

contacts.get("/tags/all", async (c) => {
  const rows = await query<{ tag: string }>(
    `SELECT tag FROM contacts c, unnest(c.tags) AS tag WHERE c.tags <> '{}' AND ${visibleContacts(c.get("user"))}
     GROUP BY tag ORDER BY COUNT(*) DESC, tag LIMIT 200`,
  );
  return c.json({ tags: rows.map((r) => r.tag) });
});

contacts.get("/overdue-check-ins", async (c) => {
  const user = c.get("user");
  const rows = await query<ContactRow>(
    `SELECT c.* FROM contacts c
     WHERE ${visibleContacts(user)} AND c.category = 'personal' AND c.check_in_frequency_days IS NOT NULL
       AND (c.last_contacted_at IS NULL OR c.last_contacted_at < NOW() - make_interval(days => c.check_in_frequency_days))
     ORDER BY c.last_contacted_at ASC NULLS FIRST LIMIT 10`,
  );
  return c.json(rows.map(toDto));
});

/**
 * A prospecting list as CSV. The channel is required, because people who
 * objected to it, or never agreed when they had to, must not be on the list.
 */
contacts.get("/export", queryValidator(listContactsQuerySchema.required({ reachableBy: true })), async (c) => {
  const user = c.get("user");
  assertRole(user, "admin", "manager");
  const { page: _page, limit: _limit, ...filters } = c.req.valid("query");
  const params = new Params();
  const where = conditions(user, { ...filters, category: "professional" }, params);
  const channel = filters.reachableBy;
  const rows = await query<Record<string, unknown>>(
    `SELECT c.id, c.first_name, c.last_name, c.${channel}, c."position", o.name AS company, c.tags, c.data_source
     FROM ${FROM} WHERE ${where.join(" AND ")} ORDER BY c.last_name, c.first_name, c.id`,
    params.values,
  );
  await audit(user, { action: "export", type: "contact_list", new: { channel, count: rows.length } });
  const separator = separatorFor(user.language ?? user.workspace.language);
  const header = ["id", "first_name", "last_name", channel, "position", "company", "tags", "data_source"];
  const text = BOM + csvLine(header, separator) +
    rows.map((row) => csvLine(header.map((key) => row[key]), separator)).join("");
  return c.body(text, 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="contacts-${channel}.csv"`,
  });
});

/** Professional contacts need a last name and one way to place them. Personal ones only need a name. */
function checkRequired(contact: {
  category: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  organizationId?: number | null;
}) {
  if (contact.category === "personal") {
    if (!contact.firstName && !contact.lastName) throw badRequest("name_required", "Write a name");
    return;
  }
  if (!contact.lastName) throw badRequest("last_name_required", "Last name is required");
  if (!contact.email && !contact.phone && !contact.organizationId) {
    throw badRequest("contact_detail_required", "Add an email, a phone number or a company");
  }
}

/** Ends the job at the former company and starts the new one. The history stays where it happened. */
async function recordJob(tx: TxQuery, contact: ContactRow, formerOrganizationId: number | null) {
  if (formerOrganizationId !== null && formerOrganizationId !== contact.organization_id) {
    await tx(
      "UPDATE contact_employments SET ended_on = CURRENT_DATE WHERE contact_id = $1 AND organization_id = $2 AND ended_on IS NULL",
      [contact.id, formerOrganizationId],
    );
  }
  if (contact.organization_id === null) return;
  const current = await tx(
    `UPDATE contact_employments SET "position" = $3
     WHERE contact_id = $1 AND organization_id = $2 AND ended_on IS NULL RETURNING id`,
    [contact.id, contact.organization_id, contact.position],
  );
  if (current.length === 0) {
    await tx(
      `INSERT INTO contact_employments (contact_id, organization_id, "position", started_on)
       VALUES ($1, $2, $3, CURRENT_DATE)`,
      [contact.id, contact.organization_id, contact.position],
    );
  }
}

contacts.post("/", jsonValidator(createContactSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");
  const personal = body.category === "personal";
  if (personal && !user.workspace.personal_mode) throw badRequest("personal_mode_off", "Personal contacts are turned off");
  checkRequired(body);
  await checkLinks(user, { organizationId: body.organizationId });
  if (!personal) await checkNewOwner(user, body.ownerId);
  if (!body.allowDuplicate) rejectDuplicates(await contactDuplicates(user, body));

  const id = await withTransaction(async (tx) => {
    const [created] = await tx<ContactRow>(
      `INSERT INTO contacts (first_name, last_name, email, phone, "position", organization_id, notes, tags, status,
         category, relationship, birthday, how_we_met, check_in_frequency_days, data_source, audience, owner_id, workspace_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
      [
        body.firstName,
        body.lastName,
        body.email || null,
        body.phone || null,
        body.position || null,
        body.organizationId || null,
        body.notes || null,
        processTags(body.tags),
        body.status ?? "all_good",
        body.category,
        body.relationship || null,
        body.birthday || null,
        body.howWeMet || null,
        body.checkInFrequencyDays ?? null,
        body.dataSource || null,
        body.audience ?? "professional",
        personal ? user.id : body.ownerId ?? user.id,
        user.workspace_id,
      ],
    );
    await recordJob(tx, created, null);
    await applyObjections(tx, user, [created.id]);
    if (!personal) {
      const name = `${created.first_name} ${created.last_name}`.trim();
      await audit(user, { action: "create", type: "contact", id: created.id, new: { name } }, tx);
    }
    return created.id;
  });
  return c.json(await readContact(user, id), 201);
});

contacts.get("/:id", async (c) => {
  const user = c.get("user");
  const contact = await readContact(user, idParam(c));
  const [jobs, permissions] = await Promise.all([
    query(
      `SELECT e.organization_id AS "organizationId", o.name AS "organizationName", e."position",
         e.started_on::text AS "startedOn", e.ended_on::text AS "endedOn"
       FROM contact_employments e JOIN organizations o ON o.id = e.organization_id
       WHERE e.contact_id = $1 ORDER BY e.ended_on DESC NULLS FIRST, e.id DESC`,
      [contact.id],
    ),
    query(
      `SELECT p.id, p.channel, p.status, p.source, p.wording, p.decided_on::text AS "decidedOn",
         p.expires_on::text AS "expiresOn", u.first_name || ' ' || u.last_name AS "userName"
       FROM contact_permissions p LEFT JOIN users u ON u.id = p.user_id WHERE p.contact_id = $1 ORDER BY p.id DESC`,
      [contact.id],
    ),
  ]);
  return c.json({ ...contact, jobs, permissions });
});

contacts.put("/:id", jsonValidator(updateContactSchema), async (c) => {
  const user = c.get("user");
  const existing = await getContact(user, idParam(c));
  assertCanEdit(existing);
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  const personal = existing.category === "personal";
  // Only checked when the name changes, so an imported contact without one can still be tagged.
  if (updates.lastName === "" && !personal) throw badRequest("last_name_required", "Last name is required");
  if (personal && updates.ownerId !== undefined && updates.ownerId !== user.id) {
    throw badRequest("personal_contact", "A personal contact stays with you");
  }
  if (updates.organizationId && updates.organizationId !== existing.organization_id) {
    await checkLinks(user, { organizationId: updates.organizationId });
  }
  await checkNewOwner(user, updates.ownerId);

  const normalized: Record<string, unknown> = Object.fromEntries(
    Object.entries(updates).map(([key, value]) => [key, value === "" && !/Name$/.test(key) ? null : value]),
  );
  if (updates.tags) normalized.tags = processTags(updates.tags);

  await withTransaction(async (tx) => {
    const { sql, values } = buildUpdateQuery("contacts", normalized, FIELD_MAP, existing.id);
    const [updated] = await tx<ContactRow>(sql, values);
    if (updated.organization_id !== existing.organization_id || updated.position !== existing.position) {
      await recordJob(tx, updated, existing.organization_id);
    }
    if (updated.email !== existing.email || updated.phone !== existing.phone) {
      await applyObjections(tx, user, [updated.id]);
    }
    const diff = personal ? null : changes(existing, updated);
    if (diff) await audit(user, { action: "update", type: "contact", id: updated.id, ...diff }, tx);
  });
  return c.json(await readContact(user, existing.id).catch(() => ({ id: existing.id })));
});

contacts.delete("/:id", async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  assertCanEdit(contact);
  const files = await withTransaction(async (tx) => {
    const stored = await tx<{ stored_name: string }>("SELECT stored_name FROM attachments WHERE contact_id = $1", [
      contact.id,
    ]);
    if (contact.category === "personal") {
      // Nobody else could ever see these, so they'd be lost rather than kept.
      await tx("DELETE FROM activities WHERE contact_id = $1 AND is_private", [contact.id]);
    }
    await tx("DELETE FROM contacts WHERE id = $1", [contact.id]);
    if (contact.category === "professional") {
      const { first_name, last_name, email, phone, organization_id } = contact;
      await audit(user, {
        action: "delete",
        type: "contact",
        id: contact.id,
        old: { first_name, last_name, email, phone, organization_id },
      }, tx);
    }
    return stored;
  });
  await deleteStoredFiles(files.map((f) => f.stored_name));
  const photo = contact.photo_url?.split("/").pop();
  if (photo) await deleteStoredFiles([photo], photosDir);
  return c.json({ message: "Contact deleted successfully" });
});

contacts.patch("/:id/log-contact", async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  assertCanEdit(contact);
  await query("UPDATE contacts SET last_contacted_at = NOW(), updated_at = NOW() WHERE id = $1", [contact.id]);
  return c.json(await readContact(user, contact.id));
});

// ---------------------------------------------------------- data protection
const permissionSchema = z.object({
  channel: z.enum(["email", "phone"]),
  status: z.enum(["consented", "objected"]),
  source: z.string().trim().max(255).optional(),
  wording: z.string().trim().max(2000).optional(),
  decidedOn: z.string().date().optional(),
  expiresOn: z.string().date().nullable().optional(),
});

/** Records an agreement or an objection. Anyone who hears an objection can record it. */
contacts.post("/:id/permissions", jsonValidator(permissionSchema), async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  const body = c.req.valid("json");
  const objected = body.status === "objected";
  if (!objected) assertCanEdit(contact);
  const today = new Date().toISOString().slice(0, 10);
  const decidedOn = body.decidedOn ?? today;
  if (decidedOn > today) throw badRequest("date_in_future", "This date is in the future");
  let expiresOn = objected ? null : body.expiresOn ?? null;
  if (!objected && body.channel === "phone" && contact.audience === "consumer") {
    // The law caps a consumer's agreement to be called at one year.
    const limit = new Date(`${decidedOn}T00:00:00Z`);
    limit.setUTCFullYear(limit.getUTCFullYear() + 1);
    const latest = limit.toISOString().slice(0, 10);
    if (!expiresOn || expiresOn > latest) expiresOn = latest;
  }
  await withTransaction(async (tx) => {
    await tx(
      `INSERT INTO contact_permissions (contact_id, channel, status, source, wording, decided_on, expires_on, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [contact.id, body.channel, body.status, body.source || null, body.wording || null, decidedOn, expiresOn, user.id],
    );
    await rememberObjection(tx, user, contact, body.channel, objected);
    if (objected) {
      await audit(user, { action: "objection", type: "contact", id: contact.id, new: { channel: body.channel } }, tx);
    }
  });
  return c.json(await readContact(user, contact.id), 201);
});

/** Everything held on one person, for a request to access their data. */
contacts.get("/:id/personal-data", requireAdmin, async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  const rows = (sql: string) => query(sql, [contact.id]);
  const { can_edit: _can, search: _search, phone_key: _key, ...person } = contact as typeof contact & {
    search: string;
    phone_key: string;
  };
  const [company, jobs, permissions, activities, comments, deals, files] = await Promise.all([
    rows("SELECT o.name FROM organizations o JOIN contacts c ON c.organization_id = o.id WHERE c.id = $1"),
    rows(`SELECT o.name AS company, e."position", e.started_on, e.ended_on FROM contact_employments e
      JOIN organizations o ON o.id = e.organization_id WHERE e.contact_id = $1`),
    rows("SELECT channel, status, source, wording, decided_on, expires_on FROM contact_permissions WHERE contact_id = $1"),
    rows(`SELECT type, subject, description, direction, due_date, completed_at, created_at FROM activities
      WHERE contact_id = $1 AND NOT is_private ORDER BY created_at`),
    rows(`SELECT n.content, n.created_at FROM activity_notes n JOIN activities a ON a.id = n.activity_id
      WHERE a.contact_id = $1 AND NOT a.is_private`),
    rows("SELECT title, value, currency, created_at, closed_at FROM deals WHERE contact_id = $1"),
    rows("SELECT filename, size, created_at FROM attachments WHERE contact_id = $1"),
  ]);
  await audit(user, { action: "export_person", type: "contact", id: contact.id });
  const body = JSON.stringify({ person, company, jobs, permissions, activities, comments, deals, files }, null, 2);
  return c.body(body, 200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="contact-${contact.id}.json"`,
  });
});

contacts.post(
  "/:id/erase",
  requireAdmin,
  jsonValidator(z.object({ mode: z.enum(["delete", "anonymise"]) })),
  async (c) => {
    const user = c.get("user");
    const contact = await getContact(user, idParam(c));
    const cleanUp = await withTransaction((tx) => erasePerson(tx, user, contact, c.req.valid("json").mode));
    await cleanUp();
    return c.json({ message: "Erased" });
  },
);

// ------------------------------------------------------------------- photo
async function setPhoto(user: SessionUser, contact: ContactRow, url: string | null) {
  await query("UPDATE contacts SET photo_url = $1, updated_at = NOW() WHERE id = $2", [url, contact.id]);
  const previous = contact.photo_url?.split("/").pop();
  if (previous) await deleteStoredFiles([previous], photosDir);
  return readContact(user, contact.id);
}

contacts.post("/:id/photo", async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  assertCanEdit(contact);
  const file = (await c.req.parseBody()).photo;
  if (!(file instanceof File)) throw badRequest("file_required", "A photo file is required");
  const extension = PHOTO_TYPES[file.type];
  if (!extension) throw badRequest("wrong_image_type", "Unsupported image type. Use JPEG, PNG, WebP, or GIF.");
  if (file.size > MAX_PHOTO_SIZE) throw badRequest("image_too_large", "Image must be 5MB or smaller");
  const filename = `${contact.id}-${crypto.randomUUID()}.${extension}`;
  await storeFile(photosDir, filename, file);
  return c.json(await setPhoto(user, contact, `/api/uploads/contacts/${filename}`));
});

contacts.delete("/:id/photo", async (c) => {
  const user = c.get("user");
  const contact = await getContact(user, idParam(c));
  assertCanEdit(contact);
  return c.json(await setPhoto(user, contact, null));
});

export default contacts;
