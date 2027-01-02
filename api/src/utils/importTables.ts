import readExcel from "read-excel-file";
import { z } from "zod";
import { findHeader, headerKey, ImportFileError, readCsv, type Table, unknownHeader } from "./importContacts.ts";

/** An .xlsx file is a zip, which starts with "PK". */
export const isExcel = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;
const isOldExcel = (bytes: Uint8Array) => bytes[0] === 0xd0 && bytes[1] === 0xcf;

const cellText = (cell: unknown): string => {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
};

/** First sheet of a workbook, as text. */
export async function readExcelRows(bytes: Uint8Array): Promise<string[][]> {
  if (isOldExcel(bytes)) {
    throw new ImportFileError("This is an old .xls file. Save it as .xlsx or CSV first.");
  }
  try {
    const { Buffer } = await import("node:buffer");
    const rows = await readExcel(Buffer.from(bytes)) as unknown[][];
    return rows.map((row) => row.map(cellText));
  } catch {
    throw new ImportFileError("This Excel file couldn't be read.");
  }
}
export const looksLikeExcel = (bytes: Uint8Array) => isExcel(bytes) || isOldExcel(bytes);

// --------------------------------------------------------------- companies
export const ORGANIZATION_COLUMNS = [
  "name", "legalName", "siren", "siret", "vatNumber", "activityCode", "type", "industry", "website", "phone", "email",
  "address", "postalCode", "city", "country", "notes",
] as const;
export type OrganizationColumn = typeof ORGANIZATION_COLUMNS[number];

const HEADERS: Record<string, OrganizationColumn> = {
  name: "name", nom: "name", company: "name", companyname: "name", organization: "name", organisation: "name",
  societe: "name", entreprise: "name", client: "name", nomdelasociete: "name", nomdelentreprise: "name",
  legalname: "legalName", raisonsociale: "legalName", denomination: "legalName",
  siren: "siren", numerosiren: "siren", siret: "siret", numerosiret: "siret",
  vat: "vatNumber", vatnumber: "vatNumber", tva: "vatNumber", numerotva: "vatNumber", tvaintracommunautaire: "vatNumber",
  ape: "activityCode", naf: "activityCode", codeape: "activityCode", codenaf: "activityCode", activitycode: "activityCode",
  type: "type", categorie: "type", industry: "industry", secteur: "industry", secteurdactivite: "industry",
  activite: "industry", website: "website", site: "website", siteweb: "website", siteinternet: "website", url: "website",
  phone: "phone", telephone: "phone", tel: "phone", telephonefixe: "phone", standard: "phone",
  email: "email", mail: "email", courriel: "email", emailaddress: "email", adressemail: "email", adresseemail: "email",
  address: "address", adresse: "address", rue: "address", street: "address", adressepostale: "address",
  postalcode: "postalCode", zip: "postalCode", zipcode: "postalCode", codepostal: "postalCode", cp: "postalCode",
  city: "city", ville: "city", commune: "city", town: "city", country: "country", pays: "country",
  notes: "notes", note: "notes", commentaire: "notes", commentaires: "notes", remarques: "notes",
};

const TYPES: Record<string, string> = {
  prospect: "prospect", piste: "prospect", lead: "prospect", client: "customer", customer: "customer",
  clientactif: "customer", ancienclient: "former_customer", formercustomer: "former_customer",
  fournisseur: "supplier", supplier: "supplier", partenaire: "partner", partner: "partner",
};

const recognize = (header: string) => {
  const key = headerKey(header);
  return Object.hasOwn(HEADERS, key) ? HEADERS[key] : undefined;
};

function settle(table: Table<OrganizationColumn> | null) {
  // A file with only "Raison sociale" uses it as the name.
  if (table && !table.fields.includes("name")) {
    const index = table.fields.indexOf("legalName");
    if (index >= 0) table.fields[index] = "name";
  }
  return table;
}
const hasName = (fields: (OrganizationColumn | undefined)[]) => fields.some((f) => f === "name" || f === "legalName");

export const organizationTable = {
  fromCsv: (text: string) => settle(readCsv(text.replaceAll("\0", ""), recognize, hasName)),
  fromRows: (rows: string[][]) => settle(findHeader(rows, recognize, hasName) ?? unknownHeader(rows)),
};

export interface RowIssue {
  field: string;
  code: "missing_name" | "invalid_email" | "invalid_siren" | "invalid_siret" | "invalid_website" | "unknown_type";
  value?: string;
}
export type ImportedOrganization = Partial<Record<OrganizationColumn, string>> & { name: string };

const LIMITS: Partial<Record<OrganizationColumn, number>> = {
  name: 255, legalName: 255, vatNumber: 20, activityCode: 10, industry: 100, phone: 50, postalCode: 20, city: 100,
};
const email = z.string().toLowerCase().email().max(255);

/** A value we can't store is reported and kept in the notes, so nothing from the file is lost. */
export function organizationsFromTable(
  table: Table<OrganizationColumn>,
): { line: number; organization: ImportedOrganization | null; issues: RowIssue[] }[] {
  return table.rows.flatMap((row, index) => {
    if (!row.some((cell) => cell.trim())) return [];
    const values: Partial<Record<OrganizationColumn, string>> = {};
    for (const [column, field] of table.fields.entries()) {
      const value = row[column]?.trim();
      if (!field || !value) continue;
      values[field] = field === "notes" && values.notes ? `${values.notes}\n${value}` : values[field] ?? value;
    }
    const issues: RowIssue[] = [];
    const reject = (field: OrganizationColumn, code: RowIssue["code"]) => {
      const value = values[field]!;
      issues.push({ field, code, value });
      values.notes = [values.notes, `${table.headers[table.fields.indexOf(field)]}: ${value}`].filter(Boolean).join("\n");
      delete values[field];
    };

    for (const [field, max] of Object.entries(LIMITS) as [OrganizationColumn, number][]) {
      if (values[field]) values[field] = values[field].slice(0, max);
    }
    if (values.email) {
      const parsed = email.safeParse(values.email);
      if (parsed.success) values.email = parsed.data;
      else reject("email", "invalid_email");
    }
    for (const [field, length, code] of [["siret", 14, "invalid_siret"], ["siren", 9, "invalid_siren"]] as const) {
      if (!values[field]) continue;
      // Excel drops leading zeros from numbers.
      const digits = values[field].replace(/[\s.]/g, "").padStart(length, "0");
      if (new RegExp(`^\\d{${length}}$`).test(digits)) values[field] = digits;
      else reject(field, code);
    }
    values.siren ??= values.siret?.slice(0, 9);
    if (values.website) {
      const url = /^https?:\/\//i.test(values.website) ? values.website : `https://${values.website}`;
      if (URL.canParse(url) && url.includes(".") && url.length <= 255) values.website = url;
      else reject("website", "invalid_website");
    }
    if (values.type) {
      const type = TYPES[headerKey(values.type)];
      if (type) values.type = type;
      else reject("type", "unknown_type");
    }
    if (values.country) {
      const country = /^(fr|france)$/i.test(values.country) ? "FR" : values.country.toUpperCase();
      if (/^[A-Z]{2}$/.test(country)) values.country = country;
      else {
        values.address = [values.address, values.country].filter(Boolean).join("\n");
        delete values.country;
      }
    }
    const name = values.name ?? values.legalName;
    if (!name) issues.push({ field: "name", code: "missing_name" });
    return [{ line: table.firstLine + index, organization: name ? { ...values, name } : null, issues }];
  });
}
