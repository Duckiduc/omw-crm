import { z } from "zod";

export const listDealsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().optional(),
  stageId: z.coerce.number().int().optional(),
  organizationId: z.coerce.number().int().optional(),
});

export const createDealSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  value: z.number().min(0).optional(),
  currency: z.string().trim().length(3).optional(),
  stageId: z.number().int().optional(),
  contactId: z.number().int().optional(),
  organizationId: z.number().int().optional(),
  expectedCloseDate: z.string().trim().optional(),
  probability: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().optional(),
});

export const updateDealSchema = z.object({
  title: z.string().trim().min(1).optional(),
  value: z.number().min(0).optional(),
  currency: z.string().trim().length(3).optional(),
  stageId: z.number().int().optional().nullable(),
  contactId: z.number().int().optional().nullable(),
  organizationId: z.number().int().optional().nullable(),
  expectedCloseDate: z.string().trim().optional(),
  probability: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().optional(),
});
