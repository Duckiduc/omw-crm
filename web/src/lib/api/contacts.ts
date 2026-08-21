import { request } from "./client";
import type { Contact, ContactFormValues } from "@/lib/types/contact";
import type { Pagination } from "@/lib/types/pagination";

export interface ListContactsParams {
  page?: number;
  limit?: number;
  search?: string;
  tags?: string;
  status?: string;
  category?: string;
}

function toQueryString(params: ListContactsParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : "";
}

export const contactsApi = {
  list: (params: ListContactsParams = {}) =>
    request<{ contacts: Contact[]; pagination: Pagination }>(
      `/contacts${toQueryString(params)}`,
    ),

  get: (id: number) => request<Contact>(`/contacts/${id}`),

  create: (payload: ContactFormValues) =>
    request<Contact>("/contacts", { method: "POST", body: JSON.stringify(payload) }),

  update: (id: number, payload: Partial<ContactFormValues>) =>
    request<Contact>(`/contacts/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  remove: (id: number) => request<{ message: string }>(`/contacts/${id}`, { method: "DELETE" }),

  allTags: () => request<{ tags: string[] }>("/contacts/tags/all"),
};
