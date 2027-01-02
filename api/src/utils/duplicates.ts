import { query } from "../db/client.ts";
import type { SessionUser } from "../types/hono.ts";
import { visibleContacts, visibleOrganizations } from "./access.ts";
import { ApiError } from "./errors.ts";
import { Params } from "./list.ts";

export type DuplicateReason = "email" | "phone" | "siren" | "name";

export interface Duplicate {
  id: number;
  name: string;
  detail: string | null;
  reason: DuplicateReason;
}

const NAME_SIMILARITY = 0.6;

/** Same email, phone, or a very similar name at the same company or in the same town. */
export async function contactDuplicates(
  user: SessionUser,
  contact: {
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    organizationId?: number | null;
    category: string;
  },
): Promise<Duplicate[]> {
  const params = new Params();
  const name = `search_text(${params.add(contact.firstName)}::text, ${params.add(contact.lastName)}::text)`;
  const email = contact.email ? `lower(c.email) = lower(${params.add(contact.email)})` : "FALSE";
  const phone = contact.phone && contact.phone.replace(/\D/g, "").length >= 6
    ? `c.phone_key = phone_key(${params.add(contact.phone)})`
    : "FALSE";
  const nearby = contact.organizationId
    ? (() => {
      const org = params.add(contact.organizationId);
      return `(c.organization_id = ${org} OR search_text(o.city) = (
        SELECT search_text(city) FROM organizations WHERE id = ${org} AND city <> ''))`;
    })()
    : "FALSE";
  const similar = `(search_text(c.first_name, c.last_name) % ${name}
    AND similarity(search_text(c.first_name, c.last_name), ${name}) >= ${NAME_SIMILARITY} AND ${nearby})`;
  return await query<Duplicate>(
    `SELECT c.id, trim(c.first_name || ' ' || c.last_name) AS name,
       concat_ws(' · ', o.name, c.email, c.phone) AS detail,
       CASE WHEN ${email} THEN 'email' WHEN ${phone} THEN 'phone' ELSE 'name' END AS reason
     FROM contacts c LEFT JOIN organizations o ON o.id = c.organization_id
     WHERE ${visibleContacts(user)} AND c.category = ${params.add(contact.category)}
       AND (${email} OR ${phone} OR ${similar})
     ORDER BY CASE WHEN ${email} THEN 0 WHEN ${phone} THEN 1 ELSE 2 END LIMIT 5`,
    params.values,
  );
}

export async function organizationDuplicates(
  user: SessionUser,
  org: { name: string; siren?: string | null; phone?: string | null; email?: string | null; city?: string | null },
): Promise<Duplicate[]> {
  const params = new Params();
  const name = `search_text(${params.add(org.name)}::text)`;
  const siren = org.siren ? `o.siren = ${params.add(org.siren)}` : "FALSE";
  const email = org.email ? `lower(o.email) = lower(${params.add(org.email)})` : "FALSE";
  const phone = org.phone && org.phone.replace(/\D/g, "").length >= 6
    ? `o.phone_key = phone_key(${params.add(org.phone)})`
    : "FALSE";
  // Without a town on both sides, only the very same name counts.
  const city = org.city ? `search_text(o.city) = search_text(${params.add(org.city)}::text)` : "FALSE";
  const similar = `(search_text(o.name) = ${name} AND (o.city IS NULL OR o.city = '' OR ${org.city ? city : "TRUE"})
    OR (search_text(o.name) % ${name} AND similarity(search_text(o.name), ${name}) >= ${NAME_SIMILARITY} AND ${city}))`;
  return await query<Duplicate>(
    `SELECT o.id, o.name, concat_ws(' · ', o.siren, o.city, o.email) AS detail,
       CASE WHEN ${siren} THEN 'siren' WHEN ${email} THEN 'email' WHEN ${phone} THEN 'phone' ELSE 'name' END AS reason
     FROM organizations o
     WHERE ${visibleOrganizations(user)} AND (${siren} OR ${email} OR ${phone} OR ${similar})
     ORDER BY CASE WHEN ${siren} THEN 0 WHEN ${email} THEN 1 WHEN ${phone} THEN 2 ELSE 3 END LIMIT 5`,
    params.values,
  );
}

export function rejectDuplicates(duplicates: Duplicate[]): void {
  if (duplicates.length > 0) {
    throw new ApiError(409, "possible_duplicate", "This may already exist", { duplicates });
  }
}
