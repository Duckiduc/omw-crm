export interface UserRow {
  id: number;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  role: "user" | "admin";
  created_at: Date;
  updated_at: Date;
}

export type PublicUser = Omit<UserRow, "password">;

export interface OrganizationRow {
  id: number;
  name: string;
  industry: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  user_id: number;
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
  user_id: number;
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
  user_id: number;
  created_at: Date;
}

export interface DealRow {
  id: number;
  title: string;
  value: string;
  currency: string;
  stage_id: number | null;
  contact_id: number | null;
  organization_id: number | null;
  expected_close_date: Date | null;
  probability: number;
  notes: string | null;
  user_id: number;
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
  user_id: number;
  created_at: Date;
  updated_at: Date;
}

export interface ContactNoteRow {
  id: number;
  title: string | null;
  content: string;
  contact_id: number;
  user_id: number;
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

export interface ShareRow {
  id: number;
  item_type: "contact" | "organization" | "deal" | "activity";
  item_id: number;
  shared_by_user_id: number;
  shared_with_user_id: number;
  permissions: "read" | "write";
  created_at: Date;
}

export interface SystemSettingRow {
  id: number;
  setting_key: string;
  setting_value: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}
