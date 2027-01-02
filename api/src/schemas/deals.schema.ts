import { z } from "zod";
import { pageSchema, scopeSchema } from "../utils/list.ts";

const filters = {
  search: z.string().trim().optional(),
  scope: scopeSchema,
  ownerId: z.coerce.number().int().optional(),
  organizationId: z.coerce.number().int().optional(),
  contactId: z.coerce.number().int().optional(),
};
export const listDealsQuerySchema = z.object({ ...pageSchema, ...filters, stageId: z.coerce.number().int().optional() });
export const boardQuerySchema = z.object(filters);
export const forecastQuerySchema = z.object({ scope: scopeSchema, by: z.enum(["month", "owner", "team"]).optional() });

const date = z.string().trim().date().nullable().optional().or(z.literal(""));
const fields = {
  value: z.number().min(0).max(9_999_999_999).optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
  expectedCloseDate: date,
  /** Null follows the stage's default. */
  probability: z.number().int().min(0).max(100).nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  contactId: z.number().int().nullable().optional(),
  organizationId: z.number().int().nullable().optional(),
  stageId: z.number().int().optional(),
  lostReasonId: z.number().int().optional(),
  isPrivate: z.boolean().optional(),
  ownerId: z.number().int().optional(),
};
export const createDealSchema = z.object({ title: z.string().trim().min(1, "Title is required").max(255), ...fields });
export const updateDealSchema = z.object({ title: z.string().trim().min(1).max(255).optional(), ...fields });

const stageName = z.string().trim().min(1).max(100);
const probability = z.number().int().min(0).max(100);
export const createStageSchema = z.object({
  name: stageName,
  kind: z.enum(["open", "won", "lost"]),
  defaultProbability: probability.optional(),
});
export const updateStageSchema = z.object({ name: stageName.optional(), defaultProbability: probability.optional() });
export const reorderStagesSchema = z.object({ ids: z.array(z.number().int()).min(1) });
export const archiveStageSchema = z.object({ moveTo: z.number().int().optional() });
export const lostReasonsSchema = z.object({
  reasons: z.array(z.object({ id: z.number().int().optional(), label: z.string().trim().min(1).max(100) })).min(1).max(30),
});
