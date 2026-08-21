import { query } from "../db/client.ts";
import type { SystemSettingRow } from "../types/db.ts";

export async function getSystemSetting(
  settingKey: string,
  defaultValue: string | null = null,
): Promise<string | null> {
  const rows = await query<Pick<SystemSettingRow, "setting_value">>(
    "SELECT setting_value FROM system_settings WHERE setting_key = $1",
    [settingKey],
  );
  return rows.length === 0 ? defaultValue : rows[0].setting_value;
}

export async function isRegistrationEnabled(): Promise<boolean> {
  const value = await getSystemSetting("registration_enabled", "true");
  return value === "true";
}

export async function getMaxUsers(): Promise<number> {
  const value = await getSystemSetting("max_users", "0");
  return parseInt(value ?? "0", 10) || 0;
}

export async function isUserLimitReached(): Promise<boolean> {
  const maxUsers = await getMaxUsers();
  if (maxUsers === 0) return false;

  const rows = await query<{ total: string }>("SELECT COUNT(*) AS total FROM users");
  return parseInt(rows[0].total, 10) >= maxUsers;
}
