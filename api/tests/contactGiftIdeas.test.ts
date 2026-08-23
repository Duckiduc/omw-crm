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

async function createContact(cookie: string) {
  const res = await app.request("/api/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ firstName: "Jane", lastName: "Doe", category: "personal" }),
  });
  return await res.json();
}

async function shareItem(
  itemType: string,
  itemId: number,
  sharedByUserId: number,
  sharedWithUserId: number,
  permissions: "read" | "write",
) {
  const conn = await pool.connect();
  await conn.queryArray(
    `INSERT INTO shares (item_type, item_id, shared_by_user_id, shared_with_user_id, permissions)
     VALUES ($1, $2, $3, $4, $5)`,
    [itemType, itemId, sharedByUserId, sharedWithUserId, permissions],
  );
  conn.release();
}

Deno.test("contact gift ideas", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contact-gift-ideas/contact/1");
    assertEquals(res.status, 401);
  });

  await t.step("owner can create, list, toggle purchased, and delete", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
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
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request(`/api/contact-gift-ideas/contact/${contact.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(res.status, 404);
  });

  await t.step("read-share can view but not create; write-share can create", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const shared = await registerUser("shared@example.com");
    const contact = await createContact(owner.cookie);
    await shareItem("contact", contact.id, owner.userId, shared.userId, "read");

    const listRes = await app.request(`/api/contact-gift-ideas/contact/${contact.id}`, {
      headers: { Cookie: shared.cookie },
    });
    assertEquals(listRes.status, 200);

    const createAttemptRes = await app.request("/api/contact-gift-ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: shared.cookie },
      body: JSON.stringify({ contactId: contact.id, description: "Book" }),
    });
    assertEquals(createAttemptRes.status, 403);

    const conn = await pool.connect();
    await conn.queryArray("UPDATE shares SET permissions = 'write' WHERE item_id = $1", [contact.id]);
    conn.release();

    const createRes = await app.request("/api/contact-gift-ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: shared.cookie },
      body: JSON.stringify({ contactId: contact.id, description: "Book" }),
    });
    assertEquals(createRes.status, 201);
  });

  await pool.end();
});
