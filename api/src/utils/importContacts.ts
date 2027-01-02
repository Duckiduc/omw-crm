import { parse as parseCsv } from "@std/csv";
import { z } from "zod";

/** A contact read from a file, already trimmed to what the contacts table accepts. */
export interface ImportedContact {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  position?: string;
  organization?: string;
  notes?: string;
  tags?: string[];
  status?: string;
  relationship?: string;
  birthday?: string;
  howWeMet?: string;
}

export interface ParsedContacts {
  contacts: ImportedContact[];
  /** Entries left out because they have no name at all. */
  skipped: number;
}

/** The file isn't something we can import. The message is safe to show to the user. */
export class ImportFileError extends Error {}

/** What a file said about one person, before picking a main email, phone, etc. */
interface RawContact {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  nickname?: string;
  position?: string;
  organization?: string;
  tags?: string[];
  status?: string;
  relationship?: string;
  birthday?: string;
  howWeMet?: string;
  isCompany?: boolean;
  emails: string[];
  phones: string[];
  notes: string[];
}

const emptyRaw = (): RawContact => ({ emails: [], phones: [], notes: [] });

const emailSchema = z.string().toLowerCase().email().max(255);
const STATUSES = ["hot", "warm", "cold", "all_good"];
const RELATIONSHIPS = ["family", "friend", "partner", "acquaintance", "other"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
// Apple writes this year when the real one is unknown.
const UNKNOWN_YEAR = 1604;

/** Decodes a file as UTF-8 or UTF-16, falling back to Windows-1252 (older Excel exports). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export const isVCard = (text: string) => /^\s*BEGIN:VCARD/i.test(text.replaceAll("\0", ""));

export function parseContactsFile(text: string): ParsedContacts {
  const clean = text.replaceAll("\0", "");
  const raws = isVCard(clean) ? parseVCards(clean) : parseCsvRows(clean);
  const contacts = raws.map(toContact).filter((contact) => contact !== null);
  return { contacts, skipped: raws.length - contacts.length };
}

/** Same number whether written "+33 6 12 34 56 78" or "06 12 34 56 78". */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length < 6 ? null : digits.slice(-9);
}

export function nameKey(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim().replace(/\s+/g, " ").toLowerCase();
}

function toContact(raw: RawContact): ImportedContact | null {
  const text = (value: string | undefined, max: number) =>
    value?.trim().slice(0, max).trim() || undefined;

  let firstName = text(raw.firstName, 100);
  let lastName = text(raw.lastName, 100);
  let organization = text(raw.organization, 255);
  if (!firstName && !lastName) {
    const fullName = text(raw.fullName, 200);
    if (raw.isCompany || !fullName) {
      firstName = text(fullName ?? raw.nickname ?? organization, 100);
      // The company is the contact, so it doesn't also work there.
      if (firstName === organization?.slice(0, 100).trim()) organization = undefined;
    } else {
      const [first, ...rest] = fullName.split(/\s+/);
      firstName = text(first, 100);
      lastName = text(rest.join(" "), 100);
    }
  } else if (!firstName) {
    firstName = lastName;
    lastName = undefined;
  }
  if (!firstName) return null;

  const notes = raw.notes.map((note) => note.trim()).filter(Boolean);

  const emails = unique(raw.emails, (email) => email.toLowerCase());
  // Same check as when saving, so one odd address can't reject the whole import.
  const mainEmail = emails.find((email) => emailSchema.safeParse(email).success);
  const otherEmails = emails.filter((email) => email !== mainEmail);
  if (otherEmails.length > 0) notes.push(`Other emails: ${otherEmails.join(", ")}`);

  const phones = unique(raw.phones, (phone) => phoneKey(phone) ?? phone);
  const mainPhone = phones.find((phone) => phone.length <= 50);
  const otherPhones = phones.filter((phone) => phone !== mainPhone);
  if (otherPhones.length > 0) notes.push(`Other phones: ${otherPhones.join(", ")}`);

  const birthday = raw.birthday ? parseBirthday(raw.birthday) : undefined;
  if (birthday?.note) notes.push(`Birthday: ${birthday.note}`);

  const status = raw.status?.trim().toLowerCase().replace(/\s+/g, "_");
  const relationship = raw.relationship?.trim().toLowerCase();
  const tags = unique(raw.tags ?? [], (tag) => tag);

  return {
    firstName,
    lastName: lastName ?? "",
    email: mainEmail?.toLowerCase(),
    phone: mainPhone,
    position: text(raw.position, 100),
    organization,
    notes: notes.join("\n") || undefined,
    tags: tags.length > 0 ? tags : undefined,
    status: status && STATUSES.includes(status) ? status : undefined,
    relationship: relationship && RELATIONSHIPS.includes(relationship) ? relationship : undefined,
    birthday: birthday?.date,
    howWeMet: raw.howWeMet?.trim() || undefined,
  };
}

function unique(values: string[], key: (value: string) => string): string[] {
  const seen = new Map<string, string>();
  for (const value of values.map((v) => v.trim()).filter(Boolean)) {
    if (!seen.has(key(value))) seen.set(key(value), value);
  }
  return [...seen.values()];
}

/** A full date goes in the birthday field. Anything else is kept as a note. */
function parseBirthday(raw: string): { date?: string; note?: string } {
  // French order, as spreadsheets here write it.
  const value = raw.trim().replace(
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/,
    (_, day: string, month: string, year: string) => `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
  );
  const full = value.match(/^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?!\d)/);
  const partial = value.match(/^--(\d{2})-?(\d{2})(?!\d)/);
  const [year, month, day] = full
    ? [Number(full[1]), Number(full[2]), Number(full[3])]
    : partial
    ? [UNKNOWN_YEAR, Number(partial[1]), Number(partial[2])]
    : [0, 0, 0];

  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = year > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!isReal) return { note: value };
  if (year <= UNKNOWN_YEAR) return { note: `${day} ${MONTHS[month - 1]}` };
  return { date: date.toISOString().slice(0, 10) };
}

// --- CSV: LinkedIn, Google Contacts, Outlook and plain spreadsheets ---

export type CsvField =
  | Exclude<keyof RawContact, "emails" | "phones" | "notes" | "isCompany">
  | "middleName"
  | "email"
  | "phone"
  | "note"
  | "title"
  | "url"
  | "connectedOn";

const CSV_HEADERS: Record<string, CsvField> = {
  firstname: "firstName",
  first: "firstName",
  givenname: "firstName",
  middlename: "middleName",
  additionalname: "middleName",
  lastname: "lastName",
  last: "lastName",
  surname: "lastName",
  familyname: "lastName",
  name: "fullName",
  fullname: "fullName",
  displayname: "fullName",
  nickname: "nickname",
  position: "position",
  jobtitle: "position",
  organizationtitle: "position",
  organization1title: "position",
  title: "title",
  organization: "organization",
  organisation: "organization",
  organizationname: "organization",
  organization1name: "organization",
  company: "organization",
  companyname: "organization",
  employer: "organization",
  notes: "note",
  note: "note",
  tags: "tags",
  labels: "tags",
  groupmembership: "tags",
  status: "status",
  relationship: "relationship",
  birthday: "birthday",
  bday: "birthday",
  dateofbirth: "birthday",
  dob: "birthday",
  howwemet: "howWeMet",
  url: "url",
  connectedon: "connectedOn",
  prenom: "firstName",
  nom: "lastName",
  nomdefamille: "lastName",
  nomcomplet: "fullName",
  nometprenom: "fullName",
  prenometnom: "fullName",
  contact: "fullName",
  poste: "position",
  fonction: "position",
  societe: "organization",
  entreprise: "organization",
  raisonsociale: "organization",
  organisme: "organization",
  commentaire: "note",
  commentaires: "note",
  remarque: "note",
  remarques: "note",
  etiquettes: "tags",
  etiquette: "tags",
  statut: "status",
  relation: "relationship",
  datedenaissance: "birthday",
  anniversaire: "birthday",
};

/** What a column can be matched to on the import screen. */
export const CONTACT_COLUMNS: CsvField[] = [
  "firstName", "lastName", "fullName", "email", "phone", "position", "organization", "note", "tags", "birthday",
];

/** "Téléphone portable" gives "telephoneportable". */
export const headerKey = (header: string) =>
  header.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

function csvField(header: string): CsvField | undefined {
  const key = headerKey(header);
  if (Object.hasOwn(CSV_HEADERS, key)) return CSV_HEADERS[key];
  if (/^((adresse)?(e?mail|courriel)\d*(address|value|pro|professionnel)?)$/.test(key)) return "email";
  if (/^((mobile|cell|home|work|business|primary|other)?(tele)?phone\d*(number|value)?|mobile|cell|tel)$/.test(key)) {
    return "phone";
  }
  if (/^(tel|telephone|numero)?(fixe|mobile|portable|pro|professionnel|direct|bureau|telephone)\d*$/.test(key)) return "phone";
  return undefined;
}

export interface Table<F extends string> {
  headers: string[];
  rows: string[][];
  /** Line of the first row in the file, for error messages. */
  firstLine: number;
  /** One per column: what we think it holds. */
  fields: (F | null)[];
}

/** Finds the header line. Exports can start with a few lines of notes. */
export function findHeader<F extends string>(
  rows: string[][],
  recognize: (header: string) => F | undefined,
  isHeader: (fields: (F | undefined)[]) => boolean,
): (Table<F> & { known: number }) | null {
  let best: (Table<F> & { known: number }) | null = null;
  for (const [index, row] of rows.slice(0, 20).entries()) {
    const fields = row.map(recognize);
    const known = fields.filter(Boolean).length;
    if (isHeader(fields) && known > (best?.known ?? 0)) {
      best = {
        headers: row.map((cell) => cell.trim()),
        rows: rows.slice(index + 1),
        firstLine: index + 2,
        fields: fields.map((field) => field ?? null),
        known,
      };
    }
  }
  return best;
}

/** Reads CSV text with whichever separator makes the most sense of its columns. */
export function readCsv<F extends string>(
  text: string,
  recognize: (header: string) => F | undefined,
  isHeader: (fields: (F | undefined)[]) => boolean,
): Table<F> | null {
  let best: (Table<F> & { known: number }) | null = null;
  let widest: string[][] = [];
  for (const separator of [";", ",", "\t"]) {
    let rows: string[][];
    try {
      rows = parseCsv(text, { separator, lazyQuotes: true });
    } catch {
      continue;
    }
    if ((rows[0]?.length ?? 0) > (widest[0]?.length ?? 1)) widest = rows;
    const found = findHeader(rows, recognize, isHeader);
    if (found && found.known > (best?.known ?? 0)) best = found;
  }
  return best ?? unknownHeader(widest);
}

/** Nothing recognized: the first line is taken as the header and columns are matched by hand. */
export function unknownHeader<F extends string>(rows: string[][]): Table<F> | null {
  if (rows.length < 2 || rows[0].length < 2) return null;
  return {
    headers: rows[0].map((cell) => cell.trim()),
    rows: rows.slice(1),
    firstLine: 2,
    fields: rows[0].map(() => null),
  };
}

const hasNameColumn = (fields: (CsvField | undefined)[]) =>
  fields.some((f) => f === "firstName" || f === "lastName" || f === "fullName");

/** In French files "Nom" is the last name next to "Prénom", and the full name on its own. */
function settleName(table: Table<CsvField> | null): Table<CsvField> | null {
  if (table && !table.fields.includes("firstName") && !table.fields.includes("fullName")) {
    const index = table.headers.findIndex((header) => headerKey(header) === "nom");
    if (index >= 0) table.fields[index] = "fullName";
  }
  return table;
}

export const contactTable = {
  fromCsv: (text: string) => settleName(readCsv(text.replaceAll("\0", ""), csvField, hasNameColumn)),
  fromRows: (rows: string[][]) => settleName(findHeader(rows, csvField, hasNameColumn) ?? unknownHeader(rows)),
};

/** One entry per non-empty row; the contact is null when the row has no name. */
export function contactsFromTable(table: Table<CsvField>): { line: number; contact: ImportedContact | null }[] {
  return table.rows.flatMap((row, index) =>
    row.some((cell) => cell.trim())
      ? [{ line: table.firstLine + index, contact: toContact(rowToRaw(row, table.fields)) }]
      : []
  );
}

function parseCsvRows(text: string): RawContact[] {
  const table = contactTable.fromCsv(text);
  if (!table || !hasNameColumn(table.fields.map((f) => f ?? undefined))) {
    throw new ImportFileError(
      "No contacts found. Use a vCard (.vcf) file, or a CSV file with a column for names.",
    );
  }
  return table.rows.filter((row) => row.some((cell) => cell.trim())).map((row) => rowToRaw(row, table.fields));
}

function rowToRaw(row: string[], fields: (CsvField | null)[]): RawContact {
  // Outlook has both "Title" (Mr, Ms) and "Job Title".
  const titleIsPosition = !fields.includes("position");

    const raw = emptyRaw();
    let middleName = "";
    for (const [index, field] of fields.entries()) {
      const value = row[index]?.trim();
      if (!field || !value) continue;
      switch (field) {
        case "email":
          // Google puts several values in one cell, separated by " ::: ".
          raw.emails.push(...value.split(":::"));
          break;
        case "phone":
          raw.phones.push(...value.split(":::"));
          break;
        case "note":
          raw.notes.push(value);
          break;
        case "tags":
          // Google marks its built-in groups ("* myContacts") with a star.
          raw.tags = value.split(/:::|[,;]/).map((t) => t.trim()).filter((t) => t && !t.startsWith("*"));
          break;
        case "title":
          if (titleIsPosition) raw.position = value;
          break;
        case "middleName":
          middleName = value;
          break;
        case "url":
          raw.notes.push(value);
          break;
        case "connectedOn":
          raw.notes.push(`Connected on LinkedIn: ${value}`);
          break;
        default:
          raw[field] ??= value;
      }
    }
    if (middleName) raw.firstName = [raw.firstName, middleName].filter(Boolean).join(" ");
    return raw;
}

// --- vCard: Mac, iPhone and Android exports (versions 2.1, 3.0 and 4.0) ---

interface VCardLine {
  name: string;
  /** Uppercased, e.g. ["TYPE=HOME", "PREF"]. */
  params: string[];
  value: string;
}

function parseVCards(text: string): RawContact[] {
  const cards: RawContact[] = [];
  let card: RawContact | null = null;
  let preferred = { emails: 0, phones: 0 };

  for (const line of unfoldVCard(text)) {
    const parsed = parseVCardLine(line);
    if (!parsed) continue;
    const { name, params, value } = parsed;

    if (name === "BEGIN") {
      card = emptyRaw();
      preferred = { emails: 0, phones: 0 };
      continue;
    }
    if (!card) continue;
    if (name === "END") {
      cards.push(card);
      card = null;
      continue;
    }

    // Preferred values go first, so they become the contact's main email or phone.
    const add = (list: "emails" | "phones", entry: string) => {
      const isPreferred = params.some((p) => /^(TYPE=)?(.*,)?PREF(,.*)?$/.test(p) || p === "PREF=1");
      if (isPreferred) card![list].splice(preferred[list]++, 0, entry);
      else card![list].push(entry);
    };

    switch (name) {
      case "FN":
        card.fullName ??= unescapeVCard(value);
        break;
      case "N": {
        const [family, given, middle] = splitVCard(value, ";");
        card.firstName = [given, middle].filter(Boolean).join(" ");
        card.lastName = family;
        break;
      }
      case "NICKNAME":
        card.nickname ??= unescapeVCard(value);
        break;
      case "EMAIL":
        add("emails", unescapeVCard(value));
        break;
      case "TEL":
        if (params.some((p) => /\bFAX\b/.test(p))) {
          card.notes.push(`Fax: ${unescapeVCard(value)}`);
        } else {
          add("phones", unescapeVCard(value).replace(/^tel:/i, ""));
        }
        break;
      case "ORG":
        card.organization ??= splitVCard(value, ";")[0];
        break;
      case "TITLE":
        card.position ??= unescapeVCard(value);
        break;
      case "NOTE":
        card.notes.push(unescapeVCard(value));
        break;
      case "CATEGORIES":
        card.tags = splitVCard(value, ",").filter((tag) => tag !== "myContacts");
        break;
      case "ADR": {
        const address = splitVCard(value, ";").map((part) => part.replace(/\s*\n\s*/g, ", "))
          .filter(Boolean).join(", ");
        if (address) card.notes.push(`Address: ${address}`);
        break;
      }
      case "URL":
        card.notes.push(unescapeVCard(value));
        break;
      case "BDAY":
        card.birthday ??= value;
        break;
      case "X-ABSHOWAS":
        card.isCompany = value.trim().toUpperCase() === "COMPANY";
        break;
    }
  }
  return cards;
}

/** Joins values that were wrapped over several lines. */
function unfoldVCard(text: string): string[] {
  const lines: string[] = [];
  let continues = false;
  for (const line of text.split(/\r\n|\n|\r/)) {
    if (continues) {
      lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + line;
    } else if (/^[ \t]/.test(line) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
    // vCard 2.1 wraps quoted-printable text with a trailing "=" instead of indenting.
    const current = lines[lines.length - 1];
    continues = line.endsWith("=") && /^[^:]*QUOTED-PRINTABLE[^:]*:/i.test(current);
  }
  return lines;
}

function parseVCardLine(line: string): VCardLine | null {
  // The value starts at the first colon outside quotes.
  const match = line.match(/^((?:[^":]|"[^"]*")*):(.*)$/s);
  if (!match) return null;
  const [name, ...params] = match[1].split(";");
  const upperParams = params.map((param) => param.toUpperCase().replaceAll('"', ""));

  let value = match[2];
  if (upperParams.some((param) => param.endsWith("QUOTED-PRINTABLE"))) {
    const charset = upperParams.find((param) => param.startsWith("CHARSET="))?.slice(8);
    value = decodeQuotedPrintable(value, charset);
  }
  // Apple groups related lines: "item1.EMAIL" and "item1.X-ABLabel".
  return { name: name.trim().toUpperCase().replace(/^[^.]*\./, ""), params: upperParams, value };
}

function decodeQuotedPrintable(value: string, charset = "utf-8"): string {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (const part of value.split(/(=[0-9A-F]{2})/i)) {
    if (/^=[0-9A-F]{2}$/i.test(part)) bytes.push(parseInt(part.slice(1), 16));
    else for (const byte of encoder.encode(part)) bytes.push(byte);
  }
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder().decode(new Uint8Array(bytes));
  }
}

function unescapeVCard(value: string): string {
  return value.replace(/\\([nN,;:\\])/g, (_, char) => char.toLowerCase() === "n" ? "\n" : char).trim();
}

/** Splits on a separator, leaving escaped ones ("Smith\, Inc") alone. */
function splitVCard(value: string, separator: ";" | ","): string[] {
  const parts = value.match(separator === ";" ? /(?:\\.|[^\\;]|\\$)*(?:;|$)/gs : /(?:\\.|[^\\,]|\\$)*(?:,|$)/gs) ?? [];
  return parts.map((part) => unescapeVCard(part.endsWith(separator) ? part.slice(0, -1) : part));
}
