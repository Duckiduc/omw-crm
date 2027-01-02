import { z } from "zod";

export const contactStatusEnum = z.enum(["hot", "warm", "cold", "all_good"]);
export const contactCategoryEnum = z.enum(["personal", "professional"]);
export const contactRelationshipEnum = z.enum([
  "family",
  "friend",
  "partner",
  "acquaintance",
  "other",
]);

export const listContactsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().optional(),
  tags: z.string().trim().optional(),
  status: contactStatusEnum.optional(),
  category: contactCategoryEnum.optional(),
});

const email = z.string().trim().toLowerCase().email().optional().or(z.literal(""));
const birthday = z.string().trim().date().optional().or(z.literal(""));

export const createContactSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().optional(),
  email,
  phone: z.string().trim().optional(),
  position: z.string().trim().optional(),
  organizationId: z.coerce.number().int().optional(),
  notes: z.string().trim().optional(),
  tags: z.array(z.string()).optional(),
  status: contactStatusEnum.optional(),
  category: contactCategoryEnum.optional(),
  relationship: contactRelationshipEnum.optional(),
  birthday,
  howWeMet: z.string().trim().optional(),
  checkInFrequencyDays: z.number().int().positive().optional().nullable(),
});

export const updateContactSchema = z.object({
  firstName: z.string().trim().min(1).optional(),
  lastName: z.string().trim().optional(),
  email,
  phone: z.string().trim().optional(),
  position: z.string().trim().optional(),
  organizationId: z.coerce.number().int().optional().nullable(),
  notes: z.string().trim().optional(),
  tags: z.array(z.string()).optional(),
  status: contactStatusEnum.optional(),
  category: contactCategoryEnum.optional(),
  relationship: contactRelationshipEnum.optional(),
  birthday,
  howWeMet: z.string().trim().optional(),
  checkInFrequencyDays: z.number().int().positive().optional().nullable(),
});

export const importContactsSchema = z.object({
  category: contactCategoryEnum,
  /** When false, contacts are only linked to organizations that already exist. */
  createOrganizations: z.boolean(),
  contacts: z.array(z.object({
    firstName: z.string().trim().min(1, "First name is required").max(100),
    lastName: z.string().trim().max(100),
    email: z.string().trim().toLowerCase().email().max(255).optional(),
    phone: z.string().trim().max(50).optional(),
    position: z.string().trim().max(100).optional(),
    organization: z.string().trim().max(255).optional(),
    notes: z.string().trim().optional(),
    tags: z.array(z.string()).optional(),
    status: contactStatusEnum.optional(),
    relationship: contactRelationshipEnum.optional(),
    birthday: z.string().date().optional(),
    howWeMet: z.string().trim().optional(),
  })).min(1, "Select at least one contact").max(10_000, "Import at most 10,000 contacts at a time"),
});
