import bcrypt from "bcryptjs";
import { z } from "zod";
import { env } from "../config/env.ts";

// Tests sign in hundreds of times, and a slow hash protects nothing there.
const SALT_ROUNDS = env.environment === "test" ? 4 : 12;

// bcrypt ignores everything after 72 bytes.
export const newPasswordSchema = z.string().min(12, "Password must be at least 12 characters").max(72);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
