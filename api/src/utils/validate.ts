import { zValidator } from "@hono/zod-validator";
import type { ZodType } from "zod";

const failure = (issues: { message: string; path: PropertyKey[] }[]) => ({
  code: "invalid_input",
  message: issues[0]?.message ?? "Invalid request",
  details: { field: issues[0]?.path.map(String).join(".") },
  errors: issues,
});

export function jsonValidator<T extends ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (!result.success) return c.json(failure(result.error.issues), 400);
  });
}

export function queryValidator<T extends ZodType>(schema: T) {
  return zValidator("query", schema, (result, c) => {
    if (!result.success) return c.json(failure(result.error.issues), 400);
  });
}
