import type { User } from "@/lib/types/user";

export type AdminUser = User;

export interface SystemSetting {
  value: string;
  description: string;
}

export interface UserStats {
  total: number;
  admins: number;
  regularUsers: number;
  newThisMonth: number;
}
