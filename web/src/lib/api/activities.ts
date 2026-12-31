import { request } from "./client";
import type { Activity, ActivityFormValues, ActivityUpdateValues } from "@/lib/types/activity";
import type { Pagination } from "@/lib/types/pagination";

export interface ListActivitiesParams {
  page?: number;
  limit?: number;
  search?: string;
  type?: string;
  completed?: boolean;
  contactId?: number;
  organizationId?: number;
  dealId?: number;
}

function toQueryString(params: ListActivitiesParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export const activitiesApi = {
  list: (params: ListActivitiesParams = {}) =>
    request<{ activities: Activity[]; pagination: Pagination }>(
      `/activities${toQueryString(params)}`,
    ),

  upcoming: () => request<Activity[]>("/activities/upcoming"),

  get: (id: number) => request<Activity>(`/activities/${id}`),

  create: (payload: ActivityFormValues) =>
    request<Activity>("/activities", { method: "POST", body: JSON.stringify(payload) }),

  update: (id: number, payload: ActivityUpdateValues) =>
    request<Activity>(`/activities/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  toggleComplete: (id: number) =>
    request<Activity>(`/activities/${id}/toggle-complete`, { method: "PATCH" }),

  remove: (id: number) => request<{ message: string }>(`/activities/${id}`, { method: "DELETE" }),
};
