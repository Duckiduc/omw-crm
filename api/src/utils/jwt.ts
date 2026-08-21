import { sign, verify } from "hono/jwt";
import { env } from "../config/env.ts";

export interface JwtPayload {
  userId: number;
  email: string;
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

export function signToken(payload: { userId: number; email: string }): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + expiresInToSeconds(env.jwtExpiresIn);
  return sign({ ...payload, exp }, env.jwtSecret, ALGORITHM);
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  return (await verify(token, env.jwtSecret, ALGORITHM)) as unknown as JwtPayload;
}
