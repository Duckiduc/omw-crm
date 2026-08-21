import type { ContactRelationship } from "@/lib/types/contact";

export const RELATIONSHIP_OPTIONS: { value: ContactRelationship; label: string; className: string }[] = [
  { value: "family", label: "Family", className: "bg-purple-500/15 text-purple-600 dark:text-purple-400" },
  { value: "friend", label: "Friend", className: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
  { value: "partner", label: "Partner", className: "bg-pink-500/15 text-pink-600 dark:text-pink-400" },
  {
    value: "acquaintance",
    label: "Acquaintance",
    className: "bg-slate-500/15 text-slate-600 dark:text-slate-400",
  },
  { value: "other", label: "Other", className: "bg-neutral-500/15 text-neutral-600 dark:text-neutral-400" },
];

export function getRelationshipOption(relationship: ContactRelationship) {
  return RELATIONSHIP_OPTIONS.find((o) => o.value === relationship) ?? RELATIONSHIP_OPTIONS[4];
}
