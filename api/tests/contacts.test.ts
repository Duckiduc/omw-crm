import { assertEquals, assertExists } from "@std/assert";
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
  const body = await res.json();
  return { cookie: extractCookie(res), userId: body.user.id as number };
}

async function createContact(cookie: string, overrides: Record<string, unknown> = {}) {
  return await app.request("/api/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ firstName: "Jane", lastName: "Doe", ...overrides }),
  });
}

Deno.test("contacts", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contacts");
    assertEquals(res.status, 401);
  });

  await t.step("create + list + get by id", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");

    const createRes = await createContact(cookie, {
      email: "jane@example.com",
      tags: ["vip", "vip", " ", "lead"],
      status: "hot",
    });
    assertEquals(createRes.status, 201);
    const created = await createRes.json();
    assertEquals(created.tags.sort(), ["lead", "vip"]);
    assertEquals(created.status, "hot");

    const listRes = await app.request("/api/contacts", { headers: { Cookie: cookie } });
    const list = await listRes.json();
    assertEquals(list.pagination.total, 1);
    assertEquals(list.contacts[0].firstName, "Jane");
    assertEquals(list.contacts[0].isSharedWithMe, false);

    const getRes = await app.request(`/api/contacts/${created.id}`, { headers: { Cookie: cookie } });
    assertEquals(getRes.status, 200);
    const fetched = await getRes.json();
    assertEquals(fetched.email, "jane@example.com");
  });

  await t.step("rejects invalid organizationId on create", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    const res = await createContact(cookie, { organizationId: 999 });
    assertEquals(res.status, 400);
  });

  await t.step("search and status filters narrow results", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    await createContact(cookie, { firstName: "Alice", lastName: "Anderson", status: "hot" });
    await createContact(cookie, { firstName: "Bob", lastName: "Baker", status: "cold" });

    const searchRes = await app.request("/api/contacts?search=Alice", { headers: { Cookie: cookie } });
    const searchBody = await searchRes.json();
    assertEquals(searchBody.pagination.total, 1);
    assertEquals(searchBody.contacts[0].firstName, "Alice");

    const statusRes = await app.request("/api/contacts?status=cold", { headers: { Cookie: cookie } });
    const statusBody = await statusRes.json();
    assertEquals(statusBody.pagination.total, 1);
    assertEquals(statusBody.contacts[0].firstName, "Bob");
  });

  await t.step("owner can update; other users cannot see or edit", async () => {
    await resetDb();
    const { cookie: ownerCookie } = await registerUser("owner@example.com");
    const { cookie: otherCookie } = await registerUser("other@example.com");
    const created = await (await createContact(ownerCookie)).json();

    const updateRes = await app.request(`/api/contacts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ status: "warm" }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.status, "warm");

    const otherGetRes = await app.request(`/api/contacts/${created.id}`, { headers: { Cookie: otherCookie } });
    assertEquals(otherGetRes.status, 404);

    const otherUpdateRes = await app.request(`/api/contacts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: otherCookie },
      body: JSON.stringify({ status: "cold" }),
    });
    assertEquals(otherUpdateRes.status, 404);
  });

  await t.step("shared contact: read permission blocks writes, write permission allows", async () => {
    await resetDb();
    const { cookie: ownerCookie, userId: ownerId } = await registerUser("owner@example.com");
    const { cookie: sharedCookie, userId: sharedId } = await registerUser("shared@example.com");
    const created = await (await createContact(ownerCookie)).json();

    const conn = await pool.connect();
    await conn.queryArray(
      `INSERT INTO shares (item_type, item_id, shared_by_user_id, shared_with_user_id, permissions)
       VALUES ('contact', $1, $2, $3, 'read')`,
      [created.id, ownerId, sharedId],
    );
    conn.release();

    const readRes = await app.request(`/api/contacts/${created.id}`, { headers: { Cookie: sharedCookie } });
    assertEquals(readRes.status, 200);

    const writeAttemptRes = await app.request(`/api/contacts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: sharedCookie },
      body: JSON.stringify({ status: "warm" }),
    });
    assertEquals(writeAttemptRes.status, 403);

    const conn2 = await pool.connect();
    await conn2.queryArray(
      `UPDATE shares SET permissions = 'write' WHERE item_id = $1`,
      [created.id],
    );
    conn2.release();

    const writeRes = await app.request(`/api/contacts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: sharedCookie },
      body: JSON.stringify({ status: "warm" }),
    });
    assertEquals(writeRes.status, 200);

    const deleteRes = await app.request(`/api/contacts/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: sharedCookie },
    });
    assertEquals(deleteRes.status, 404);
  });

  await t.step("delete: only owner can delete", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    const created = await (await createContact(cookie)).json();

    const deleteRes = await app.request(`/api/contacts/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 200);

    const getRes = await app.request(`/api/contacts/${created.id}`, { headers: { Cookie: cookie } });
    assertEquals(getRes.status, 404);
  });

  await t.step("tags/all returns distinct sorted tags for the user only", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    await createContact(cookie, { firstName: "A", tags: ["zeta", "alpha"] });
    await createContact(cookie, { firstName: "B", tags: ["alpha", "beta"] });

    const res = await app.request("/api/contacts/tags/all", { headers: { Cookie: cookie } });
    const body = await res.json();
    assertEquals(body.tags, ["alpha", "beta", "zeta"]);
  });

  await t.step("category filter narrows results and defaults to professional", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    await createContact(cookie, { firstName: "Alice" });
    await createContact(cookie, {
      firstName: "Mom",
      category: "personal",
      relationship: "family",
      birthday: "1970-05-02",
      howWeMet: "Born into it",
    });

    const professionalRes = await app.request("/api/contacts?category=professional", {
      headers: { Cookie: cookie },
    });
    const professionalBody = await professionalRes.json();
    assertEquals(professionalBody.pagination.total, 1);
    assertEquals(professionalBody.contacts[0].firstName, "Alice");
    assertEquals(professionalBody.contacts[0].category, "professional");

    const personalRes = await app.request("/api/contacts?category=personal", {
      headers: { Cookie: cookie },
    });
    const personalBody = await personalRes.json();
    assertEquals(personalBody.pagination.total, 1);
    assertEquals(personalBody.contacts[0].firstName, "Mom");
    assertEquals(personalBody.contacts[0].relationship, "family");
    assertEquals(personalBody.contacts[0].birthday, "1970-05-02");
    assertEquals(personalBody.contacts[0].howWeMet, "Born into it");
  });

  await t.step("update: birthday can be set then cleared", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    const created = await (await createContact(cookie, {
      category: "personal",
      relationship: "friend",
      birthday: "1990-01-15",
    })).json();
    assertEquals(created.birthday, "1990-01-15");

    const clearRes = await app.request(`/api/contacts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ birthday: "" }),
    });
    assertEquals(clearRes.status, 200);
    const cleared = await clearRes.json();
    assertEquals(cleared.birthday, null);
  });

  await t.step("log-contact sets last_contacted_at; permission enforced", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const created = await (await createContact(owner.cookie, { category: "personal" })).json();
    assertEquals(created.lastContactedAt, null);

    const otherRes = await app.request(`/api/contacts/${created.id}/log-contact`, {
      method: "PATCH",
      headers: { Cookie: other.cookie },
    });
    assertEquals(otherRes.status, 404);

    const res = await app.request(`/api/contacts/${created.id}/log-contact`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(res.status, 200);
    const updated = await res.json();
    assertExists(updated.lastContactedAt);
  });

  await t.step("overdue-check-ins: never-contacted overdue, recently-contacted not, no-cadence excluded", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");

    const neverContacted = await (await createContact(cookie, {
      firstName: "Never",
      category: "personal",
      checkInFrequencyDays: 30,
    })).json();

    const recentlyContacted = await (await createContact(cookie, {
      firstName: "Recent",
      category: "personal",
      checkInFrequencyDays: 30,
    })).json();
    await app.request(`/api/contacts/${recentlyContacted.id}/log-contact`, {
      method: "PATCH",
      headers: { Cookie: cookie },
    });

    await createContact(cookie, { firstName: "NoCadence", category: "personal" });

    const res = await app.request("/api/contacts/overdue-check-ins", { headers: { Cookie: cookie } });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.length, 1);
    assertEquals(body[0].id, neverContacted.id);
  });

  await t.step("validation: missing firstName rejected", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    const res = await app.request("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ lastName: "Doe" }),
    });
    assertEquals(res.status, 400);
    const body = await res.json();
    assertExists(body.message);
  });

  await t.step("update: null organization clears it", async () => {
    await resetDb();
    const { cookie } = await registerUser("owner@example.com");
    const headers = { "Content-Type": "application/json", Cookie: cookie };
    const org = await (await app.request("/api/organizations", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Acme" }),
    })).json();
    const contact = await (await createContact(cookie, { organizationId: org.id })).json();
    assertEquals(contact.organizationId, org.id);

    const res = await app.request(`/api/contacts/${contact.id}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ organizationId: null }),
    });
    assertEquals(res.status, 200);
    assertEquals((await res.json()).organizationId, null);
  });

  await pool.end();
});
