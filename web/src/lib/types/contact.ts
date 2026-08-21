export type ContactStatus = "hot" | "warm" | "cold" | "all_good";

export interface Contact {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  organizationId: number | null;
  organizationName?: string | null;
  notes: string | null;
  tags: string[];
  status: ContactStatus;
  isSharedWithMe?: boolean;
  permission?: "read" | "write";
  createdAt: string;
  updatedAt: string;
}

export interface ContactFormValues {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  position?: string;
  organizationId?: number;
  notes?: string;
  tags?: string[];
  status?: ContactStatus;
}
