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

/** Runs a page of a list and its total. `from` is everything between FROM and ORDER BY. */
export async function paginate<T>(
  parts: { select: string; from: string; where: string[]; orderBy: string; params: Params; countFrom?: string },
  { page = 1, limit = 20 }: { page?: number; limit?: number },
) {
  const where = parts.where.length ? `WHERE ${parts.where.join(" AND ")}` : "";
  const countValues = [...parts.params.values];
  const limitParam = parts.params.add(limit);
  const offsetParam = parts.params.add((page - 1) * limit);
  const [[{ count }], rows] = await Promise.all([
    query<{ count: bigint }>(`SELECT COUNT(*) AS count FROM ${parts.countFrom ?? parts.from} ${where}`, countValues),
    query<T>(
      `SELECT ${parts.select} FROM ${parts.from} ${where}
       ORDER BY ${parts.orderBy} LIMIT ${limitParam} OFFSET ${offsetParam}`,
      parts.params.values,
    ),
  ]);
  const total = Number(count);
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
