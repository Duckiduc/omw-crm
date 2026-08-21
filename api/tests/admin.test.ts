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

async function makeAdmin(userId: number) {
  const conn = await pool.connect();
  await conn.queryArray("UPDATE users SET role = 'admin' WHERE id = $1", [userId]);
  conn.release();
}

Deno.test("admin", async (t) => {
  await t.step("regular user gets 403 on admin routes", async () => {
    await resetDb();
    const user = await registerUser("regular@example.com");
    const res = await app.request("/api/admin/users", { headers: { Cookie: user.cookie } });
    assertEquals(res.status, 403);
  });

  await t.step("admin can list, create, update, delete users", async () => {
    await resetDb();
    const adminUser = await registerUser("admin@example.com");
    await makeAdmin(adminUser.userId);
    const adminLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "password123" }),
    });
    const cookie = extractCookie(adminLogin);

    const createRes = await app.request("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ email: "new@example.com", password: "password123", firstName: "New", lastName: "User" }),
    });
    assertEquals(createRes.status, 201);
    const created = await createRes.json();
    assertEquals(created.role, "user");

    const listRes = await app.request("/api/admin/users", { headers: { Cookie: cookie } });
    const list = await listRes.json();
    assertEquals(list.pagination.total, 2);

    const updateRes = await app.request(`/api/admin/users/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ role: "admin" }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.role, "admin");

    const deleteRes = await app.request(`/api/admin/users/${created.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 200);
  });

  await t.step("admin cannot demote or delete themselves", async () => {
    await resetDb();
    const adminUser = await registerUser("admin@example.com");
    await makeAdmin(adminUser.userId);
    const adminLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "password123" }),
    });
    const cookie = extractCookie(adminLogin);

    const demoteRes = await app.request(`/api/admin/users/${adminUser.userId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ role: "user" }),
    });
    assertEquals(demoteRes.status, 400);

    const deleteRes = await app.request(`/api/admin/users/${adminUser.userId}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 400);
  });

  await t.step("settings: get and update with validation", async () => {
    await resetDb();
    const adminUser = await registerUser("admin@example.com");
    await makeAdmin(adminUser.userId);
    const adminLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "password123" }),
    });
    const cookie = extractCookie(adminLogin);

    const getRes = await app.request("/api/admin/settings", { headers: { Cookie: cookie } });
    const settings = await getRes.json();
    assertEquals(settings.settings.registration_enabled.value, "true");

    const badRes = await app.request("/api/admin/settings/registration_enabled", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ value: "maybe" }),
    });
    assertEquals(badRes.status, 400);

    const goodRes = await app.request("/api/admin/settings/registration_enabled", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ value: "false" }),
    });
    assertEquals(goodRes.status, 200);
  });

  await t.step("user stats overview returns numbers not strings", async () => {
    await resetDb();
    const adminUser = await registerUser("admin@example.com");
    await makeAdmin(adminUser.userId);
    await registerUser("regular@example.com");
    const adminLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "password123" }),
    });
    const cookie = extractCookie(adminLogin);

    const res = await app.request("/api/admin/users/stats/overview", { headers: { Cookie: cookie } });
    const stats = await res.json();
    assertEquals(stats.total, 2);
    assertEquals(stats.admins, 1);
    assertEquals(stats.regularUsers, 1);
    assertEquals(typeof stats.total, "number");
  });

  await pool.end();
});
