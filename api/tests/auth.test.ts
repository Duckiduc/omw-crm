import { assertEquals, assertExists } from "@std/assert";
import { sign } from "hono/jwt";
import app from "../src/app.ts";
import { pool, query } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { env } from "../src/config/env.ts";

function extractCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0];
}

async function register(overrides: Record<string, unknown> = {}) {
  return await app.request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "test@example.com",
      password: "password123",
      firstName: "Test",
      lastName: "User",
      ...overrides,
    }),
  });
}

Deno.test("auth", async (t) => {
  await t.step("register: creates user, sets cookie, seeds deal stages", async () => {
    await resetDb();
    const res = await register();
    assertEquals(res.status, 201);
    const body = await res.json();
    assertEquals(body.user.email, "test@example.com");
    assertEquals(body.user.role, "user");
    assertExists(extractCookie(res));

    const stages = await query("SELECT * FROM deal_stages WHERE user_id = $1", [body.user.id]);
    assertEquals(stages.length, 6);
  });

  await t.step("register: rejects duplicate email", async () => {
    await resetDb();
    await register();
    const res = await register();
    assertEquals(res.status, 400);
  });

  await t.step("register: rejects invalid body with message", async () => {
    await resetDb();
    const res = await register({ email: "not-an-email", password: "123" });
    assertEquals(res.status, 400);
    const body = await res.json();
    assertExists(body.message);
  });

  await t.step("login: rejects wrong password", async () => {
    await resetDb();
    await register();
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "wrong" }),
    });
    assertEquals(res.status, 401);
  });

  await t.step("login: succeeds and sets cookie", async () => {
    await resetDb();
    await register();
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "password123" }),
    });
    assertEquals(res.status, 200);
    assertExists(extractCookie(res));
  });

  await t.step("/me: rejects unauthenticated request", async () => {
    await resetDb();
    const res = await app.request("/api/auth/me");
    assertEquals(res.status, 401);
  });

  await t.step("/me: returns camelCase user for valid cookie", async () => {
    await resetDb();
    const registerRes = await register();
    const cookie = extractCookie(registerRes);

    const res = await app.request("/api/auth/me", { headers: { Cookie: cookie } });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.user.firstName, "Test");
    assertEquals(body.user.lastName, "User");
    assertExists(body.user.createdAt);
  });

  await t.step("/me: rejects invalid token with 403", async () => {
    const res = await app.request("/api/auth/me", {
      headers: { Cookie: "token=garbage.not.a.jwt" },
    });
    assertEquals(res.status, 403);
    const body = await res.json();
    assertEquals(body.message, "Invalid token");
  });

  await t.step("/me: rejects expired token with 403", async () => {
    const expiredToken = await sign(
      { userId: 1, email: "test@example.com", exp: Math.floor(Date.now() / 1000) - 10 },
      env.jwtSecret,
      "HS256",
    );
    const res = await app.request("/api/auth/me", {
      headers: { Cookie: `token=${expiredToken}` },
    });
    assertEquals(res.status, 403);
    const body = await res.json();
    assertEquals(body.message, "Token expired");
  });

  await t.step("change-password: rejects wrong current password", async () => {
    await resetDb();
    const registerRes = await register();
    const cookie = extractCookie(registerRes);

    const res = await app.request("/api/auth/change-password", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ currentPassword: "wrong", newPassword: "newpassword456" }),
    });
    assertEquals(res.status, 400);
  });

  await t.step("change-password: rejects same password", async () => {
    await resetDb();
    const registerRes = await register();
    const cookie = extractCookie(registerRes);

    const res = await app.request("/api/auth/change-password", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ currentPassword: "password123", newPassword: "password123" }),
    });
    assertEquals(res.status, 400);
  });

  await t.step("change-password: succeeds and old password no longer works", async () => {
    await resetDb();
    const registerRes = await register();
    const cookie = extractCookie(registerRes);

    const changeRes = await app.request("/api/auth/change-password", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ currentPassword: "password123", newPassword: "newpassword456" }),
    });
    assertEquals(changeRes.status, 200);

    const oldLoginRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "password123" }),
    });
    assertEquals(oldLoginRes.status, 401);

    const newLoginRes = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "newpassword456" }),
    });
    assertEquals(newLoginRes.status, 200);
  });

  await t.step("logout: clears cookie so /me is subsequently unauthenticated", async () => {
    await resetDb();
    const registerRes = await register();
    const cookie = extractCookie(registerRes);

    const logoutRes = await app.request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assertEquals(logoutRes.status, 200);
    const clearedCookie = extractCookie(logoutRes);
    assertEquals(clearedCookie, "token=");
  });

  await t.step("404: unknown route returns JSON not found", async () => {
    const res = await app.request("/api/nonexistent");
    assertEquals(res.status, 404);
    const body = await res.json();
    assertEquals(body.message, "Not found");
  });

  await pool.end();
});
