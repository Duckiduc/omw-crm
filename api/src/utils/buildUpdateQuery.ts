export interface UpdateQuery {
  sql: string;
  values: unknown[];
}

/**
 * Builds a dynamic `UPDATE ... SET ... WHERE id = $n RETURNING *` query from a
 * partial updates object, skipping undefined values. `fieldMap` translates
 * camelCase request keys to snake_case column names where they differ.
 */
export function buildUpdateQuery(
  table: string,
  updates: Record<string, unknown>,
  fieldMap: Record<string, string>,
  whereId: number,
  returning = "*",
): UpdateQuery {
  const fields: string[] = [];
  const values: unknown[] = [];
  let paramCount = 1;

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    const column = fieldMap[key] ?? key;
    fields.push(`${column} = $${paramCount}`);
    values.push(value);
    paramCount++;
  }

  fields.push("updated_at = CURRENT_TIMESTAMP");
  values.push(whereId);

  return {
    sql: `UPDATE ${table} SET ${fields.join(", ")} WHERE id = $${paramCount} RETURNING ${returning}`,
    values,
  };
}
