import { request, requestFormData } from "./client";
import type {
  Contact,
  ContactCategory,
  ContactFormValues,
  ContactUpdateValues,
  ImportContact,
  ImportPreview,
} from "@/lib/types/contact";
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

  update: (id: number, payload: ContactUpdateValues) =>
    request<Contact>(`/contacts/${id}`, { method: "PUT", body: JSON.stringify(payload) }),

  remove: (id: number) => request<{ message: string }>(`/contacts/${id}`, { method: "DELETE" }),

  allTags: () => request<{ tags: string[] }>("/contacts/tags/all"),

  logContact: (id: number) => request<Contact>(`/contacts/${id}/log-contact`, { method: "PATCH" }),

  overdueCheckIns: () => request<Contact[]>("/contacts/overdue-check-ins"),

  uploadPhoto: (id: number, file: File) => {
    const formData = new FormData();
    formData.set("photo", file);
    return requestFormData<Contact>(`/contacts/${id}/photo`, formData);
  },

  previewImport: (file: File) => {
    const formData = new FormData();
    formData.set("file", file);
    return requestFormData<ImportPreview>("/contacts/import/preview", formData);
  },

  import: (payload: { category: ContactCategory; createOrganizations: boolean; contacts: ImportContact[] }) =>
    request<{ imported: number; organizationsCreated: number }>("/contacts/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  removePhoto: (id: number) => request<Contact>(`/contacts/${id}/photo`, { method: "DELETE" }),
};
