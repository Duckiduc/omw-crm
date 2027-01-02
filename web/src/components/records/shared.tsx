import { Building2, FileText, Mail, Phone, StickyNote, Trophy, Users, CheckSquare, CircleDollarSign, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { FilterPills } from "@/components/PageControls";
import { Badge } from "@/components/ui/badge";
import { useUser } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import { toDay, toMoment } from "@/lib/format";
import type { ActivityType, ContactStatus, HistoryEntry, OrganizationType, Scope, StageKind } from "@/lib/types";
import { cn } from "@/lib/utils";

export const KIND_ICONS: Record<HistoryEntry["kind"], LucideIcon> = {
  call: Phone,
  email: Mail,
  meeting: Users,
  note: StickyNote,
  task: CheckSquare,
  deal: CircleDollarSign,
  file: FileText,
};
export { Building2, Trophy };

export const ACTIVITY_TYPES: ActivityType[] = ["call", "email", "meeting", "task", "note"];
/** Types that can be planned. A note is only ever something that was written. */
export const PLANNED_TYPES: ActivityType[] = ["call", "email", "meeting", "task"];
/** Exchanges with the customer, where it matters who spoke first. */
export const isExchange = (type: string) => type === "call" || type === "email" || type === "meeting";

export const ORGANIZATION_TYPES: OrganizationType[] = ["prospect", "customer", "former_customer", "supplier", "partner"];
export const CONTACT_STATUSES: ContactStatus[] = ["hot", "warm", "cold", "all_good"];

export function useOptions() {
  const { t } = useTranslation();
  return {
    activityTypes: ACTIVITY_TYPES.map((value) => ({ value, label: t(`activityType.${value}`) })),
    plannedTypes: PLANNED_TYPES.map((value) => ({ value, label: t(`activityType.${value}`) })),
    organizationTypes: ORGANIZATION_TYPES.map((value) => ({ value, label: t(`organizationType.${value}`) })),
    statuses: CONTACT_STATUSES.map((value) => ({ value, label: t(`status.${value}`) })),
    roles: (["admin", "manager", "member", "reader"] as const).map((value) => ({ value, label: t(`role.${value}`) })),
    countries: countries(),
  };
}

function countries() {
  const names = new Intl.DisplayNames([document.documentElement.lang || "fr"], { type: "region" });
  const codes =
    "FR BE CH LU MC DE ES IT PT NL GB IE AT DK SE NO FI PL CZ SK HU RO BG GR HR SI EE LV LT CY MT IS UA TR MA DZ TN SN CI CM MG RE GP MQ GF YT NC PF US CA BR MX AR CL CO IN CN JP KR SG HK AU NZ ZA AE SA IL EG LB VN TH ID MY PH";
  return codes.split(" ").map((value) => ({ value, label: names.of(value) ?? value }));
}

export function TypeBadge({ type }: { type: OrganizationType }) {
  const { t } = useTranslation();
  return <Badge variant={type === "customer" ? "default" : "secondary"}>{t(`organizationType.${type}`)}</Badge>;
}

const STATUS_DOTS: Record<ContactStatus, string> = {
  hot: "bg-(--chart-hot)",
  warm: "bg-(--chart-warm)",
  cold: "bg-(--chart-cold)",
  all_good: "bg-(--chart-good)",
};
export function StatusBadge({ status }: { status: ContactStatus }) {
  const { t } = useTranslation();
  return (
    <Badge variant="outline">
      <span aria-hidden className={cn("size-2 rounded-full", STATUS_DOTS[status])} />
      {t(`status.${status}`)}
    </Badge>
  );
}

export function StageBadge({ name, kind }: { name: string; kind: StageKind }) {
  return <Badge variant={kind === "won" ? "default" : kind === "lost" ? "outline" : "secondary"}>{name}</Badge>;
}

/** Me, my team or everyone. The team choice only exists for people in one. */
export function ScopePills({ value, onChange }: { value: Scope; onChange: (scope: Scope) => void }) {
  const { t } = useTranslation();
  const { teamId } = useUser();
  const scopes: Scope[] = teamId === null ? ["me", "all"] : ["me", "team", "all"];
  return (
    <FilterPills
      label={t("scope.label")}
      options={scopes.map((scope) => ({ value: scope, label: t(`scope.${scope}`) }))}
      value={scopes.includes(value) ? value : "all"}
      onChange={onChange}
    />
  );
}

export const LINK = "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

/** Links to whatever a record is attached to. */
export function RecordLinks({
  organization,
  contact,
  deal,
}: Partial<Record<"organization" | "contact" | "deal", { id: number | null; name: string | null | undefined }>>) {
  const links = [
    organization?.id && { to: `/organizations/${organization.id}`, name: organization.name },
    contact?.id && { to: `/contacts/${contact.id}`, name: contact.name },
    deal?.id && { to: `/deals/${deal.id}`, name: deal.name },
  ].filter((link) => !!link && !!link.name) as { to: string; name: string }[];
  return links.map((link, i) => (
    <span key={link.to}>
      {i > 0 && " · "}
      <Link to={link.to} className={cn("inline-block py-1", LINK)}>
        {link.name}
      </Link>
    </span>
  ));
}

export interface RecordIds {
  organizationId?: number;
  contactId?: number;
  dealId?: number;
}

/** What to do next, chosen while logging or completing something. An empty `day` plans nothing. */
export interface NextStep {
  day: string;
  type: ActivityType;
  subject: string;
}
export const NO_NEXT_STEP: NextStep = { day: "", type: "call", subject: "" };

/** Days for the shortcuts, moved to Monday when they fall on a weekend. */
export function shortcutDays(): Record<"tomorrow" | "nextWeek" | "nextMonth", string> {
  const workday = (date: Date) => {
    if (date.getDay() === 6) date.setDate(date.getDate() + 2);
    if (date.getDay() === 0) date.setDate(date.getDate() + 1);
    return toDay(date);
  };
  const now = new Date();
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const lastOfNextMonth = new Date(y, m + 2, 0).getDate();
  return {
    tomorrow: workday(new Date(y, m, d + 1)),
    nextWeek: workday(new Date(y, m, d + 7)),
    nextMonth: workday(new Date(y, m + 1, Math.min(d, lastOfNextMonth))),
  };
}

export async function planNextStep(next: NextStep, ids: RecordIds, subject: string): Promise<void> {
  if (!next.day) return;
  await api.post("/activities", {
    ...ids,
    type: next.type,
    subject: next.subject.trim() || subject,
    dueDate: toMoment(next.day, "09:00"),
  });
}
