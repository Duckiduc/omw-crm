import { assertEquals } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { createUser, team } from "./_helpers/users.ts";

Deno.test("administration", async (t) => {
  await t.step("lists, filters and changes users", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const user = await createUser("zoe@x.fr");
    const sales = await team("Ventes");
    assertEquals((await admin.get("/admin/users?search=ZOÉ")).body.users.length, 1);
    const changed = await admin.put(`/admin/users/${user.userId}`, { role: "manager", teamId: sales, firstName: "Zoé" });
    assertEquals([changed.body.role, changed.body.teamName, changed.body.firstName], ["manager", "Ventes", "Zoé"]);
    assertEquals((await admin.put(`/admin/users/${user.userId}`, { email: "admin@x.fr" })).body.code, "email_taken");
    assertEquals((await admin.get("/admin/users?role=manager")).body.users.length, 1);
  });

  await t.step("keeps one administrator", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const other = await createUser("b@x.fr");
    assertEquals((await admin.put(`/admin/users/${admin.userId}`, { role: "member" })).body.code, "last_admin");
    assertEquals((await admin.post(`/admin/users/${admin.userId}/remove`, { recipients: [other.userId] })).body.code, "own_account");
    await admin.put(`/admin/users/${other.userId}`, { role: "admin" });
    assertEquals((await admin.put(`/admin/users/${admin.userId}`, { role: "member" })).status, 200);
  });

  await t.step("a leaver's records are shared out, companies with what belongs to them", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const leaver = await createUser("leaver@x.fr");
    const [a, b] = [await createUser("a@x.fr"), await createUser("b@x.fr")];
    const reader = await createUser("r@x.fr", "reader");
    for (let i = 0; i < 4; i++) {
      const org = (await leaver.post("/organizations", { name: `Org ${i}` })).body;
      await leaver.post("/contacts", { lastName: `C${i}`, organizationId: org.id });
      await leaver.post("/deals", { title: `D${i}`, organizationId: org.id });
      await leaver.post("/activities", { type: "task", subject: `T${i}`, organizationId: org.id });
    }
    await leaver.post("/activities", { type: "note", description: "Done" });
    const counts = (await admin.get(`/admin/users/${leaver.userId}/records`)).body;
    assertEquals(counts, { organizations: 4, contacts: 4, deals: 4, activities: 4, personal: 0 });
    assertEquals((await admin.post(`/admin/users/${leaver.userId}/remove`, { recipients: [reader.userId] })).status, 400);
    assertEquals((await admin.post(`/admin/users/${leaver.userId}/remove`, { recipients: [a.userId, b.userId] })).status, 200);
    const split = await query<{ owner_id: number; n: number }>("SELECT owner_id, COUNT(*)::int AS n FROM organizations GROUP BY 1 ORDER BY 1");
    assertEquals(split.map((r) => [r.owner_id, r.n]), [[a.userId, 2], [b.userId, 2]]);
    for (const [table, column] of [["contacts", "owner_id"], ["deals", "owner_id"], ["activities", "assignee_id"]]) {
      const strays = await query(
        `SELECT 1 FROM ${table} r JOIN organizations o ON o.id = r.organization_id WHERE r.${column} <> o.owner_id`,
      );
      assertEquals(strays.length, 0, `${table} follow their company`);
    }
    // The author stays on what they wrote.
    assertEquals((await admin.get("/activities?completed=true")).body.activities[0].owner_name, "leaver Test");
    assertEquals((await leaver.get("/auth/me")).status, 401);
    assertEquals((await admin.get("/members?search=leaver")).body, []);
    assertEquals((await admin.post(`/admin/users/${leaver.userId}/restore`)).body.removedAt, null);
  });

  await t.step("invites many people at once and creates their teams", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const invitations = Array.from({ length: 200 }, (_, i) => ({ email: `p${i}@x.fr`, team: i % 2 ? "Nord" : "Sud" }));
    const { body, status } = await admin.post("/admin/invitations", { invitations: [...invitations, { email: "admin@x.fr" }] });
    assertEquals([status, body.invitations.length], [201, 201]);
    assertEquals(body.invitations[200], { email: "admin@x.fr", error: "email_taken" });
    assertEquals((await admin.get("/members/teams")).body.map((t: { name: string }) => t.name), ["Nord", "Sud"]);
    const pending = (await admin.get("/admin/invitations")).body;
    assertEquals(pending.length, 200);
    assertEquals((await admin.delete(`/admin/invitations/${pending[0].id}`)).status, 200);
  });

  await t.step("a team with a manager can't be deleted", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const sales = await team("Ventes");
    const manager = await createUser("m@x.fr", "manager", sales);
    assertEquals((await admin.post("/admin/teams", { name: "ventes" })).body.code, "name_taken");
    assertEquals((await admin.delete(`/admin/teams/${sales}`)).body.code, "team_has_managers");
    await admin.put(`/admin/users/${manager.userId}`, { role: "member" });
    assertEquals((await admin.delete(`/admin/teams/${sales}`)).status, 200);
  });

  await t.step("settings are checked and logged; the mail password never comes back", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    assertEquals((await admin.put("/admin/workspace", { timezone: "Mars/Base" })).status, 400);
    assertEquals((await admin.put("/admin/workspace", { currency: "chf", contactAgainDays: 60 })).status, 200);
    assertEquals((await admin.get("/admin/workspace")).body.currency, "CHF");
    const mail = { host: "smtp.x.fr", port: 587, security: "starttls", user: "crm", password: "s3cret-mail", from: "crm@x.fr", appUrl: "https://crm.x.fr" };
    const saved = (await admin.put("/admin/mail", mail)).body.settings;
    assertEquals([saved.hasPassword, saved.password], [true, undefined]);
    const { password: _password, ...again } = mail;
    assertEquals((await admin.put("/admin/mail", again)).body.settings.hasPassword, true);
    // Pointing the saved password at another server would leak it.
    assertEquals((await admin.put("/admin/mail", { ...again, host: "evil.example" })).body.settings.hasPassword, false);
    const log = (await admin.get("/admin/audit?action=settings_changed")).body.entries;
    assertEquals(log.length, 4);
    assertEquals(JSON.stringify(log).includes("s3cret"), false);
    const stored = await query<{ setting_value: string }>("SELECT setting_value FROM system_settings WHERE setting_key = 'mail'");
    assertEquals(stored[0].setting_value.includes("s3cret"), false);
  });

  await t.step("export holds every table and the files", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const org = (await admin.post("/organizations", { name: '=cmd "A";B' })).body;
    await admin.post("/contacts", { firstName: "Maman", category: "personal" });
    const form = new FormData();
    form.set("file", new File(["contenu"], "devis é.txt"));
    form.set("organizationId", String(org.id));
    await admin.post("/files", form);
    const { unzipSync, strFromU8 } = await import("fflate");
    const res = await admin.get("/system/export");
    const zip = unzipSync(res.body);
    const names = Object.keys(zip);
    const all = Object.entries(zip).filter(([n]) => n.endsWith(".csv")).map(([, v]) => strFromU8(v)).join("\n");
    assertEquals(names.some((n) => n.includes("devis")), true, names.join());
    assertEquals(all.includes("Maman"), false);
    assertEquals(all.includes('""A""'), true);
    assertEquals(/(^|[;,"])=cmd/m.test(all), false, "a cell never starts a formula");
  });
  await pool.end();
});
