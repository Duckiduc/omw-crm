import { z } from "zod";
import { pageSchema, scopeSchema } from "../utils/list.ts";

export const contactStatusEnum = z.enum(["hot", "warm", "cold", "all_good"]);
export const contactCategoryEnum = z.enum(["personal", "professional"]);
export const contactRelationshipEnum = z.enum([
  "family",
  "friend",
  "partner",
  "acquaintance",
  "other",
]);

export const permissionChannelEnum = z.enum(["email", "phone"]);

export const listContactsQuerySchema = z.object({
  ...pageSchema,
  search: z.string().trim().optional(),
  tags: z.string().trim().optional(),
  status: contactStatusEnum.optional(),
  category: contactCategoryEnum.optional(),
  scope: scopeSchema,
  ownerId: z.coerce.number().int().optional(),
  organizationId: z.coerce.number().int().optional(),
  /** Only people who may be prospected this way. */
  reachableBy: permissionChannelEnum.optional(),
});

const text = (max: number) => z.string().trim().max(max).nullable().optional();
const fields = {
  email: z.string().trim().toLowerCase().email().max(255).nullable().optional().or(z.literal("")),
  phone: text(50),
  position: text(100),
  organizationId: z.coerce.number().int().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  tags: z.array(z.string().trim().max(50)).max(50).optional(),
  status: contactStatusEnum.optional(),
  relationship: contactRelationshipEnum.nullable().optional(),
  birthday: z.string().trim().date().nullable().optional().or(z.literal("")),
  howWeMet: z.string().trim().nullable().optional(),
  checkInFrequencyDays: z.number().int().positive().nullable().optional(),
  dataSource: text(255),
  audience: z.enum(["professional", "consumer"]).optional(),
  ownerId: z.number().int().optional(),
};

export const createContactSchema = z.object({
  firstName: z.string().trim().max(100).default(""),
  lastName: z.string().trim().max(100).default(""),
  category: contactCategoryEnum.default("professional"),
  ...fields,
  /** Set after the user has seen the likely duplicates. */
  allowDuplicate: z.boolean().optional(),
});

export const updateContactSchema = z.object({
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  ...fields,
});
