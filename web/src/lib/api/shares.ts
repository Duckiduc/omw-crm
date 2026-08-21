import { request } from "./client";
import type { Share, ShareableType, SharePermission, ShareUser } from "@/lib/types/share";
import type { Pagination } from "@/lib/types/pagination";

export interface ListSharesParams {
  type?: ShareableType;
  resource_type?: ShareableType;
  page?: number;
  limit?: number;
}

function toQueryString(params: ListSharesParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export const sharesApi = {
  sharedWithMe: (params: ListSharesParams = {}) =>
    request<{ shares: Share[]; pagination: Pagination }>(`/shares/shared-with-me${toQueryString(params)}`),

  sharedByMe: (params: ListSharesParams = {}) =>
    request<{ shares: Share[]; pagination: Pagination }>(`/shares/shared-by-me${toQueryString(params)}`),

  all: (params: ListSharesParams = {}) => request<Share[]>(`/shares${toQueryString(params)}`),

  usersForSharing: () => request<ShareUser[]>("/shares/users"),

  create: (payload: {
    resourceType: ShareableType;
    resourceId: number;
    sharedWithUserId: number;
    permission?: SharePermission;
  }) => request<Share>("/shares", { method: "POST", body: JSON.stringify(payload) }),

  update: (id: number, permission: SharePermission) =>
    request<Share>(`/shares/${id}`, { method: "PUT", body: JSON.stringify({ permission }) }),

  remove: (id: number) => request<{ message: string }>(`/shares/${id}`, { method: "DELETE" }),
};
