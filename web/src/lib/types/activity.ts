export type ActivityType = "call" | "email" | "meeting" | "note" | "task";

export interface Activity {
  id: number;
  type: ActivityType;
  subject: string;
  description: string | null;
  due_date: string | null;
  completed: boolean;
  contact_id: number | null;
  contact_name?: string | null;
  organization_id: number | null;
  organization_name?: string | null;
  deal_id: number | null;
  deal_title?: string | null;
  is_shared_with_me?: boolean;
  permissions?: "read" | "write";
  created_at: string;
  updated_at: string;
}

export interface ActivityFormValues {
  type: ActivityType;
  subject: string;
  description?: string;
  dueDate?: string;
  contactId?: number;
  organizationId?: number;
  dealId?: number;
}

/** Sending `null` for a link clears it; leaving it out keeps it as is. */
export type ActivityUpdateValues = Partial<Omit<ActivityFormValues, "contactId" | "organizationId" | "dealId">> & {
  contactId?: number | null;
  organizationId?: number | null;
  dealId?: number | null;
};
