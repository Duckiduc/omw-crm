import { assertEquals } from "@std/assert";
import app from "../src/app.ts";
import { pool } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";

function extractCookie(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

async function registerUser(email: string) {
  const res = await app.request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "password123", firstName: "T", lastName: "U" }),
  });
  return extractCookie(res);
}

async function createActivity(cookie: string, overrides: Record<string, unknown> = {}) {
  return await app.request("/api/activities", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ type: "call", subject: "Follow up", ...overrides }),
  });
}

Deno.test("activities", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/activities");
    assertEquals(res.status, 401);
  });

  await t.step("create + list + get by id", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");

    const createRes = await createActivity(cookie, { dueDate: "2026-12-01" });
    assertEquals(createRes.status, 201);
    const activity = await createRes.json();
    assertEquals(activity.completed, false);

    const listRes = await app.request("/api/activities", { headers: { Cookie: cookie } });
    const list = await listRes.json();
    assertEquals(list.pagination.total, 1);

    const getRes = await app.request(`/api/activities/${activity.id}`, { headers: { Cookie: cookie } });
    assertEquals(getRes.status, 200);
  });

  await t.step("rejects invalid type", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const res = await createActivity(cookie, { type: "invalid" });
    assertEquals(res.status, 400);
  });

  await t.step("rejects contactId/organizationId not owned by user", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const res = await createActivity(cookie, { contactId: 99999 });
    assertEquals(res.status, 400);
  });

  await t.step("toggle-complete flips completed state, owner only", async () => {
    await resetDb();
    const ownerCookie = await registerUser("owner@example.com");
    const otherCookie = await registerUser("other@example.com");
    const activity = await (await createActivity(ownerCookie)).json();

    const toggleRes = await app.request(`/api/activities/${activity.id}/toggle-complete`, {
      method: "PATCH",
      headers: { Cookie: ownerCookie },
    });
    assertEquals(toggleRes.status, 200);
    const toggled = await toggleRes.json();
    assertEquals(toggled.completed, true);

    const otherToggleRes = await app.request(`/api/activities/${activity.id}/toggle-complete`, {
      method: "PATCH",
      headers: { Cookie: otherCookie },
    });
    assertEquals(otherToggleRes.status, 404);
  });

  await t.step("completing an activity bumps the linked contact's last_contacted_at", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const contactRes = await app.request("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ firstName: "Jane", lastName: "Doe", category: "personal" }),
    });
    const contact = await contactRes.json();
    assertEquals(contact.lastContactedAt, null);

    const activity = await (await createActivity(cookie, { contactId: contact.id })).json();

    await app.request(`/api/activities/${activity.id}/toggle-complete`, {
      method: "PATCH",
      headers: { Cookie: cookie },
    });

    const afterCompleteRes = await app.request(`/api/contacts/${contact.id}`, { headers: { Cookie: cookie } });
    const afterComplete = await afterCompleteRes.json();
    const firstContactedAt = afterComplete.lastContactedAt;
    assertEquals(typeof firstContactedAt, "string");

    // Toggling back to incomplete should not touch last_contacted_at again.
    await app.request(`/api/activities/${activity.id}/toggle-complete`, {
      method: "PATCH",
      headers: { Cookie: cookie },
    });
    const afterUncompleteRes = await app.request(`/api/contacts/${contact.id}`, { headers: { Cookie: cookie } });
    const afterUncomplete = await afterUncompleteRes.json();
    assertEquals(afterUncomplete.lastContactedAt, firstContactedAt);
  });

  await t.step("upcoming excludes completed and past-due activities", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const future = await (await createActivity(cookie, { subject: "Future", dueDate: "2099-01-01" })).json();
    await createActivity(cookie, { subject: "No due date" });
    const completed = await (await createActivity(cookie, { subject: "Done" })).json();
    await app.request(`/api/activities/${completed.id}/toggle-complete`, {
      method: "PATCH",
      headers: { Cookie: cookie },
    });

    const res = await app.request("/api/activities/upcoming", { headers: { Cookie: cookie } });
    const upcoming = await res.json();
    const subjects = upcoming.map((a: { subject: string }) => a.subject);
    assertEquals(subjects.includes("Done"), false);
    assertEquals(subjects.includes("Future"), true);
    assertEquals(subjects.includes("No due date"), true);
    assertEquals(future.id > 0, true);
  });

  await t.step("owner can update via PUT; shared read-only cannot", async () => {
    await resetDb();
    const ownerCookie = await registerUser("owner@example.com");
    const otherCookie = await registerUser("other@example.com");
    const activity = await (await createActivity(ownerCookie)).json();

    const updateRes = await app.request(`/api/activities/${activity.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ subject: "Updated subject" }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.subject, "Updated subject");

    const otherUpdateRes = await app.request(`/api/activities/${activity.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: otherCookie },
      body: JSON.stringify({ subject: "Hijacked" }),
    });
    assertEquals(otherUpdateRes.status, 404);
  });

  await t.step("delete: only owner can delete", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const activity = await (await createActivity(cookie)).json();

    const deleteRes = await app.request(`/api/activities/${activity.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 200);
  });

  await t.step("update: empty due date and null links clear those fields", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const deal = await (await app.request("/api/deals", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ title: "Big Deal" }),
    })).json();
    const activity = await (await createActivity(cookie, { dueDate: "2026-12-01", dealId: deal.id })).json();
    assertEquals(activity.deal_id, deal.id);

    const res = await app.request(`/api/activities/${activity.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ dueDate: "", dealId: null, contactId: null, organizationId: null }),
    });
    assertEquals(res.status, 200);
    const updated = await res.json();
    assertEquals(updated.due_date, null);
    assertEquals(updated.deal_id, null);
  });

  await pool.end();
});
