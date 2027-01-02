import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { query } from "../db/client.ts";
import type { SessionUser } from "../types/hono.ts";
import { BOM, csvLine, separatorFor } from "./csv.ts";
import { filesDir } from "./storage.ts";

const PAGE = 2000;

// Personal contacts and private activities are left out: only their author may see them.
const SHARED_CONTACTS = "category = 'professional'";

/** One file per table. `id` columns keep the links between them. */
const TABLES: { name: string; columns: string; from: string }[] = [
  {
    name: "companies",
    columns: `id, name, legal_name, siren, siret, vat_number, activity_code, type, industry, website, phone, email,
      address, postal_code, city, country, delivery_address, delivery_postal_code, delivery_city, delivery_country,
      notes, is_private, owner_id, customer_since::text, customer_until::text, created_at, updated_at`,
    from: "organizations WHERE workspace_id = $1",
  },
  {
    name: "contacts",
    columns: `id, first_name, last_name, email, phone, "position", organization_id AS company_id, notes, tags, status,
      audience, data_source, contact_permission(id, audience, 'email') AS email_permission,
      contact_permission(id, audience, 'phone') AS phone_permission, owner_id, created_at, updated_at`,
    from: `contacts WHERE workspace_id = $1 AND ${SHARED_CONTACTS}`,
  },
  {
    name: "contact_jobs",
    columns: `e.id, e.contact_id, e.organization_id AS company_id, e."position", e.started_on::text, e.ended_on::text`,
    from: `contact_employments e JOIN contacts c ON c.id = e.contact_id WHERE c.workspace_id = $1 AND c.${SHARED_CONTACTS}`,
  },
  {
    name: "contact_permissions",
    columns: `p.id, p.contact_id, p.channel, p.status, p.source, p.wording, p.decided_on::text, p.expires_on::text, p.user_id`,
    from: `contact_permissions p JOIN contacts c ON c.id = p.contact_id WHERE c.workspace_id = $1 AND c.${SHARED_CONTACTS}`,
  },
  {
    name: "deals",
    columns: `id, title, value, currency, stage_id, contact_id, organization_id AS company_id, expected_close_date::text,
      probability, lost_reason_id, closed_at, notes, is_private, owner_id, created_at, updated_at`,
    from: "deals WHERE workspace_id = $1",
  },
  {
    name: "deal_stages",
    columns: "id, name, kind, default_probability, order_index, archived_at",
    from: "deal_stages WHERE workspace_id = $1",
  },
  {
    name: "deal_stage_changes",
    columns: "h.id, h.deal_id, h.from_stage_id, h.to_stage_id, h.user_id, h.changed_at",
    from: "deal_stage_changes h JOIN deals d ON d.id = h.deal_id WHERE d.workspace_id = $1",
  },
  { name: "lost_reasons", columns: "id, label", from: "lost_reasons WHERE workspace_id = $1" },
  {
    name: "activities",
    columns: `id, type, subject, description, direction, due_date, end_at, completed, completed_at, contact_id,
      organization_id AS company_id, deal_id, owner_id, assignee_id, created_at`,
    from: "activities WHERE workspace_id = $1 AND NOT is_private",
  },
  {
    name: "activity_comments",
    columns: "n.id, n.activity_id, n.content, n.user_id, n.created_at",
    from: "activity_notes n JOIN activities a ON a.id = n.activity_id WHERE a.workspace_id = $1 AND NOT a.is_private",
  },
  {
    name: "users",
    columns: "u.id, u.first_name, u.last_name, u.email, m.role, m.team_id, u.deactivated_at",
    from: "users u JOIN workspace_members m ON m.user_id = u.id WHERE m.workspace_id = $1",
  },
  { name: "teams", columns: "id, name", from: "teams WHERE workspace_id = $1" },
];

const ATTACHMENTS = `attachments f LEFT JOIN contacts c ON c.id = f.contact_id
  WHERE f.workspace_id = $1 AND (c.id IS NULL OR c.${SHARED_CONTACTS})`;

/** Path inside the zip. The id keeps two files with the same name apart. */
const pathInZip = (id: number, filename: string) =>
  // deno-lint-ignore no-control-regex
  `files/${id}-${filename.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")}`;

/** Streams the whole workspace as a zip, a page of rows at a time, so a small server can do it. */
export function exportWorkspace(user: SessionUser): ReadableStream<Uint8Array> {
  const separator = separatorFor(user.language ?? user.workspace.language);
  const encoder = new TextEncoder();
  let queued: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else if (chunk.length > 0) queued.push(chunk);
  });

  async function* chunks(): AsyncGenerator<Uint8Array> {
    const drain = () => {
      if (failure) throw failure;
      const ready = queued;
      queued = [];
      return ready;
    };
    for (const { name, columns, from } of TABLES) {
      const file = new ZipDeflate(`${name}.csv`, { level: 6 });
      zip.add(file);
      const id = columns.trim().split(/[\s,]/)[0];
      let last = 0;
      let first = true;
      while (true) {
        const rows = await query<Record<string, unknown> & { id: number }>(
          `SELECT ${columns} FROM ${from} AND ${id} > $2 ORDER BY ${id} LIMIT ${PAGE}`,
          [user.workspace_id, last],
        );
        let text = "";
        if (first) {
          const names = rows[0] ? Object.keys(rows[0]) : [];
          text = BOM + (names.length > 0 ? csvLine(names, separator) : "");
          first = false;
        }
        for (const row of rows) text += csvLine(Object.values(row), separator);
        const done = rows.length < PAGE;
        file.push(encoder.encode(text), done);
        yield* drain();
        if (done) break;
        last = rows[rows.length - 1].id;
      }
    }

    const attachments = await query<
      { id: number; filename: string; stored_name: string; company_id: number; contact_id: number; deal_id: number }
    >(
      `SELECT f.id, f.filename, f.stored_name, f.organization_id AS company_id, f.contact_id, f.deal_id
       FROM ${ATTACHMENTS} ORDER BY f.id`,
      [user.workspace_id],
    );
    const list = new ZipDeflate("files.csv", { level: 6 });
    zip.add(list);
    const lines = attachments.map((f) =>
      csvLine([f.id, pathInZip(f.id, f.filename), f.company_id, f.contact_id, f.deal_id], separator)
    );
    const header = csvLine(["id", "path", "company_id", "contact_id", "deal_id"], separator);
    list.push(encoder.encode(BOM + header + lines.join("")), true);
    yield* drain();

    for (const attachment of attachments) {
      const source = await Deno.open(`${filesDir}/${attachment.stored_name}`).catch(() => null);
      if (!source) continue;
      const file = new ZipPassThrough(pathInZip(attachment.id, attachment.filename));
      zip.add(file);
      for await (const chunk of source.readable) {
        file.push(chunk);
        yield* drain();
      }
      file.push(new Uint8Array(0), true);
      yield* drain();
    }
    zip.end();
    yield* drain();
  }
  return ReadableStream.from(chunks());
}
