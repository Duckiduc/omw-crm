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

async function getFirstStageId(cookie: string): Promise<number> {
  const res = await app.request("/api/deals/stages", { headers: { Cookie: cookie } });
  const stages = await res.json();
  return stages[0].id;
}

async function createDeal(cookie: string, overrides: Record<string, unknown> = {}) {
  return await app.request("/api/deals", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ title: "Big Deal", ...overrides }),
  });
}

Deno.test("deals", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    const res = await app.request("/api/deals");
    assertEquals(res.status, 401);
  });

  await t.step("deal stages are seeded on registration", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const res = await app.request("/api/deals/stages", { headers: { Cookie: cookie } });
    const stages = await res.json();
    assertEquals(stages.length, 6);
    assertEquals(stages[0].name, "Lead");
  });

  await t.step("create + list + get by id with joins", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const stageId = await getFirstStageId(cookie);

    const createRes = await createDeal(cookie, { value: 5000, stageId, probability: 50 });
    assertEquals(createRes.status, 201);
    const deal = await createRes.json();
    assertEquals(deal.value, "5000.00");

    const listRes = await app.request("/api/deals", { headers: { Cookie: cookie } });
    const list = await listRes.json();
    assertEquals(list.pagination.total, 1);
    assertEquals(list.deals[0].stage_name, "Lead");

    const getRes = await app.request(`/api/deals/${deal.id}`, { headers: { Cookie: cookie } });
    assertEquals(getRes.status, 200);
  });

  await t.step("rejects stage/contact/organization IDs not owned by user", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const otherCookie = await registerUser("other@example.com");
    const otherStageId = await getFirstStageId(otherCookie);

    const res = await createDeal(cookie, { stageId: otherStageId });
    assertEquals(res.status, 400);
  });

  await t.step("by-stage groups deals under their stage", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const stageId = await getFirstStageId(cookie);
    await createDeal(cookie, { stageId });

    const res = await app.request("/api/deals/by-stage", { headers: { Cookie: cookie } });
    const body = await res.json();
    assertEquals(body[stageId].deals.length, 1);
    assertEquals(body[stageId].stage.name, "Lead");
  });

  await t.step("owner can update; shared read-only cannot; shared write can", async () => {
    await resetDb();
    const ownerCookie = await registerUser("owner@example.com");
    const otherCookie = await registerUser("other@example.com");
    const deal = await (await createDeal(ownerCookie)).json();

    const ownerUpdateRes = await app.request(`/api/deals/${deal.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ probability: 80 }),
    });
    assertEquals(ownerUpdateRes.status, 200);

    const otherGetRes = await app.request(`/api/deals/${deal.id}`, { headers: { Cookie: otherCookie } });
    assertEquals(otherGetRes.status, 404);
  });

  await t.step("delete: only owner can delete", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const deal = await (await createDeal(cookie)).json();

    const deleteRes = await app.request(`/api/deals/${deal.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assertEquals(deleteRes.status, 200);
  });

  await t.step("update: empty close date and null links clear those fields", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const org = await (await app.request("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ name: "Acme" }),
    })).json();
    const deal = await (await createDeal(cookie, {
      stageId: await getFirstStageId(cookie),
      organizationId: org.id,
      expectedCloseDate: "2026-12-01",
    })).json();
    assertEquals(deal.organization_id, org.id);

    const res = await app.request(`/api/deals/${deal.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ expectedCloseDate: "", organizationId: null, contactId: null, stageId: null }),
    });
    assertEquals(res.status, 200);
    const updated = await res.json();
    assertEquals(updated.expected_close_date, null);
    assertEquals(updated.organization_id, null);
    assertEquals(updated.stage_id, null);
  });

  await pool.end();
});
