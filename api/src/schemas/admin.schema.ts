import { z } from "zod";

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().optional(),
  role: z.enum(["user", "admin"]).optional(),
});

const email = z.string().trim().toLowerCase().email();

export const createUserSchema = z.object({
  email,
  password: z.string().min(6),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  role: z.enum(["user", "admin"]).optional(),
});

export const updateUserSchema = z.object({
  email: email.optional(),
  password: z.string().min(6).optional(),
  firstName: z.string().trim().min(1).optional(),
  lastName: z.string().trim().min(1).optional(),
  role: z.enum(["user", "admin"]).optional(),
});

export const updateSettingSchema = z.object({
  value: z.string().min(1, "Setting value is required"),
});
