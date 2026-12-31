import { z } from "zod";

export const activityTypeEnum = z.enum(["call", "email", "meeting", "note", "task"]);

export const listActivitiesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().optional(),
  type: activityTypeEnum.optional(),
  completed: z.coerce.boolean().optional(),
  contactId: z.coerce.number().int().optional(),
  organizationId: z.coerce.number().int().optional(),
  dealId: z.coerce.number().int().optional(),
});

export const createActivitySchema = z.object({
  type: activityTypeEnum,
  subject: z.string().trim().min(1, "Subject is required"),
  description: z.string().trim().optional(),
  dueDate: z.string().trim().optional(),
  contactId: z.number().int().optional(),
  organizationId: z.number().int().optional(),
  dealId: z.number().int().optional(),
});

export const updateActivitySchema = z.object({
  type: activityTypeEnum.optional(),
  subject: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  dueDate: z.string().trim().optional(),
  completed: z.boolean().optional(),
  contactId: z.number().int().optional().nullable(),
  organizationId: z.number().int().optional().nullable(),
  dealId: z.number().int().optional().nullable(),
});
