import { assertEquals, assertThrows } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { contactsFromTable, contactTable, decodeText, ImportFileError, parseContactsFile } from "../src/utils/importContacts.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser } from "./_helpers/users.ts";

function file(content: string | Uint8Array, kind: string, extra: Record<string, string> = {}) {
  const form = new FormData();
  form.set("file", new Blob([content as BlobPart]), "file");
  form.set("kind", kind);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
}

const card = (...lines: string[]) => ["BEGIN:VCARD", ...lines, "END:VCARD", ""].join("\r\n");

Deno.test("parse Apple vCard", () => {
  const { contacts, skipped } = parseContactsFile(
    card(
      "VERSION:3.0",
      "N:Martin;Zoé;;;",
      "FN:Zoé Martin",
      "ORG:Smith\\, Inc;Sales",
      "item1.EMAIL;type=INTERNET:Zoe@Example.com",
      "item1.X-ABLabel:Perso",
      "TEL;type=HOME;type=VOICE:01 11 11 11 11",
      "TEL;type=CELL;type=pref:+33 6 12 34 56 78",
      "item2.ADR;type=HOME:;;1 rue X;Paris;;75001;France",
      "NOTE:line one\\nline",
      "  two",
      "BDAY;X-APPLE-OMIT-YEAR=1604:1604-04-12",
      "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ",
      " SkZJRg==",
    ) + card("FN:Acme", "N:;;;;", "ORG:Acme;", "X-ABShowAs:COMPANY") + card("N:;;;;", "FN:", "TEL:123456"),
  );
  assertEquals(skipped, 1);
  assertEquals(contacts.length, 2);
  assertEquals(contacts[0].firstName, "Zoé");
  assertEquals(contacts[0].organization, "Smith, Inc");
  assertEquals(contacts[0].email, "zoe@example.com");
  assertEquals(contacts[0].phone, "+33 6 12 34 56 78");
  assertEquals(contacts[0].birthday, undefined);
  assertEquals(
    contacts[0].notes,
    "Address: 1 rue X, Paris, 75001, France\nline one\nline two\nOther phones: 01 11 11 11 11\nBirthday: 12 April",
  );
  assertEquals([contacts[1].firstName, contacts[1].lastName, contacts[1].organization], ["Acme", "", undefined]);
});

Deno.test("parse Android vCard 2.1 with quoted-printable", () => {
  const { contacts } = parseContactsFile(card(
    "VERSION:2.1",
    "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Lef=C3=A8vre;Ren=C3=",
    "=A9;;;",
    "TEL;CELL;PREF:0612345678",
    "BDAY:1990-01-15",
  ));
  assertEquals(contacts[0].firstName, "René");
  assertEquals(contacts[0].lastName, "Lefèvre");
  assertEquals(contacts[0].phone, "0612345678");
  assertEquals(contacts[0].birthday, "1990-01-15");
});

Deno.test("parse LinkedIn CSV", () => {
  const { contacts } = parseContactsFile(
    `Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing, see ""settings""."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Ada,"Lovelace, PhD",https://www.linkedin.com/in/ada,,Analytical,"Engineer, Lead",12 Jan 2024
`,
  );
  assertEquals(contacts, [{
    ...contacts[0],
    firstName: "Ada",
    lastName: "Lovelace, PhD",
    email: undefined,
    organization: "Analytical",
    position: "Engineer, Lead",
    notes: "https://www.linkedin.com/in/ada\nConnected on LinkedIn: 12 Jan 2024",
  }]);
});

Deno.test("parse Google and Outlook CSV", () => {
  const google = parseContactsFile(
    `First Name,Middle Name,Last Name,Organization Name,Organization Title,Birthday,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value
Ana,,,Acme,CEO,--04-12,Friends ::: * myContacts,Work,a@b.com ::: c@d.com,Mobile,0612345678
`,
  ).contacts[0];
  assertEquals([google.firstName, google.lastName, google.email], ["Ana", "", "a@b.com"]);
  assertEquals([google.organization, google.position, google.phone], ["Acme", "CEO", "0612345678"]);
  assertEquals(google.tags, ["Friends"]);
  assertEquals(google.notes, "Other emails: c@d.com\nBirthday: 12 April");

  const outlook = parseContactsFile(
    `Title;First Name;Last Name;Job Title;E-mail Address;Mobile Phone\nMr;Bo;Li;Dev;bo@x.com;0700000000\n`,
  ).contacts[0];
  assertEquals([outlook.position, outlook.email, outlook.phone], ["Dev", "bo@x.com", "0700000000"]);
});

Deno.test("an invalid email is kept as a note", () => {
  const { contacts } = parseContactsFile("Name,Email\nAna B,a..b@x.com\n");
  assertEquals([contacts[0].email, contacts[0].notes], [undefined, "Other emails: a..b@x.com"]);
});

Deno.test("decode Windows-1252, reject unrelated files", () => {
  assertEquals(decodeText(new Uint8Array([0x5a, 0x6f, 0xe9])), "Zoé");
  assertThrows(() => parseContactsFile("foo,bar\n1,2\n"), ImportFileError);
  assertThrows(() => parseContactsFile(""), ImportFileError);
});

Deno.test("parse a French semicolon file", () => {
  const table = contactTable.fromCsv(
    "Nom;Prénom;Société;Fonction;Courriel;Téléphone portable;Date de naissance\nLefèvre;René;Brumeval;Gérant;rene@x.fr;06 12 34 56 78;15/01/1990\n",
  )!;
  const [{ line, contact }] = contactsFromTable(table);
  assertEquals(line, 2);
  assertEquals(
    [contact!.firstName, contact!.lastName, contact!.organization, contact!.position, contact!.birthday],
    ["René", "Lefèvre", "Brumeval", "Gérant", "1990-01-15"],
  );
});

Deno.test("imports", async (t) => {
  await t.step("require an account that can write", async () => {
    await resetDb();
    assertEquals((await client().post("/imports/preview", file(card("FN:A B"), "contacts"))).status, 401);
    const reader = await createUser("reader@example.com", "reader");
    assertEquals((await reader.post("/imports/preview", file(card("FN:A B"), "contacts"))).status, 403);
  });

  await t.step("preview flags duplicates and saves nothing", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const other = await createUser("other@example.com");
    await user.post("/contacts", { firstName: "Jane", lastName: "Doe", phone: "06 12 34 56 78" });
    await other.post("/contacts", { firstName: "Secret", lastName: "Friend", category: "personal" });
    const { status, body } = await user.post(
      "/imports/preview",
      file(
        card("FN:J D", "TEL:+33612345678") + card("FN:jane doe") + card("FN:Secret Friend") +
          card("FN:New One", "EMAIL:n@x.com") + card("FN:New Two", "EMAIL:N@x.com"),
        "contacts",
      ),
    );
    assertEquals(status, 200);
    assertEquals(
      body.rows.map((r: { duplicate: { reason: string; name: string } | null }) => r.duplicate && [r.duplicate.reason, r.duplicate.name]),
      [["phone", "Jane Doe"], ["name", "Jane Doe"], null, null, ["email", "New One"]],
    );
    assertEquals((await user.get("/contacts")).body.pagination.total, 1);
    assertEquals((await user.post("/imports/preview", file("hello", "contacts"))).body.code, "unreadable_file");
  });

  await t.step("columns can be matched by hand", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const text = "Interlocuteur;Joignable au\nZoé Martin;0612345678\n";
    const { body } = await user.post(
      "/imports/preview",
      file(text, "contacts", { mapping: JSON.stringify(["fullName", "phone"]) }),
    );
    assertEquals(body.columns.map((c: { header: string }) => c.header), ["Interlocuteur", "Joignable au"]);
    const { firstName, lastName, phone } = body.rows[0].values;
    assertEquals([firstName, lastName, phone], ["Zoé", "Martin", "0612345678"]);
  });

  await t.step("companies: reports bad values by line and keeps them in the notes", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const { body } = await user.post(
      "/imports/preview",
      file(
        "Raison sociale;SIRET;Courriel;Ville;Type\nBrumeval;123 456 789 00012;faux;Nantes;Client\n;;;Lyon;\n",
        "organizations",
      ),
    );
    assertEquals(body.rows.length, 1);
    assertEquals(body.rows[0].values.siren, "123456789");
    assertEquals(body.rows[0].values.type, "customer");
    assertEquals(body.rows[0].issues, [{ field: "email", code: "invalid_email", value: "faux" }]);
    assertEquals(body.rows[0].values.notes, "Courriel: faux");
    assertEquals(body.unusable, [{ line: 3, issues: [{ field: "name", code: "missing_name" }] }]);

    const saved = await user.post("/imports", { kind: "organizations", rows: [body.rows[0].values] });
    assertEquals(saved.status, 201);
    const { organizations } = (await user.get("/organizations")).body;
    assertEquals([organizations[0].name, organizations[0].siren], ["Brumeval", "123456789"]);
    const again = await user.post("/imports/preview", file("Nom;Siren\nAutre;123456789\n", "organizations"));
    assertEquals(again.body.rows[0].duplicate.reason, "siren");
  });

  await t.step("import links, creates and reuses companies", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const acme = (await user.post("/organizations", { name: "Acme" })).body;
    const res = await user.post("/imports", {
      kind: "contacts",
      category: "professional",
      createOrganizations: true,
      rows: [
        { firstName: "A", lastName: "", organization: "ACME", tags: ["x", 'q"{,}', "x"], birthday: "1990-01-15" },
        { firstName: "B", lastName: "Bee", organization: "Newco" },
        { firstName: "C", lastName: "Cee", organization: "newco" },
      ],
    });
    assertEquals([res.status, res.body.imported, res.body.organizationsCreated], [201, 3, 1]);
    const { contacts } = (await user.get("/contacts")).body;
    // deno-lint-ignore no-explicit-any
    const byName: Record<string, any> = Object.fromEntries(contacts.map((c: { lastName: string }) => [c.lastName, c]));
    assertEquals([byName.A.organizationId, byName.A.birthday], [acme.id, "1990-01-15"]);
    assertEquals(byName.A.tags.toSorted(), ['q"{,}', "x"]);
    assertEquals(byName.Bee.organizationName, "Newco");
    assertEquals(byName.Cee.organizationId, byName.Bee.organizationId);
  });

  await t.step("without creating companies, keeps the company as a note", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    await user.post("/imports", {
      kind: "contacts",
      category: "personal",
      createOrganizations: false,
      rows: [{ firstName: "A", lastName: "", organization: "Acme", notes: "hi" }],
    });
    assertEquals((await user.get("/contacts?category=personal")).body.contacts[0].notes, "hi\nCompany: Acme");
    assertEquals((await user.get("/organizations")).body.pagination.total, 0);
  });

  await t.step("undo removes untouched records and keeps the ones someone worked on", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const other = await createUser("other@example.com");
    const { batchId } = (await user.post("/imports", {
      kind: "contacts",
      category: "professional",
      createOrganizations: true,
      rows: [{ firstName: "A", lastName: "Aa", organization: "One" }, { firstName: "B", lastName: "Bb", organization: "Two" }],
    })).body;
    const [kept] = (await user.get("/contacts?search=Aa")).body.contacts;
    await other.post("/activities", { type: "note", description: "Met", contactId: kept.id });
    assertEquals((await other.post(`/imports/${batchId}/undo`)).status, 403);
    assertEquals((await user.post(`/imports/${batchId}/undo`)).body, { removed: 2, kept: 2 });
    assertEquals((await user.get("/contacts")).body.contacts.map((c: { id: number }) => c.id), [kept.id]);
    assertEquals((await user.post(`/imports/${batchId}/undo`)).body.code, "already_undone");
  });

  await t.step("undo is refused after 7 days", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const { batchId } = (await user.post("/imports", { kind: "organizations", rows: [{ name: "Old" }] })).body;
    await query("UPDATE import_batches SET created_at = NOW() - INTERVAL '8 days'");
    assertEquals((await user.post(`/imports/${batchId}/undo`)).body.code, "too_late");
  });

  await t.step("sample data comes and goes in one step", async () => {
    await resetDb();
    const admin = await createUser("admin@example.com", "admin");
    assertEquals((await admin.post("/system/sample")).status, 201);
    assertEquals((await admin.post("/system/sample")).body.code, "workspace_not_empty");
    assertEquals((await admin.get("/organizations")).body.pagination.total, 5);
    const [batch] = (await admin.get("/imports")).body;
    assertEquals(batch.kind, "sample");
    assertEquals((await admin.post(`/imports/${batch.id}/undo`)).status, 200);
    for (const list of ["organizations", "contacts", "deals", "activities"]) {
      assertEquals((await admin.get(`/${list}`)).body.pagination.total, 0, list);
    }
  });

  await t.step("large imports page without repeats", async () => {
    await resetDb();
    const user = await createUser("owner@example.com");
    const rows = Array.from({ length: 2000 }, (_, i) => ({ firstName: `P${i}`, lastName: "" }));
    const res = await user.post("/imports", { kind: "contacts", category: "professional", createOrganizations: true, rows });
    assertEquals(res.body.imported, 2000);
    const ids = new Set<number>();
    for (let page = 1; page <= 20; page++) {
      for (const c of (await user.get(`/contacts?limit=100&page=${page}`)).body.contacts) ids.add(c.id);
    }
    assertEquals(ids.size, 2000);
  });

  await pool.end();
});
