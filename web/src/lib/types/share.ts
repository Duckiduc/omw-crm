export type ShareableType = "contact" | "activity" | "deal";
export type SharePermission = "read" | "write";

export interface ShareUser {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

export interface Share {
  id: number;
  item_type: ShareableType;
  item_id: number;
  shared_by_user_id: number;
  shared_with_user_id: number;
  permissions: SharePermission;
  created_at: string;
  resourceType: ShareableType;
  resourceId: number;
  createdAt: string;
  isSharedWithMe: boolean;
  resourceTitle: string;
  sharedWithFirstName?: string | null;
  sharedWithLastName?: string | null;
  ownerFirstName?: string | null;
  ownerLastName?: string | null;
}
