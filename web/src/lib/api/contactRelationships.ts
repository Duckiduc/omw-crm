import { request } from "./client";
import type { ContactRelationshipLink } from "@/lib/types/contact";

export const contactRelationshipsApi = {
  list: (contactId: number) =>
    request<{ relationships: ContactRelationshipLink[] }>(
      `/contact-relationships/contact/${contactId}`,
    ),
  create: (payload: { contactId: number; relatedContactId: number; label: string }) =>
    request<ContactRelationshipLink>("/contact-relationships", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  remove: (id: number) =>
    request<{ message: string }>(`/contact-relationships/${id}`, { method: "DELETE" }),
};
