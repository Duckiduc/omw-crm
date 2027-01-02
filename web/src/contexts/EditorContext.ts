import { createContext } from "react";
import type { Activity, ContactDetail, Deal, Option, Organization, Stage } from "@/lib/types";

export interface Records {
  organization: Organization;
  contact: ContactDetail;
  deal: Deal;
  activity: Activity;
}
export type RecordKind = keyof Records;

/** What a new record starts linked to. */
export interface Defaults {
  organization?: Option | null;
  contact?: Option | null;
  deal?: Option | null;
}

/** Opens the forms, from any page. */
export interface Editor {
  edit: <K extends RecordKind>(kind: K, options?: { record?: Records[K]; defaults?: Defaults }) => void;
  /** Ticks an activity off and offers to plan the next one, or reopens it. */
  complete: (activity: Activity) => void;
  /** Moves a deal, asking why when it is lost. False when it stayed where it was. */
  moveDeal: (deal: Deal, stage: Stage) => Promise<boolean>;
}

export const EditorContext = createContext<Editor | undefined>(undefined);
