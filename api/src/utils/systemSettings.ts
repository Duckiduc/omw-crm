import { query } from "../db/client.ts";

/** Installation-wide values that aren't part of the workspace itself. */
export async function getSystemSetting(key: string): Promise<string | null> {
  const rows = await query<{ setting_value: string }>(
    "SELECT setting_value FROM system_settings WHERE setting_key = $1",
    [key],
  );
  return rows[0]?.setting_value ?? null;
}

export async function setSystemSetting(key: string, value: string): Promise<void> {
  await query(
    `INSERT INTO system_settings (setting_key, setting_value) VALUES ($1, $2)
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_at = NOW()`,
    [key, value],
  );
}

export async function deleteSystemSetting(key: string): Promise<void> {
  await query("DELETE FROM system_settings WHERE setting_key = $1", [key]);
}
