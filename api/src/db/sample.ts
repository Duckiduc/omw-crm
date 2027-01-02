import type { Language } from "../types/db.ts";
import type { SessionUser } from "../types/hono.ts";
import type { TxQuery } from "./client.ts";

/**
 * Invented customers for trying the app in an empty workspace. Everything
 * carries the id of one import batch, so a single click removes it again.
 * Dates are relative to today.
 */
type Text = [fr: string, en: string];

const COMPANIES = [
  { key: "atelier", name: "Atelier Brumeval", industry: ["Menuiserie", "Joinery"], city: "Nantes", postal: "44000", type: "customer" },
  { key: "hotels", name: "Maison Verdelune", industry: ["Hôtellerie", "Hotels"], city: "Lyon", postal: "69002", type: "customer" },
  { key: "transport", name: "Transports Corvigny", industry: ["Transport", "Haulage"], city: "Lille", postal: "59000", type: "customer" },
  { key: "clinic", name: "Clinique des Aubières", industry: ["Santé", "Healthcare"], city: "Bordeaux", postal: "33000", type: "prospect" },
  { key: "bakery", name: "Boulangeries Tournelin", industry: ["Alimentation", "Food"], city: "Rennes", postal: "35000", type: "prospect" },
] satisfies { key: string; name: string; industry: Text; city: string; postal: string; type: string }[];

const PEOPLE = [
  { key: "camille", first: "Camille", last: "Verdelune", company: "hotels", position: ["Directrice générale", "Managing director"], status: "hot" },
  { key: "hugo", first: "Hugo", last: "Marchandeau", company: "hotels", position: ["Responsable informatique", "IT manager"], status: "all_good" },
  { key: "ines", first: "Inès", last: "Brumeval", company: "atelier", position: ["Gérante", "Owner"], status: "all_good" },
  { key: "jonas", first: "Jonas", last: "Corvigny", company: "transport", position: ["Directeur de flotte", "Fleet director"], status: "warm" },
  { key: "aylin", first: "Aylin", last: "Demirel", company: "transport", position: ["Cheffe de projet", "Project manager"], status: "all_good" },
  { key: "priya", first: "Priya", last: "Ramanet", company: "clinic", position: ["Directrice des systèmes d'information", "Chief information officer"], status: "hot" },
  { key: "marc", first: "Marc", last: "Tournelin", company: "bakery", position: ["Responsable des achats", "Purchasing manager"], status: "cold" },
] satisfies { key: string; first: string; last: string; company: string; position: Text; status: string }[];

const DEALS = [
  { key: "parts", title: ["Portail de commande", "Ordering portal"], value: 9200, stage: 0, person: "marc", close: 60 },
  { key: "driver", title: ["Application chauffeurs", "Driver app"], value: 15800, stage: 1, person: "jonas", close: -4 },
  { key: "messaging", title: ["Messagerie clients", "Guest messaging"], value: 23500, stage: 2, person: "hugo", close: 9 },
  { key: "intake", title: ["Accueil des patients", "Patient intake"], value: 74000, stage: 3, person: "priya", close: 20 },
  { key: "booking", title: ["Nouveau système de réservation", "New booking system"], value: 38000, stage: 3, person: "camille", close: 5 },
  { key: "support", title: ["Contrat de maintenance", "Support contract"], value: 4800, stage: "won", person: "ines", close: -18 },
  { key: "workshops", title: ["Ateliers de formation", "Training workshops"], value: 7500, stage: "won", person: "aylin", close: -33 },
] satisfies { key: string; title: Text; value: number; stage: number | "won"; person: string; close: number }[];

const ACTIVITIES = [
  { type: "call", text: ["Premier appel", "First call"], at: -40, done: "in", person: "aylin", deal: "workshops" },
  { type: "meeting", text: ["Visite de l'atelier", "Workshop visit"], at: -25, done: "in", person: "ines", deal: "support" },
  { type: "meeting", text: ["Recueil des besoins", "Requirements meeting"], at: -11, done: "in", person: "priya", deal: "intake" },
  { type: "email", text: ["Envoi du devis", "Sent the quote"], at: -6, done: "out", person: "camille", deal: "booking" },
  { type: "call", text: ["Discussion sur le prix", "Price discussion"], at: -3, done: "in", person: "camille", deal: "booking" },
  { type: "note", text: ["Commencer par le plus petit hôtel, puis les deux autres après l'été.", "Start with the smallest hotel, then the other two after the summer."], at: -3, done: null, person: "camille", deal: "booking" },
  { type: "call", text: ["Fixer une nouvelle date pour le pilote", "Agree a new pilot date"], at: -2, person: "jonas", deal: "driver" },
  { type: "task", text: ["Répondre au questionnaire de sécurité", "Answer the security questionnaire"], at: 0, person: "priya", deal: "intake" },
  { type: "call", text: ["Faire le point sur la relecture juridique", "Check on the legal review"], at: 0, person: "camille", deal: "booking" },
  { type: "meeting", text: ["Démonstration", "Demo"], at: 2, person: "hugo", deal: "messaging" },
] satisfies { type: string; text: Text; at: number; done?: "in" | "out" | null; person: string; deal: string }[];

const find = <T extends { key: string }>(list: T[], key: string): T => {
  const item = list.find((entry) => entry.key === key);
  if (!item) throw new Error(`Sample data refers to "${key}", which doesn't exist`);
  return item;
};

export async function insertSample(tx: TxQuery, user: SessionUser, language: Language): Promise<number> {
  const say = ([fr, en]: Text | string[]) => (language === "fr" ? fr : en);
  const [batch] = await tx<{ id: number }>(
    "INSERT INTO import_batches (workspace_id, kind, created_count, user_id) VALUES ($1, 'sample', $2, $3) RETURNING id",
    [user.workspace_id, COMPANIES.length + PEOPLE.length, user.id],
  );
  const companies = new Map<string, number>();
  const people = new Map<string, number>();
  const deals = new Map<string, number>();

  for (const company of COMPANIES) {
    const [row] = await tx<{ id: number }>(
      `INSERT INTO organizations (name, industry, city, postal_code, type, customer_since, email, owner_id, workspace_id, import_batch_id)
       VALUES ($1, $2, $3, $4, $5::text, CASE WHEN $5::text = 'customer' THEN CURRENT_DATE - 200 END, $6, $7, $8, $9) RETURNING id`,
      [
        company.name,
        say(company.industry),
        company.city,
        company.postal,
        company.type,
        `contact@${company.key}.example`,
        user.id,
        user.workspace_id,
        batch.id,
      ],
    );
    companies.set(company.key, row.id);
  }
  for (const [i, person] of PEOPLE.entries()) {
    const [row] = await tx<{ id: number }>(
      `WITH added AS (
         INSERT INTO contacts (first_name, last_name, "position", status, organization_id, email, phone, data_source,
           owner_id, workspace_id, import_batch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, organization_id, "position"
       ), job AS (
         INSERT INTO contact_employments (contact_id, organization_id, "position") SELECT * FROM added
       ) SELECT id FROM added`,
      [
        person.first,
        person.last,
        say(person.position),
        person.status,
        companies.get(person.company),
        `${person.key}@${person.company}.example`,
        // A range reserved for fiction.
        `01 99 00 10 ${String(10 + i)}`,
        say(["Données d'exemple", "Sample data"]),
        user.id,
        user.workspace_id,
        batch.id,
      ],
    );
    people.set(person.key, row.id);
  }

  const stages = await tx<{ id: number; kind: string }>(
    "SELECT id, kind FROM deal_stages WHERE workspace_id = $1 AND archived_at IS NULL ORDER BY order_index",
    [user.workspace_id],
  );
  const open = stages.filter((stage) => stage.kind === "open");
  const won = stages.find((stage) => stage.kind === "won")!;
  for (const deal of DEALS) {
    const isWon = deal.stage === "won";
    const stage = isWon ? won : open[Math.min(deal.stage as number, open.length - 1)];
    const [row] = await tx<{ id: number }>(
      `INSERT INTO deals (title, value, currency, stage_id, contact_id, organization_id, expected_close_date, closed_at,
         created_at, owner_id, workspace_id, import_batch_id)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + $7::int, CASE WHEN $8::boolean THEN NOW() + make_interval(days => $7::int) END,
         NOW() - INTERVAL '45 days', $9, $10, $11) RETURNING id`,
      [
        say(deal.title),
        deal.value,
        user.workspace.currency,
        stage.id,
        people.get(deal.person),
        companies.get(find(PEOPLE, deal.person).company),
        deal.close,
        isWon,
        user.id,
        user.workspace_id,
        batch.id,
      ],
    );
    deals.set(deal.key, row.id);
  }
  for (const activity of ACTIVITIES) {
    const done = activity.done !== undefined;
    const isNote = activity.type === "note";
    await tx(
      `INSERT INTO activities (type, subject, description, direction, due_date, completed, completed_at, contact_id,
         organization_id, deal_id, owner_id, assignee_id, workspace_id, import_batch_id)
       VALUES ($1, $2, $3, $4, CASE WHEN NOT $5::boolean THEN date_trunc('day', NOW()) + make_interval(days => $6::int, hours => 10) END,
         $5::boolean, CASE WHEN $5::boolean THEN NOW() + make_interval(days => $6::int) END, $7, $8, $9, $10, $10, $11, $12)`,
      [
        activity.type,
        isNote ? "" : say(activity.text),
        isNote ? say(activity.text) : null,
        activity.done ?? null,
        done,
        activity.at,
        people.get(activity.person),
        companies.get(find(PEOPLE, activity.person).company),
        deals.get(activity.deal),
        user.id,
        user.workspace_id,
        batch.id,
      ],
    );
  }
  return batch.id;
}

/** Removes the sample and whatever was tried out on it. Nothing else can refer to it. */
export async function removeSample(tx: TxQuery, batchId: number): Promise<number> {
  const sample = (table: string) => `(SELECT id FROM ${table} WHERE import_batch_id = $1)`;
  await tx(
    `DELETE FROM activities WHERE import_batch_id = $1 OR contact_id IN ${sample("contacts")}
       OR organization_id IN ${sample("organizations")} OR deal_id IN ${sample("deals")}`,
    [batchId],
  );
  // A real deal or contact attached to a sample company is someone's work: it stays, without the company.
  let removed = 0;
  for (const table of ["deals", "contacts", "organizations"]) {
    removed += (await tx(`DELETE FROM ${table} WHERE import_batch_id = $1 RETURNING id`, [batchId])).length;
  }
  return removed;
}
