import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An expected failure. `code` is stable, so the web app can translate it. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, "not_found", `${what} not found`);
export const forbidden = (message = "You don't have permission to do this") =>
  new ApiError(403, "forbidden", message);
export const badRequest = (code: string, message: string, details?: Record<string, unknown>) =>
  new ApiError(400, code, message, details);

/** A route's numeric id. Anything else can't exist, so it's a 404 rather than a database error. */
export function idParam(c: Context, name = "id"): number {
  const raw = c.req.param(name) ?? "";
  const id = Number(raw);
  if (!/^\d{1,10}$/.test(raw) || id > 2147483647) throw notFound("Record");
  return id;
}
