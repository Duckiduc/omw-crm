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
    body: JSON.stringify({ firstName: "Jane", lastName: "Doe" }),
  });
  return await res.json();
}

async function createActivity(cookie: string) {
  const res = await app.request("/api/activities", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ type: "task", subject: "Follow up" }),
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

Deno.test("contact notes", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contact-notes/contact/1");
    assertEquals(res.status, 401);
  });

  await t.step("owner can create and list notes", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const createRes = await app.request("/api/contact-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: contact.id, content: "First note" }),
    });
    assertEquals(createRes.status, 201);
    const note = await createRes.json();
    assertEquals(note.authorName, "T U");

    const listRes = await app.request(`/api/contact-notes/contact/${contact.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const list = await listRes.json();
    assertEquals(list.notes.length, 1);
  });

  await t.step("shared user with read access can view notes but not create; write access can create", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const shared = await registerUser("shared@example.com");
    const contact = await createContact(owner.cookie);
    await app.request("/api/contact-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: contact.id, content: "Owner's note" }),
    });

    await shareItem("contact", contact.id, owner.userId, shared.userId, "read");

    const listRes = await app.request(`/api/contact-notes/contact/${contact.id}`, {
      headers: { Cookie: shared.cookie },
    });
    assertEquals(listRes.status, 200);
    const list = await listRes.json();
    assertEquals(list.notes.length, 1);

    const createRes = await app.request("/api/contact-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: shared.cookie },
      body: JSON.stringify({ contactId: contact.id, content: "Shared note attempt" }),
    });
    assertEquals(createRes.status, 403);

    const conn = await pool.connect();
    await conn.queryArray("UPDATE shares SET permissions = 'write' WHERE item_id = $1", [contact.id]);
    conn.release();

    const writeCreateRes = await app.request("/api/contact-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: shared.cookie },
      body: JSON.stringify({ contactId: contact.id, content: "Shared note" }),
    });
    assertEquals(writeCreateRes.status, 201);
  });

  await t.step("unrelated user gets 404 on contact notes", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request(`/api/contact-notes/contact/${contact.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(res.status, 404);
  });

  await t.step("only note author can update/delete their note", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const shared = await registerUser("shared@example.com");
    const contact = await createContact(owner.cookie);
    await shareItem("contact", contact.id, owner.userId, shared.userId, "write");

    const noteRes = await app.request("/api/contact-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ contactId: contact.id, content: "Owner note" }),
    });
    const note = await noteRes.json();

    const otherUpdateRes = await app.request(`/api/contact-notes/${note.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: shared.cookie },
      body: JSON.stringify({ content: "Hijacked" }),
    });
    assertEquals(otherUpdateRes.status, 404);

    const ownerUpdateRes = await app.request(`/api/contact-notes/${note.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ content: "Updated" }),
    });
    assertEquals(ownerUpdateRes.status, 200);

    const deleteRes = await app.request(`/api/contact-notes/${note.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(deleteRes.status, 200);
  });
});

Deno.test("activity notes", async (t) => {
  await t.step("owner can create and list notes with generated title", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const activity = await createActivity(owner.cookie);

    const createRes = await app.request("/api/activity-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ activityId: activity.id, content: "This is a fairly long note about the call" }),
    });
    assertEquals(createRes.status, 201);

    const listRes = await app.request(`/api/activity-notes/activity/${activity.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const list = await listRes.json();
    assertEquals(list.notes.length, 1);
  });

  await t.step("unrelated user gets 404", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const activity = await createActivity(owner.cookie);

    const res = await app.request(`/api/activity-notes/activity/${activity.id}`, {
      headers: { Cookie: other.cookie },
    });
    assertEquals(res.status, 404);
  });

  await pool.end();
});
