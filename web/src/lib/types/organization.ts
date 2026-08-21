export interface Organization {
  id: number;
  name: string;
  industry: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  contactCount?: number;
  dealCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationFormValues {
  name: string;
  industry?: string;
  website?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}
