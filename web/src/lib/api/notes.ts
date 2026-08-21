import { request } from "./client";
import type { ActivityNote, ContactNote } from "@/lib/types/note";

export const contactNotesApi = {
  list: (contactId: number) =>
    request<{ notes: ContactNote[] }>(`/contact-notes/contact/${contactId}`),
  create: (contactId: number, content: string) =>
    request<ContactNote>("/contact-notes", {
      method: "POST",
      body: JSON.stringify({ contactId, content }),
    }),
  update: (id: number, content: string) =>
    request<ContactNote>(`/contact-notes/${id}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  remove: (id: number) => request<{ message: string }>(`/contact-notes/${id}`, { method: "DELETE" }),
};

export const activityNotesApi = {
  list: (activityId: number) =>
    request<{ notes: ActivityNote[] }>(`/activity-notes/activity/${activityId}`),
  create: (activityId: number, content: string) =>
    request<ActivityNote>("/activity-notes", {
      method: "POST",
      body: JSON.stringify({ activityId, content }),
    }),
  update: (id: number, content: string) =>
    request<ActivityNote>(`/activity-notes/${id}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  remove: (id: number) => request<{ message: string }>(`/activity-notes/${id}`, { method: "DELETE" }),
};
