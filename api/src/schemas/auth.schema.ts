import { z } from "zod";
import { newPasswordSchema } from "../utils/password.ts";

export const emailSchema = z.string().trim().toLowerCase().email().max(255);
const name = z.string().trim().min(1).max(100);
export const languageSchema = z.enum(["fr", "en"]);

export const setupSchema = z.object({
  code: z.string().trim().optional(),
  workspaceName: z.string().trim().min(1).max(255),
  language: languageSchema,
  firstName: name,
  lastName: name,
  email: emailSchema,
  password: newPasswordSchema,
});

export const loginSchema = z.object({ email: z.string().trim().toLowerCase().min(1), password: z.string().min(1) });
export const twoFactorLoginSchema = z.object({ ticket: z.string().min(1), code: z.string().trim().min(6) });
export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
  firstName: name,
  lastName: name,
  password: newPasswordSchema,
});
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(1), password: newPasswordSchema });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: newPasswordSchema });
export const updateProfileSchema = z.object({
  firstName: name.optional(),
  lastName: name.optional(),
  language: languageSchema.nullable().optional(),
  morningEmail: z.boolean().optional(),
});
export const twoFactorCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits") });
export const passwordOnlySchema = z.object({ password: z.string().min(1) });
