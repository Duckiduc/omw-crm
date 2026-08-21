export interface ContactNote {
  id: number;
  content: string;
  contactId: number;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityNote {
  id: number;
  content: string;
  activityId: number;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}
