import { assertEquals } from "@std/assert";
import { pool } from "../src/db/client.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { createUser } from "./_helpers/users.ts";

Deno.test("merging", async (t) => {
  await t.step("contacts: chosen values win, gaps are filled, history and objections are kept", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const org = (await user.post("/organizations", { name: "Acme" })).body;
    const keep = (await user.post("/contacts", { firstName: "Zoé", lastName: "Martin", email: "old@x.fr", notes: "one", tags: ["a"], organizationId: org.id })).body;
    const gone = (await user.post("/contacts", { firstName: "Zoe", lastName: "Martin", email: "new@x.fr", phone: "0612345678", notes: "two", tags: ["a", "b"], birthday: "1990-01-02", organizationId: org.id, allowDuplicate: true })).body;
    await user.post("/activities", { type: "call", subject: "K", completed: true, contactId: keep.id });
    await user.post("/activities", { type: "call", subject: "G", completed: true, contactId: gone.id });
    const deal = (await user.post("/deals", { title: "D", contactId: gone.id })).body;
    await user.post(`/contacts/${gone.id}/permissions`, { channel: "email", status: "objected" });
    await user.post(`/contacts/${keep.id}/permissions`, { channel: "email", status: "consented" });
    const res = await user.post("/merge/contacts", { keepId: keep.id, removeId: gone.id, takeFromRemoved: ["email"] });
    assertEquals([res.status, res.body.id], [200, keep.id]);
    const merged = (await user.get(`/contacts/${keep.id}`)).body;
    assertEquals([merged.firstName, merged.email, merged.phone, merged.birthday, merged.notes], ["Zoé", "new@x.fr", "0612345678", "1990-01-02", "one\ntwo"]);
    assertEquals([merged.tags.toSorted(), merged.emailPermission, merged.jobs.length], [["a", "b"], "objected", 1]);
    const history = (await user.get(`/history?contactId=${keep.id}&kind=call`)).body.entries;
    assertEquals(history.map((e: { title: string }) => e.title).toSorted(), ["G", "K"]);
    assertEquals((await user.get(`/deals/${deal.id}`)).body.contact_id, keep.id);
    assertEquals((await user.get(`/contacts/${gone.id}`)).status, 404);
  });

  await t.step("companies: people, deals and history move over", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const keep = (await user.post("/organizations", { name: "Acme" })).body;
    const gone = (await user.post("/organizations", { name: "ACME SAS", siren: "123456789", type: "customer", isPrivate: true })).body;
    const contact = (await user.post("/contacts", { lastName: "Doe", organizationId: gone.id })).body;
    await user.post("/deals", { title: "D", organizationId: gone.id });
    assertEquals((await user.post("/merge/organizations", { keepId: keep.id, removeId: gone.id, takeFromRemoved: ["type"] })).status, 200);
    const merged = (await user.get(`/organizations/${keep.id}`)).body;
    assertEquals([merged.name, merged.siren, merged.type, merged.isPrivate], ["Acme", "123456789", "customer", true]);
    assertEquals([merged.contacts[0].id, merged.deals.length], [contact.id, 1]);
  });

  await t.step("needs the right to edit both", async () => {
    await resetDb();
    const [a, b] = [await createUser("a@x.fr"), await createUser("b@x.fr")];
    const mine = (await a.post("/organizations", { name: "One" })).body;
    const theirs = (await b.post("/organizations", { name: "Two" })).body;
    assertEquals((await a.post("/merge/organizations", { keepId: mine.id, removeId: theirs.id })).status, 403);
    assertEquals((await a.post("/merge/organizations", { keepId: mine.id, removeId: mine.id })).status, 400);
  });
  await pool.end();
});
