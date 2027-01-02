/**
 * Fills a demo account with sample data for local development.
 *
 * Everything belongs to two demo users, which are deleted and recreated on each
 * run. Other accounts are never touched. Dates are relative to today.
 */
import { env } from "../config/env.ts";
import { hashPassword } from "../utils/password.ts";
import { pool, type TxQuery, withTransaction } from "./client.ts";
import { seedDealStagesForUser } from "./seedDefaults.ts";

const DEMO_EMAIL = "demo@omwcrm.local";
const COLLEAGUE_EMAIL = "demo-colleague@omwcrm.local";
const DEMO_PASSWORD = "demo1234";

/** Calendar day relative to today, as YYYY-MM-DD. */
function day(offset: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset)).toISOString().slice(0, 10);
}

/** A date `years` ago whose anniversary falls `offset` days from today. */
function anniversary(years: number, offset: number): string {
  const date = new Date(`${day(offset)}T00:00:00Z`);
  // 29 February would roll over in other years.
  if (date.getUTCMonth() === 1 && date.getUTCDate() === 29) date.setUTCDate(28);
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.toISOString().slice(0, 10);
}

const ORGANIZATIONS = [
  { name: "Fjordlight Energy", industry: "Renewable energy", domain: "fjordlight.example", phone: "+47 55 01 02 03", address: "Bryggen 12, Bergen", notes: "Expanding into Sweden next year." },
  { name: "Maison Verdier", industry: "Hospitality", domain: "maisonverdier.example", phone: "+33 1 55 01 02 03", address: "8 rue des Lilas, Paris", notes: "Three hotels, one shared booking team." },
  { name: "Northbound Logistics", industry: "Logistics", domain: "northbound.example", phone: "+49 30 5550102", address: "Hafenstrasse 40, Hamburg", notes: null },
  { name: "Kestrel Health", industry: "Healthcare", domain: "kestrelhealth.example", phone: "+44 20 7946 0102", address: "21 Marsh Lane, London", notes: "Security review needed before any contract." },
  { name: "Studio Okapi", industry: "Design", domain: "studiookapi.example", phone: null, address: "Rue Haute 77, Brussels", notes: null },
  { name: "Tidewater Foods", industry: "Food production", domain: "tidewaterfoods.example", phone: "+1 555 010 0199", address: "400 Pier Road, Portland", notes: "Prefers calls in the afternoon, European time." },
];

type Status = "hot" | "warm" | "cold" | "all_good";

interface Professional {
  name: [string, string];
  position: string;
  org: string;
  status: Status;
  tags: string[];
  lastContact: number | null;
}

const PROFESSIONALS: Professional[] = [
  { name: ["Ingrid", "Solberg"], position: "Head of Operations", org: "Fjordlight Energy", status: "hot", tags: ["decision maker", "nordics"], lastContact: -1 },
  { name: ["Mats", "Lindqvist"], position: "Procurement Lead", org: "Fjordlight Energy", status: "warm", tags: ["nordics"], lastContact: -8 },
  { name: ["Camille", "Verdier"], position: "Managing Director", org: "Maison Verdier", status: "hot", tags: ["decision maker", "vip"], lastContact: -3 },
  { name: ["Hugo", "Marchand"], position: "IT Manager", org: "Maison Verdier", status: "all_good", tags: ["technical"], lastContact: -12 },
  { name: ["Jonas", "Becker"], position: "Fleet Director", org: "Northbound Logistics", status: "warm", tags: ["trade fair"], lastContact: -15 },
  { name: ["Aylin", "Demir"], position: "Project Manager", org: "Northbound Logistics", status: "all_good", tags: [], lastContact: -5 },
  { name: ["Priya", "Raman"], position: "Chief Information Officer", org: "Kestrel Health", status: "hot", tags: ["decision maker", "security"], lastContact: -2 },
  { name: ["Owen", "Whitlock"], position: "Finance Partner", org: "Kestrel Health", status: "cold", tags: [], lastContact: -47 },
  { name: ["Lotte", "Janssens"], position: "Founder", org: "Studio Okapi", status: "all_good", tags: ["referral", "vip"], lastContact: -20 },
  { name: ["Marcus", "Reed"], position: "Supply Chain Manager", org: "Tidewater Foods", status: "cold", tags: ["newsletter"], lastContact: null },
];

interface Personal {
  name: [string, string];
  relationship: "family" | "friend" | "partner" | "acquaintance";
  birthday: string;
  howWeMet: string | null;
  lastContact: number | null;
  checkInDays: number | null;
  tags: string[];
}

const PERSONALS: Personal[] = [
  { name: ["Elise", "Moreau"], relationship: "partner", birthday: anniversary(34, 24), howWeMet: "At a friend's housewarming.", lastContact: 0, checkInDays: null, tags: [] },
  { name: ["Margaux", "Lefort"], relationship: "family", birthday: anniversary(61, 6), howWeMet: null, lastContact: -10, checkInDays: 7, tags: ["family"] },
  { name: ["Theo", "Lefort"], relationship: "family", birthday: anniversary(29, 140), howWeMet: null, lastContact: -4, checkInDays: 14, tags: ["family"] },
  { name: ["Nadia", "Haddad"], relationship: "friend", birthday: anniversary(33, 12), howWeMet: "First week of university.", lastContact: -45, checkInDays: 30, tags: ["university"] },
  { name: ["Samir", "Costa"], relationship: "friend", birthday: anniversary(35, 75), howWeMet: "Climbing gym.", lastContact: -6, checkInDays: 30, tags: ["climbing"] },
  { name: ["Freya", "Olsen"], relationship: "friend", birthday: anniversary(31, 210), howWeMet: "Neighbours in Copenhagen.", lastContact: null, checkInDays: 60, tags: ["copenhagen"] },
  { name: ["Bruno", "Keller"], relationship: "acquaintance", birthday: anniversary(42, 300), howWeMet: "Pottery class.", lastContact: -80, checkInDays: null, tags: [] },
];

interface Deal {
  title: string;
  value: number;
  stage: string;
  contact: string;
  org: string;
  close: number | null;
  probability: number;
  notes?: string;
}

// Several clients have deals in neighbouring stages, so the board draws lines between them.
const DEALS: Deal[] = [
  { title: "Wind farm reporting", value: 18500, stage: "Lead", contact: "Mats Lindqvist", org: "Fjordlight Energy", close: 45, probability: 15 },
  { title: "Spare parts portal", value: 9200, stage: "Lead", contact: "Marcus Reed", org: "Tidewater Foods", close: 60, probability: 10 },
  { title: "Brand site refresh", value: 6400, stage: "Lead", contact: "Lotte Janssens", org: "Studio Okapi", close: null, probability: 20 },
  { title: "Maintenance planning rollout", value: 42000, stage: "Qualified", contact: "Ingrid Solberg", org: "Fjordlight Energy", close: 28, probability: 40, notes: "Wants a pilot at one site first." },
  { title: "Driver app pilot", value: 15800, stage: "Qualified", contact: "Jonas Becker", org: "Northbound Logistics", close: -4, probability: 35, notes: "Waiting for a new date after their reorganisation." },
  { title: "Fleet tracking contract", value: 56000, stage: "Proposal", contact: "Aylin Demir", org: "Northbound Logistics", close: 16, probability: 55 },
  { title: "Guest messaging", value: 23500, stage: "Proposal", contact: "Hugo Marchand", org: "Maison Verdier", close: 9, probability: 60 },
  { title: "Booking system migration", value: 38000, stage: "Negotiation", contact: "Camille Verdier", org: "Maison Verdier", close: 5, probability: 80, notes: "Final price agreed, legal review in progress." },
  { title: "Patient intake platform", value: 74000, stage: "Negotiation", contact: "Priya Raman", org: "Kestrel Health", close: 20, probability: 70 },
  { title: "Studio support plan", value: 4800, stage: "Won", contact: "Lotte Janssens", org: "Studio Okapi", close: -18, probability: 100 },
  { title: "Onboarding workshops", value: 7500, stage: "Won", contact: "Aylin Demir", org: "Northbound Logistics", close: -33, probability: 100 },
  { title: "Finance dashboard", value: 21000, stage: "Lost", contact: "Owen Whitlock", org: "Kestrel Health", close: -25, probability: 0, notes: "Went with an in-house tool." },
];

interface Activity {
  type: "call" | "email" | "meeting" | "task" | "note";
  subject: string;
  due: number | null;
  done?: boolean;
  contact?: string;
  deal?: string;
  description?: string;
}

const ACTIVITIES: Activity[] = [
  { type: "call", subject: "Intro call with Aylin", due: -20, done: true, contact: "Aylin Demir" },
  { type: "meeting", subject: "Workshop day in Hamburg", due: -18, done: true, contact: "Aylin Demir", deal: "Onboarding workshops" },
  { type: "email", subject: "Send support plan contract", due: -17, done: true, contact: "Lotte Janssens", deal: "Studio support plan" },
  { type: "meeting", subject: "Requirements session", due: -11, done: true, contact: "Priya Raman", deal: "Patient intake platform" },
  { type: "task", subject: "Prepare migration estimate", due: -9, done: true, contact: "Camille Verdier", deal: "Booking system migration" },
  { type: "call", subject: "Agree a new pilot date", due: -6, contact: "Jonas Becker", deal: "Driver app pilot", description: "He asked to talk again once the new team is in place." },
  { type: "email", subject: "Answer security questionnaire", due: -2, contact: "Priya Raman", deal: "Patient intake platform", description: "Sections 4 and 7 are still open." },
  { type: "call", subject: "Price discussion", due: -3, done: true, contact: "Camille Verdier", deal: "Booking system migration" },
  { type: "email", subject: "Share pilot outline", due: -1, done: true, contact: "Ingrid Solberg", deal: "Maintenance planning rollout" },
  { type: "call", subject: "Check on legal review", due: 0, contact: "Camille Verdier", deal: "Booking system migration" },
  { type: "task", subject: "Update fleet tracking proposal", due: 0, contact: "Aylin Demir", deal: "Fleet tracking contract" },
  { type: "meeting", subject: "Guest messaging demo", due: 2, contact: "Hugo Marchand", deal: "Guest messaging" },
  { type: "email", subject: "Send pilot site checklist", due: 4, contact: "Ingrid Solberg", deal: "Maintenance planning rollout" },
  { type: "meeting", subject: "Contract walkthrough", due: 6, contact: "Priya Raman", deal: "Patient intake platform" },
  { type: "call", subject: "Quarterly catch-up", due: 11, contact: "Lotte Janssens" },
  { type: "task", subject: "Plan visit to Bergen", due: 15, contact: "Mats Lindqvist", deal: "Wind farm reporting" },
  { type: "task", subject: "Collect customer quotes for the website", due: null },
  { type: "task", subject: "Book a table for Margaux's birthday", due: 3, contact: "Margaux Lefort" },
  { type: "call", subject: "Call Nadia about the trip", due: 1, contact: "Nadia Haddad" },
];

const CONTACT_NOTES = [
  { contact: "Camille Verdier", title: "Rollout order", content: "Start with the smallest hotel, then the other two after the summer." },
  { contact: "Priya Raman", title: "Data hosting", content: "Data must stay in the UK. Asked for a written confirmation." },
  { contact: "Ingrid Solberg", title: null, content: "Mornings work best. Mats handles the paperwork." },
  { contact: "Nadia Haddad", title: "Trip idea", content: "Lisbon in spring, a long weekend." },
];

const IMPORTANT_DATES = [
  { contact: "Elise Moreau", label: "Anniversary", date: anniversary(5, 9) },
  { contact: "Margaux Lefort", label: "Birthday", date: anniversary(61, 6) },
  { contact: "Nadia Haddad", label: "Birthday", date: anniversary(33, 12) },
];

const GIFT_IDEAS = [
  { contact: "Margaux Lefort", description: "Gardening book", occasion: "Birthday", purchased: true },
  { contact: "Elise Moreau", description: "Weekend by the sea", occasion: "Anniversary", purchased: false },
  { contact: "Nadia Haddad", description: "Film camera", occasion: "Birthday", purchased: false },
];

const RELATIONSHIPS = [
  { from: "Nadia Haddad", to: "Samir Costa", label: "Friends" },
  { from: "Elise Moreau", to: "Freya Olsen", label: "Friends" },
];

/** Looks up a seeded record, failing loudly on a typo in the data above. */
function idOf(ids: Map<string, number>, name: string): number {
  const id = ids.get(name);
  if (id === undefined) throw new Error(`Demo data refers to "${name}", which doesn't exist`);
  return id;
}

async function createUser(tx: TxQuery, email: string, password: string, first: string, last: string) {
  const [user] = await tx<{ id: number }>(
    "INSERT INTO users (email, password, first_name, last_name) VALUES ($1, $2, $3, $4) RETURNING id",
    [email, password, first, last],
  );
  await seedDealStagesForUser(tx, user.id);
  return user.id;
}

async function insertData(tx: TxQuery, userId: number, colleagueId: number): Promise<void> {
  const orgs = new Map<string, number>();
  const contacts = new Map<string, number>();
  const deals = new Map<string, number>();
  const contactOrgs = new Map(PROFESSIONALS.map((p) => [p.name.join(" "), p.org]));

  for (const o of ORGANIZATIONS) {
    const [row] = await tx<{ id: number }>(
      `INSERT INTO organizations (name, industry, website, phone, email, address, notes, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [o.name, o.industry, `https://${o.domain}`, o.phone, `hello@${o.domain}`, o.address, o.notes, userId],
    );
    orgs.set(o.name, row.id);
  }

  for (const [i, p] of PROFESSIONALS.entries()) {
    const domain = ORGANIZATIONS.find((o) => o.name === p.org)?.domain;
    const [row] = await tx<{ id: number }>(
      `INSERT INTO contacts (first_name, last_name, email, phone, position, organization_id, tags, status,
         last_contacted_at, category, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamp, 'professional', $10) RETURNING id`,
      [
        ...p.name,
        `${p.name[0].toLowerCase()}@${domain}`,
        i % 4 === 3 ? null : `+1 555 010 01${String(i).padStart(2, "0")}`,
        p.position,
        idOf(orgs, p.org),
        p.tags,
        p.status,
        p.lastContact === null ? null : day(p.lastContact),
        userId,
      ],
    );
    contacts.set(p.name.join(" "), row.id);
  }

  for (const p of PERSONALS) {
    const [row] = await tx<{ id: number }>(
      `INSERT INTO contacts (first_name, last_name, email, tags, relationship, birthday, how_we_met,
         last_contacted_at, check_in_frequency_days, category, user_id)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8::timestamp, $9, 'personal', $10) RETURNING id`,
      [
        ...p.name,
        `${p.name[0].toLowerCase()}@mail.example`,
        p.tags,
        p.relationship,
        p.birthday,
        p.howWeMet,
        p.lastContact === null ? null : day(p.lastContact),
        p.checkInDays,
        userId,
      ],
    );
    contacts.set(p.name.join(" "), row.id);
  }

  const stageRows = await tx<{ id: number; name: string }>("SELECT id, name FROM deal_stages WHERE user_id = $1", [
    userId,
  ]);
  const stages = new Map(stageRows.map((s) => [s.name, s.id]));
  for (const d of DEALS) {
    const [row] = await tx<{ id: number }>(
      `INSERT INTO deals (title, value, currency, stage_id, contact_id, organization_id, expected_close_date,
         probability, notes, user_id)
       VALUES ($1, $2, 'EUR', $3, $4, $5, $6::date, $7, $8, $9) RETURNING id`,
      [
        d.title,
        d.value,
        idOf(stages, d.stage),
        idOf(contacts, d.contact),
        idOf(orgs, d.org),
        d.close === null ? null : day(d.close),
        d.probability,
        d.notes ?? null,
        userId,
      ],
    );
    deals.set(d.title, row.id);
  }

  for (const a of ACTIVITIES) {
    const org = a.contact && contactOrgs.get(a.contact);
    await tx(
      `INSERT INTO activities (type, subject, description, due_date, completed, contact_id, organization_id, deal_id, user_id)
       VALUES ($1, $2, $3, $4::timestamp, $5, $6, $7, $8, $9)`,
      [
        a.type,
        a.subject,
        a.description ?? null,
        a.due === null ? null : day(a.due),
        a.done ?? false,
        a.contact ? idOf(contacts, a.contact) : null,
        org ? idOf(orgs, org) : null,
        a.deal ? idOf(deals, a.deal) : null,
        userId,
      ],
    );
  }

  for (const n of CONTACT_NOTES) {
    await tx("INSERT INTO contact_notes (title, content, contact_id, user_id) VALUES ($1, $2, $3, $4)", [
      n.title,
      n.content,
      idOf(contacts, n.contact),
      userId,
    ]);
  }
  for (const d of IMPORTANT_DATES) {
    await tx("INSERT INTO contact_important_dates (contact_id, label, date) VALUES ($1, $2, $3::date)", [
      idOf(contacts, d.contact),
      d.label,
      d.date,
    ]);
  }
  for (const g of GIFT_IDEAS) {
    await tx(
      "INSERT INTO contact_gift_ideas (contact_id, description, occasion, purchased) VALUES ($1, $2, $3, $4)",
      [idOf(contacts, g.contact), g.description, g.occasion, g.purchased],
    );
  }
  for (const r of RELATIONSHIPS) {
    await tx("INSERT INTO contact_relationships (contact_id, related_contact_id, label) VALUES ($1, $2, $3)", [
      idOf(contacts, r.from),
      idOf(contacts, r.to),
      r.label,
    ]);
  }

  // One share in each direction, for the Shared items page.
  const [theirs] = await tx<{ id: number }>(
    `INSERT INTO contacts (first_name, last_name, email, position, status, user_id)
     VALUES ('Rosa', 'Delgado', 'rosa@partner.example', 'Partnership Manager', 'warm', $1) RETURNING id`,
    [colleagueId],
  );
  const share = `INSERT INTO shares (item_type, item_id, shared_by_user_id, shared_with_user_id, permissions)
     VALUES ($1, $2, $3, $4, 'read')`;
  await tx(share, ["contact", theirs.id, colleagueId, userId]);
  await tx(share, ["deal", idOf(deals, "Guest messaging"), userId, colleagueId]);
}

export async function seedDemo(): Promise<void> {
  // The demo password is public, so this must never reach a real server.
  if (env.environment !== "development" || !["localhost", "127.0.0.1", "::1"].includes(env.dbHost)) {
    throw new Error("Demo data can only be added to a local development database.");
  }
  const password = await hashPassword(DEMO_PASSWORD);
  await withTransaction(async (tx) => {
    // Everything the demo users own is deleted along with them.
    await tx("DELETE FROM users WHERE email = ANY($1)", [[DEMO_EMAIL, COLLEAGUE_EMAIL]]);
    const userId = await createUser(tx, DEMO_EMAIL, password, "Demo", "User");
    const colleagueId = await createUser(tx, COLLEAGUE_EMAIL, password, "Dana", "Colleague");
    await insertData(tx, userId, colleagueId);
  });
  console.log(`Demo data added to ${env.dbName}. Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

if (import.meta.main) {
  try {
    await seedDemo();
  } catch (error) {
    console.error(error);
    Deno.exitCode = 1;
  } finally {
    await pool.end();
  }
}
