import { z } from "zod";
import { emailSchema, languageSchema } from "./auth.schema.ts";
import { pageSchema } from "../utils/list.ts";

export const roleSchema = z.enum(["admin", "manager", "member", "reader"]);

export const listUsersQuerySchema = z.object({
  ...pageSchema,
  search: z.string().trim().optional(),
  role: roleSchema.optional(),
  status: z.enum(["active", "removed"]).optional(),
});

export const inviteSchema = z.object({
  invitations: z.array(z.object({
    email: emailSchema,
    role: roleSchema.default("member"),
    /** A team is created when no team has this name yet. */
    team: z.string().trim().max(100).optional(),
  })).min(1).max(250),
});

export const updateUserSchema = z.object({
  email: emailSchema.optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  role: roleSchema.optional(),
  teamId: z.number().int().nullable().optional(),
});

/** Who takes over. Several people share the records between them. */
export const removeUserSchema = z.object({ recipients: z.array(z.number().int()).min(1).max(50) });
export const teamSchema = z.object({ name: z.string().trim().min(1).max(100) });

export const workspaceSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  language: languageSchema.optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
  timezone: z.string().refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone").optional(),
  personalMode: z.boolean().optional(),
  companyLookup: z.boolean().optional(),
  versionCheck: z.boolean().optional(),
  contactAgainDays: z.number().int().min(1).max(3650).optional(),
});

export const mailSchema = z.object({
  host: z.string().trim().min(1),
  port: z.number().int().min(1).max(65535),
  security: z.enum(["tls", "starttls", "none"]),
  user: z.string().trim().optional(),
  /** Left out to keep the saved one. */
  password: z.string().optional(),
  from: emailSchema,
  appUrl: z.string().url().refine((url) => /^https?:/.test(url)),
});

export const auditQuerySchema = z.object({
  ...pageSchema,
  action: z.string().optional(),
  userId: z.coerce.number().int().optional(),
});
