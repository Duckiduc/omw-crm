import { zValidator } from "@hono/zod-validator";
import type { ZodType } from "zod";

export function jsonValidator<T extends ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues[0]?.message ?? "Invalid request body";
      return c.json({ message, errors: result.error.issues }, 400);
    }
  });
}

export function queryValidator<T extends ZodType>(schema: T) {
  return zValidator("query", schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues[0]?.message ?? "Invalid query parameters";
      return c.json({ message, errors: result.error.issues }, 400);
    }
  });
}
