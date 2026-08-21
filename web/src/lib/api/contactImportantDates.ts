import { request } from "./client";
import type { ContactImportantDate, UpcomingContactImportantDate } from "@/lib/types/contact";

export const contactImportantDatesApi = {
  list: (contactId: number) =>
    request<{ importantDates: ContactImportantDate[] }>(
      `/contact-important-dates/contact/${contactId}`,
    ),
  upcoming: () => request<UpcomingContactImportantDate[]>("/contact-important-dates/upcoming"),
  create: (payload: { contactId: number; label: string; date: string; recurring?: boolean }) =>
    request<ContactImportantDate>("/contact-important-dates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: number, payload: { label?: string; date?: string; recurring?: boolean }) =>
    request<ContactImportantDate>(`/contact-important-dates/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id: number) =>
    request<{ message: string }>(`/contact-important-dates/${id}`, { method: "DELETE" }),
};
