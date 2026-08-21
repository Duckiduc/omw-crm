import { z } from "zod";

export const listOrganizationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().optional(),
});

const optionalUrl = z.string().trim().url().optional().or(z.literal(""));
const optionalEmail = z.string().trim().toLowerCase().email().optional().or(z.literal(""));

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  industry: z.string().trim().optional(),
  website: optionalUrl,
  phone: z.string().trim().optional(),
  email: optionalEmail,
  address: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(1).optional(),
  industry: z.string().trim().optional(),
  website: optionalUrl,
  phone: z.string().trim().optional(),
  email: optionalEmail,
  address: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});
