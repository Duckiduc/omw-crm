import { request } from "./client";
import type { AdminUser, SystemSetting, UserStats } from "@/lib/types/admin";
import type { Pagination } from "@/lib/types/pagination";

export interface ListUsersParams {
  page?: number;
  limit?: number;
  search?: string;
  role?: string;
}

function toQueryString(params: ListUsersParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export interface UserFormValues {
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  role?: "user" | "admin";
}

export const adminApi = {
  listUsers: (params: ListUsersParams = {}) =>
    request<{ users: AdminUser[]; pagination: Pagination }>(`/admin/users${toQueryString(params)}`),

  getUser: (id: number) => request<AdminUser>(`/admin/users/${id}`),

  createUser: (payload: UserFormValues) =>
    request<AdminUser>("/admin/users", { method: "POST", body: JSON.stringify(payload) }),

  updateUser: (id: number, payload: Partial<UserFormValues>) =>
    request<AdminUser>(`/admin/users/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  deleteUser: (id: number) => request<{ message: string }>(`/admin/users/${id}`, { method: "DELETE" }),

  getUserStats: () => request<UserStats>("/admin/users/stats/overview"),

  getSystemSettings: () => request<{ settings: Record<string, SystemSetting> }>("/admin/settings"),

  updateSystemSetting: (key: string, value: string) =>
    request<{ setting_key: string; setting_value: string; description: string }>(`/admin/settings/${key}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
};
