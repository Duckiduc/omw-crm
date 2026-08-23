import { assertEquals, assertExists, assertNotEquals } from "@std/assert";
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

function imageFormData(bytes: Uint8Array, type: string, filename = "photo.png") {
  const form = new FormData();
  form.set("photo", new Blob([bytes as unknown as BlobPart], { type }), filename);
  return form;
}

Deno.test("contact photo upload", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/contacts/1/photo", {
      method: "POST",
      body: imageFormData(new Uint8Array([1, 2, 3]), "image/png"),
    });
    assertEquals(res.status, 401);
  });

  await t.step("unrelated user gets 404", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "POST",
      headers: { Cookie: other.cookie },
      body: imageFormData(new Uint8Array([1, 2, 3]), "image/png"),
    });
    assertEquals(res.status, 404);
  });

  await t.step("rejects non-image type", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const res = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "POST",
      headers: { Cookie: owner.cookie },
      body: imageFormData(new Uint8Array([1, 2, 3]), "text/plain", "notes.txt"),
    });
    assertEquals(res.status, 400);
  });

  await t.step("rejects oversized file", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const big = new Uint8Array(6 * 1024 * 1024);
    const res = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "POST",
      headers: { Cookie: owner.cookie },
      body: imageFormData(big, "image/png"),
    });
    assertEquals(res.status, 400);
  });

  await t.step("upload, serve, replace, and delete", async () => {
    await resetDb();
    const owner = await registerUser("owner@example.com");
    const contact = await createContact(owner.cookie);

    const uploadRes = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "POST",
      headers: { Cookie: owner.cookie },
      body: imageFormData(new Uint8Array([1, 2, 3, 4]), "image/png"),
    });
    assertEquals(uploadRes.status, 200);
    const updated = await uploadRes.json();
    assertExists(updated.photoUrl);
    const firstPath = updated.photoUrl as string;

    const serveRes = await app.request(firstPath, { headers: { Cookie: owner.cookie } });
    assertEquals(serveRes.status, 200);
    assertEquals(serveRes.headers.get("content-type"), "image/png");
    const bytes = new Uint8Array(await serveRes.arrayBuffer());
    assertEquals(Array.from(bytes), [1, 2, 3, 4]);

    const replaceRes = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "POST",
      headers: { Cookie: owner.cookie },
      body: imageFormData(new Uint8Array([5, 6, 7]), "image/webp", "second.webp"),
    });
    assertEquals(replaceRes.status, 200);
    const replaced = await replaceRes.json();
    assertNotEquals(replaced.photoUrl, firstPath);

    const oldServeRes = await app.request(firstPath, { headers: { Cookie: owner.cookie } });
    assertEquals(oldServeRes.status, 404);

    const deleteRes = await app.request(`/api/contacts/${contact.id}/photo`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assertEquals(deleteRes.status, 200);
    const afterDelete = await deleteRes.json();
    assertEquals(afterDelete.photoUrl, null);

    const goneRes = await app.request(replaced.photoUrl, { headers: { Cookie: owner.cookie } });
    assertEquals(goneRes.status, 404);
  });

  await pool.end();
});
