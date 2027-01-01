import bcrypt from "bcryptjs";
import { pool, withTransaction } from "./client.ts";
import { seedDealStagesForUser } from "./seedDefaults.ts";
import { env, isPublishedAdminPassword } from "../config/env.ts";

const ADMIN_EMAIL = "admin@omwcrm.local";
const SALT_ROUNDS = 12;

function generateRandomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, "").slice(0, 20);
}

export async function seedAdmin(): Promise<void> {
  const existing = await pool.connect();
  let hasAdmin: boolean;
  try {
    const result = await existing.queryObject<{ id: number }>(
      "SELECT id FROM users WHERE role = 'admin' LIMIT 1",
    );
    hasAdmin = result.rows.length > 0;
  } finally {
    existing.release();
  }

  if (hasAdmin) {
    console.log("Admin user already exists, skipping.");
    return;
  }

  let password = env.adminBootstrapPassword;
  if (!password) {
    if (env.isProduction) {
      throw new Error(
        "ADMIN_BOOTSTRAP_PASSWORD must be set to bootstrap the default admin in production.",
      );
    }
    password = generateRandomPassword();
  } else if (env.isProduction && isPublishedAdminPassword(password)) {
    throw new Error("ADMIN_BOOTSTRAP_PASSWORD is a published example value. Set another one.");
  }

  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

  await withTransaction(async (tx) => {
    const [admin] = await tx<{ id: number; email: string }>(
      `INSERT INTO users (email, password, first_name, last_name, role)
       VALUES ($1, $2, $3, $4, 'admin')
       RETURNING id, email`,
      [ADMIN_EMAIL, hashedPassword, "System", "Administrator"],
    );

    await seedDealStagesForUser(tx, admin.id);
  });

  console.log(`Default admin created: ${ADMIN_EMAIL}`);
  if (!env.adminBootstrapPassword) {
    console.log("One-time generated password (shown only now, not stored anywhere):");
    console.log(`  ${password}`);
    console.log("Change it after first login.");
  }
}

if (import.meta.main) {
  try {
    await seedAdmin();
  } catch (error) {
    console.error(error);
    Deno.exit(1);
  } finally {
    await pool.end();
  }
}
