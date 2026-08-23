import { pool } from "../../src/db/client.ts";

const TABLES = [
  "activity_notes",
  "contact_notes",
  "contact_important_dates",
  "contact_relationships",
  "contact_gift_ideas",
  "shares",
  "activities",
  "deals",
  "deal_stages",
  "contacts",
  "organizations",
  "users",
];

export async function resetDb(): Promise<void> {
  const connection = await pool.connect();
  try {
    await connection.queryArray(
      `TRUNCATE TABLE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`,
    );
    // system_settings is global, not per-user, and isn't in the truncate list above;
    // reset it to defaults so mutations in one test don't leak into the next.
    await connection.queryArray(`
      UPDATE system_settings SET setting_value = CASE setting_key
        WHEN 'registration_enabled' THEN 'true'
        WHEN 'max_users' THEN '0'
        ELSE setting_value
      END
    `);
  } finally {
    connection.release();
  }
}

export async function closeTestDb(): Promise<void> {
  await pool.end();
}
