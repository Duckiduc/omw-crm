export type ContactStatus = "hot" | "warm" | "cold" | "all_good";
export type ContactCategory = "personal" | "professional";
export type ContactRelationship = "family" | "friend" | "partner" | "acquaintance" | "other";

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
  category: ContactCategory;
  relationship: ContactRelationship | null;
  birthday: string | null;
  howWeMet: string | null;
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
  category?: ContactCategory;
  relationship?: ContactRelationship;
  birthday?: string;
  howWeMet?: string;
}

export interface ContactImportantDate {
  id: number;
  contactId: number;
  label: string;
  date: string;
  recurring: boolean;
  createdAt: string;
}

export interface UpcomingContactImportantDate extends ContactImportantDate {
  contactName: string;
  nextOccurrence: string;
}
