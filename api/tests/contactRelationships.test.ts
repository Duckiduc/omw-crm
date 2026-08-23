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
  const body = await res.json();
  return { cookie: extractCookie(res), userId: body.user.id as number };
}

async function createContact(cookie: string, firstName: string) {
  const res = await app.request("/api/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ firstName, lastName: "Doe", category: "personal" }),
  });
  return await res.json();
}

Deno.test("contact relationships", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contact-relationships/contact/1");
    assertEquals(res.status, 401);
  });

  await t.step("create shows on both contacts' detail; delete removes it", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const alice = await createContact(owner.cookie, "Alice");
    const bob = await createContact(owner.cookie, "Bob");

    const createRes = await app.request("/api/contact-relationships", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: alice.id, relatedContactId: bob.id, label: "Spouse" }),
    });
    assertEquals(createRes.status, 201);
    const created = await createRes.json();
    assertEquals(created.contactName, "Alice Doe");
    assertEquals(created.relatedContactName, "Bob Doe");

    const aliceListRes = await app.request(`/api/contact-relationships/contact/${alice.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const aliceList = await aliceListRes.json();
    assertEquals(aliceList.relationships.length, 1);

    const bobListRes = await app.request(`/api/contact-relationships/contact/${bob.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const bobList = await bobListRes.json();
    assertEquals(bobList.relationships.length, 1);
    assertEquals(bobList.relationships[0].id, created.id);

    const deleteRes = await app.request(`/api/contact-relationships/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(deleteRes.status, 200);

    const afterDeleteRes = await app.request(`/api/contact-relationships/contact/${alice.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const afterDelete = await afterDeleteRes.json();
    assertEquals(afterDelete.relationships.length, 0);
  });

  await t.step("rejects self-relationship and contacts not owned by the user", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const alice = await createContact(owner.cookie, "Alice");
    const bob = await createContact(owner.cookie, "Bob");
    const strangersContact = await createContact(other.cookie, "Carol");

    const selfRes = await app.request("/api/contact-relationships", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: alice.id, relatedContactId: alice.id, label: "Self" }),
    });
    assertEquals(selfRes.status, 400);

    const crossUserRes = await app.request("/api/contact-relationships", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: alice.id, relatedContactId: strangersContact.id, label: "Friend" }),
    });
    assertEquals(crossUserRes.status, 404);

    const otherUserListRes = await app.request(`/api/contact-relationships/contact/${bob.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(otherUserListRes.status, 404);
  });

  await pool.end();
});
