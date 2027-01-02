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
  await pool.end();
});
