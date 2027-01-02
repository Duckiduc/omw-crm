import { sign, verify } from "hono/jwt";
import { env } from "../config/env.ts";

export interface JwtPayload {
  userId: number;
  /** Raised to end every session of a user at once. */
  sessionVersion: number;
  /** "two_factor" only proves the password was right; it opens nothing by itself. */
  purpose: "session" | "two_factor";
  exp: number;
}

const DURATION_UNITS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

export function expiresInToSeconds(expiresIn: string): number {
  const match = expiresIn.match(/^(\d+)([smhd])$/);
  if (!match) {
    throw new Error(`Invalid JWT_EXPIRES_IN format: "${expiresIn}" (expected e.g. "7d", "12h")`);
  }
  return Number(match[1]) * DURATION_UNITS[match[2]];
}

const ALGORITHM = "HS256";

export function signToken(
  payload: Omit<JwtPayload, "exp">,
  seconds = expiresInToSeconds(env.jwtExpiresIn),
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return sign({ ...payload, exp }, env.jwtSecret, ALGORITHM);
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  return (await verify(token, env.jwtSecret, ALGORITHM)) as unknown as JwtPayload;
}
