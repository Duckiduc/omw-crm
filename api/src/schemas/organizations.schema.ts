import { z } from "zod";
import { pageSchema, scopeSchema } from "../utils/list.ts";

export const organizationTypeEnum = z.enum(["prospect", "customer", "former_customer", "supplier", "partner"]);

export const listOrganizationsQuerySchema = z.object({
  ...pageSchema,
  search: z.string().trim().optional(),
  type: organizationTypeEnum.optional(),
  scope: scopeSchema,
  ownerId: z.coerce.number().int().optional(),
});

const text = (max: number) => z.string().trim().max(max).nullable().optional();
const digits = (length: number) =>
  z.string().transform((value) => value.replace(/\s/g, "")).pipe(
    z.string().regex(new RegExp(`^(\\d{${length}})?$`), `Must have ${length} digits`),
  ).nullable().optional();

const fields = {
  legalName: text(255),
  siren: digits(9),
  siret: digits(14),
  vatNumber: text(20),
  activityCode: text(10),
  type: organizationTypeEnum.optional(),
  industry: text(100),
  website: z.string().trim().url().regex(/^https?:/i).max(255).nullable().optional().or(z.literal("")),
  phone: text(50),
  email: z.string().trim().toLowerCase().email().max(255).nullable().optional().or(z.literal("")),
  address: text(1000),
  postalCode: text(20),
  city: text(100),
  country: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/).nullable().optional(),
  deliveryAddress: text(1000),
  deliveryPostalCode: text(20),
  deliveryCity: text(100),
  deliveryCountry: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/).nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  isPrivate: z.boolean().optional(),
  ownerId: z.number().int().optional(),
};

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(255),
  ...fields,
  /** Set after the user has seen the likely duplicates. */
  allowDuplicate: z.boolean().optional(),
});
export const updateOrganizationSchema = z.object({ name: z.string().trim().min(1).max(255).optional(), ...fields });
