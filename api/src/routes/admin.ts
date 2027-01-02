import { Hono } from "hono";
import { query, type TxQuery, withTransaction } from "../db/client.ts";
import { authenticateToken, requireAdmin } from "../middleware/auth.ts";
import {
  auditQuerySchema,
  inviteSchema,
  listUsersQuerySchema,
  mailSchema,
  removeUserSchema,
  teamSchema,
  updateUserSchema,
  workspaceSchema,
} from "../schemas/admin.schema.ts";
import type { Role, WorkspaceRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import { checkColleague } from "../utils/access.ts";
import { createAccountLink } from "../utils/accountLinks.ts";
import { audit, changes } from "../utils/audit.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { ApiError, badRequest, idParam, notFound } from "../utils/errors.ts";
import { paginate, Params } from "../utils/list.ts";
import { appUrl, getMailSettings, queueMail, saveMailSettings, sendNow } from "../utils/mailer.ts";
import { deleteSystemSetting } from "../utils/systemSettings.ts";
import { messages } from "../utils/messages.ts";
import { jsonValidator, queryValidator } from "../utils/validate.ts";

const admin = new Hono<{ Variables: AppVariables }>();
admin.use(authenticateToken);
admin.use(requireAdmin);

interface MemberRow {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  team_id: number | null;
  team_name: string | null;
  totp_enabled: boolean;
  deactivated_at: Date | null;
  created_at: Date;
}

const MEMBER_COLUMNS = `u.id, u.email, u.first_name, u.last_name, m.role, m.team_id, t.name AS team_name,
  u.totp_enabled, u.deactivated_at, u.created_at`;
const MEMBER_FROM = `users u JOIN workspace_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id`;

const toDto = (row: MemberRow) => ({
  id: row.id,
  email: row.email,
  firstName: row.first_name,
  lastName: row.last_name,
  role: row.role,
  teamId: row.team_id,
  teamName: row.team_name,
  twoFactorEnabled: row.totp_enabled,
  removedAt: row.deactivated_at,
  createdAt: row.created_at,
});

async function getMember(user: SessionUser, id: number): Promise<MemberRow> {
  const [row] = await query<MemberRow>(
    `SELECT ${MEMBER_COLUMNS} FROM ${MEMBER_FROM} WHERE u.id = $1 AND m.workspace_id = $2`,
    [id, user.workspace_id],
  );
  if (!row) throw notFound("User");
  return row;
}

// ------------------------------------------------------------------- users
admin.get("/users", queryValidator(listUsersQuerySchema), async (c) => {
  const { search, role, status = "active", ...page } = c.req.valid("query");
  const params = new Params();
  const where = [
    `m.workspace_id = ${c.get("user").workspace_id}`,
    `u.deactivated_at IS ${status === "active" ? "" : "NOT "}NULL`,
  ];
  if (role) where.push(`m.role = ${params.add(role)}`);
  if (search) {
    where.push(
      `search_text(u.first_name, u.last_name, u.email, t.name) LIKE '%' || search_text(${params.add(search)}) || '%'`,
    );
  }
  const { rows, pagination } = await paginate<MemberRow>(
    { select: MEMBER_COLUMNS, table: MEMBER_FROM, joins: "", where, orderBy: "u.last_name, u.first_name, u.id", params },
    page,
  );
  return c.json({ users: rows.map(toDto), pagination });
});

/** What a leaver owns, shown before choosing who takes over. */
admin.get("/users/:id/records", async (c) => {
  const member = await getMember(c.get("user"), idParam(c));
  const [counts] = await query<Record<string, bigint>>(
    `SELECT (SELECT COUNT(*) FROM organizations WHERE owner_id = $1) AS organizations,
       (SELECT COUNT(*) FROM contacts WHERE owner_id = $1 AND category = 'professional') AS contacts,
       (SELECT COUNT(*) FROM deals WHERE owner_id = $1) AS deals,
       (SELECT COUNT(*) FROM activities WHERE assignee_id = $1 AND NOT completed AND NOT is_private) AS activities,
       (SELECT COUNT(*) FROM contacts WHERE owner_id = $1 AND category = 'personal') AS personal`,
    [member.id],
  );
  return c.json(Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, Number(value)])));
});

async function assertAnotherAdmin(tx: TxQuery, user: SessionUser, leavingId: number) {
  // Locked, so two administrators can't remove each other at the same time.
  const admins = await tx<{ user_id: number }>(
    `SELECT m.user_id FROM workspace_members m JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = $1 AND m.role = 'admin' AND u.deactivated_at IS NULL FOR UPDATE OF m`,
    [user.workspace_id],
  );
  if (!admins.some((a) => a.user_id !== leavingId)) {
    throw badRequest("last_admin", "The workspace needs at least one administrator");
  }
}

admin.put("/users/:id", jsonValidator(updateUserSchema), async (c) => {
  const user = c.get("user");
  const id = idParam(c);
  const { role, teamId, ...profile } = c.req.valid("json");
  const before = await getMember(user, id);

  await withTransaction(async (tx) => {
    if (profile.email && profile.email !== before.email) {
      if ((await tx("SELECT 1 FROM users WHERE email = $1", [profile.email])).length > 0) {
        throw badRequest("email_taken", "Email already in use");
      }
    }
    if (Object.keys(profile).length > 0) {
      const { sql, values } = buildUpdateQuery(
        "users",
        profile,
        { firstName: "first_name", lastName: "last_name" },
        id,
        "id",
      );
      await tx(sql, values);
    }
    if (role && role !== before.role) {
      if (before.role === "admin") await assertAnotherAdmin(tx, user, id);
      await tx("UPDATE workspace_members SET role = $1 WHERE user_id = $2", [role, id]);
      await audit(user, {
        action: "role_changed",
        type: "user",
        id,
        old: { role: before.role },
        new: { role },
      }, tx);
    }
    if (teamId !== undefined) {
      if (teamId !== null) await getTeam(user, teamId);
      await tx("UPDATE workspace_members SET team_id = $1 WHERE user_id = $2", [teamId, id]);
    }
  });
  return c.json(toDto(await getMember(user, id)));
});

admin.post("/users/:id/end-sessions", async (c) => {
  const user = c.get("user");
  const member = await getMember(user, idParam(c));
  await query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [member.id]);
  await audit(user, { action: "sessions_ended", type: "user", id: member.id });
  return c.json({ message: "Sessions ended" });
});

/** For someone who lost both their phone and their recovery codes. */
admin.post("/users/:id/disable-two-factor", async (c) => {
  const user = c.get("user");
  const member = await getMember(user, idParam(c));
  await query(
    `UPDATE users SET totp_enabled = FALSE, totp_secret = NULL, recovery_codes = '{}',
       session_version = session_version + 1 WHERE id = $1`,
    [member.id],
  );
  await audit(user, { action: "two_factor_disabled", type: "user", id: member.id });
  return c.json({ message: "Two-step sign-in is off" });
});

/** A link to hand over in person when email isn't set up. */
admin.post("/users/:id/reset-link", async (c) => {
  const user = c.get("user");
  const member = await getMember(user, idParam(c));
  if (member.deactivated_at) throw notFound("User");
  const path = await withTransaction((tx) =>
    createAccountLink(tx, {
      kind: "password_reset",
      workspaceId: user.workspace_id,
      email: member.email,
      userId: member.id,
      createdBy: user.id,
    })
  );
  return c.json({ path });
});

/**
 * Hands a leaver's records to one or more colleagues and closes the account.
 * The account row stays, so the history still says who wrote what.
 */
admin.post("/users/:id/remove", jsonValidator(removeUserSchema), async (c) => {
  const user = c.get("user");
  const id = idParam(c);
  if (id === user.id) throw badRequest("own_account", "You can't remove your own account");
  const member = await getMember(user, id);
  const recipients = [...new Set(c.req.valid("json").recipients)];
  if (recipients.includes(id)) throw badRequest("invalid_colleague", "Choose someone else to take over");
  for (const recipient of recipients) await checkColleague(user, recipient);

  await withTransaction(async (tx) => {
    if (member.role === "admin") await assertAnotherAdmin(tx, user, id);
    // Companies are dealt out in turn. What hangs off a company goes to whoever received it.
    const turn = (order: string) => `($2::int[])[1 + (ROW_NUMBER() OVER (ORDER BY ${order}) - 1) % $3]`;
    const args = [id, recipients, recipients.length];
    const moved = await tx<{ id: number; owner_id: number }>(
      `UPDATE organizations o SET owner_id = n.owner, updated_at = NOW()
       FROM (SELECT id, ${turn("id")} AS owner FROM organizations WHERE owner_id = $1) n
       WHERE n.id = o.id RETURNING o.id, o.owner_id`,
      args,
    );
    const companies = [moved.map((o) => o.id), moved.map((o) => o.owner_id)];
    const follow = async (table: string, column: string, condition: string) => {
      await tx(
        `UPDATE ${table} r SET ${column} = n.owner, updated_at = NOW()
         FROM unnest($2::int[], $3::int[]) AS n(organization_id, owner)
         WHERE r.${column} = $1 AND r.organization_id = n.organization_id AND ${condition}`,
        [id, ...companies],
      );
      await tx(
        `UPDATE ${table} r SET ${column} = n.owner, updated_at = NOW()
         FROM (SELECT id, ${turn("id")} AS owner FROM ${table} r WHERE ${column} = $1 AND ${condition}) n
         WHERE n.id = r.id`,
        args,
      );
    };
    await follow("contacts", "owner_id", "r.category = 'professional'");
    await follow("deals", "owner_id", "TRUE");
    await follow("activities", "assignee_id", "NOT r.completed AND NOT r.is_private");
    await tx("UPDATE users SET deactivated_at = NOW(), session_version = session_version + 1 WHERE id = $1", [id]);
    await tx("DELETE FROM account_links WHERE user_id = $1", [id]);
    await audit(user, { action: "user_removed", type: "user", id, new: { recipients } }, tx);
  });
  return c.json({ message: "User removed" });
});

admin.post("/users/:id/restore", async (c) => {
  const user = c.get("user");
  const member = await getMember(user, idParam(c));
  await query("UPDATE users SET deactivated_at = NULL WHERE id = $1", [member.id]);
  await audit(user, { action: "user_restored", type: "user", id: member.id });
  return c.json(toDto(await getMember(user, member.id)));
});

// ------------------------------------------------------------- invitations
admin.get("/invitations", async (c) => {
  const rows = await query<
    { id: number; email: string; role: Role; team_name: string | null; expires_at: Date; expired: boolean }
  >(
    `SELECT l.id, l.email, l.role, t.name AS team_name, l.expires_at, l.expires_at < NOW() AS expired
     FROM account_links l LEFT JOIN teams t ON t.id = l.team_id
     WHERE l.kind = 'invitation' AND l.used_at IS NULL AND l.workspace_id = $1 ORDER BY l.created_at DESC`,
    [c.get("user").workspace_id],
  );
  return c.json(rows.map((r) => ({
    id: r.id,
    email: r.email,
    role: r.role,
    teamName: r.team_name,
    expiresAt: r.expires_at,
    expired: r.expired,
  })));
});

/** Invites up to 250 people at once. Returns each link, to copy when email isn't set up. */
admin.post("/invitations", jsonValidator(inviteSchema), async (c) => {
  const user = c.get("user");
  const invitations = [...new Map(c.req.valid("json").invitations.map((i) => [i.email, i])).values()];
  const url = await appUrl();
  const text = messages(user.workspace.language);

  const results = await withTransaction(async (tx) => {
    const existing = await tx<{ email: string }>("SELECT email FROM users WHERE email = ANY($1)", [
      invitations.map((i) => i.email),
    ]);
    const taken = new Set(existing.map((row) => row.email));
    const teams = await tx<{ id: number; name: string }>("SELECT id, name FROM teams WHERE workspace_id = $1", [
      user.workspace_id,
    ]);
    const teamIds = new Map(teams.map((team) => [team.name.toLowerCase(), team.id]));

    const sent = [];
    for (const { email, role, team } of invitations) {
      if (taken.has(email)) {
        sent.push({ email, error: "email_taken" });
        continue;
      }
      if (team && !teamIds.has(team.toLowerCase())) {
        const [created] = await tx<{ id: number }>(
          "INSERT INTO teams (workspace_id, name) VALUES ($1, $2) RETURNING id",
          [user.workspace_id, team],
        );
        teamIds.set(team.toLowerCase(), created.id);
      }
      const path = await createAccountLink(tx, {
        kind: "invitation",
        workspaceId: user.workspace_id,
        email,
        role,
        teamId: team ? teamIds.get(team.toLowerCase()) : null,
        createdBy: user.id,
      });
      const emailed = url !== null && await queueMail({
        to: email,
        subject: text.invitationSubject(user.workspace.name),
        text: text.invitationBody(`${user.first_name} ${user.last_name}`, user.workspace.name, url + path),
      }, tx);
      await audit(user, { action: "user_invited", type: "user", new: { email, role } }, tx);
      sent.push({ email, path, emailed });
    }
    return sent;
  });
  return c.json({ invitations: results }, 201);
});

admin.delete("/invitations/:id", async (c) => {
  const rows = await query(
    "DELETE FROM account_links WHERE id = $1 AND kind = 'invitation' AND workspace_id = $2 RETURNING id",
    [idParam(c), c.get("user").workspace_id],
  );
  if (rows.length === 0) throw notFound("Invitation");
  return c.json({ message: "Invitation cancelled" });
});

// ------------------------------------------------------------------- teams
async function getTeam(user: SessionUser, id: number) {
  const [team] = await query<{ id: number; name: string }>(
    "SELECT id, name FROM teams WHERE id = $1 AND workspace_id = $2",
    [id, user.workspace_id],
  );
  if (!team) throw notFound("Team");
  return team;
}

async function assertTeamNameFree(user: SessionUser, name: string, exceptId = 0) {
  const taken = await query(
    "SELECT 1 FROM teams WHERE workspace_id = $1 AND lower(name) = lower($2) AND id <> $3",
    [user.workspace_id, name, exceptId],
  );
  if (taken.length > 0) throw badRequest("name_taken", "A team already has this name");
}

admin.post("/teams", jsonValidator(teamSchema), async (c) => {
  const user = c.get("user");
  const { name } = c.req.valid("json");
  await assertTeamNameFree(user, name);
  const [team] = await query(
    "INSERT INTO teams (workspace_id, name) VALUES ($1, $2) RETURNING id, name",
    [user.workspace_id, name],
  );
  return c.json(team, 201);
});

admin.put("/teams/:id", jsonValidator(teamSchema), async (c) => {
  const user = c.get("user");
  const team = await getTeam(user, idParam(c));
  const { name } = c.req.valid("json");
  await assertTeamNameFree(user, name, team.id);
  const [updated] = await query("UPDATE teams SET name = $1 WHERE id = $2 RETURNING id, name", [name, team.id]);
  return c.json(updated);
});

admin.delete("/teams/:id", async (c) => {
  const user = c.get("user");
  const team = await getTeam(user, idParam(c));
  // A manager without a team manages everyone, so deleting their team would silently widen their access.
  const managers = await query(
    `SELECT 1 FROM workspace_members m JOIN users u ON u.id = m.user_id
     WHERE m.team_id = $1 AND m.role = 'manager' AND u.deactivated_at IS NULL LIMIT 1`,
    [team.id],
  );
  if (managers.length > 0) {
    throw badRequest("team_has_managers", "Move this team's managers first: without a team they manage everyone");
  }
  await query("DELETE FROM teams WHERE id = $1", [team.id]);
  await audit(user, { action: "delete", type: "team", id: team.id, old: { name: team.name } });
  return c.json({ message: "Team deleted" });
});

// ---------------------------------------------------------------- settings
const WORKSPACE_FIELDS = {
  personalMode: "personal_mode",
  companyLookup: "company_lookup",
  versionCheck: "version_check",
  contactAgainDays: "contact_again_days",
};

admin.get("/workspace", async (c) => {
  const w = c.get("user").workspace;
  const [{ count }] = await query<{ count: bigint }>(
    "SELECT COUNT(*) AS count FROM contacts WHERE workspace_id = $1 AND category = 'personal'",
    [w.id],
  );
  return c.json({
    name: w.name,
    language: w.language,
    currency: w.currency,
    timezone: w.timezone,
    personalMode: w.personal_mode,
    companyLookup: w.company_lookup,
    versionCheck: w.version_check,
    contactAgainDays: w.contact_again_days,
    personalContacts: Number(count),
  });
});

admin.put("/workspace", jsonValidator(workspaceSchema), async (c) => {
  const user = c.get("user");
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  const { sql, values } = buildUpdateQuery("workspaces", updates, WORKSPACE_FIELDS, user.workspace_id);
  const [updated] = await query<WorkspaceRow>(sql, values);
  const before = Object.fromEntries(
    Object.keys(user.workspace).map((key) => [key, user.workspace[key as keyof WorkspaceRow]]),
  );
  const { created_at: _created, ...after } = updated as WorkspaceRow & { created_at: Date };
  const diff = changes(before, after);
  if (diff) await audit(user, { action: "settings_changed", type: "workspace", id: user.workspace_id, ...diff });
  return c.json({ message: "Settings saved" });
});

admin.get("/mail", async (c) => c.json({ settings: await getMailSettings() }));

admin.put("/mail", jsonValidator(mailSchema), async (c) => {
  const user = c.get("user");
  const settings = c.req.valid("json");
  await saveMailSettings({ ...settings, user: settings.user || undefined });
  await audit(user, { action: "settings_changed", type: "mail", new: { host: settings.host, from: settings.from } });
  return c.json({ settings: await getMailSettings() });
});

admin.delete("/mail", async (c) => {
  await deleteSystemSetting("mail");
  await audit(c.get("user"), { action: "settings_changed", type: "mail", new: { host: null } });
  return c.json({ settings: null });
});

admin.post("/mail/test", async (c) => {
  const user = c.get("user");
  const text = messages(user.language ?? user.workspace.language);
  try {
    await sendNow({ to: user.email, subject: text.testSubject, text: text.testBody });
  } catch (error) {
    throw new ApiError(502, "mail_failed", error instanceof Error ? error.message : "Sending failed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
  return c.json({ to: user.email });
});

// --------------------------------------------------------------- audit log
admin.get("/audit", queryValidator(auditQuerySchema), async (c) => {
  const { action, userId, ...page } = c.req.valid("query");
  const params = new Params();
  const where = [`l.workspace_id = ${c.get("user").workspace_id}`];
  if (action) where.push(`l.action = ${params.add(action)}`);
  if (userId) where.push(`l.user_id = ${params.add(userId)}`);
  const { rows, pagination } = await paginate<Record<string, unknown>>({
    select: `l.id::text AS id, l.action, l.entity_type, l.entity_id, l.old_value, l.new_value, l.created_at,
      u.first_name || ' ' || u.last_name AS user_name`,
    table: "audit_log l",
    joins: "LEFT JOIN users u ON u.id = l.user_id",
    where,
    orderBy: "l.created_at DESC, l.id DESC",
    params,
  }, page);
  return c.json({ entries: rows, pagination });
});

export default admin;
