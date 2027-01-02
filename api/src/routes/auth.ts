import { type Context, Hono } from "hono";
import { query, withTransaction } from "../db/client.ts";
import { authenticateToken, loadSessionUser } from "../middleware/auth.ts";
import { addressFailures, clientAddress, signInFailures } from "../middleware/rateLimit.ts";
import {
  acceptInvitationSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordOnlySchema,
  resetPasswordSchema,
  twoFactorCodeSchema,
  twoFactorLoginSchema,
  updateProfileSchema,
} from "../schemas/auth.schema.ts";
import type { UserRow, WorkspaceRow } from "../types/db.ts";
import type { AppVariables, SessionUser } from "../types/hono.ts";
import { createAccountLink, findAccountLink, useAccountLink } from "../utils/accountLinks.ts";
import { audit } from "../utils/audit.ts";
import { clearAuthCookie, setAuthCookie } from "../utils/authCookie.ts";
import { buildUpdateQuery } from "../utils/buildUpdateQuery.ts";
import { decrypt, encrypt, matchTotp, newTotpSecret, randomToken, sha256 } from "../utils/crypto.ts";
import { ApiError, badRequest } from "../utils/errors.ts";
import { signToken, verifyToken } from "../utils/jwt.ts";
import { appUrl, queueMail } from "../utils/mailer.ts";
import { messages } from "../utils/messages.ts";
import { hashPassword, verifyPassword } from "../utils/password.ts";
import { jsonValidator } from "../utils/validate.ts";

const auth = new Hono<{ Variables: AppVariables }>();

function toDto(user: SessionUser) {
  const w = user.workspace;
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role,
    teamId: user.team_id,
    teamName: user.team_name,
    language: user.language,
    morningEmail: user.morning_email,
    twoFactorEnabled: user.totp_enabled,
    createdAt: user.created_at,
    workspace: {
      name: w.name,
      language: w.language,
      currency: w.currency,
      timezone: w.timezone,
      personalMode: w.personal_mode,
      companyLookup: w.company_lookup,
      contactAgainDays: w.contact_again_days,
    },
  };
}

/** Signs the browser in and returns the user as the web app expects it. */
export async function startSession(c: Context, userId: number) {
  const [{ session_version }] = await query<{ session_version: number }>(
    "SELECT session_version FROM users WHERE id = $1",
    [userId],
  );
  const user = await loadSessionUser(userId, session_version);
  if (!user) throw new ApiError(401, "session_ended", "Your session has ended. Sign in again.");
  setAuthCookie(c, await signToken({ userId, sessionVersion: session_version, purpose: "session" }));
  return toDto(user);
}

const tooManyAttempts = () =>
  new ApiError(429, "too_many_attempts", "Too many failed attempts. Try again in 15 minutes.");

function assertNotBlocked(c: Context, email: string) {
  if (signInFailures.isBlocked(email) || addressFailures.isBlocked(clientAddress(c))) throw tooManyAttempts();
}

type LoginRow = UserRow & { workspace_id: number };

async function recordFailure(c: Context, email: string, user?: LoginRow) {
  signInFailures.hit(email);
  addressFailures.hit(clientAddress(c));
  if (user) await audit(user, { action: "sign_in_failed", type: "user", id: user.id });
}

const LOGIN_USER = `SELECT u.*, m.workspace_id FROM users u JOIN workspace_members m ON m.user_id = u.id
  WHERE u.deactivated_at IS NULL AND`;

// Compared when the account doesn't exist, so both cases take the same time.
const unknownUserHash = hashPassword("no such account");

auth.post("/login", jsonValidator(loginSchema), async (c) => {
  const { email, password } = c.req.valid("json");
  assertNotBlocked(c, email);
  const [user] = await query<LoginRow>(`${LOGIN_USER} u.email = $1`, [email]);
  if (!(await verifyPassword(password, user?.password ?? await unknownUserHash)) || !user) {
    await recordFailure(c, email, user);
    throw new ApiError(401, "wrong_credentials", "Wrong email or password");
  }
  if (user.totp_enabled) {
    const ticket = await signToken(
      { userId: user.id, sessionVersion: user.session_version, purpose: "two_factor" },
      5 * 60,
    );
    return c.json({ twoFactorRequired: true, ticket });
  }
  signInFailures.clear(email);
  await audit(user, { action: "sign_in", type: "user", id: user.id });
  return c.json({ user: await startSession(c, user.id) });
});

/** Accepts a code from the authenticator app, or one of the recovery codes. Each works once. */
async function useSecondStep(user: UserRow, code: string): Promise<boolean> {
  if (/^\d{6}$/.test(code)) {
    const secret = user.totp_secret && await decrypt(user.totp_secret);
    const step = secret ? await matchTotp(secret, code, Number(user.totp_last_step)) : null;
    if (step === null) return false;
    const used = await query(
      "UPDATE users SET totp_last_step = $1 WHERE id = $2 AND totp_last_step < $1 RETURNING id",
      [step, user.id],
    );
    return used.length > 0;
  }
  const hash = await sha256(code.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const used = await query(
    "UPDATE users SET recovery_codes = array_remove(recovery_codes, $1) WHERE id = $2 AND $1 = ANY(recovery_codes) RETURNING id",
    [hash, user.id],
  );
  return used.length > 0;
}

auth.post("/login/two-factor", jsonValidator(twoFactorLoginSchema), async (c) => {
  const { ticket, code } = c.req.valid("json");
  const payload = await verifyToken(ticket).catch(() => null);
  const [user] = payload?.purpose === "two_factor"
    ? await query<LoginRow>(`${LOGIN_USER} u.id = $1 AND u.session_version = $2`, [
      payload.userId,
      payload.sessionVersion,
    ])
    : [];
  if (!user) throw new ApiError(401, "session_ended", "This sign-in took too long. Start again.");
  assertNotBlocked(c, user.email);
  if (!(await useSecondStep(user, code))) {
    await recordFailure(c, user.email, user);
    throw new ApiError(401, "wrong_code", "This code is not correct");
  }
  signInFailures.clear(user.email);
  await audit(user, { action: "sign_in", type: "user", id: user.id });
  return c.json({ user: await startSession(c, user.id) });
});

const expired = () => new ApiError(410, "link_expired", "This link has expired or was already used");

auth.get("/invitations/:token", async (c) => {
  const link = await findAccountLink(c.req.param("token"), "invitation");
  if (!link) throw expired();
  const [workspace] = await query<WorkspaceRow>("SELECT * FROM workspaces WHERE id = $1", [link.workspace_id]);
  return c.json({ email: link.email, workspaceName: workspace.name, language: workspace.language });
});

auth.post("/accept-invitation", jsonValidator(acceptInvitationSchema), async (c) => {
  const body = c.req.valid("json");
  if (!(await findAccountLink(body.token, "invitation"))) throw expired();
  const password = await hashPassword(body.password);
  const userId = await withTransaction(async (tx) => {
    const link = await useAccountLink(tx, body.token, "invitation");
    if (!link) throw expired();
    if ((await tx("SELECT 1 FROM users WHERE email = $1", [link.email])).length > 0) {
      throw badRequest("email_taken", "This email already has an account");
    }
    const [user] = await tx<{ id: number }>(
      "INSERT INTO users (email, password, first_name, last_name) VALUES ($1, $2, $3, $4) RETURNING id",
      [link.email, password, body.firstName, body.lastName],
    );
    await tx("INSERT INTO workspace_members (user_id, workspace_id, role, team_id) VALUES ($1, $2, $3, $4)", [
      user.id,
      link.workspace_id,
      link.role,
      link.team_id,
    ]);
    await audit({ id: user.id, workspace_id: link.workspace_id }, {
      action: "user_joined",
      type: "user",
      id: user.id,
      new: { role: link.role },
    }, tx);
    return user.id;
  });
  return c.json({ user: await startSession(c, userId) }, 201);
});

const resetRequests = new Map<string, number>();

/** Always gives the same answer, so it can't be used to find out who has an account. */
auth.post("/forgot-password", jsonValidator(forgotPasswordSchema), async (c) => {
  const { email } = c.req.valid("json");
  const [url, [user]] = await Promise.all([
    appUrl(),
    query<LoginRow & { workspace_language: "fr" | "en" }>(
      `SELECT u.*, m.workspace_id, w.language AS workspace_language FROM users u
       JOIN workspace_members m ON m.user_id = u.id JOIN workspaces w ON w.id = m.workspace_id
       WHERE u.deactivated_at IS NULL AND u.email = $1`,
      [email],
    ),
  ]);
  // One email a minute at most, so nobody's mailbox can be flooded.
  const recently = (resetRequests.get(email) ?? 0) > Date.now() - 60_000;
  if (user && url && !recently) {
    resetRequests.set(email, Date.now());
    const text = messages(user.language ?? user.workspace_language);
    await withTransaction(async (tx) => {
      const path = await createAccountLink(tx, {
        kind: "password_reset",
        workspaceId: user.workspace_id,
        email,
        userId: user.id,
      });
      await queueMail({ to: email, subject: text.resetSubject, text: text.resetBody(url + path) }, tx);
    });
  }
  return c.json({ emailAvailable: url !== null });
});

auth.post("/reset-password", jsonValidator(resetPasswordSchema), async (c) => {
  const { token, password } = c.req.valid("json");
  if (!(await findAccountLink(token, "password_reset"))) throw expired();
  const hash = await hashPassword(password);
  const email = await withTransaction(async (tx) => {
    const link = await useAccountLink(tx, token, "password_reset");
    if (!link?.user_id) throw expired();
    await tx(
      "UPDATE users SET password = $1, session_version = session_version + 1, updated_at = NOW() WHERE id = $2",
      [hash, link.user_id],
    );
    await audit({ id: link.user_id, workspace_id: link.workspace_id }, {
      action: "password_reset",
      type: "user",
      id: link.user_id,
    }, tx);
    return link.email;
  });
  signInFailures.clear(email);
  // Not signed in directly: two-step sign-in still has to be passed.
  return c.json({ message: "Password changed" });
});

auth.post("/logout", (c) => {
  clearAuthCookie(c);
  return c.json({ message: "Logged out successfully" });
});

// ------------------------------------------------------------- own account
auth.use("/me", authenticateToken);
auth.use("/me/*", authenticateToken);

auth.get("/me", (c) => c.json({ user: toDto(c.get("user")) }));

auth.put("/me", jsonValidator(updateProfileSchema), async (c) => {
  const user = c.get("user");
  const updates = c.req.valid("json");
  if (Object.keys(updates).length === 0) throw badRequest("nothing_to_update", "No valid fields to update");
  const { sql, values } = buildUpdateQuery(
    "users",
    updates,
    { firstName: "first_name", lastName: "last_name", morningEmail: "morning_email" },
    user.id,
    "id",
  );
  await query(sql, values);
  return c.json({ user: await startSession(c, user.id) });
});

async function confirmPassword(user: SessionUser, password: string): Promise<UserRow> {
  if (signInFailures.isBlocked(user.email)) throw tooManyAttempts();
  const [row] = await query<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!(await verifyPassword(password, row.password))) {
    signInFailures.hit(user.email);
    throw badRequest("wrong_password", "This password is not correct");
  }
  return row;
}

auth.put("/me/password", jsonValidator(changePasswordSchema), async (c) => {
  const user = c.get("user");
  const { currentPassword, newPassword } = c.req.valid("json");
  await confirmPassword(user, currentPassword);
  if (currentPassword === newPassword) {
    throw badRequest("same_password", "New password must be different from current password");
  }
  await query(
    "UPDATE users SET password = $1, session_version = session_version + 1, updated_at = NOW() WHERE id = $2",
    [await hashPassword(newPassword), user.id],
  );
  await audit(user, { action: "password_changed", type: "user", id: user.id });
  return c.json({ user: await startSession(c, user.id) });
});

/** Signs out every other browser and keeps this one. */
auth.post("/me/end-sessions", async (c) => {
  const user = c.get("user");
  await query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [user.id]);
  await audit(user, { action: "sessions_ended", type: "user", id: user.id });
  return c.json({ user: await startSession(c, user.id) });
});

auth.post("/me/two-factor", jsonValidator(passwordOnlySchema), async (c) => {
  const user = c.get("user");
  const row = await confirmPassword(user, c.req.valid("json").password);
  if (row.totp_enabled) throw badRequest("two_factor_on", "Two-step sign-in is already on");
  const secret = newTotpSecret();
  await query("UPDATE users SET totp_secret = $1 WHERE id = $2", [await encrypt(secret), user.id]);
  const label = encodeURIComponent(`OMW CRM:${user.email}`);
  return c.json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=OMW%20CRM` });
});

auth.post("/me/two-factor/confirm", jsonValidator(twoFactorCodeSchema), async (c) => {
  const user = c.get("user");
  if (signInFailures.isBlocked(user.email)) throw tooManyAttempts();
  const [row] = await query<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (row.totp_enabled) throw badRequest("two_factor_on", "Two-step sign-in is already on");
  if (!(await useSecondStep(row, c.req.valid("json").code))) {
    signInFailures.hit(user.email);
    throw badRequest("wrong_code", "This code is not correct");
  }
  const codes = Array.from({ length: 8 }, () => randomToken(5));
  await query("UPDATE users SET totp_enabled = TRUE, recovery_codes = $1 WHERE id = $2", [
    await Promise.all(codes.map(sha256)),
    user.id,
  ]);
  await audit(user, { action: "two_factor_enabled", type: "user", id: user.id });
  return c.json({ recoveryCodes: codes.map((code) => `${code.slice(0, 5)}-${code.slice(5)}`) });
});

auth.post("/me/two-factor/disable", jsonValidator(passwordOnlySchema), async (c) => {
  const user = c.get("user");
  await confirmPassword(user, c.req.valid("json").password);
  await query(
    "UPDATE users SET totp_enabled = FALSE, totp_secret = NULL, recovery_codes = '{}' WHERE id = $1",
    [user.id],
  );
  await audit(user, { action: "two_factor_disabled", type: "user", id: user.id });
  return c.json({ message: "Two-step sign-in is off" });
});

export default auth;
