export interface DealStage {
  id: number;
  name: string;
  order_index: number;
}

export interface Deal {
  id: number;
  title: string;
  value: string;
  currency: string;
  stage_id: number | null;
  stage_name?: string | null;
  contact_id: number | null;
  contact_name?: string | null;
  organization_id: number | null;
  organization_name?: string | null;
  expected_close_date: string | null;
  probability: number;
  notes: string | null;
  is_shared_with_me?: boolean;
  permissions?: "read" | "write";
  created_at: string;
  updated_at: string;
}

export interface DealFormValues {
  title: string;
  value?: number;
  currency?: string;
  stageId?: number;
  contactId?: number;
  organizationId?: number;
  expectedCloseDate?: string;
  probability?: number;
  notes?: string;
}

/** Sending `null` for a link clears it; leaving it out keeps it as is. */
export type DealUpdateValues = Partial<Omit<DealFormValues, "stageId" | "contactId" | "organizationId">> & {
  stageId?: number | null;
  contactId?: number | null;
  organizationId?: number | null;
};

export interface DealsByStage {
  [stageId: string]: {
    stage: DealStage;
    deals: Deal[];
  };
}
