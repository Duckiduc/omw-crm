import { assertEquals } from "@std/assert";
import app from "../src/app.ts";
import { pool } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { createUser } from "./_helpers/users.ts";

async function createContact(cookie: string) {
  const res = await app.request("/api/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ firstName: "Jane", lastName: "Doe", category: "personal" }),
  });
  return await res.json();
}

Deno.test("contact important dates", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contact-important-dates/contact/1");
    assertEquals(res.status, 401);
  });

  await t.step("owner can create, list (sorted by date), update, and delete", async () => {
    await resetDb();
    const owner = await createUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const laterRes = await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: contact.id, label: "Anniversary", date: "2024-08-01" }),
    });
    assertEquals(laterRes.status, 201);
    const later = await laterRes.json();
    assertEquals(later.recurring, true);

    const earlierRes = await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        contactId: contact.id,
        label: "Birthday",
        date: "2024-03-01",
        recurring: false,
      }),
    });
    const earlier = await earlierRes.json();

    const listRes = await app.request(`/api/contact-important-dates/contact/${contact.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const list = await listRes.json();
    assertEquals(list.importantDates.length, 2);
    assertEquals(list.importantDates[0].label, "Birthday");
    assertEquals(list.importantDates[1].label, "Anniversary");

    const updateRes = await app.request(`/api/contact-important-dates/${earlier.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ label: "Her Birthday" }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.label, "Her Birthday");

    const deleteRes = await app.request(`/api/contact-important-dates/${later.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(deleteRes.status, 200);

    const listAfterRes = await app.request(`/api/contact-important-dates/contact/${contact.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const listAfter = await listAfterRes.json();
    assertEquals(listAfter.importantDates.length, 1);
  });

  await t.step("unrelated user gets 404 on list/create", async () => {
    await resetDb();
    const owner = await createUser("owner@example.com");
    const other = await createUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const listRes = await app.request(`/api/contact-important-dates/contact/${contact.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(listRes.status, 404);

    const createRes = await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: other.cookie },
      body: JSON.stringify({ contactId: contact.id, label: "Birthday", date: "2024-03-01" }),
    });
    assertEquals(createRes.status, 404);
  });

  await t.step("upcoming: recurring dates roll to next year; non-recurring past dates excluded", async () => {
    await resetDb();
    const owner = await createUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const today = new Date();
    const past = new Date(today);
    past.setDate(past.getDate() - 10);
    const future = new Date(today);
    future.setDate(future.getDate() + 10);

    // Recurring date already passed this year -> should roll to next year and still appear.
    await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        contactId: contact.id,
        label: "Birthday",
        date: past.toISOString().slice(0, 10),
        recurring: true,
      }),
    });

    // Non-recurring date in the past -> should be excluded entirely.
    await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        contactId: contact.id,
        label: "Old one-off event",
        date: past.toISOString().slice(0, 10),
        recurring: false,
      }),
    });

    // Non-recurring date in the future -> should appear as-is.
    await app.request("/api/contact-important-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        contactId: contact.id,
        label: "Upcoming event",
        date: future.toISOString().slice(0, 10),
        recurring: false,
      }),
    });

    const res = await app.request("/api/contact-important-dates/upcoming", {
      headers: { Cookie: owner.cookie },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    const labels = body.map((d: { label: string }) => d.label).sort();
    assertEquals(labels, ["Birthday", "Upcoming event"]);
    for (const d of body) {
      assertEquals(d.contactName, "Jane Doe");
    }
  });

  await pool.end();
});
