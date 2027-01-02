import { z } from "zod";
import { query } from "../db/client.ts";

export const pageSchema = {
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
};
export const scopeSchema = z.enum(["me", "team", "all"]).optional();

/** Collects query parameters while a statement is being written. */
export class Params {
  readonly values: unknown[] = [];
  add = (value: unknown): string => {
    this.values.push(value);
    return `$${this.values.length}`;
  };
}

/**
 * SQL: how many rows there are, up to MAX_COUNT. Counting hundreds of thousands
 * for every page shown would keep the database busy for a number nobody needs.
 * The web app shows the maximum as "10,000+".
 */
const MAX_COUNT = 10_000;
export const countOf = (rows: string) => `(SELECT COUNT(*)::int FROM (SELECT 1 FROM ${rows} LIMIT ${MAX_COUNT}) counted)`;

/**
 * Runs a page of a list and its total. `table` holds the records, such as
 * "deals d", and is all that `where` and `orderBy` may refer to. `joins` adds
 * what is shown with them, and only for the page: joining everything first
 * takes seconds in a large base.
 */
export async function paginate<T>(
  parts: { select: string; table: string; joins: string; where: string[]; orderBy: string; params: Params },
  { page = 1, limit = 20 }: { page?: number; limit?: number },
) {
  const where = parts.where.length ? `WHERE ${parts.where.join(" AND ")}` : "";
  const id = `${parts.table.split(" ")[1]}.id`;
  const countValues = [...parts.params.values];
  const limitParam = parts.params.add(limit);
  const offsetParam = parts.params.add((page - 1) * limit);
  const [[{ count: total }], rows] = await Promise.all([
    query<{ count: number }>(`SELECT ${countOf(`${parts.table} ${where}`)} AS count`, countValues),
    query<T>(
      `SELECT ${parts.select} FROM ${parts.table} ${parts.joins}
       WHERE ${id} IN (SELECT ${id} FROM ${parts.table} ${where}
         ORDER BY ${parts.orderBy} LIMIT ${limitParam} OFFSET ${offsetParam})
       ORDER BY ${parts.orderBy}`,
      parts.params.values,
    ),
  ]);
  const totalPages = Math.ceil(total / limit);
  return {
    rows,
    pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
  };
}

/** SQL: every word is found in the record, or the text is its phone number.
 *  Accents, capitals and phone formatting don't matter. */
export function matches(search: string, alias: string, params: Params, hasPhone = true): string {
  const words = search.split(/\s+/).filter(Boolean).slice(0, 8);
  const text = words
    .map((word) => `${alias}.search LIKE '%' || search_text(${params.add(word.replace(/[\\%_]/g, "\\$&"))}) || '%'`)
    .join(" AND ");
  const digits = search.replace(/\D/g, "");
  if (!hasPhone || digits.length < 4 || /[^\d\s().+/-]/.test(search)) return `(${text})`;
  const national = digits.replace(/^(00)?33(?=\d{6,})/, "").replace(/^0/, "");
  return `((${text}) OR ${alias}.phone_key LIKE '%' || ${params.add(national)} || '%')`;
}
