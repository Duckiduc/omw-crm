import { Hono } from "hono";
import { z } from "zod";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { removeSample } from "../db/sample.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { contactCategoryEnum, contactRelationshipEnum, contactStatusEnum } from "../schemas/contacts.schema.ts";
import { createOrganizationSchema } from "../schemas/organizations.schema.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import { visibleContacts, visibleOrganizations } from "../utils/access.ts";
import { audit } from "../utils/audit.ts";
import type { DuplicateReason } from "../utils/duplicates.ts";
import { badRequest, forbidden, idParam, notFound } from "../utils/errors.ts";
import {
  CONTACT_COLUMNS,
  contactsFromTable,
  contactTable,
  type CsvField,
  decodeText,
  type ImportedContact,
  ImportFileError,
  isVCard,
  nameKey,
  parseContactsFile,
  phoneKey,
  type Table,
} from "../utils/importContacts.ts";
import {
  looksLikeExcel,
  ORGANIZATION_COLUMNS,
  type OrganizationColumn,
  organizationsFromTable,
  organizationTable,
  readExcelRows,
  type RowIssue,
} from "../utils/importTables.ts";
import { applyObjections } from "../utils/privacy.ts";
import { jsonValidator } from "../utils/validate.ts";
import { processTags } from "./contacts.ts";
import { insertOrganization } from "./organizations.ts";

const imports = new Hono<{ Variables: AppVariables }>();
imports.use(authenticateToken);

const MAX_ROWS = 10_000;
const UNDO_DAYS = 7;

interface RowDuplicate {
  /** Missing when the other one is a row of the same file. */
  id?: number;
  name: string;
  reason: DuplicateReason;
}

/** Finds rows that match saved records, by sending the whole file to the database once. */
async function savedContactMatches(user: SessionUser, rows: { contact: ImportedContact }[], category: string) {
  const input = rows.map(({ contact }, i) => ({
    i,
    first_name: contact.firstName,
    last_name: contact.lastName,
    email: contact.email ?? null,
    phone: phoneKey(contact.phone),
    company: contact.organization ?? null,
  }));
  const found = await query<{ i: number } & Required<RowDuplicate>>(
    `SELECT DISTINCT ON (r.i) r.i, c.id, trim(c.first_name || ' ' || c.last_name) AS name, c.reason
     FROM jsonb_to_recordset($1::jsonb) AS r(i int, first_name text, last_name text, email text, phone text, company text)
     CROSS JOIN LATERAL (
       SELECT c.*, 'email' AS reason, 0 AS rank FROM contacts c WHERE lower(c.email) = r.email
       UNION ALL SELECT c.*, 'phone', 1 FROM contacts c WHERE c.phone_key = r.phone
       UNION ALL SELECT c.*, 'name', 2 FROM contacts c
         WHERE search_text(c.first_name, c.last_name) = search_text(r.first_name, r.last_name)
       UNION ALL SELECT c.*, 'name', 3 FROM organizations o JOIN contacts c ON c.organization_id = o.id
         WHERE search_text(o.name) = search_text(r.company)
           AND similarity(search_text(c.first_name, c.last_name), search_text(r.first_name, r.last_name)) >= 0.6
     ) c
     WHERE c.category = $2 AND ${visibleContacts(user)} ORDER BY r.i, c.rank, c.id`,
    [JSON.stringify(input), category],
  );
  return new Map(found.map(({ i, ...match }) => [i, match]));
}

async function savedOrganizationMatches(user: SessionUser, rows: { organization: Record<string, string | undefined> }[]) {
  const input = rows.map(({ organization: o }, i) => ({
    i,
    name: o.name,
    siren: o.siren ?? null,
    email: o.email ?? null,
    phone: phoneKey(o.phone),
    city: o.city ?? null,
  }));
  return await withTransaction(async (tx) => {
    await tx("SET LOCAL pg_trgm.similarity_threshold = 0.6");
    const found = await tx<{ i: number } & Required<RowDuplicate>>(
      `SELECT DISTINCT ON (r.i) r.i, o.id, o.name, o.reason
       FROM jsonb_to_recordset($1::jsonb) AS r(i int, name text, siren text, email text, phone text, city text)
       CROSS JOIN LATERAL (
         SELECT o.*, 'siren' AS reason, 0 AS rank FROM organizations o WHERE o.siren = r.siren
         UNION ALL SELECT o.*, 'email', 1 FROM organizations o WHERE lower(o.email) = r.email
         UNION ALL SELECT o.*, 'phone', 2 FROM organizations o WHERE o.phone_key = r.phone
         UNION ALL SELECT o.*, 'name', 3 FROM organizations o WHERE search_text(o.name) = search_text(r.name)
           AND (o.city IS NULL OR r.city IS NULL OR search_text(o.city) = search_text(r.city))
         UNION ALL SELECT o.*, 'name', 4 FROM organizations o WHERE search_text(o.name) % search_text(r.name)
           AND search_text(o.city) = search_text(r.city)
       ) o
       WHERE ${visibleOrganizations(user)} ORDER BY r.i, o.rank, o.id`,
      [JSON.stringify(input)],
    );
    return new Map(found.map(({ i, ...match }) => [i, match]));
  });
}

/** Spots rows that repeat an earlier row of the same file. */
function repeatFinder() {
  const seen = new Map<string, string>();
  return (name: string, keys: [DuplicateReason, string | null | undefined][]): RowDuplicate | null => {
    const hit = keys.find(([reason, key]) => key && seen.has(`${reason}:${key}`));
    const duplicate = hit ? { name: seen.get(`${hit[0]}:${hit[1]}`)!, reason: hit[0] } : null;
    for (const [reason, key] of keys) {
      if (key && !seen.has(`${reason}:${key}`)) seen.set(`${reason}:${key}`, name);
    }
    return duplicate;
  };
}

function applyMapping<F extends string>(table: Table<F> | null, raw: unknown, allowed: readonly F[]): Table<F> {
  if (!table) {
    throw new ImportFileError("This file couldn't be read. Use vCard (.vcf), CSV or Excel (.xlsx).");
  }
  if (typeof raw !== "string") return table;
  const mapping = z.array(z.string().nullable()).safeParse(JSON.parse(raw));
  if (!mapping.success) return table;
  return { ...table, fields: table.headers.map((_, i) => allowed.find((f) => f === mapping.data[i]) ?? null) };
}

const describe = <F extends string>(table: Table<F>) =>
  table.headers.map((header, i) => ({
    header,
    field: table.fields[i],
    samples: table.rows.map((row) => row[i]?.trim()).filter(Boolean).slice(0, 3),
  }));

/** Reads a file and says what would be imported. Saves nothing. Send `mapping` to change the columns. */
imports.post("/preview", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw badRequest("file_required", "Choose a file to import");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const excel = looksLikeExcel(bytes);

  try {
    if (body.kind === "organizations") {
      const table = applyMapping<OrganizationColumn>(
        excel ? organizationTable.fromRows(await readExcelRows(bytes)) : organizationTable.fromCsv(decodeText(bytes)),
        body.mapping,
        ORGANIZATION_COLUMNS,
      );
      const parsed = organizationsFromTable(table);
      if (parsed.length > MAX_ROWS) throw badRequest("too_many_rows", "Import at most 10,000 rows at a time");
      const valid = parsed.filter((row) => row.organization !== null) as {
        line: number;
        organization: NonNullable<typeof parsed[number]["organization"]>;
        issues: RowIssue[];
      }[];
      const saved = await savedOrganizationMatches(user, valid);
      const repeated = repeatFinder();
      return c.json({
        columns: describe(table),
        fields: ORGANIZATION_COLUMNS,
        rows: valid.map(({ line, organization, issues }, i) => {
          const inFile = repeated(organization.name, [
            ["siren", organization.siren],
            ["email", organization.email],
            ["name", nameKey(organization.name, organization.city ?? "")],
          ]);
          return { line, values: organization, issues, duplicate: saved.get(i) ?? inFile };
        }),
        unusable: parsed.filter((row) => row.organization === null).map(({ line, issues }) => ({ line, issues })),
      });
    }

    const category = body.category === "personal" ? "personal" : "professional";
    const text = excel ? null : decodeText(bytes);
    let columns: ReturnType<typeof describe> | null = null;
    let rows: { line: number | null; contact: ImportedContact | null }[];
    let skipped = 0;
    if (text !== null && isVCard(text)) {
      const parsed = parseContactsFile(text);
      rows = parsed.contacts.map((contact) => ({ line: null, contact }));
      skipped = parsed.skipped;
    } else {
      const table = applyMapping<CsvField>(
        excel ? contactTable.fromRows(await readExcelRows(bytes)) : contactTable.fromCsv(text!),
        body.mapping,
        CONTACT_COLUMNS,
      );
      columns = describe(table);
      rows = contactsFromTable(table);
    }
    if (rows.length > MAX_ROWS) throw badRequest("too_many_rows", "Import at most 10,000 rows at a time");
    const valid = rows.filter((row) => row.contact !== null) as { line: number | null; contact: ImportedContact }[];
    const saved = await savedContactMatches(user, valid, category);
    const repeated = repeatFinder();
    return c.json({
      columns,
      fields: CONTACT_COLUMNS,
      rows: valid.map(({ line, contact }, i) => {
        const name = `${contact.firstName} ${contact.lastName}`.trim();
        const inFile = repeated(name, [
          ["email", contact.email],
          ["phone", phoneKey(contact.phone)],
          ["name", nameKey(contact.firstName, contact.lastName)],
        ]);
        const invalidEmail = !contact.email && contact.notes?.match(/^Other emails: (.+)$/m)?.[1];
        const issues: RowIssue[] = invalidEmail ? [{ field: "email", code: "invalid_email", value: invalidEmail }] : [];
        return { line, values: contact, issues, duplicate: saved.get(i) ?? inFile };
      }),
      unusable: [
        ...rows.filter((row) => row.contact === null)
          .map(({ line }) => ({ line, issues: [{ field: "name", code: "missing_name" }] })),
        ...Array.from({ length: skipped }, () => ({ line: null, issues: [{ field: "name", code: "missing_name" }] })),
      ],
    });
  } catch (error) {
    if (error instanceof ImportFileError) throw badRequest("unreadable_file", error.message);
    throw error;
  }
});

const contactRowSchema = z.object({
  firstName: z.string().trim().max(100),
  lastName: z.string().trim().max(100),
  email: z.string().trim().toLowerCase().email().max(255).optional(),
  phone: z.string().trim().max(50).optional(),
  position: z.string().trim().max(100).optional(),
  organization: z.string().trim().max(255).optional(),
  notes: z.string().trim().optional(),
  tags: z.array(z.string()).optional(),
  status: contactStatusEnum.optional(),
  relationship: contactRelationshipEnum.optional(),
  birthday: z.string().date().optional(),
  howWeMet: z.string().trim().optional(),
}).refine((row) => row.firstName || row.lastName, "A name is required");

const importSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("contacts"),
    filename: z.string().max(255).optional(),
    category: contactCategoryEnum,
    /** When false, contacts are only linked to organizations that already exist. */
    createOrganizations: z.boolean(),
    /** Where the data comes from, which people have a right to know. */
    dataSource: z.string().trim().max(255).optional(),
    rows: z.array(contactRowSchema).min(1).max(MAX_ROWS),
  }),
  z.object({
    kind: z.literal("organizations"),
    filename: z.string().max(255).optional(),
    rows: z.array(createOrganizationSchema.omit({ ownerId: true, isPrivate: true })).min(1).max(MAX_ROWS),
  }),
]);

async function startBatch(tx: TxQuery, user: SessionUser, kind: string, filename: string | undefined, count: number) {
  const [batch] = await tx<{ id: number }>(
    `INSERT INTO import_batches (workspace_id, kind, filename, created_count, user_id) VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [user.workspace_id, kind, filename ?? null, count, user.id],
  );
  return batch.id;
}

type ContactImport = Extract<z.infer<typeof importSchema>, { kind: "contacts" }>;

async function importContacts(tx: TxQuery, user: SessionUser, body: ContactImport, batchId: number) {
  const names = [...new Set(body.rows.flatMap((row) => (row.organization ? [row.organization.toLowerCase()] : [])))];
  const known = await tx<{ id: number; name: string }>(
    `SELECT o.id, o.name FROM organizations o WHERE lower(trim(o.name)) = ANY($1) AND ${visibleOrganizations(user)}
     ORDER BY o.id DESC`,
    [names],
  );
  const organizationIds = new Map(known.map((org) => [org.name.trim().toLowerCase(), org.id]));
  const missing = new Map<string, string>();
  for (const { organization } of body.rows) {
    const key = organization?.toLowerCase();
    if (organization && key && !organizationIds.has(key) && !missing.has(key)) missing.set(key, organization);
  }
  if (body.createOrganizations && missing.size > 0) {
    const created = await tx<{ id: number; name: string }>(
      `INSERT INTO organizations (name, owner_id, workspace_id, import_batch_id)
       SELECT name, $2, $3, $4 FROM jsonb_array_elements_text($1::jsonb) AS name RETURNING id, name`,
      [JSON.stringify([...missing.values()]), user.id, user.workspace_id, batchId],
    );
    for (const org of created) organizationIds.set(org.name.toLowerCase(), org.id);
  }

  const personal = body.category === "personal";
  const records = body.rows.map((row) => {
    const organizationId = organizationIds.get(row.organization?.toLowerCase() ?? "") ?? null;
    // Not linked to an organization, so keep the name somewhere.
    const unlinked = row.organization && organizationId === null && `Company: ${row.organization}`;
    // Professional contacts are found by last name, so a single name goes there.
    const single = !personal && !row.lastName;
    return {
      first_name: single ? "" : row.firstName,
      last_name: single ? row.firstName : row.lastName,
      email: row.email || null,
      phone: row.phone || null,
      position: row.position || null,
      organization_id: organizationId,
      notes: [row.notes, unlinked].filter(Boolean).join("\n") || null,
      tags: processTags(row.tags),
      status: row.status ?? "all_good",
      relationship: row.relationship ?? null,
      birthday: row.birthday ?? null,
      how_we_met: row.howWeMet || null,
    };
  });
  const columns = `first_name, last_name, email, phone, "position", organization_id, notes, tags,
    status, relationship, birthday, how_we_met`;
  const inserted = await tx<{ id: number }>(
    `INSERT INTO contacts (${columns}, category, owner_id, workspace_id, data_source, import_batch_id)
     SELECT ${columns}, $2, $3, $4, $5, $6 FROM jsonb_to_recordset($1::jsonb) AS r(
       first_name text, last_name text, email text, phone text, "position" text, organization_id int, notes text,
       tags text[], status text, relationship text, birthday date, how_we_met text)
     RETURNING id`,
    [
      JSON.stringify(records),
      body.category,
      user.id,
      user.workspace_id,
      body.dataSource || body.filename || null,
      batchId,
    ],
  );
  const ids = inserted.map((row) => row.id);
  await tx(
    `INSERT INTO contact_employments (contact_id, organization_id, "position")
     SELECT id, organization_id, "position" FROM contacts WHERE id = ANY($1) AND organization_id IS NOT NULL`,
    [ids],
  );
  const objections = await applyObjections(tx, user, ids);
  return { imported: ids.length, organizationsCreated: body.createOrganizations ? missing.size : 0, objections };
}

imports.post("/", jsonValidator(importSchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");
  if (body.kind === "contacts" && body.category === "personal" && !user.workspace.personal_mode) {
    throw badRequest("personal_mode_off", "Personal contacts are turned off");
  }
  const result = await withTransaction(async (tx) => {
    const batchId = await startBatch(tx, user, body.kind, body.filename, body.rows.length);
    let summary = { imported: body.rows.length, organizationsCreated: 0, objections: 0 };
    if (body.kind === "contacts") summary = await importContacts(tx, user, body, batchId);
    else {
      for (const row of body.rows) await insertOrganization(tx, user, row, batchId);
    }
    await audit(user, {
      action: "import",
      type: body.kind,
      id: batchId,
      new: { count: summary.imported, filename: body.filename },
    }, tx);
    return { batchId, ...summary };
  });
  return c.json(result, 201);
});

imports.get("/", async (c) => {
  const user = c.get("user");
  const mine = user.role === "admin" ? "TRUE" : `b.user_id = ${user.id}`;
  const rows = await query(
    `SELECT b.id, b.kind, b.filename, b.created_count AS "count", b.created_at AS "createdAt", b.undone_at AS "undoneAt",
       u.first_name || ' ' || u.last_name AS "userName",
       b.undone_at IS NULL AND (b.kind = 'sample' OR b.created_at > NOW() - INTERVAL '${UNDO_DAYS} days') AS "canUndo"
     FROM import_batches b LEFT JOIN users u ON u.id = b.user_id
     WHERE b.workspace_id = $1 AND ${mine} ORDER BY b.created_at DESC LIMIT 50`,
    [user.workspace_id],
  );
  return c.json(rows);
});

/**
 * Removes what an import added. Records colleagues have worked on since are
 * kept and counted, because undoing must never delete someone's work.
 */
imports.post("/:id/undo", async (c) => {
  const user = c.get("user");
  const id = idParam(c);
  const result = await withTransaction(async (tx) => {
    const [batch] = await tx<{ kind: string; user_id: number; undone_at: Date | null; recent: boolean }>(
      `SELECT kind, user_id, undone_at, created_at > NOW() - INTERVAL '${UNDO_DAYS} days' AS recent
       FROM import_batches WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
      [id, user.workspace_id],
    );
    if (!batch) throw notFound("Import");
    if (batch.user_id !== user.id && user.role !== "admin") throw forbidden();
    if (batch.undone_at) throw badRequest("already_undone", "This import was already undone");
    if (batch.kind !== "sample" && !batch.recent) {
      throw badRequest("too_late", "An import can be undone for 7 days");
    }
    await tx("UPDATE import_batches SET undone_at = NOW() WHERE id = $1", [id]);
    let removed = 0;
    let kept = 0;
    if (batch.kind === "sample") removed = await removeSample(tx, id);
    else {
      const contacts = await tx(
        `DELETE FROM contacts c WHERE c.import_batch_id = $1
           AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.contact_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.contact_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM attachments f WHERE f.contact_id = c.id)
         RETURNING c.id`,
        [id],
      );
      const organizations = await tx(
        `DELETE FROM organizations o WHERE o.import_batch_id = $1
           AND NOT EXISTS (SELECT 1 FROM contacts c WHERE c.organization_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.organization_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.organization_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM attachments f WHERE f.organization_id = o.id)
         RETURNING o.id`,
        [id],
      );
      removed = contacts.length + organizations.length;
      const [left] = await tx<{ count: number }>(
        `SELECT ((SELECT COUNT(*) FROM contacts WHERE import_batch_id = $1)
          + (SELECT COUNT(*) FROM organizations WHERE import_batch_id = $1))::int AS count`,
        [id],
      );
      kept = left.count;
    }
    await audit(user, { action: "import_undone", type: batch.kind, id, new: { removed, kept } }, tx);
    return { removed, kept };
  });
  return c.json(result);
});

export default imports;
