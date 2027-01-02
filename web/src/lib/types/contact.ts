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
  lastContactedAt: string | null;
  checkInFrequencyDays: number | null;
  photoUrl: string | null;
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
  checkInFrequencyDays?: number | null;
}

/** Sending `null` for a link clears it; leaving it out keeps it as is. */
export type ContactUpdateValues = Partial<Omit<ContactFormValues, "organizationId">> & {
  organizationId?: number | null;
};

/** A contact read from an export file, not saved yet. */
export interface ImportContact {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  position?: string;
  organization?: string;
  notes?: string;
  tags?: string[];
  status?: ContactStatus;
  relationship?: ContactRelationship;
  birthday?: string;
  howWeMet?: string;
}

export interface ImportPreview {
  /** `duplicate` says who the contact looks the same as, if anyone. */
  contacts: (ImportContact & { duplicate: string | null })[];
  skipped: number;
}

export interface ContactRelationshipLink {
  id: number;
  contactId: number;
  relatedContactId: number;
  label: string;
  contactName: string;
  relatedContactName: string;
  createdAt: string;
}

export interface ContactGiftIdea {
  id: number;
  contactId: number;
  description: string;
  occasion: string | null;
  purchased: boolean;
  createdAt: string;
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
