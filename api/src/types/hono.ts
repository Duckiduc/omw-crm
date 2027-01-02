import type { Role, WorkspaceRow } from "./db.ts";

export interface SessionUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  language: "fr" | "en" | null;
  morning_email: boolean;
  totp_enabled: boolean;
  created_at: Date;
  updated_at: Date;
  role: Role;
  team_id: number | null;
  team_name: string | null;
  workspace_id: number;
  workspace: WorkspaceRow;
}

export interface AppVariables {
  user: SessionUser;
}
