import { query } from "../db/client.ts";
import type { SessionUser } from "../types/hono.ts";
import type { OrganizationRow, ContactRow, DealRow, ActivityRow } from "../types/db.ts";
import { badRequest, forbidden, notFound } from "./errors.ts";

/**
 * Who can see and edit what. Every route goes through these rules.
 *
 * - Everyone in the workspace sees every professional record, except private
 *   companies and deals, which only their owner and those who manage them see.
 *   Whatever is attached to a private record is hidden along with it.
 * - Personal contacts belong to their creator alone, administrators included.
 * - Administrators edit everything. Managers edit their team's records, or
 *   everything when they have no team. Members edit their own.
 *
 * The SQL fragments embed ids directly. They come from the signed-in user's
 * own database row, so they are always integers.
 */

/** SQL: the user may edit records belonging to `ownerColumn`. */
export function manages(user: SessionUser, ownerColumn: string): string {
  if (user.role === "admin" || (user.role === "manager" && user.team_id === null)) return "TRUE";
  if (user.role === "reader") return "FALSE";
  const own = `${ownerColumn} = ${user.id}`;
  return user.role === "manager"
    ? `(${own} OR ${ownerColumn} IN (SELECT user_id FROM workspace_members WHERE team_id = ${user.team_id}))`
    : `(${own})`;
}

/** SQL: may see a private record. Readers still see a private record they own. */
function seesPrivate(user: SessionUser, ownerColumn: string): string {
  const managed = manages(user, ownerColumn);
  return managed === "FALSE" ? `(${ownerColumn} = ${user.id})` : managed;
}

function notIn(user: SessionUser, column: string, table: "organizations" | "deals"): string {
  const sees = seesPrivate(user, "hidden.owner_id");
  if (sees === "TRUE") return "TRUE";
  return `(${column} IS NULL OR ${column} NOT IN (
    SELECT hidden.id FROM ${table} hidden WHERE hidden.is_private AND NOT ${sees}))`;
}

export function visibleOrganizations(user: SessionUser, alias = "o"): string {
  return `(${alias}.workspace_id = ${user.workspace_id}
    AND (NOT ${alias}.is_private OR ${seesPrivate(user, `${alias}.owner_id`)}))`;
}

export function visibleContacts(user: SessionUser, alias = "c"): string {
  const personal = user.workspace.personal_mode
    ? `(${alias}.category = 'personal' AND ${alias}.owner_id = ${user.id})`
    : "FALSE";
  return `(${alias}.workspace_id = ${user.workspace_id} AND (${personal}
    OR (${alias}.category = 'professional' AND ${notIn(user, `${alias}.organization_id`, "organizations")})))`;
}

export function visibleDeals(user: SessionUser, alias = "d"): string {
  return `(${alias}.workspace_id = ${user.workspace_id}
    AND (NOT ${alias}.is_private OR ${seesPrivate(user, `${alias}.owner_id`)})
    AND ${notIn(user, `${alias}.organization_id`, "organizations")})`;
}

/** Private activities are personal matters: only their author and assignee see them.
 *  Being given something to do is enough to see it, whatever it's attached to. */
export function visibleActivities(user: SessionUser, alias = "a"): string {
  const personal = user.workspace.personal_mode ? "TRUE" : `(NOT ${alias}.is_private OR NOT EXISTS (
    SELECT 1 FROM contacts p WHERE p.id = ${alias}.contact_id AND p.category = 'personal'))`;
  return `(${alias}.workspace_id = ${user.workspace_id} AND ${personal} AND (
    ${alias}.owner_id = ${user.id} OR ${alias}.assignee_id = ${user.id}
    OR (NOT ${alias}.is_private AND ${notIn(user, `${alias}.organization_id`, "organizations")}
      AND ${notIn(user, `${alias}.deal_id`, "deals")})))`;
}

/** A file is as visible as everything it's attached to. */
export function visibleAttachments(user: SessionUser, alias = "f"): string {
  return `(${alias}.workspace_id = ${user.workspace_id}
    AND ${notIn(user, `${alias}.organization_id`, "organizations")}
    AND ${notIn(user, `${alias}.deal_id`, "deals")}
    AND (${alias}.contact_id IS NULL OR EXISTS (
      SELECT 1 FROM contacts fc WHERE fc.id = ${alias}.contact_id AND ${visibleContacts(user, "fc")})))`;
}

type Loaded<T> = T & { can_edit: boolean };

async function load<T>(sql: string, id: number): Promise<Loaded<T> | undefined> {
  const [row] = await query<Loaded<T>>(sql, [id]);
  return row;
}

export async function getOrganization(user: SessionUser, id: number): Promise<Loaded<OrganizationRow>> {
  const row = await load<OrganizationRow>(
    `SELECT o.*, ${manages(user, "o.owner_id")} AS can_edit FROM organizations o
     WHERE o.id = $1 AND ${visibleOrganizations(user)}`,
    id,
  );
  if (!row) throw notFound("Company");
  return row;
}

export async function getContact(user: SessionUser, id: number): Promise<Loaded<ContactRow>> {
  const row = await load<ContactRow>(
    `SELECT c.*, ${contactEditable(user)} AS can_edit FROM contacts c
     WHERE c.id = $1 AND ${visibleContacts(user)}`,
    id,
  );
  if (!row) throw notFound("Contact");
  return row;
}

/** SQL: a visible contact the user may edit. Personal ones are visible to their creator only. */
export function contactEditable(user: SessionUser, alias = "c"): string {
  return manages(user, `${alias}.owner_id`);
}

export async function getDeal(user: SessionUser, id: number): Promise<Loaded<DealRow>> {
  const row = await load<DealRow>(
    `SELECT d.*, ${manages(user, "d.owner_id")} AS can_edit FROM deals d
     WHERE d.id = $1 AND ${visibleDeals(user)}`,
    id,
  );
  if (!row) throw notFound("Deal");
  return row;
}

/** SQL: the person an activity is assigned to can edit it too. */
export function activityEditable(user: SessionUser, alias = "a"): string {
  if (user.role === "reader") return "FALSE";
  return `(${manages(user, `${alias}.owner_id`)} OR COALESCE(${alias}.assignee_id = ${user.id}, FALSE))`;
}

export async function getActivity(user: SessionUser, id: number): Promise<Loaded<ActivityRow>> {
  const row = await load<ActivityRow>(
    `SELECT a.*, ${activityEditable(user)} AS can_edit FROM activities a
     WHERE a.id = $1 AND ${visibleActivities(user)}`,
    id,
  );
  if (!row) throw notFound("Activity");
  return row;
}

export function assertCanEdit(record: { can_edit: boolean }): void {
  if (!record.can_edit) throw forbidden("Only the owner, their manager or an administrator can change this");
}

export function assertRole(user: SessionUser, ...roles: SessionUser["role"][]): void {
  if (!roles.includes(user.role)) throw forbidden();
}

/** Checks links sent by a form. Linking to a record requires seeing it, not editing it. */
export async function checkLinks(
  user: SessionUser,
  links: { contactId?: number | null; organizationId?: number | null; dealId?: number | null },
): Promise<{ contact?: ContactRow; organization?: OrganizationRow; deal?: DealRow }> {
  const invalid = (what: string) => () => {
    throw badRequest("invalid_link", `Invalid ${what} ID`);
  };
  const [contact, organization, deal] = await Promise.all([
    links.contactId ? getContact(user, links.contactId).catch(invalid("contact")) : undefined,
    links.organizationId ? getOrganization(user, links.organizationId).catch(invalid("organization")) : undefined,
    links.dealId ? getDeal(user, links.dealId).catch(invalid("deal")) : undefined,
  ]);
  return { contact, organization, deal };
}

/** An active colleague who can own records or be given work. Readers can't. */
export async function checkColleague(user: SessionUser, id: number): Promise<void> {
  const rows = await query(
    `SELECT 1 FROM workspace_members m JOIN users u ON u.id = m.user_id
     WHERE m.user_id = $1 AND m.workspace_id = $2 AND m.role <> 'reader' AND u.deactivated_at IS NULL`,
    [id, user.workspace_id],
  );
  if (rows.length === 0) throw badRequest("invalid_colleague", "This person can't be given records");
}

/** Members can hand their own records over, but not take a colleague's or file records under someone else. */
export async function checkNewOwner(user: SessionUser, ownerId: number | undefined): Promise<void> {
  if (ownerId === undefined || ownerId === user.id) return;
  await checkColleague(user, ownerId);
}

export type ListScope = "me" | "team" | "all";

/** SQL filter for "me / my team / everyone" on lists, pipeline and reports. */
export function inScope(user: SessionUser, scope: ListScope | undefined, ownerColumn: string): string {
  if (scope === "me") return `${ownerColumn} = ${user.id}`;
  if (scope === "team" && user.team_id !== null) {
    return `${ownerColumn} IN (SELECT user_id FROM workspace_members WHERE team_id = ${user.team_id})`;
  }
  return "TRUE";
}
