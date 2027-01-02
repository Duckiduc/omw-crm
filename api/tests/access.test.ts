import { assertEquals } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { createUser, team, type TestUser } from "./_helpers/users.ts";

/** Everyone who matters to a record owned by `member`, who is in the sales team. */
async function people() {
  await resetDb();
  const admin = await createUser("admin@x.fr", "admin");
  const [sales, support] = [await team("Sales"), await team("Support")];
  return {
    admin,
    /** Owns the records. */
    member: await createUser("member@x.fr", "member", sales),
    teammate: await createUser("teammate@x.fr", "member", sales),
    salesManager: await createUser("manager@x.fr", "manager", sales),
    supportManager: await createUser("support@x.fr", "manager", support),
    managerOfAll: await createUser("boss@x.fr", "manager"),
    reader: await createUser("reader@x.fr", "reader"),
  };
}
type People = Awaited<ReturnType<typeof people>>;
type Name = keyof People;
const EVERYONE: Name[] = ["admin", "member", "teammate", "salesManager", "supportManager", "managerOfAll", "reader"];
const EDITORS: Name[] = ["admin", "member", "salesManager", "managerOfAll"];

async function expectAccess(all: People, path: string, change: unknown, see: Name[], edit: Name[]) {
  for (const name of EVERYONE) {
    const user: TestUser = all[name];
    const read = await user.get(path);
    assertEquals(read.status, see.includes(name) ? 200 : 404, `${name} reads ${path}`);
    if (read.status === 200) {
      assertEquals(read.body.canEdit ?? read.body.can_edit, edit.includes(name), `${name} is told whether they can edit ${path}`);
    }
    const write = await user.put(path, change);
    const expected = edit.includes(name) ? 200 : name === "reader" || see.includes(name) ? 403 : 404;
    assertEquals(write.status, expected, `${name} changes ${path}`);
    if (!edit.includes(name)) {
      assertEquals((await user.delete(path)).status, expected, `${name} deletes ${path}`);
    }
  }
}

/** The ids each person gets from a list. */
async function expectListed(all: People, path: string, key: string, id: number, see: Name[]) {
  for (const name of EVERYONE) {
    const { body } = await all[name].get(path);
    assertEquals(body[key].some((row: { id: number }) => row.id === id), see.includes(name), `${name} finds ${id} in ${path}`);
  }
}

Deno.test("who can see and change what", async (t) => {
  await t.step("ordinary records: everyone reads, the owner's side edits", async () => {
    const all = await people();
    const org = (await all.member.post("/organizations", { name: "Brumeval" })).body;
    const contact = (await all.member.post("/contacts", { lastName: "Lefèvre", organizationId: org.id })).body;
    const deal = (await all.member.post("/deals", { title: "Portail", contactId: contact.id })).body;
    const activity = (await all.member.post("/activities", { type: "call", subject: "Appel", dealId: deal.id })).body;
    assertEquals([deal.organization_id, activity.organization_id, activity.contact_id], [org.id, org.id, contact.id]);

    await expectAccess(all, `/organizations/${org.id}`, { city: "Nantes" }, EVERYONE, EDITORS);
    await expectAccess(all, `/contacts/${contact.id}`, { position: "Gérante" }, EVERYONE, EDITORS);
    await expectAccess(all, `/deals/${deal.id}`, { value: 10 }, EVERYONE, EDITORS);
    await expectAccess(all, `/activities/${activity.id}`, { subject: "Rappel" }, EVERYONE, EDITORS);
  });

  await t.step("a private company hides everything attached to it", async () => {
    const all = await people();
    const org = (await all.member.post("/organizations", { name: "Discrète", isPrivate: true })).body;
    const contact = (await all.member.post("/contacts", { lastName: "Lefèvre", organizationId: org.id })).body;
    const deal = (await all.member.post("/deals", { title: "Rachat", organizationId: org.id })).body;
    const activity = (await all.member.post("/activities", { type: "call", subject: "Appel", organizationId: org.id })).body;
    const form = new FormData();
    form.set("file", new File(["secret"], "offre.txt"));
    form.set("organizationId", String(org.id));
    const file = (await all.member.post("/files", form)).body;

    for (const [path, change] of [["organizations", { city: "x" }], ["contacts", { position: "x" }], ["deals", { value: 1 }], ["activities", { subject: "x" }]] as const) {
      const id = { organizations: org.id, contacts: contact.id, deals: deal.id, activities: activity.id }[path];
      await expectAccess(all, `/${path}/${id}`, change, EDITORS, EDITORS);
      await expectListed(all, `/${path}`, path, id, EDITORS);
    }
    for (const name of EVERYONE) {
      const sees = EDITORS.includes(name);
      assertEquals((await all[name].get(`/files/${file.id}`)).status, sees ? 200 : 404, name);
      assertEquals((await all[name].get("/search?q=discr")).body.organizations.length, sees ? 1 : 0, name);
      assertEquals((await all[name].get("/search?q=rachat")).body.deals.length, sees ? 1 : 0, name);
      const board = (await all[name].get("/deals/board")).body.columns;
      assertEquals(board[0].totals.length, sees ? 1 : 0, name);
      assertEquals((await all[name].get("/deals/forecast")).body.rows.length, sees ? 1 : 0, name);
    }
    // Nobody can find out about it by guessing its number either.
    assertEquals((await all.teammate.post("/deals", { title: "x", organizationId: org.id })).status, 400);
  });

  await t.step("deleting a private record doesn't reveal what was attached", async () => {
    const all = await people();
    const org = (await all.member.post("/organizations", { name: "Discrète", isPrivate: true })).body;
    const contact = (await all.member.post("/contacts", { lastName: "Lefèvre", organizationId: org.id })).body;
    const activity = (await all.member.post("/activities", { type: "note", description: "Confidentiel", organizationId: org.id })).body;
    assertEquals((await all.member.delete(`/organizations/${org.id}`)).body.code, "private_has_contacts");
    await all.member.delete(`/contacts/${contact.id}`);
    assertEquals((await all.member.delete(`/organizations/${org.id}`)).status, 200);
    assertEquals((await all.teammate.get(`/activities/${activity.id}`)).status, 404);

    const deal = (await all.member.post("/deals", { title: "Rachat", isPrivate: true })).body;
    const note = (await all.member.post("/activities", { type: "note", description: "Confidentiel", dealId: deal.id })).body;
    await all.member.delete(`/deals/${deal.id}`);
    assertEquals((await all.teammate.get(`/activities/${note.id}`)).status, 404);
  });

  await t.step("personal contacts and their activities belong to one person", async () => {
    const all = await people();
    const contact = (await all.member.post("/contacts", { firstName: "Maman", category: "personal" })).body;
    const activity = (await all.member.post("/activities", { type: "call", subject: "Anniversaire", contactId: contact.id })).body;
    assertEquals(activity.is_private, true);
    await expectAccess(all, `/contacts/${contact.id}`, { notes: "x" }, ["member"], ["member"]);
    await expectAccess(all, `/activities/${activity.id}`, { subject: "x" }, ["member"], ["member"]);
    await expectListed(all, "/contacts", "contacts", contact.id, ["member"]);
    await expectListed(all, "/activities", "activities", activity.id, ["member"]);
    const log = (await all.admin.get("/admin/audit?limit=100")).body.entries;
    assertEquals(JSON.stringify(log).includes("Maman") || JSON.stringify(log).includes("Anniversaire"), false);

    await query("UPDATE workspaces SET personal_mode = FALSE");
    await expectListed(all, "/contacts", "contacts", contact.id, []);
    await expectListed(all, "/activities", "activities", activity.id, []);
    assertEquals((await all.member.post("/contacts", { firstName: "B", category: "personal" })).body.code, "personal_mode_off");
  });

  await t.step("the person given something to do can see and finish it", async () => {
    const all = await people();
    const deal = (await all.member.post("/deals", { title: "Rachat", isPrivate: true })).body;
    const task = (await all.member.post("/activities", {
      type: "task", subject: "Préparer", dealId: deal.id, assigneeId: all.supportManager.userId,
    })).body;
    assertEquals((await all.teammate.get(`/activities/${task.id}`)).status, 404);
    assertEquals((await all.supportManager.patch(`/activities/${task.id}/complete`, { completed: true })).status, 200);
    assertEquals((await all.supportManager.get(`/deals/${deal.id}`)).status, 404);
    assertEquals((await all.member.post("/activities", { type: "task", subject: "x", assigneeId: all.reader.userId })).status, 400);
  });

  await t.step("readers can't write, except to their own account", async () => {
    const all = await people();
    for (const [path, body] of [["/organizations", { name: "A" }], ["/contacts", { lastName: "A", email: "a@a.fr" }], ["/deals", { title: "A" }], ["/activities", { type: "call", subject: "A" }]] as const) {
      assertEquals((await all.reader.post(path, body)).status, 403, path);
    }
    assertEquals((await all.reader.put("/auth/me", { language: "fr" })).status, 200);
    assertEquals((await all.reader.post("/notifications/read")).status, 200);
  });

  await t.step("administration is for administrators", async () => {
    const all = await people();
    const gets = ["/admin/users", "/admin/audit", "/admin/workspace", "/admin/mail", "/admin/invitations", "/system", "/system/usage", "/system/export", "/privacy/retention"];
    for (const name of EVERYONE) {
      for (const path of gets) assertEquals((await all[name].get(path)).status, name === "admin" ? 200 : 403, `${name} ${path}`);
      if (name === "admin") continue;
      assertEquals((await all[name].post("/deals/stages", { name: "x", kind: "open" })).status, 403);
      assertEquals((await all[name].put("/deals/lost-reasons", { reasons: [{ label: "x" }] })).status, 403);
      assertEquals((await all[name].post("/admin/teams", { name: "x" })).status, 403);
    }
  });

  await t.step("lists filter by me, my team or everyone", async () => {
    const all = await people();
    await all.member.post("/deals", { title: "A" });
    await all.teammate.post("/deals", { title: "B" });
    await all.supportManager.post("/deals", { title: "C" });
    const titles = async (scope: string) =>
      (await all.member.get(`/deals?scope=${scope}`)).body.deals.map((d: { title: string }) => d.title).toSorted();
    assertEquals([await titles("me"), await titles("team"), await titles("all")], [["A"], ["A", "B"], ["A", "B", "C"]]);
  });

  await pool.end();
});
