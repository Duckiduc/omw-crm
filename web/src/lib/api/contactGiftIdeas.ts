import { request } from "./client";
import type { ContactGiftIdea } from "@/lib/types/contact";

export const contactGiftIdeasApi = {
  list: (contactId: number) =>
    request<{ giftIdeas: ContactGiftIdea[] }>(`/contact-gift-ideas/contact/${contactId}`),
  create: (payload: { contactId: number; description: string; occasion?: string }) =>
    request<ContactGiftIdea>("/contact-gift-ideas", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: number, payload: { description?: string; occasion?: string; purchased?: boolean }) =>
    request<ContactGiftIdea>(`/contact-gift-ideas/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id: number) =>
    request<{ message: string }>(`/contact-gift-ideas/${id}`, { method: "DELETE" }),
};
