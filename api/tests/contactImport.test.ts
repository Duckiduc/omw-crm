import { assertEquals, assertThrows } from "@std/assert";
import app from "../src/app.ts";
import { pool } from "../src/db/client.ts";
import { decodeText, ImportFileError, parseContactsFile } from "../src/utils/importContacts.ts";
import { resetDb } from "./_helpers/testDb.ts";

async function registerUser(email: string): Promise<string> {
  const res = await app.request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "password123", firstName: "T", lastName: "U" }),
  });
  await res.body?.cancel();
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

function preview(cookie: string, text: string) {
  const form = new FormData();
  form.set("file", new Blob([text]), "contacts.vcf");
  return app.request("/api/contacts/import/preview", {
    method: "POST",
    headers: { Cookie: cookie },
    body: form,
  });
}

function post(path: string, cookie: string, body: unknown) {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

async function get(path: string, cookie: string) {
  return await (await app.request(path, { headers: { Cookie: cookie } })).json();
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

Deno.test("contact import endpoints", async (t) => {
  await t.step("requires authentication", async () => {
    await resetDb();
    assertEquals((await preview("", card("FN:A B"))).status, 401);
    assertEquals((await post("/api/contacts/import", "", {})).status, 401);
  });

  await t.step("preview flags duplicates and saves nothing", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    await (await post("/api/contacts", cookie, { firstName: "Jane", lastName: "Doe", phone: "06 12 34 56 78" })).json();
    await (await post("/api/contacts", other, { firstName: "Private", lastName: "Person" })).json();

    const res = await preview(
      cookie,
      card("FN:J D", "TEL:+33612345678") + card("FN:jane doe") + card("FN:Private Person") +
        card("FN:New One", "EMAIL:n@x.com") + card("FN:New Two", "EMAIL:N@x.com"),
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.contacts.map((c: { duplicate: string | null }) => c.duplicate), [
      "Same phone as Jane Doe in your contacts",
      "Same name as Jane Doe in your contacts",
      null,
      null,
      "Same email as New One in this file",
    ]);
    assertEquals((await get("/api/contacts", cookie)).pagination.total, 1);

    const bad = await preview(cookie, "hello");
    assertEquals(bad.status, 400);
    await bad.body?.cancel();
  });

  await t.step("import links, creates and reuses organizations", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const acme = await (await post("/api/organizations", cookie, { name: "Acme" })).json();

    const res = await post("/api/contacts/import", cookie, {
      category: "professional",
      createOrganizations: true,
      contacts: [
        { firstName: "A", lastName: "", organization: "ACME", tags: ["x", 'q"{,}', "x"], birthday: "1990-01-15" },
        { firstName: "B", lastName: "Bee", organization: "Newco" },
        { firstName: "C", lastName: "Cee", organization: "newco" },
      ],
    });
    assertEquals(res.status, 201);
    assertEquals(await res.json(), { imported: 3, organizationsCreated: 1 });

    const { contacts } = await get("/api/contacts", cookie);
    const byName = Object.fromEntries(contacts.map((c: { firstName: string }) => [c.firstName, c]));
    assertEquals(byName.A.organizationId, acme.id);
    assertEquals(byName.A.tags, ["x", 'q"{,}']);
    assertEquals(byName.A.birthday, "1990-01-15");
    assertEquals(byName.B.organizationName, "Newco");
    assertEquals(byName.C.organizationId, byName.B.organizationId);
  });

  await t.step("without creating organizations, keeps the company as a note", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const res = await post("/api/contacts/import", cookie, {
      category: "personal",
      createOrganizations: false,
      contacts: [{ firstName: "A", lastName: "", organization: "Acme", notes: "hi" }],
    });
    assertEquals(await res.json(), { imported: 1, organizationsCreated: 0 });
    const { contacts } = await get("/api/contacts?category=personal", cookie);
    assertEquals(contacts[0].notes, "hi\nCompany: Acme");
    assertEquals((await get("/api/organizations", cookie)).pagination.total, 0);
  });

  await t.step("large imports page without repeats", async () => {
    await resetDb();
    const cookie = await registerUser("owner@example.com");
    const contacts = Array.from({ length: 2000 }, (_, i) => ({ firstName: `P${i}`, lastName: "" }));
    const res = await post("/api/contacts/import", cookie, {
      category: "professional",
      createOrganizations: true,
      contacts,
    });
    assertEquals((await res.json()).imported, 2000);
    const ids = new Set<number>();
    for (let page = 1; page <= 20; page++) {
      for (const c of (await get(`/api/contacts?limit=100&page=${page}`, cookie)).contacts) ids.add(c.id);
    }
    assertEquals(ids.size, 2000);
  });

  await pool.end();
});
