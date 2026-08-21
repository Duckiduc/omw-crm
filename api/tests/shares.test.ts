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

Deno.test("shares", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/shares");
    assertEquals(res.status, 401);
  });

  await t.step("share a contact and verify it appears in both directions", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const recipient = await registerUser("recipient@example.com");
    const contact = await createContact(owner.cookie);

    const shareRes = await app.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        resourceType: "contact",
        resourceId: contact.id,
        sharedWithUserId: recipient.userId,
        permission: "read",
      }),
    });
    assertEquals(shareRes.status, 201);

    const sharedByMeRes = await app.request("/api/shares/shared-by-me", { headers: { Cookie: owner.cookie } });
    const sharedByMe = await sharedByMeRes.json();
    assertEquals(sharedByMe.pagination.total, 1);

    const sharedWithMeRes = await app.request("/api/shares/shared-with-me", { headers: { Cookie: recipient.cookie } });
    const sharedWithMe = await sharedWithMeRes.json();
    assertEquals(sharedWithMe.pagination.total, 1);
    assertEquals(sharedWithMe.shares[0].resource_data.first_name, "Jane");

    const combinedOwnerRes = await app.request("/api/shares", { headers: { Cookie: owner.cookie } });
    const combinedOwner = await combinedOwnerRes.json();
    assertEquals(combinedOwner.length, 1);
    assertEquals(combinedOwner[0].isSharedWithMe, false);
    assertEquals(combinedOwner[0].resourceTitle, "Jane Doe");

    const combinedRecipientRes = await app.request("/api/shares", { headers: { Cookie: recipient.cookie } });
    const combinedRecipient = await combinedRecipientRes.json();
    assertEquals(combinedRecipient[0].isSharedWithMe, true);
  });

  await t.step("cannot share a resource you don't own", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: other.cookie },
      body: JSON.stringify({ resourceType: "contact", resourceId: contact.id, sharedWithUserId: owner.userId }),
    });
    assertEquals(res.status, 404);
  });

  await t.step("duplicate share returns clean 400, not 500", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const recipient = await registerUser("recipient@example.com");
    const contact = await createContact(owner.cookie);

    const payload = JSON.stringify({
      resourceType: "contact",
      resourceId: contact.id,
      sharedWithUserId: recipient.userId,
    });

    const first = await app.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: payload,
    });
    assertEquals(first.status, 201);

    const second = await app.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: payload,
    });
    assertEquals(second.status, 400);
    const body = await second.json();
    assertEquals(body.message, "contact is already shared with this user");
  });

  await t.step("only sharer can update permission or remove the share", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const recipient = await registerUser("recipient@example.com");
    const contact = await createContact(owner.cookie);

    const shareRes = await app.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ resourceType: "contact", resourceId: contact.id, sharedWithUserId: recipient.userId }),
    });
    const share = await shareRes.json();

    const recipientUpdateRes = await app.request(`/api/shares/${share.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: recipient.cookie },
      body: JSON.stringify({ permission: "write" }),
    });
    assertEquals(recipientUpdateRes.status, 404);

    const ownerUpdateRes = await app.request(`/api/shares/${share.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ permission: "write" }),
    });
    assertEquals(ownerUpdateRes.status, 200);
    const updated = await ownerUpdateRes.json();
    assertEquals(updated.permissions, "write");

    const recipientDeleteRes = await app.request(`/api/shares/${share.id}`, {
      method: "DELETE",
      headers: { Cookie: recipient.cookie },
    });
    assertEquals(recipientDeleteRes.status, 404);

    const ownerDeleteRes = await app.request(`/api/shares/${share.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(ownerDeleteRes.status, 200);
  });

  await t.step("users list excludes self", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    await registerUser("other@example.com");

    const res = await app.request("/api/shares/users", { headers: { Cookie: owner.cookie } });
    const users = await res.json();
    assertEquals(users.length, 1);
    assertEquals(users[0].email, "other@example.com");
  });

  await pool.end();
});
