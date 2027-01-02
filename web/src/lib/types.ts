export type Role = "admin" | "manager" | "member" | "reader";
export type Language = "fr" | "en";
export type Scope = "me" | "team" | "all";

export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  teamId: number | null;
  teamName: string | null;
  language: Language | null;
  morningEmail: boolean;
  twoFactorEnabled: boolean;
  workspace: {
    name: string;
    language: Language;
    currency: string;
    timezone: string;
    personalMode: boolean;
    companyLookup: boolean;
    contactAgainDays: number;
  };
}

export interface Pagination {
  page: number;
  total: number;
  totalPages: number;
}

/** What pickers work with. */
export interface Option {
  id: number;
  name: string;
  detail?: string | null;
}

export type OrganizationType = "prospect" | "customer" | "former_customer" | "supplier" | "partner";

export interface Organization {
  id: number;
  name: string;
  legalName: string | null;
  siren: string | null;
  siret: string | null;
  vatNumber: string | null;
  activityCode: string | null;
  type: OrganizationType;
  industry: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
  deliveryAddress: string | null;
  deliveryPostalCode: string | null;
  deliveryCity: string | null;
  deliveryCountry: string | null;
  notes: string | null;
  isPrivate: boolean;
  ownerId: number;
  ownerName?: string;
  canEdit?: boolean;
  customerSince: string | null;
  customerUntil: string | null;
  contactCount?: number;
  dealCount?: number;
  lastExchangeAt?: string | null;
}

export interface OrganizationDetail extends Organization {
  ownerTeam: string | null;
  lastExchange: { type: ActivityType; at: string; direction: Direction | null; contactName: string | null } | null;
  nextStep: { id: number; type: ActivityType; subject: string; dueDate: string; assigneeName: string | null } | null;
  openDeals: { currency: string; value: number; count: number }[];
  contacts: {
    id: number;
    name: string;
    position: string | null;
    email: string | null;
    phone: string | null;
    photoUrl: string | null;
    former: boolean;
    startedOn: string | null;
    endedOn: string | null;
  }[];
  deals: {
    id: number;
    title: string;
    value: number;
    currency: string;
    expectedCloseDate: string | null;
    stageName: string;
    stageKind: StageKind;
  }[];
}

export interface CompanyMatch {
  name: string;
  legalName: string;
  siren: string;
  siret: string | null;
  vatNumber: string;
  activityCode: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  closed: boolean;
}

export type ContactStatus = "hot" | "warm" | "cold" | "all_good";
export type ContactCategory = "personal" | "professional";
export type Relationship = "family" | "friend" | "partner" | "acquaintance" | "other";
export type Channel = "email" | "phone";
export type Permission = "allowed" | "consented" | "objected" | "expired" | "missing";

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
  relationship: Relationship | null;
  birthday: string | null;
  howWeMet: string | null;
  lastContactedAt: string | null;
  checkInFrequencyDays: number | null;
  photoUrl: string | null;
  dataSource: string | null;
  audience: "professional" | "consumer";
  emailPermission: Permission;
  phonePermission: Permission;
  anonymisedAt: string | null;
  ownerId: number;
  ownerName?: string;
  canEdit?: boolean;
}

export interface ContactDetail extends Contact {
  jobs: {
    organizationId: number;
    organizationName: string;
    position: string | null;
    startedOn: string | null;
    endedOn: string | null;
  }[];
  permissions: {
    id: number;
    channel: Channel;
    status: "consented" | "objected";
    source: string | null;
    wording: string | null;
    decidedOn: string;
    expiresOn: string | null;
    userName: string | null;
  }[];
}

export type StageKind = "open" | "won" | "lost";
export interface Stage {
  id: number;
  name: string;
  kind: StageKind;
  default_probability: number;
}

export interface Deal {
  id: number;
  title: string;
  value: string;
  currency: string;
  stage_id: number;
  stage_name: string;
  stage_kind: StageKind;
  contact_id: number | null;
  contact_name: string | null;
  contact_photo_url: string | null;
  organization_id: number | null;
  organization_name: string | null;
  expected_close_date: string | null;
  probability: number | null;
  effective_probability: number;
  no_next_step: boolean;
  notes: string | null;
  owner_id: number;
  owner_name: string;
  is_private: boolean;
  closed_at: string | null;
  lost_reason_id: number | null;
  lost_reason: string | null;
  created_at: string;
  can_edit: boolean;
}

export interface DealDetail extends Deal {
  stageHistory: { stage: string; changedAt: string; userName: string | null; days: number }[];
}

export interface Total {
  currency: string;
  count: number;
  value: number;
  weighted: number;
}
export interface Board {
  columns: { stage: Stage; totals: Total[]; deals: Deal[] }[];
}

export type ActivityType = "call" | "email" | "meeting" | "note" | "task";
export type Direction = "in" | "out";

export interface Activity {
  id: number;
  type: ActivityType;
  subject: string;
  description: string | null;
  due_date: string | null;
  end_at: string | null;
  completed: boolean;
  completed_at: string | null;
  direction: Direction | null;
  is_private: boolean;
  contact_id: number | null;
  contact_name: string | null;
  organization_id: number | null;
  organization_name: string | null;
  deal_id: number | null;
  deal_title: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  owner_name: string;
  can_edit: boolean;
}

export interface HistoryEntry {
  kind: ActivityType | "deal" | "file";
  id: number;
  at: string;
  title: string;
  body: string | null;
  contactId: number | null;
  contactName: string | null;
  dealId: number | null;
  dealTitle: string | null;
  userName: string | null;
  details: {
    direction?: Direction | null;
    comments?: string[] | null;
    event?: "created" | "stage";
    stage?: string;
    stageKind?: StageKind;
    reason?: string | null;
    value?: number;
    currency?: string;
    size?: number;
    canEdit?: boolean;
  };
}

export interface Duplicate {
  id: number;
  name: string;
  detail: string | null;
  reason: DuplicateReason;
}
export type DuplicateReason = "email" | "phone" | "siren" | "name";
