import { request } from "./client";
import type { Organization, OrganizationFormValues } from "@/lib/types/organization";
import type { Pagination } from "@/lib/types/pagination";

export interface ListOrganizationsParams {
  page?: number;
  limit?: number;
  search?: string;
}

function toQueryString(params: ListOrganizationsParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export const organizationsApi = {
  list: (params: ListOrganizationsParams = {}) =>
    request<{ organizations: Organization[]; pagination: Pagination }>(
      `/organizations${toQueryString(params)}`,
    ),

  get: (id: number) => request<Organization>(`/organizations/${id}`),

  create: (payload: OrganizationFormValues) =>
    request<Organization>("/organizations", { method: "POST", body: JSON.stringify(payload) }),

  update: (id: number, payload: Partial<OrganizationFormValues>) =>
    request<Organization>(`/organizations/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  remove: (id: number) =>
    request<{ message: string }>(`/organizations/${id}`, { method: "DELETE" }),
};
