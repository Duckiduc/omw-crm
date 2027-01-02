export type Role = "admin" | "manager" | "member" | "reader";
export type Language = "fr" | "en";

export interface UserRow {
  id: number;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  language: Language | null;
  deactivated_at: Date | null;
  session_version: number;
  totp_secret: string | null;
  totp_enabled: boolean;
  totp_last_step: bigint;
  recovery_codes: string[];
  morning_email: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface WorkspaceRow {
  id: number;
  name: string;
  language: Language;
  currency: string;
  timezone: string;
  personal_mode: boolean;
  company_lookup: boolean;
  version_check: boolean;
  contact_again_days: number;
}

export interface OrganizationRow {
  id: number;
  name: string;
  industry: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  owner_id: number;
  workspace_id: number;
  is_private: boolean;
  legal_name: string | null;
  siren: string | null;
  siret: string | null;
  vat_number: string | null;
  activity_code: string | null;
  type: "prospect" | "customer" | "former_customer" | "supplier" | "partner";
  postal_code: string | null;
  city: string | null;
  country: string | null;
  delivery_address: string | null;
  delivery_postal_code: string | null;
  delivery_city: string | null;
  delivery_country: string | null;
  customer_since: Date | null;
  customer_until: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ContactRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  organization_id: number | null;
  notes: string | null;
  tags: string[];
  status: "hot" | "warm" | "cold" | "all_good";
  category: "personal" | "professional";
  relationship: "family" | "friend" | "partner" | "acquaintance" | "other" | null;
  birthday: Date | null;
  how_we_met: string | null;
  last_contacted_at: Date | null;
  check_in_frequency_days: number | null;
  photo_url: string | null;
  owner_id: number;
  workspace_id: number;
  data_source: string | null;
  audience: "professional" | "consumer";
  anonymised_at: Date | null;
  import_batch_id: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface ContactRelationshipRow {
  id: number;
  contact_id: number;
  related_contact_id: number;
  label: string;
  created_at: Date;
}

export interface ContactGiftIdeaRow {
  id: number;
  contact_id: number;
  description: string;
  occasion: string | null;
  purchased: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ContactImportantDateRow {
  id: number;
  contact_id: number;
  label: string;
  date: Date;
  recurring: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface DealStageRow {
  id: number;
  name: string;
  order_index: number;
  workspace_id: number;
  kind: "open" | "won" | "lost";
  default_probability: number;
  archived_at: Date | null;
  created_at: Date;
}

export interface DealRow {
  id: number;
  title: string;
  value: string;
  currency: string;
  stage_id: number;
  contact_id: number | null;
  organization_id: number | null;
  expected_close_date: Date | null;
  probability: number | null;
  notes: string | null;
  owner_id: number;
  workspace_id: number;
  is_private: boolean;
  closed_at: Date | null;
  lost_reason_id: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface ActivityRow {
  id: number;
  type: "call" | "email" | "meeting" | "note" | "task";
  subject: string;
  description: string | null;
  due_date: Date | null;
  completed: boolean;
  contact_id: number | null;
  organization_id: number | null;
  deal_id: number | null;
  owner_id: number;
  assignee_id: number | null;
  workspace_id: number;
  is_private: boolean;
  direction: "in" | "out" | null;
  end_at: Date | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ActivityNoteRow {
  id: number;
  title: string | null;
  content: string;
  activity_id: number;
  user_id: number;
  created_at: Date;
  updated_at: Date;
}

export interface SystemSettingRow {
  id: number;
  setting_key: string;
  setting_value: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}
