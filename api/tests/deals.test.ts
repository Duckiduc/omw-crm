import { assertEquals } from "@std/assert";
import { pool } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser, team, type TestUser } from "./_helpers/users.ts";

type Stage = { id: number; name: string; kind: string; default_probability: number };
const stagesOf = async (user: TestUser) => {
  const stages: Stage[] = (await user.get("/deals/stages")).body;
  return { stages, open: stages.filter((s) => s.kind === "open"), won: stages.find((s) => s.kind === "won")!, lost: stages.find((s) => s.kind === "lost")! };
};

Deno.test("deals", async (t) => {
  await t.step("create with defaults, list and read", async () => {
    await resetDb();
    assertEquals((await client().get("/deals")).status, 401);
    const user = await createUser("a@x.fr");
    const org = (await user.post("/organizations", { name: "Brumeval" })).body;
    const contact = (await user.post("/contacts", { lastName: "Doe", organizationId: org.id })).body;
    const { status, body: deal } = await user.post("/deals", { title: "Portail", value: 5000, contactId: contact.id });
    assertEquals([status, deal.value, deal.currency, deal.organization_id], [201, "5000.00", "EUR", org.id]);
    assertEquals([deal.stage_name, deal.effective_probability, deal.no_next_step], ["Lead", 20, true]);
    await user.post("/activities", { type: "call", subject: "x", dealId: deal.id, dueDate: "2030-01-01T09:00:00Z" });
    assertEquals((await user.get(`/deals/${deal.id}`)).body.no_next_step, false);
    assertEquals((await user.get("/deals?search=brumeval")).body.pagination.total, 1);
    assertEquals((await user.post("/deals", { title: "x", stageId: 999 })).status, 400);
    assertEquals((await user.post("/deals", { title: "x", contactId: 999 })).status, 400);
    const cleared = (await user.put(`/deals/${deal.id}`, { expectedCloseDate: "", contactId: null, organizationId: null })).body;
    assertEquals([cleared.contact_id, cleared.organization_id, cleared.expected_close_date], [null, null, null]);
  });

  await t.step("winning makes a customer, losing asks why, reopening clears both", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const { open, won, lost } = await stagesOf(user);
    const org = (await user.post("/organizations", { name: "Brumeval" })).body;
    const deal = (await user.post("/deals", { title: "Portail", organizationId: org.id })).body;
    const closed = (await user.put(`/deals/${deal.id}`, { stageId: won.id })).body;
    assertEquals([closed.stage_kind, closed.effective_probability, typeof closed.closed_at], ["won", 100, "string"]);
    const customer = (await user.get(`/organizations/${org.id}`)).body;
    assertEquals([customer.type, typeof customer.customerSince], ["customer", "string"]);

    assertEquals((await user.put(`/deals/${deal.id}`, { stageId: lost.id })).body.code, "lost_reason_required");
    const [reason] = (await user.get("/deals/lost-reasons")).body;
    const gone = (await user.put(`/deals/${deal.id}`, { stageId: lost.id, lostReasonId: reason.id })).body;
    assertEquals([gone.lost_reason, gone.effective_probability], [reason.label, 0]);
    const reopened = (await user.put(`/deals/${deal.id}`, { stageId: open[1].id })).body;
    assertEquals([reopened.closed_at, reopened.lost_reason], [null, null]);
    const { stageHistory } = (await user.get(`/deals/${deal.id}`)).body;
    assertEquals(stageHistory.map((h: { stage: string }) => h.stage), ["Lead", "Won", "Lost", "Qualified"]);
  });

  await t.step("a supplier stays a supplier after a won deal", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const { won } = await stagesOf(user);
    const org = (await user.post("/organizations", { name: "S", type: "supplier" })).body;
    await user.post("/deals", { title: "x", organizationId: org.id, stageId: won.id });
    assertEquals((await user.get(`/organizations/${org.id}`)).body.type, "supplier");
  });

  await t.step("board and forecast add up, by currency", async () => {
    await resetDb();
    const user = await createUser("a@x.fr", "member", null);
    const other = await createUser("b@x.fr", "member", await team("Nord"));
    const { open, won } = await stagesOf(user);
    await user.post("/deals", { title: "A", value: 1000, stageId: open[0].id, expectedCloseDate: "2030-01-10" });
    await user.post("/deals", { title: "B", value: 1000, stageId: open[0].id, probability: 50, expectedCloseDate: "2030-01-20" });
    await other.post("/deals", { title: "C", value: 100, currency: "CHF", stageId: open[1].id });
    await user.post("/deals", { title: "D", value: 9999, stageId: won.id });
    const { columns } = (await user.get("/deals/board")).body;
    assertEquals(columns[0].totals, [{ currency: "EUR", count: 2, value: 2000, weighted: 700 }]);
    assertEquals(columns[0].deals.length, 2);
    const rows = async (by: string) => (await user.get(`/deals/forecast?by=${by}`)).body.rows;
    assertEquals(await rows("month"), [
      { key: "2030-01", currency: "EUR", count: 2, value: 2000, weighted: 700 },
      { key: null, currency: "CHF", count: 1, value: 100, weighted: 40 },
    ]);
    assertEquals((await rows("owner")).map((r: { key: string }) => r.key), ["a Test", "b Test"]);
    assertEquals((await rows("team")).map((r: { key: string | null }) => r.key), [null, "Nord"]);
    assertEquals((await user.get("/deals/forecast?scope=me")).body.rows.length, 1);
  });

  await t.step("stages: add, rename, reorder and archive", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const added = (await admin.post("/deals/stages", { name: "Demo", kind: "open", defaultProbability: 30 })).body;
    let { stages, won } = await stagesOf(admin);
    assertEquals(stages.map((s) => s.name), ["Lead", "Qualified", "Proposal", "Negotiation", "Demo", "Won", "Lost"]);
    assertEquals((await admin.put(`/deals/stages/${won.id}`, { name: "Signed", defaultProbability: 10 })).body.default_probability, 100);
    const ids = [added.id, ...stages.map((s) => s.id).filter((id) => id !== added.id)];
    assertEquals((await admin.put("/deals/stages/order", { ids })).body[0].name, "Demo");
    assertEquals((await admin.put("/deals/stages/order", { ids: ids.slice(1) })).body.code, "stages_changed");

    const deal = (await admin.post("/deals", { title: "x", stageId: added.id })).body;
    const blocked = await admin.post(`/deals/stages/${added.id}/archive`);
    assertEquals([blocked.body.code, blocked.body.details], ["stage_has_deals", { count: 1 }]);
    assertEquals((await admin.post(`/deals/stages/${added.id}/archive`, { moveTo: won.id })).status, 400);
    ({ stages } = await stagesOf(admin));
    const lead = stages.find((s) => s.name === "Lead")!;
    assertEquals((await admin.post(`/deals/stages/${added.id}/archive`, { moveTo: lead.id })).status, 200);
    assertEquals((await admin.get(`/deals/${deal.id}`)).body.stage_name, "Lead");
    assertEquals((await admin.post(`/deals/stages/${won.id}/archive`)).body.code, "last_stage_of_kind");
  });

  await t.step("lost reasons can be replaced, and old deals keep theirs", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const { lost } = await stagesOf(admin);
    const [price] = (await admin.get("/deals/lost-reasons")).body;
    const deal = (await admin.post("/deals", { title: "x", stageId: lost.id, lostReasonId: price.id })).body;
    const reasons = (await admin.put("/deals/lost-reasons", { reasons: [{ label: "Timing" }] })).body;
    assertEquals(reasons.map((r: { label: string }) => r.label), ["Timing"]);
    assertEquals((await admin.get(`/deals/${deal.id}`)).body.lost_reason, price.label);
    assertEquals((await admin.post("/deals", { title: "y", stageId: lost.id, lostReasonId: price.id })).status, 400);
  });
  await pool.end();
});
