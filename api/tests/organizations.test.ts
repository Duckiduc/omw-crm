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

async function createOrg(cookie: string, overrides: Record<string, unknown> = {}) {
  return await app.request("/api/organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Acme Inc", ...overrides }),
  });
}

Deno.test("organizations", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/organizations");
    assertEquals(res.status, 401);
  });

  await t.step("create + list + get with nested contacts/deals", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");

    const createRes = await createOrg(cookie, { industry: "Software", website: "https://acme.example" });
    assertEquals(createRes.status, 201);
    const org = await createRes.json();

    const listRes = await app.request("/api/organizations", { headers: { Cookie: cookie } });
    const list = await listRes.json();
    assertEquals(list.pagination.total, 1);
    assertEquals(list.organizations[0].contactCount, 0);

    await app.request("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ firstName: "Jane", lastName: "Doe", organizationId: org.id }),
    });

    const detailRes = await app.request(`/api/organizations/${org.id}`, { headers: { Cookie: cookie } });
    assertEquals(detailRes.status, 200);
    const detail = await detailRes.json();
    assertEquals(detail.contacts.length, 1);
    assertEquals(detail.contacts[0].first_name, "Jane");
    assertEquals(detail.deals.length, 0);
  });

  await t.step("rejects invalid website URL", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const res = await createOrg(cookie, { website: "not-a-url" });
    assertEquals(res.status, 400);
  });

  await t.step("owner-only visibility: other users get 404 on GET/PUT/DELETE", async () => {
    await resetDb();
    const ownerCookie = await registerUser("owner@example.com");
    const otherCookie = await registerUser("other@example.com");
    const org = await (await createOrg(ownerCookie)).json();

    const getRes = await app.request(`/api/organizations/${org.id}`, { headers: { Cookie: otherCookie } });
    assertEquals(getRes.status, 404);

    const putRes = await app.request(`/api/organizations/${org.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: otherCookie },
      body: JSON.stringify({ name: "Hijacked" }),
    });
    assertEquals(putRes.status, 404);

    const deleteRes = await app.request(`/api/organizations/${org.id}`, {
      method: "DELETE",
      headers: { Cookie: otherCookie },
    });
    assertEquals(deleteRes.status, 404);
  });

  await t.step("owner can update and delete", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const org = await (await createOrg(cookie)).json();

    const updateRes = await app.request(`/api/organizations/${org.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ industry: "Finance" }),
    });
    assertEquals(updateRes.status, 200);
    const updated = await updateRes.json();
    assertEquals(updated.industry, "Finance");

    const deleteRes = await app.request(`/api/organizations/${org.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 200);

    const getRes = await app.request(`/api/organizations/${org.id}`, { headers: { Cookie: cookie } });
    assertEquals(getRes.status, 404);
  });

  await pool.end();
});
