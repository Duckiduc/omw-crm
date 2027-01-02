import { assertEquals, assertMatch } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { COOKIE_NAME } from "../src/utils/authCookie.ts";
import { matchTotp, totpCode } from "../src/utils/crypto.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser, PASSWORD } from "./_helpers/users.ts";

const cookieOf = (answer: { headers: Headers }) => (answer.headers.get("set-cookie") ?? "").split(";")[0];
const setup = {
  workspaceName: "Brumeval", language: "fr", firstName: "Inès", lastName: "Brumeval", email: "Ines@Brumeval.fr", password: PASSWORD,
};

Deno.test("first visit", async (t) => {
  await t.step("creates the workspace and its administrator, once", async () => {
    await resetDb();
    assertEquals((await client().get("/setup")).body.needed, true);
    assertEquals((await client().post("/setup", { ...setup, password: "short" })).status, 400);
    const res = await client().post("/setup", setup);
    assertEquals(res.status, 201);
    assertEquals([res.body.user.role, res.body.user.email, res.body.user.workspace.name], ["admin", "ines@brumeval.fr", "Brumeval"]);
    assertEquals([res.body.user.workspace.currency, res.body.user.workspace.personalMode], ["EUR", false]);
    const stages = (await client(cookieOf(res)).get("/deals/stages")).body;
    assertEquals(stages.map((s: { name: string }) => s.name), ["Piste", "Qualifiée", "Proposition", "Négociation", "Gagnée", "Perdue"]);
    assertEquals((await client().get("/setup")).body.needed, false);
    assertEquals((await client().post("/setup", { ...setup, email: "b@b.fr" })).status, 409);
  });
  await t.step("two browsers at once make one administrator", async () => {
    await resetDb();
    const results = await Promise.all([1, 2, 3].map((n) => client().post("/setup", { ...setup, email: `a${n}@b.fr` })));
    assertEquals(results.map((r) => r.status).toSorted(), [201, 409, 409]);
  });
});

Deno.test("sign-in", async (t) => {
  await t.step("wrong password, unknown account and right password", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const wrong = await client().post("/auth/login", { email: "a@x.fr", password: "nope" });
    const unknown = await client().post("/auth/login", { email: "b@x.fr", password: "nope" });
    assertEquals([wrong.status, wrong.body], [401, unknown.body]);
    const right = await client().post("/auth/login", { email: " A@X.fr ", password: PASSWORD });
    assertEquals([right.status, right.body.user.id], [200, user.userId]);
    assertMatch(right.headers.get("set-cookie")!, /HttpOnly/);
    assertEquals((await client(cookieOf(right)).get("/auth/me")).status, 200);
  });

  await t.step("an account is blocked after 10 wrong passwords, others aren't", async () => {
    await resetDb();
    await createUser("a@x.fr");
    await createUser("b@x.fr");
    for (let i = 0; i < 10; i++) await client().post("/auth/login", { email: "a@x.fr", password: "nope" });
    assertEquals((await client().post("/auth/login", { email: "a@x.fr", password: PASSWORD })).status, 429);
    assertEquals((await client().post("/auth/login", { email: "b@x.fr", password: PASSWORD })).status, 200);
  });

  await t.step("no cookie, a made-up one and a removed account are refused", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    assertEquals((await client().get("/auth/me")).status, 401);
    assertEquals((await client(`${COOKIE_NAME}=made.up.cookie`).get("/auth/me")).status, 401);
    await query("UPDATE users SET deactivated_at = NOW()");
    assertEquals((await user.get("/auth/me")).status, 401);
    assertEquals((await client().post("/auth/login", { email: "a@x.fr", password: PASSWORD })).status, 401);
  });

  await t.step("changing the password signs other browsers out", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    assertEquals((await user.put("/auth/me/password", { currentPassword: "nope", newPassword: "another long one" })).body.code, "wrong_password");
    assertEquals((await user.put("/auth/me/password", { currentPassword: PASSWORD, newPassword: PASSWORD })).body.code, "same_password");
    assertEquals((await user.put("/auth/me/password", { currentPassword: PASSWORD, newPassword: "short" })).status, 400);
    const res = await user.put("/auth/me/password", { currentPassword: PASSWORD, newPassword: "another long one" });
    assertEquals(res.status, 200);
    assertEquals((await user.get("/auth/me")).status, 401);
    assertEquals((await client(cookieOf(res)).get("/auth/me")).status, 200);
    assertEquals((await client().post("/auth/login", { email: "a@x.fr", password: "another long one" })).status, 200);
  });

  await t.step("end all sessions keeps only this browser", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const res = await user.post("/auth/me/end-sessions");
    assertEquals((await user.get("/auth/me")).status, 401);
    assertEquals((await client(cookieOf(res)).get("/auth/me")).status, 200);
  });

  await t.step("unknown API addresses answer in JSON", async () => {
    assertEquals((await client().get("/nope")).body.code, "not_found");
  });
});

Deno.test("two-step sign-in", async () => {
  await resetDb();
  const user = await createUser("a@x.fr");
  assertEquals((await user.post("/auth/me/two-factor", { password: "nope" })).body.code, "wrong_password");
  const { secret, uri } = (await user.post("/auth/me/two-factor", { password: PASSWORD })).body;
  assertMatch(uri, /^otpauth:\/\/totp\//);
  const now = Math.floor(Date.now() / 30_000);
  const { recoveryCodes } = (await user.post("/auth/me/two-factor/confirm", { code: await totpCode(secret, now - 1) })).body;
  assertEquals(recoveryCodes.length, 8);

  const begin = async () => (await client().post("/auth/login", { email: "a@x.fr", password: PASSWORD })).body;
  const first = await begin();
  assertEquals([first.twoFactorRequired, first.user], [true, undefined]);
  // The ticket is not a session.
  assertEquals((await client(`${COOKIE_NAME}=${first.ticket}`).get("/auth/me")).status, 401);
  assertEquals((await client().post("/auth/login/two-factor", { ticket: first.ticket, code: "000000" })).status, 401);
  const code = await totpCode(secret, now);
  assertEquals((await client().post("/auth/login/two-factor", { ticket: first.ticket, code })).status, 200);
  assertEquals((await client().post("/auth/login/two-factor", { ticket: (await begin()).ticket, code })).status, 401, "a code works once");
  const recovery = { ticket: (await begin()).ticket, code: recoveryCodes[0].toUpperCase() };
  assertEquals((await client().post("/auth/login/two-factor", recovery)).status, 200);
  assertEquals((await client().post("/auth/login/two-factor", recovery)).status, 401, "a recovery code works once");
  const [{ totp_secret }] = await query<{ totp_secret: string }>("SELECT totp_secret FROM users");
  assertEquals(totp_secret.includes(secret), false);
});

Deno.test("codes follow RFC 6238", async () => {
  // Secret "12345678901234567890" at 59 and 1111111109 seconds.
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assertEquals(await totpCode(secret, Math.floor(59 / 30)), "287082");
  assertEquals(await totpCode(secret, Math.floor(1111111109 / 30)), "081804");
  assertEquals(await matchTotp(secret, "abcdef", 0), null);
});

Deno.test("invitations and password links", async (t) => {
  await t.step("an invitation works once and expires", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const invite = async (email: string) =>
      (await admin.post("/admin/invitations", { invitations: [{ email, role: "manager", team: "Ventes" }] })).body.invitations[0];
    const { path, emailed } = await invite("new@x.fr");
    assertEquals(emailed, false);
    const token = path.split("/").pop();
    assertEquals((await client().get(`/auth/invitations/${token}`)).body, { email: "new@x.fr", workspaceName: "Test", language: "en" });
    const body = { token, firstName: "N", lastName: "W", password: PASSWORD };
    const joined = await client().post("/auth/accept-invitation", body);
    assertEquals([joined.status, joined.body.user.role, joined.body.user.teamName], [201, "manager", "Ventes"]);
    assertEquals((await client().post("/auth/accept-invitation", body)).status, 410);
    const late = (await invite("late@x.fr")).path.split("/").pop();
    await query("UPDATE account_links SET expires_at = NOW() - INTERVAL '1 minute' WHERE email = 'late@x.fr'");
    assertEquals((await client().post("/auth/accept-invitation", { ...body, token: late })).status, 410);
    assertEquals(await query("SELECT 1 FROM account_links WHERE token_hash = $1", [token]), []);
  });

  await t.step("a password link works once, ends sessions and clears the block", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const user = await createUser("a@x.fr");
    for (let i = 0; i < 10; i++) await client().post("/auth/login", { email: "a@x.fr", password: "nope" });
    const { path } = (await admin.post(`/admin/users/${user.userId}/reset-link`)).body;
    const token = path.split("/").pop();
    assertEquals((await client().post("/auth/reset-password", { token, password: "a brand new one" })).status, 200);
    assertEquals((await client().post("/auth/reset-password", { token, password: "a brand new one" })).status, 410);
    assertEquals((await user.get("/auth/me")).status, 401);
    assertEquals((await client().post("/auth/login", { email: "a@x.fr", password: "a brand new one" })).status, 200);
  });

  await t.step("asking for a link says the same for known and unknown emails", async () => {
    await resetDb();
    await createUser("a@x.fr");
    const known = await client().post("/auth/forgot-password", { email: "a@x.fr" });
    const unknown = await client().post("/auth/forgot-password", { email: "zz@x.fr" });
    assertEquals(known.body, unknown.body);
  });
  await pool.end();
});
