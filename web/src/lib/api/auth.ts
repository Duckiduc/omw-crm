import { request } from "./client";
import type { User } from "@/lib/types/user";

export interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    request<{ message: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: LoginPayload) =>
    request<{ message: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),

  getCurrentUser: () => request<{ user: User }>("/auth/me"),

  changePassword: (payload: ChangePasswordPayload) =>
    request<{ message: string }>("/auth/change-password", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
