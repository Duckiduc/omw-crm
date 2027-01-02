import type { Context, Next } from "hono";
import { getConnInfo } from "hono/deno";
import { env } from "../config/env.ts";
import { ApiError } from "../utils/errors.ts";
import { verifyToken } from "../utils/jwt.ts";
import { readToken } from "./auth.ts";

const WINDOW_MS = 15 * 60 * 1000;
const CLEANUP_THRESHOLD = 10_000;

/** Counts events per key in a fixed window. In memory: the app is one process. */
export class Limiter {
  #buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(readonly max: number, readonly windowMs = WINDOW_MS) {}

  #bucket(key: string) {
    const now = Date.now();
    if (this.#buckets.size >= CLEANUP_THRESHOLD) {
      for (const [k, b] of this.#buckets) if (b.resetAt <= now) this.#buckets.delete(k);
    }
    let bucket = this.#buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.#buckets.set(key, bucket);
    }
    return bucket;
  }

  hit(key: string): boolean {
    return ++this.#bucket(key).count <= this.max;
  }
  isBlocked(key: string): boolean {
    return this.#bucket(key).count >= this.max;
  }
  clear(key?: string): void {
    if (key === undefined) this.#buckets.clear();
    else this.#buckets.delete(key);
  }
}

// A whole office often shares one internet address, so signed-in people are
// counted one by one and only anonymous requests are counted by address.
const perUser = new Limiter(3000);
const perAddress = new Limiter(3000);

/** Wrong passwords and codes, per account. */
export const signInFailures = new Limiter(10);
/** Wrong passwords from one address across all accounts, against guessing one password everywhere. */
export const addressFailures = new Limiter(200);

export function clientAddress(c: Context): string {
  if (env.trustProxy) {
    // The last entry is the one our own proxy added; earlier ones can be made up.
    const forwarded = c.req.header("X-Forwarded-For")?.split(",").pop()?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

export async function rateLimit(c: Context, next: Next) {
  const token = readToken(c);
  const payload = token ? await verifyToken(token).catch(() => null) : null;
  const allowed = payload ? perUser.hit(String(payload.userId)) : perAddress.hit(clientAddress(c));
  if (!allowed) throw new ApiError(429, "too_many_requests", "Too many requests, please try again later.");
  await next();
}
