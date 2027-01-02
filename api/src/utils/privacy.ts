import { query, type TxQuery } from "../db/client.ts";
import type { ContactRow } from "../types/db.ts";
import type { SessionUser } from "../types/hono.ts";
import { audit } from "./audit.ts";
import { randomToken } from "./crypto.ts";
import { phoneKey } from "./importContacts.ts";
import { deleteStoredFiles, filesDir, photosDir } from "./storage.ts";
import { getSystemSetting } from "./systemSettings.ts";

export type Channel = "email" | "phone";
/** CNIL: three years for prospects from their last contact, and for customers from the end of the relationship. */
export const RETENTION_YEARS = 3;

/**
 * Key for the objection list. It lives in the database, unlike the sign-in
 * secret, so objections still work after restoring a backup on a new server.
 */
async function hashKey(): Promise<CryptoKey> {
  await query(
    "INSERT INTO system_settings (setting_key, setting_value) VALUES ('objection_key', $1) ON CONFLICT DO NOTHING",
    [randomToken()],
  );
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode((await getSystemSetting("objection_key"))!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

async function hashValue(key: CryptoKey, channel: Channel, value: string | null): Promise<string | null> {
  const normalized = channel === "email" ? value?.trim().toLowerCase() : phoneKey(value);
  if (!normalized) return null;
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${channel}:${normalized}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Remembers an objection beyond the contact itself, or lifts it after new consent. */
export async function rememberObjection(
  tx: TxQuery,
  user: SessionUser,
  contact: Pick<ContactRow, "email" | "phone">,
  channel: Channel,
  objected: boolean,
): Promise<void> {
  const hash = await hashValue(await hashKey(), channel, contact[channel]);
  if (!hash) return;
  await tx(
    objected
      ? "INSERT INTO objections (workspace_id, channel, value_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING"
      : "DELETE FROM objections WHERE workspace_id = $1 AND channel = $2 AND value_hash = $3",
    [user.workspace_id, channel, hash],
  );
}

/** Puts back objections made earlier by the same people. Run after saving new or changed contacts. */
export async function applyObjections(tx: TxQuery, user: SessionUser, contactIds: number[]): Promise<number> {
  const known = await tx<{ channel: Channel; value_hash: string }>(
    "SELECT channel, value_hash FROM objections WHERE workspace_id = $1",
    [user.workspace_id],
  );
  if (known.length === 0) return 0;
  const hashes = new Set(known.map((row) => row.channel + row.value_hash));
  const key = await hashKey();
  const contacts = await tx<Pick<ContactRow, "id" | "email" | "phone"> & { email_state: string; phone_state: string }>(
    `SELECT id, email, phone, contact_permission(id, audience, 'email') AS email_state,
       contact_permission(id, audience, 'phone') AS phone_state
     FROM contacts WHERE id = ANY($1) AND category = 'professional'`,
    [contactIds],
  );
  let applied = 0;
  for (const contact of contacts) {
    for (const channel of ["email", "phone"] as const) {
      if (contact[`${channel}_state`] === "objected") continue;
      const hash = await hashValue(key, channel, contact[channel]);
      if (!hash || !hashes.has(channel + hash)) continue;
      await tx(
        "INSERT INTO contact_permissions (contact_id, channel, status, source) VALUES ($1, $2, 'objected', 'earlier objection')",
        [contact.id, channel],
      );
      applied++;
    }
  }
  return applied;
}

/**
 * SQL: people who must be deleted or anonymised. Only exchanges that came from
 * the person count, and a meeting counts as one. Open deals and current
 * customers, suppliers and partners are left alone.
 */
export const RETENTION_FROM = `contacts c
  LEFT JOIN organizations o ON o.id = c.organization_id
  CROSS JOIN LATERAL (
    SELECT GREATEST(c.created_at, MAX(a.completed_at)) AS at FROM activities a
    WHERE a.contact_id = c.id AND a.completed
      AND (a.type = 'meeting' OR (a.direction = 'in' AND a.type IN ('call', 'email')))
  ) heard
  WHERE c.category = 'professional' AND c.anonymised_at IS NULL
    AND COALESCE(o.type, 'prospect') IN ('prospect', 'former_customer')
    AND c.created_at < NOW() - INTERVAL '${RETENTION_YEARS} years'
    AND GREATEST(heard.at, o.customer_until::timestamptz) < NOW() - INTERVAL '${RETENTION_YEARS} years'
    AND NOT EXISTS (SELECT 1 FROM deals d JOIN deal_stages s ON s.id = d.stage_id
      WHERE d.contact_id = c.id AND s.kind = 'open')`;

/**
 * Removes what is known about one person. "delete" removes the contact and its
 * history. "anonymise" keeps dates and types, for figures, without any text.
 * The audit log keeps the event but forgets the values. Returns files to delete
 * once the transaction is saved.
 */
export async function erasePerson(
  tx: TxQuery,
  user: SessionUser,
  contact: ContactRow,
  mode: "delete" | "anonymise",
): Promise<() => Promise<void>> {
  const files = await tx<{ stored_name: string }>("DELETE FROM attachments WHERE contact_id = $1 RETURNING stored_name", [
    contact.id,
  ]);
  await tx(
    `UPDATE audit_log SET old_value = NULL, new_value = NULL
     WHERE (entity_type = 'contact' AND entity_id = $1)
        OR (entity_type = 'activity' AND entity_id IN (SELECT id FROM activities WHERE contact_id = $1))`,
    [contact.id],
  );
  // Comments colleagues wrote under these activities are about the person too.
  await tx("DELETE FROM activity_notes WHERE activity_id IN (SELECT id FROM activities WHERE contact_id = $1)", [
    contact.id,
  ]);
  if (mode === "delete") {
    await tx("DELETE FROM activities WHERE contact_id = $1", [contact.id]);
    await tx("DELETE FROM contacts WHERE id = $1", [contact.id]);
  } else {
    await tx("UPDATE activities SET subject = '', description = NULL, updated_at = NOW() WHERE contact_id = $1", [
      contact.id,
    ]);
    await tx("DELETE FROM contact_permissions WHERE contact_id = $1", [contact.id]);
    await tx(
      `UPDATE contacts SET first_name = '', last_name = $2, email = NULL, phone = NULL, "position" = NULL, notes = NULL,
         tags = '{}', birthday = NULL, how_we_met = NULL, photo_url = NULL, data_source = NULL, last_contacted_at = NULL,
         anonymised_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [contact.id, user.workspace.language === "en" ? "Erased person" : "Personne effacée"],
    );
    await tx(`UPDATE contact_employments SET "position" = NULL WHERE contact_id = $1`, [contact.id]);
  }
  await audit(user, { action: "erase_person", type: "contact", id: contact.id, new: { mode } }, tx);
  const photo = contact.photo_url?.split("/").pop();
  return async () => {
    await deleteStoredFiles(files.map((f) => f.stored_name), filesDir);
    if (photo) await deleteStoredFiles([photo], photosDir);
  };
}
