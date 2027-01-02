import { query, type TxQuery } from "../db/client.ts";
import type { Role } from "../types/db.ts";
import { randomToken, sha256 } from "./crypto.ts";

export interface AccountLinkRow {
  id: number;
  workspace_id: number;
  kind: "invitation" | "password_reset";
  email: string;
  user_id: number | null;
  role: Role | null;
  team_id: number | null;
}

const LIFETIME = { invitation: "7 days", password_reset: "1 hour" };

/** Creates a single-use link and cancels earlier ones of the same kind. Returns its path in the web app. */
export async function createAccountLink(
  tx: TxQuery,
  link: {
    kind: "invitation" | "password_reset";
    workspaceId: number;
    email: string;
    userId?: number;
    role?: Role;
    teamId?: number | null;
    createdBy?: number;
  },
): Promise<string> {
  await tx("DELETE FROM account_links WHERE kind = $1 AND email = $2 AND used_at IS NULL", [link.kind, link.email]);
  const token = randomToken();
  await tx(
    `INSERT INTO account_links (workspace_id, kind, token_hash, email, user_id, role, team_id, created_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW() + $9::interval)`,
    [
      link.workspaceId,
      link.kind,
      await sha256(token),
      link.email,
      link.userId ?? null,
      link.role ?? null,
      link.teamId ?? null,
      link.createdBy ?? null,
      LIFETIME[link.kind],
    ],
  );
  return `/${link.kind === "invitation" ? "invitation" : "reset-password"}/${token}`;
}

const VALID = "token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > NOW()";

export async function findAccountLink(token: string, kind: AccountLinkRow["kind"]): Promise<AccountLinkRow | null> {
  const rows = await query<AccountLinkRow>(`SELECT * FROM account_links WHERE ${VALID}`, [await sha256(token), kind]);
  return rows[0] ?? null;
}

/** Marks the link as used. Two requests at once can't both succeed. */
export async function useAccountLink(
  tx: TxQuery,
  token: string,
  kind: AccountLinkRow["kind"],
): Promise<AccountLinkRow | null> {
  const rows = await tx<AccountLinkRow>(
    `UPDATE account_links SET used_at = NOW() WHERE ${VALID} RETURNING *`,
    [await sha256(token), kind],
  );
  return rows[0] ?? null;
}
