import { z } from "zod";

export const shareableTypeEnum = z.enum(["contact", "activity", "deal"]);

export const listSharesQuerySchema = z.object({
  type: shareableTypeEnum.optional(),
  resource_type: shareableTypeEnum.optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const createShareSchema = z.object({
  resourceType: shareableTypeEnum,
  resourceId: z.number().int().min(1),
  sharedWithUserId: z.number().int().min(1),
  permission: z.enum(["read", "write"]).optional(),
});

export const updateShareSchema = z.object({
  permission: z.enum(["read", "write"]),
});
