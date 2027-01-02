import { assertEquals, assertExists } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser } from "./_helpers/users.ts";

Deno.test("contacts", async (t) => {
  await t.step("create, list and read", async () => {
    await resetDb();
    assertEquals((await client().get("/contacts")).status, 401);
    const user = await createUser("a@x.fr");
    const created = await user.post("/contacts", { firstName: "Jane", lastName: "Doe", email: "Jane@X.fr", tags: ["vip", "vip", " ", "lead"], status: "hot" });
    assertEquals([created.status, created.body.tags.toSorted(), created.body.email], [201, ["lead", "vip"], "jane@x.fr"]);
    await user.post("/contacts", { firstName: "Bob", lastName: "Baker", phone: "0612345678", tags: ["lead"] });
    assertEquals((await user.get("/contacts?search=jane")).body.pagination.total, 1);
    assertEquals((await user.get("/contacts?status=hot")).body.pagination.total, 1);
    assertEquals((await user.get("/contacts?tags=lead")).body.pagination.total, 2);
    assertEquals((await user.get("/contacts/tags/all")).body.tags, ["lead", "vip"]);
  });

  await t.step("needs a last name and a way to reach or place the person", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    assertEquals((await user.post("/contacts", { firstName: "A", email: "a@a.fr" })).body.code, "last_name_required");
    assertEquals((await user.post("/contacts", { lastName: "A" })).body.code, "contact_detail_required");
    assertEquals((await user.post("/contacts", { lastName: "A", organizationId: 999 })).body.code, "invalid_link");
    assertEquals((await user.post("/contacts", { firstName: "Maman", category: "personal" })).status, 201);
  });

  await t.step("history stays with the former company when someone moves", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const [one, two] = [(await user.post("/organizations", { name: "One" })).body, (await user.post("/organizations", { name: "Two" })).body];
    const contact = (await user.post("/contacts", { lastName: "Doe", position: "Buyer", organizationId: one.id })).body;
    await user.post("/activities", { type: "call", subject: "Before", completed: true, contactId: contact.id });
    await user.put(`/contacts/${contact.id}`, { organizationId: two.id, position: "Director" });
    await user.post("/activities", { type: "call", subject: "After", completed: true, contactId: contact.id });
    const titles = async (query: string) =>
      (await user.get(`/history?${query}`)).body.entries.map((e: { title: string }) => e.title);
    assertEquals(await titles(`organizationId=${one.id}`), ["Before"]);
    assertEquals(await titles(`organizationId=${two.id}`), ["After"]);
    assertEquals(await titles(`contactId=${contact.id}`), ["After", "Before"]);
    const { jobs } = (await user.get(`/contacts/${contact.id}`)).body;
    assertEquals(jobs.map((j: { organizationName: string; position: string }) => [j.organizationName, j.position]), [["Two", "Director"], ["One", "Buyer"]]);
    const people = (await user.get(`/organizations/${one.id}`)).body.contacts;
    assertEquals([people[0].former, people[0].position], [true, "Buyer"]);
  });

  await t.step("empty values clear fields", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const org = (await user.post("/organizations", { name: "Acme" })).body;
    const contact = (await user.post("/contacts", { lastName: "Doe", organizationId: org.id, birthday: "1990-01-15" })).body;
    assertEquals(contact.birthday, "1990-01-15");
    const cleared = (await user.put(`/contacts/${contact.id}`, { birthday: "", organizationId: null })).body;
    assertEquals([cleared.birthday, cleared.organizationId], [null, null]);
    assertEquals((await user.put(`/contacts/${contact.id}`, { lastName: "" })).status, 400);
    assertEquals((await user.put(`/contacts/${contact.id}`, {})).body.code, "nothing_to_update");
  });

  await t.step("warns about duplicates by email, phone and name at the same company", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const org = (await user.post("/organizations", { name: "Acme" })).body;
    await user.post("/contacts", { firstName: "Zoé", lastName: "Martin", email: "zoe@x.fr", phone: "06 12 34 56 78", organizationId: org.id });
    const reason = async (body: Record<string, unknown>) => {
      const res = await user.post("/contacts", body);
      return res.status === 409 ? res.body.details.duplicates[0].reason : res.status;
    };
    assertEquals(await reason({ lastName: "X", email: "ZOE@x.fr" }), "email");
    assertEquals(await reason({ lastName: "X", phone: "+33612345678" }), "phone");
    assertEquals(await reason({ firstName: "Zoe", lastName: "Martins", organizationId: org.id }), "name");
    assertEquals(await reason({ firstName: "Zoé", lastName: "Martin", email: "other@x.fr" }), 201);
  });

  await t.step("personal contacts: keeping in touch", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const other = await createUser("b@x.fr");
    const never = (await user.post("/contacts", { firstName: "Never", category: "personal", checkInFrequencyDays: 30 })).body;
    const recent = (await user.post("/contacts", { firstName: "Recent", category: "personal", checkInFrequencyDays: 30 })).body;
    await user.post("/contacts", { firstName: "NoCadence", category: "personal" });
    assertEquals((await other.patch(`/contacts/${recent.id}/log-contact`)).status, 404);
    assertExists((await user.patch(`/contacts/${recent.id}/log-contact`)).body.lastContactedAt);
    assertEquals((await user.get("/contacts/overdue-check-ins")).body.map((c: { id: number }) => c.id), [never.id]);
  });
});

Deno.test("prospecting rules", async (t) => {
  await t.step("professionals can be contacted until they object", async () => {
    await resetDb();
    const manager = await createUser("m@x.fr", "manager");
    const member = await createUser("a@x.fr");
    const pro = (await manager.post("/contacts", { lastName: "Pro", email: "pro@x.fr", phone: "0612345678" })).body;
    assertEquals([pro.emailPermission, pro.phonePermission], ["allowed", "allowed"]);
    // Anyone who hears it can record an objection, even on a colleague's contact.
    const after = await member.post(`/contacts/${pro.id}/permissions`, { channel: "email", status: "objected" });
    assertEquals([after.status, after.body.emailPermission, after.body.phonePermission], [201, "objected", "allowed"]);
    assertEquals((await member.post(`/contacts/${pro.id}/permissions`, { channel: "email", status: "consented" })).status, 403);
    const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
    assertEquals(decode((await manager.get("/contacts/export?reachableBy=email")).body).includes("pro@x.fr"), false);
    assertEquals(decode((await manager.get("/contacts/export?reachableBy=phone")).body).includes("612345678"), true);
    assertEquals((await manager.get("/contacts/export")).status, 400);
    assertEquals((await member.get("/contacts/export?reachableBy=phone")).status, 403);
  });

  await t.step("consumers must agree, for a year at most by phone", async () => {
    await resetDb();
    const user = await createUser("m@x.fr", "manager");
    const person = (await user.post("/contacts", { lastName: "Part", phone: "0612345678", email: "p@x.fr", audience: "consumer" })).body;
    assertEquals([person.emailPermission, person.phonePermission], ["missing", "missing"]);
    const today = new Date().toISOString().slice(0, 10);
    await user.post(`/contacts/${person.id}/permissions`, { channel: "phone", status: "consented", source: "Salon", expiresOn: "2099-01-01" });
    const { permissions, phonePermission } = (await user.get(`/contacts/${person.id}`)).body;
    const limit = new Date(today);
    limit.setUTCFullYear(limit.getUTCFullYear() + 1);
    assertEquals([phonePermission, permissions[0].expiresOn], ["consented", limit.toISOString().slice(0, 10)]);
    await query("UPDATE contact_permissions SET expires_on = CURRENT_DATE - 1");
    assertEquals((await user.get(`/contacts/${person.id}`)).body.phonePermission, "expired");
    assertEquals((await user.post(`/contacts/${person.id}/permissions`, { channel: "phone", status: "consented", decidedOn: "2099-01-01" })).body.code, "date_in_future");
  });

  await t.step("an objection survives erasure and comes back with an import", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const person = (await admin.post("/contacts", { lastName: "Non", email: "non@x.fr", phone: "06 12 34 56 78" })).body;
    await admin.post(`/contacts/${person.id}/permissions`, { channel: "email", status: "objected" });
    await admin.post(`/contacts/${person.id}/permissions`, { channel: "phone", status: "objected" });
    await admin.post("/activities", { type: "call", subject: "Parlé à Non", completed: true, contactId: person.id });
    const data = (await admin.get(`/contacts/${person.id}/personal-data`)).body;
    assertEquals([data.person.email, data.activities.length, data.permissions.length], ["non@x.fr", 1, 2]);
    assertEquals((await admin.post(`/contacts/${person.id}/erase`, { mode: "delete" })).status, 200);
    const log = JSON.stringify((await admin.get("/admin/audit?limit=100")).body.entries);
    assertEquals(/non@x|"Non"|Parlé/.test(log), false, log);
    const res = await admin.post("/imports", {
      kind: "contacts", category: "professional", createOrganizations: false,
      rows: [{ firstName: "", lastName: "Non", email: "NON@x.fr", phone: "+33612345678" }],
    });
    assertEquals(res.body.objections, 2);
    const [back] = (await admin.get("/contacts")).body.contacts;
    assertEquals([back.emailPermission, back.phonePermission], ["objected", "objected"]);
  });

  await t.step("anonymising keeps dates but no text", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const person = (await admin.post("/contacts", { firstName: "Zoé", lastName: "Martin", email: "z@x.fr", notes: "secret", birthday: "1990-01-01" })).body;
    await admin.post("/activities", { type: "call", subject: "secret", completed: true, contactId: person.id });
    await admin.post(`/contacts/${person.id}/erase`, { mode: "anonymise" });
    const after = (await admin.get(`/contacts/${person.id}`)).body;
    assertEquals([after.firstName, after.lastName, after.email, after.notes, after.birthday], ["", "Erased person", null, null, null]);
    const [activity] = (await admin.get("/activities")).body.activities;
    assertEquals([activity.type, activity.subject, activity.completed], ["call", "", true]);
  });

  await t.step("the retention list counts exchanges that came from the person", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const add = async (name: string, organizationId?: number) =>
      (await admin.post("/contacts", { lastName: name, email: `${name}@x.fr`, organizationId, allowDuplicate: true })).body.id as number;
    const customer = (await admin.post("/organizations", { name: "Client", type: "customer" })).body.id;
    const silent = await add("silent");
    const wrote = await add("wrote");
    const called = await add("called");
    const client = await add("client", customer);
    const dealing = await add("dealing");
    await admin.post("/deals", { title: "x", contactId: dealing });
    await query("UPDATE contacts SET created_at = NOW() - INTERVAL '4 years'");
    await add("recent");
    await admin.post("/activities", { type: "email", subject: "x", completed: true, direction: "in", contactId: wrote });
    await admin.post("/activities", { type: "call", subject: "x", completed: true, direction: "out", contactId: called });
    const due = (await admin.get("/privacy/retention")).body;
    assertEquals(due.people.map((p: { id: number }) => p.id).toSorted(), [silent, called].toSorted());
    assertEquals((await admin.post("/privacy/retention", { ids: [client], mode: "delete" })).body.code, "list_changed");
    assertEquals((await admin.post("/privacy/retention", { ids: [silent], mode: "delete" })).body.erased, 1);
    assertEquals((await admin.get("/privacy/retention")).body.total, 1);
  });
  await pool.end();
});
