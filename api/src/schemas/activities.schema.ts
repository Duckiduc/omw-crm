import { z } from "zod";
import { pageSchema, scopeSchema } from "../utils/list.ts";

export const activityTypeEnum = z.enum(["call", "email", "meeting", "note", "task"]);
const flag = z.enum(["true", "false"]).transform((value) => value === "true").optional();

export const listActivitiesQuerySchema = z.object({
  ...pageSchema,
  search: z.string().trim().optional(),
  type: activityTypeEnum.optional(),
  completed: flag,
  scope: scopeSchema,
  contactId: z.coerce.number().int().optional(),
  organizationId: z.coerce.number().int().optional(),
  dealId: z.coerce.number().int().optional(),
});

/** A moment with its time zone, or a plain day. */
const moment = z.string().trim().refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Invalid date")
  .nullable().optional();
const fields = {
  description: z.string().trim().nullable().optional(),
  dueDate: moment,
  endAt: moment,
  direction: z.enum(["in", "out"]).nullable().optional(),
  assigneeId: z.number().int().optional(),
  contactId: z.number().int().nullable().optional(),
  organizationId: z.number().int().nullable().optional(),
  dealId: z.number().int().nullable().optional(),
  isPrivate: z.boolean().optional(),
};

export const createActivitySchema = z.object({
  type: activityTypeEnum,
  subject: z.string().trim().max(255).default(""),
  completed: z.boolean().optional(),
  /** When it happened, if not just now. */
  completedAt: moment,
  ...fields,
}).refine((a) => a.subject || a.description, { message: "Write a subject or a description", path: ["subject"] });

export const updateActivitySchema = z.object({
  type: activityTypeEnum.optional(),
  subject: z.string().trim().max(255).optional(),
  ...fields,
});

export const completeActivitySchema = z.object({
  completed: z.boolean(),
  direction: z.enum(["in", "out"]).nullable().optional(),
});
