import { z } from "zod";

export const createContactGiftIdeaSchema = z.object({
  contactId: z.number().int().min(1),
  description: z.string().trim().min(1, "Description is required"),
  occasion: z.string().trim().optional(),
});

export const updateContactGiftIdeaSchema = z.object({
  description: z.string().trim().min(1).optional(),
  occasion: z.string().trim().optional(),
  purchased: z.boolean().optional(),
});
