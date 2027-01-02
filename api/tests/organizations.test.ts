import { assertEquals } from "@std/assert";
import { pool } from "../src/db/client.ts";
import { lookupCompanies, toMatch, vatFromSiren } from "../src/utils/companyLookup.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser } from "./_helpers/users.ts";

Deno.test("companies", async (t) => {
  await t.step("require signing in", async () => {
    await resetDb();
    assertEquals((await client().get("/organizations")).status, 401);
  });

  await t.step("create, list, read and change", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    const created = await user.post("/organizations", { name: "Brumeval", siren: "123 456 789", email: "", type: "customer", city: "Nantes" });
    assertEquals([created.status, created.body.siren, created.body.email], [201, "123456789", null]);
    assertEquals(typeof created.body.customerSince, "string");
    await user.post("/contacts", { firstName: "Inès", lastName: "Brumeval", organizationId: created.body.id });
    await user.post("/deals", { title: "Portail", value: 1200.5, organizationId: created.body.id });
    const [listed] = (await user.get("/organizations")).body.organizations;
    assertEquals([listed.contactCount, listed.dealCount, listed.ownerName], [1, 1, "a Test"]);
    const detail = (await user.get(`/organizations/${created.body.id}`)).body;
    assertEquals(detail.contacts[0].name, "Inès Brumeval");
    assertEquals(detail.openDeals, [{ currency: "EUR", value: 1200.5, count: 1 }]);
    const former = await user.put(`/organizations/${created.body.id}`, { type: "former_customer" });
    assertEquals(typeof former.body.customerUntil, "string");
    assertEquals((await user.delete(`/organizations/${created.body.id}`)).status, 200);
    assertEquals((await user.get("/contacts")).body.contacts[0].organizationId, null);
  });

  await t.step("rejects bad values", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    for (const bad of [{ name: "" }, { name: "A", website: "javascript:alert(1)" }, { name: "A", siren: "12" }, { name: "A", email: "x" }]) {
      assertEquals((await user.post("/organizations", bad)).status, 400, JSON.stringify(bad));
    }
    assertEquals((await user.get("/organizations/abc")).status, 404);
  });

  await t.step("search ignores accents, capitals and phone formatting", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    await user.post("/organizations", { name: "Société Générale d'Électricité", city: "Orléans", phone: "+33 2 38 00 11 22" });
    await user.post("/organizations", { name: "Autre", phone: "01 99 00 00 00" });
    for (const text of ["electricite orleans", "SOCIÉTÉ", "02 38 00 11", "0238001122", "+33238001122", "38.00.11"]) {
      assertEquals((await user.get(`/organizations?search=${encodeURIComponent(text)}`)).body.pagination.total, 1, text);
      assertEquals((await user.get(`/search?q=${encodeURIComponent(text)}`)).body.organizations.length, 1, text);
    }
    assertEquals((await user.get("/organizations?search=%25")).body.pagination.total, 0);
  });

  await t.step("warns about likely duplicates, and can be overruled", async () => {
    await resetDb();
    const user = await createUser("a@x.fr");
    await user.post("/organizations", { name: "Menuiserie Brumeval", siren: "123456789", city: "Nantes", phone: "02 40 11 22 33" });
    const reason = async (body: Record<string, unknown>) => {
      const res = await user.post("/organizations", body);
      return res.status === 409 ? res.body.details.duplicates[0].reason : res.status;
    };
    assertEquals(await reason({ name: "X", siren: "123456789" }), "siren");
    assertEquals(await reason({ name: "X", phone: "+33240112233" }), "phone");
    assertEquals(await reason({ name: "Menuiserie Brumevale", city: "NANTES" }), "name");
    assertEquals(await reason({ name: "menuiserie brumeval" }), "name");
    assertEquals(await reason({ name: "Menuiserie Brumeval", city: "Lyon" }), 201);
    assertEquals(await reason({ name: "X", siren: "123456789", allowDuplicate: true }), 201);
  });

  await t.step("duplicates never reveal a private company", async () => {
    await resetDb();
    const [a, b] = [await createUser("a@x.fr"), await createUser("b@x.fr")];
    await a.post("/organizations", { name: "Secret", siren: "123456789", isPrivate: true });
    assertEquals((await b.post("/organizations", { name: "Secret", siren: "123456789" })).status, 201);
  });
  await pool.end();
});

Deno.test("company register", async (t) => {
  const result = {
    nom_complet: "BRUMEVAL (ATELIER)", nom_raison_sociale: "BRUMEVAL", siren: "732829320", etat_administratif: "A",
    activite_principale: "43.32A",
    siege: { siret: "73282932000074", numero_voie: "4", type_voie: "RUE", libelle_voie: "DU PORT", code_postal: "44000", libelle_commune: "NANTES" },
  };
  await t.step("reads an answer", () => {
    assertEquals(vatFromSiren("732829320"), "FR44732829320");
    const match = toMatch(result);
    assertEquals([match.legalName, match.address, match.city, match.closed], ["BRUMEVAL", "4 RUE DU PORT", "NANTES", false]);
  });
  await t.step("searches a SIRET by its SIREN and remembers the answer", async () => {
    const asked: string[] = [];
    const fake = ((url: string) => {
      asked.push(new URL(url).searchParams.get("q")!);
      return Promise.resolve(Response.json({ results: [result] }));
    }) as typeof fetch;
    assertEquals((await lookupCompanies("732 829 320 00074", fake))?.length, 1);
    await lookupCompanies("732829320", fake);
    assertEquals(asked, ["732829320"]);
  });
  await t.step("gives up quietly when the register fails", async () => {
    assertEquals(await lookupCompanies("panne", () => Promise.reject(new Error("down"))), null);
    assertEquals(await lookupCompanies("panne", () => Promise.resolve(new Response("", { status: 503 }))), null);
  });
  await t.step("never makes more than 7 calls a second", async () => {
    let calls = 0;
    const fake = (() => (calls++, Promise.resolve(Response.json({ results: [] })))) as unknown as typeof fetch;
    await Promise.all(Array.from({ length: 20 }, (_, i) => lookupCompanies(`nom ${i}`, fake)));
    assertEquals(calls <= 7, true);
  });
});
