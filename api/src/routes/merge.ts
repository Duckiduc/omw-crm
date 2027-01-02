import { Hono } from "hono";
import { z } from "zod";
import { withTransaction } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { ContactRow, OrganizationRow } from "../types/db.ts";
import type { AppVariables } from "../types/hono.ts";
import { assertCanEdit, getContact, getOrganization } from "../utils/access.ts";
import { audit } from "../utils/audit.ts";
import { badRequest } from "../utils/errors.ts";
import { deleteStoredFiles, photosDir } from "../utils/storage.ts";
import { jsonValidator } from "../utils/validate.ts";

/** Joins two records into one. Both histories are kept. */
const merge = new Hono<{ Variables: AppVariables }>();
merge.use(authenticateToken);

const CONTACT_FIELDS: Record<string, string> = {
  firstName: "first_name",
  lastName: "last_name",
  email: "email",
  phone: "phone",
  position: '"position"',
  organizationId: "organization_id",
  status: "status",
  birthday: "birthday",
  dataSource: "data_source",
  audience: "audience",
  ownerId: "owner_id",
};
const ORGANIZATION_FIELDS: Record<string, string> = {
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
  ownerId: "owner_id",
};

const mergeSchema = z.object({
  keepId: z.number().int(),
  removeId: z.number().int(),
  /** Fields whose value comes from the record being removed. Empty fields are filled either way. */
  takeFromRemoved: z.array(z.string()).default([]),
}).refine((body) => body.keepId !== body.removeId, "Choose two different records");

/** SET clauses for the record that stays; $1 is its id and $2 the other one's. */
function assignments(fields: Record<string, string>, chosen: string[]): string[] {
  return Object.entries(fields).map(([key, column]) =>
    chosen.includes(key)
      ? `${column} = COALESCE(NULLIF(r.${column}::text, ''), k.${column}::text)`
      : `${column} = COALESCE(NULLIF(k.${column}::text, ''), r.${column}::text)`
  );
}

const joinedNotes = "NULLIF(concat_ws(E'\\n', NULLIF(k.notes, ''), NULLIF(r.notes, '')), '')";

// Columns that aren't text need the merged value cast back to their own type.
const CASTS: Record<string, string> = { organization_id: "int", owner_id: "int", birthday: "date" };
const withCasts = (clauses: string[]) =>
  clauses.map((clause) => {
    const [column, expression] = [clause.slice(0, clause.indexOf(" = ")), clause.slice(clause.indexOf(" = ") + 3)];
    return CASTS[column] ? `${column} = (${expression})::${CASTS[column]}` : `${column} = ${expression}`;
  });

const withoutInternals = (row: object) => {
  const { can_edit: _can, search: _search, phone_key: _key, ...rest } = row as Record<string, unknown>;
  return rest;
};

merge.post("/contacts", jsonValidator(mergeSchema), async (c) => {
  const user = c.get("user");
  const { keepId, removeId, takeFromRemoved } = c.req.valid("json");
  const [keep, remove] = await Promise.all([getContact(user, keepId), getContact(user, removeId)]);
  assertCanEdit(keep);
  assertCanEdit(remove);
  if (keep.category !== remove.category) {
    throw badRequest("different_categories", "A personal and a professional contact can't be merged");
  }
  const ids = [keep.id, remove.id];
  await withTransaction(async (tx) => {
    // An objection to either record applies to the person, whichever one is newer.
    const objected = await tx<{ channel: string }>(
      `SELECT channel FROM (VALUES ('email'), ('phone')) AS v(channel)
       WHERE 'objected' IN (SELECT contact_permission(id, audience, v.channel) FROM contacts WHERE id = ANY($1))`,
      [ids],
    );
    const set = withCasts(assignments(CONTACT_FIELDS, takeFromRemoved));
    await tx<ContactRow>(
      `UPDATE contacts t SET ${set.join(", ")}, notes = ${joinedNotes},
         tags = ARRAY(SELECT DISTINCT unnest(k.tags || r.tags)),
         photo_url = COALESCE(k.photo_url, r.photo_url), created_at = LEAST(k.created_at, r.created_at),
         last_contacted_at = GREATEST(k.last_contacted_at, r.last_contacted_at), updated_at = NOW()
       FROM contacts k, contacts r WHERE t.id = $1 AND k.id = $1 AND r.id = $2`,
      ids,
    );
    for (
      const table of [
        "activities", "deals", "attachments", "contact_permissions", "contact_important_dates", "contact_gift_ideas",
      ]
    ) await tx(`UPDATE ${table} SET contact_id = $1 WHERE contact_id = $2`, ids);
    // The same job recorded on both stays once.
    await tx(
      `DELETE FROM contact_employments e WHERE e.contact_id = $2 AND EXISTS (SELECT 1 FROM contact_employments k
         WHERE k.contact_id = $1 AND k.organization_id = e.organization_id AND k.ended_on IS NOT DISTINCT FROM e.ended_on)`,
      ids,
    );
    await tx("UPDATE contact_employments SET contact_id = $1 WHERE contact_id = $2", ids);
    await tx(
      `UPDATE contact_employments e SET ended_on = CURRENT_DATE FROM contacts c
       WHERE c.id = $1 AND e.contact_id = $1 AND e.ended_on IS NULL AND e.organization_id IS DISTINCT FROM c.organization_id`,
      [keep.id],
    );
    await tx(
      "DELETE FROM contact_relationships WHERE contact_id = ANY($1) AND related_contact_id = ANY($1)",
      [ids],
    );
    await tx("UPDATE contact_relationships SET contact_id = $1 WHERE contact_id = $2", ids);
    await tx("UPDATE contact_relationships SET related_contact_id = $1 WHERE related_contact_id = $2", ids);
    for (const { channel } of objected) {
      await tx(
        "INSERT INTO contact_permissions (contact_id, channel, status, source, user_id) VALUES ($1, $2, 'objected', 'merge', $3)",
        [keep.id, channel, user.id],
      );
    }
    await tx("DELETE FROM contacts WHERE id = $1", [remove.id]);
    if (keep.category === "professional") {
      await audit(user, { action: "merge", type: "contact", id: keep.id, old: withoutInternals(remove) }, tx);
    }
  });
  const unusedPhoto = keep.photo_url && remove.photo_url?.split("/").pop();
  if (unusedPhoto) await deleteStoredFiles([unusedPhoto], photosDir);
  return c.json({ id: keep.id });
});

merge.post("/organizations", jsonValidator(mergeSchema), async (c) => {
  const user = c.get("user");
  const { keepId, removeId, takeFromRemoved } = c.req.valid("json");
  const [keep, remove] = await Promise.all([getOrganization(user, keepId), getOrganization(user, removeId)]);
  assertCanEdit(keep);
  assertCanEdit(remove);
  const ids = [keep.id, remove.id];
  await withTransaction(async (tx) => {
    const set = withCasts(assignments(ORGANIZATION_FIELDS, takeFromRemoved));
    await tx<OrganizationRow>(
      `UPDATE organizations t SET ${set.join(", ")}, notes = ${joinedNotes},
         is_private = k.is_private OR r.is_private, created_at = LEAST(k.created_at, r.created_at),
         customer_since = LEAST(k.customer_since, r.customer_since), updated_at = NOW()
       FROM organizations k, organizations r WHERE t.id = $1 AND k.id = $1 AND r.id = $2`,
      ids,
    );
    await tx(
      `DELETE FROM contact_employments e WHERE e.organization_id = $2 AND EXISTS (SELECT 1 FROM contact_employments k
         WHERE k.organization_id = $1 AND k.contact_id = e.contact_id AND k.ended_on IS NOT DISTINCT FROM e.ended_on)`,
      ids,
    );
    for (const table of ["contacts", "deals", "activities", "attachments", "contact_employments"]) {
      await tx(`UPDATE ${table} SET organization_id = $1 WHERE organization_id = $2`, ids);
    }
    await tx("DELETE FROM organizations WHERE id = $1", [remove.id]);
    await audit(user, { action: "merge", type: "organization", id: keep.id, old: withoutInternals(remove) }, tx);
  });
  return c.json({ id: keep.id });
});

export default merge;
