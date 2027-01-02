import { assertEquals, assertExists } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser } from "./_helpers/users.ts";

Deno.test("activities", async (t) => {
  await t.step("create, list, change and delete", async () => {
    await resetDb();
    assertEquals((await client().get("/activities")).status, 401);
    const user = await createUser("a@x.fr");
    const { status, body } = await user.post("/activities", { type: "call", subject: "Follow up", dueDate: "2030-12-01T08:00:00.000Z" });
    assertEquals([status, body.completed, body.due_date, body.assignee_id], [201, false, "2030-12-01T08:00:00.000Z", user.userId]);
    assertEquals((await user.post("/activities", { type: "dance", subject: "x" })).status, 400);
    assertEquals((await user.post("/activities", { type: "note" })).status, 400);
    assertEquals((await user.post("/activities", { type: "call", subject: "x", contactId: 99 })).body.code, "invalid_link");
    assertEquals((await user.put(`/activities/${body.id}`, { dueDate: "" })).body.due_date, null);
    assertEquals((await user.delete(`/activities/${body.id}`)).status, 200);
    assertEquals((await user.get("/activities")).body.pagination.total, 0);
  });

  await t.step("completing an exchange updates the contact; a note doesn't", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const contact = (await user.post("/contacts", { lastName: "Doe", email: "d@x.fr" })).body;
    const contacted = async () => (await user.get(`/contacts/${contact.id}`)).body.lastContactedAt;
    const note = (await user.post("/activities", { type: "note", description: "hi", contactId: contact.id })).body;
    assertEquals([note.completed, await contacted()], [true, null]);
    const call = (await user.post("/activities", { type: "call", subject: "x", contactId: contact.id })).body;
    const done = (await user.patch(`/activities/${call.id}/complete`, { completed: true, direction: "in" })).body;
    assertEquals([done.completed, done.direction], [true, "in"]);
    assertExists(await contacted());
    // Logging something old afterwards must not move the date back.
    const before = await contacted();
    await user.post("/activities", { type: "call", subject: "old", completed: true, completedAt: "2020-01-01T10:00:00Z", contactId: contact.id });
    assertEquals(await contacted(), before);
    assertEquals((await user.patch(`/activities/${call.id}/complete`, { completed: false })).body.completed_at, null);
  });

  await t.step("assigning tells the colleague once", async () => {
    await resetDb();
    const [a, b] = [await createUser("a@x.fr"), await createUser("b@x.fr")];
    const task = (await a.post("/activities", { type: "task", subject: "Devis", assigneeId: b.userId })).body;
    await a.put(`/activities/${task.id}`, { subject: "Devis v2", assigneeId: b.userId });
    const inbox = (await b.get("/notifications")).body;
    assertEquals([inbox.unread, inbox.items[0].subject, inbox.items[0].data.by], [1, "Devis v2", "a Test"]);
    await b.post("/notifications/read");
    assertEquals((await b.get("/notifications")).body.unread, 0);
    assertEquals((await a.get("/notifications")).body.items.length, 0);
  });

  await t.step("comments belong to their author", async () => {
    await resetDb();
    const [a, b] = [await createUser("a@x.fr"), await createUser("b@x.fr")];
    const activity = (await a.post("/activities", { type: "task", subject: "x" })).body;
    const note = (await b.post("/activity-notes", { activityId: activity.id, content: "hello" })).body;
    assertEquals((await a.get(`/activity-notes/activity/${activity.id}`)).body.notes[0].authorName, "b Test");
    assertEquals((await a.put(`/activity-notes/${note.id}`, { content: "x" })).status, 404);
    assertEquals((await a.delete(`/activity-notes/${note.id}`)).status, 404);
    assertEquals((await b.put(`/activity-notes/${note.id}`, { content: "x" })).body.content, "x");
    assertEquals((await b.delete(`/activity-notes/${note.id}`)).status, 200);
  });
});

Deno.test("my day", async () => {
  await resetDb();
  const user = await createUser("a@x.fr");
  const other = await createUser("b@x.fr");
  await query("UPDATE workspaces SET timezone = 'Europe/Paris', contact_again_days = 30");
  const org = (await user.post("/organizations", { name: "Client", type: "customer" })).body;
  const deal = (await user.post("/deals", { title: "Sans suite", organizationId: org.id, value: 100 })).body;
  const add = (subject: string, hours: number, extra = {}) =>
    user.post("/activities", { type: "call", subject, dueDate: new Date(Date.now() + hours * 3_600_000).toISOString(), ...extra });
  await add("Late", -48);
  await add("Later", 72);
  await add("Theirs", -48, { assigneeId: other.userId });
  const [{ noon }] = await query<{ noon: Date }>(
    "SELECT (date_trunc('day', NOW() AT TIME ZONE 'Europe/Paris') + INTERVAL '12 hours') AT TIME ZONE 'Europe/Paris' AS noon",
  );
  await user.post("/activities", { type: "call", subject: "Today", dueDate: noon.toISOString() });
  const day = (await user.get("/my-day")).body;
  const subjects = (s: { items: { subject: string }[] }) => s.items.map((i) => i.subject);
  assertEquals([subjects(day.overdue), subjects(day.today)], [["Late"], ["Today"]]);
  assertEquals([day.noNextStep.total, day.noNextStep.items[0].id], [1, deal.id]);
  assertEquals(day.contactAgain.total, 0);
  assertEquals([day.figures[0].currency, day.figures[0].open_value], ["EUR", 100]);
  await query("UPDATE organizations SET created_at = NOW() - INTERVAL '31 days'");
  assertEquals((await user.get("/my-day")).body.contactAgain.items[0].name, "Client");
  await user.post("/activities", { type: "call", subject: "x", completed: true, organizationId: org.id });
  assertEquals((await user.get("/my-day")).body.contactAgain.total, 0);
  assertEquals((await user.get("/my-day?scope=all")).body.overdue.total, 2);
});

Deno.test("recent people", async () => {
  await resetDb();
  const [user, other, admin] = [await createUser("a@x.fr"), await createUser("b@x.fr"), await createUser("c@x.fr", "admin")];
  const contact = async (owner: typeof user, lastName: string, more = {}) =>
    (await owner.post("/contacts", { lastName, email: `${lastName}@x.fr`, ...more })).body.id as number;
  const spoke = (owner: typeof user, contactId: number, day: string, more = {}) =>
    owner.post("/activities", { type: "call", subject: "x", completed: true, completedAt: `2026-01-${day}T10:00:00Z`, contactId, ...more });
  const names = async (who: typeof user, search = "") =>
    (await who.get(`/recent-people${search}`)).body.people.map((p: { name: string }) => p.name);
  assertEquals((await client().get("/recent-people")).status, 401);
  assertEquals(await names(user), []);

  const [first, second, noted, theirs] = [
    await contact(user, "First"),
    await contact(user, "Second"),
    await contact(user, "Noted"),
    await contact(other, "Theirs"),
  ];
  await spoke(user, first, "01");
  await spoke(user, second, "02");
  await spoke(user, first, "03");
  await spoke(other, theirs, "04");
  await user.post("/activities", { type: "note", description: "x", contactId: noted });
  assertEquals(await names(user), ["First", "Second"]);
  assertEquals(await names(user, "?scope=all"), ["Theirs", "First", "Second"]);

  await user.post("/activities", { type: "task", subject: "Late", dueDate: "2020-01-01T10:00:00Z", contactId: first });
  await user.post("/activities", { type: "task", subject: "Later", dueDate: "2099-01-01T10:00:00Z", contactId: second });
  const { people } = (await user.get("/recent-people")).body;
  assertEquals(people.map((p: { openCount: number; overdue: boolean }) => [p.openCount, p.overdue]), [[1, true], [1, false]]);

  // People at a private company stay hidden from colleagues, and personal contacts from everyone.
  const secret = (await other.post("/organizations", { name: "Secret", isPrivate: true })).body.id;
  await spoke(other, await contact(other, "Hidden", { organizationId: secret }), "05");
  const friend = await contact(other, "Friend", { category: "personal" });
  await other.patch(`/contacts/${friend}/log-contact`);
  assertEquals(await names(user, "?scope=all"), ["Theirs", "First", "Second"]);
  assertEquals(await names(other, "?scope=all"), ["Hidden", "Theirs", "First", "Second"]);
  assertEquals(await names(other, "?category=personal"), ["Friend"]);
  assertEquals(await names(admin, "?category=personal&scope=all"), []);
  await pool.end();
});
