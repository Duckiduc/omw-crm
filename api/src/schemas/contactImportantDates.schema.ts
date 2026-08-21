import { z } from "zod";

export const createContactImportantDateSchema = z.object({
  contactId: z.number().int().min(1),
  label: z.string().trim().min(1, "Label is required"),
  date: z.string().trim().date("Date must be in YYYY-MM-DD format"),
  recurring: z.boolean().optional(),
});

export const updateContactImportantDateSchema = z.object({
  label: z.string().trim().min(1).optional(),
  date: z.string().trim().date("Date must be in YYYY-MM-DD format").optional(),
  recurring: z.boolean().optional(),
});
