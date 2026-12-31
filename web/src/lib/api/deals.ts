import { request } from "./client";
import type { Deal, DealFormValues, DealUpdateValues, DealStage, DealsByStage } from "@/lib/types/deal";
import type { Pagination } from "@/lib/types/pagination";

export interface ListDealsParams {
  page?: number;
  limit?: number;
  search?: string;
  stageId?: number;
  organizationId?: number;
}

function toQueryString(params: ListDealsParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export const dealsApi = {
  stages: () => request<DealStage[]>("/deals/stages"),

  list: (params: ListDealsParams = {}) =>
    request<{ deals: Deal[]; pagination: Pagination }>(`/deals${toQueryString(params)}`),

  byStage: () => request<DealsByStage>("/deals/by-stage"),

  get: (id: number) => request<Deal>(`/deals/${id}`),

  create: (payload: DealFormValues) =>
    request<Deal>("/deals", { method: "POST", body: JSON.stringify(payload) }),

  update: (id: number, payload: DealUpdateValues) =>
    request<Deal>(`/deals/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  remove: (id: number) => request<{ message: string }>(`/deals/${id}`, { method: "DELETE" }),
};
