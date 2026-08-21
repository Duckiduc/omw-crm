import type { ContactStatus } from "@/lib/types/contact";

export const CONTACT_STATUS_OPTIONS: { value: ContactStatus; label: string; className: string }[] = [
  { value: "hot", label: "Hot", className: "bg-red-500/15 text-red-600 dark:text-red-400" },
  { value: "warm", label: "Warm", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  { value: "cold", label: "Cold", className: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  { value: "all_good", label: "All Good", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
];

export function getContactStatusOption(status: ContactStatus) {
  return CONTACT_STATUS_OPTIONS.find((o) => o.value === status) ?? CONTACT_STATUS_OPTIONS[3];
}
