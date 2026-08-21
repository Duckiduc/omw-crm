import { z } from "zod";

export const createContactNoteSchema = z.object({
  contactId: z.number().int().min(1),
  content: z.string().trim().min(1, "Note content is required"),
});

export const createActivityNoteSchema = z.object({
  activityId: z.number().int().min(1),
  content: z.string().trim().min(1, "Note content is required"),
});

export const updateNoteSchema = z.object({
  content: z.string().trim().min(1, "Note content is required"),
});
