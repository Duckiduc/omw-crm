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

Deno.test("contact gift ideas", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contact-gift-ideas/contact/1");
    assertEquals(res.status, 401);
  });

  await t.step("owner can create, list, toggle purchased, and delete", async () => {
    await resetDb();
    const owner = await createUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const createRes = await app.request("/api/contact-gift-ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: contact.id, description: "Scarf", occasion: "Birthday" }),
    });
    assertEquals(createRes.status, 201);
    const created = await createRes.json();
    assertEquals(created.purchased, false);

    const updateRes = await app.request(`/api/contact-gift-ideas/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ purchased: true }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.purchased, true);

    const listRes = await app.request(`/api/contact-gift-ideas/contact/${contact.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const list = await listRes.json();
    assertEquals(list.giftIdeas.length, 1);

    const deleteRes = await app.request(`/api/contact-gift-ideas/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(deleteRes.status, 200);
  });

  await t.step("unrelated user gets 404", async () => {
    await resetDb();
    const owner = await createUser("owner@example.com");
    const other = await createUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request(`/api/contact-gift-ideas/contact/${contact.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(res.status, 404);
  });

  await pool.end();
});
