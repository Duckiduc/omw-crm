import { query, type TxQuery } from "../db/client.ts";
import type { SessionUser } from "../types/hono.ts";

export type AuditAction =
  | "sign_in" | "sign_in_failed" | "password_changed" | "password_reset" | "two_factor_enabled"
  | "two_factor_disabled" | "sessions_ended" | "user_invited" | "user_joined" | "user_removed"
  | "user_restored" | "role_changed" | "settings_changed" | "create" | "update" | "delete" | "merge"
  | "import" | "import_undone" | "export" | "export_person" | "erase_person" | "objection";

export interface AuditEntry {
  action: AuditAction;
  type?: string;
  id?: number | null;
  old?: Record<string, unknown> | null;
  new?: Record<string, unknown> | null;
}

export async function audit(
  actor: Pick<SessionUser, "id" | "workspace_id">,
  entry: AuditEntry,
  run: TxQuery = query,
): Promise<void> {
  await run(
    `INSERT INTO audit_log (workspace_id, user_id, action, entity_type, entity_id, old_value, new_value)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
    [
      actor.workspace_id,
      actor.id,
      entry.action,
      entry.type ?? null,
      entry.id ?? null,
      entry.old ? JSON.stringify(entry.old) : null,
      entry.new ? JSON.stringify(entry.new) : null,
    ],
  );
}

const IGNORED = new Set(["updated_at", "can_edit", "search", "phone_key"]);

/** The fields that differ between two versions of a row, or null when nothing changed. */
export function changes(
  before: object,
  after: object,
): { old: Record<string, unknown>; new: Record<string, unknown> } | null {
  const oldRow = before as Record<string, unknown>;
  const newRow = after as Record<string, unknown>;
  const result = { old: {} as Record<string, unknown>, new: {} as Record<string, unknown> };
  for (const key of Object.keys(newRow)) {
    if (IGNORED.has(key) || JSON.stringify(oldRow[key]) === JSON.stringify(newRow[key])) continue;
    result.old[key] = oldRow[key];
    result.new[key] = newRow[key];
  }
  return Object.keys(result.new).length > 0 ? result : null;
}
