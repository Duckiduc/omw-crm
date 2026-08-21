import type { Context, Next } from "hono";
import { getConnInfo } from "hono/deno";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 1000;
const CLEANUP_THRESHOLD = 10_000;

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

function cleanupExpired(now: number): void {
  if (buckets.size < CLEANUP_THRESHOLD) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function getClientIp(c: Context): string {
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

export async function rateLimit(c: Context, next: Next) {
  const now = Date.now();
  cleanupExpired(now);

  const ip = getClientIp(c);
  let bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(ip, bucket);
  }

  bucket.count++;
  if (bucket.count > MAX_REQUESTS) {
    return c.json({ message: "Too many requests, please try again later." }, 429);
  }

  await next();
}
