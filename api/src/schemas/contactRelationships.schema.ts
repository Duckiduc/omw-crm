import { z } from "zod";

export const createContactRelationshipSchema = z.object({
  contactId: z.number().int().min(1),
  relatedContactId: z.number().int().min(1),
  label: z.string().trim().min(1, "Label is required").max(50),
});
