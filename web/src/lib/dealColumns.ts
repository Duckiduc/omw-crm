import type { BoardColumn } from "@/components/dashboard/Board";
import { formatCalendarDate, formatDealTotal, isClosedStage, isDealOverdue } from "@/lib/dashboard";
import type { Contact } from "@/lib/types/contact";
import type { Deal, DealStage } from "@/lib/types/deal";

function dealSubtitle(deal: Deal, closed: boolean): string {
  const value = formatDealTotal([deal]);
  if (closed || !deal.expected_close_date) return value;
  const verb = isDealOverdue(deal) ? "overdue" : "closes";
  // Non-breaking spaces keep the date on one line in narrow columns.
  const date = `${verb} ${formatCalendarDate(deal.expected_close_date)}`.replaceAll(" ", "\u00a0");
  return `${value} · ${date}`;
}

function clientKey(deal: Deal): string | undefined {
  if (deal.organization_id) return `organization-${deal.organization_id}`;
  if (deal.contact_id) return `contact-${deal.contact_id}`;
  return undefined;
}

/** One board column per deal stage. Won and lost stages are only included on request. */
export function buildDealColumns({
  stages,
  deals,
  contacts,
  includeClosed = false,
  onSelect,
}: {
  stages: DealStage[];
  deals: Deal[];
  contacts: Contact[];
  includeClosed?: boolean;
  onSelect?: (deal: Deal) => void;
}): BoardColumn[] {
  const photos = new Map(contacts.map((c) => [c.id, c.photoUrl]));
  const columns = stages.map((stage) => ({
    id: String(stage.id),
    label: stage.name,
    closed: isClosedStage(stage.name),
    deals: deals.filter((d) => d.stage_id === stage.id),
  }));

  // Deals shared by someone else sit in that person's stages; deals can also have no stage.
  const known = new Set(stages.map((s) => s.id));
  const other = deals.filter(
    (d) =>
      (d.stage_id === null || !known.has(d.stage_id)) && (includeClosed || !isClosedStage(d.stage_name ?? "")),
  );
  if (other.length > 0) columns.push({ id: "other", label: "Unstaged or shared", closed: false, deals: other });

  return columns
    .filter((column) => includeClosed || !column.closed)
    .map((column) => ({
      id: column.id,
      label: column.label,
      detail: column.deals.length > 0 ? `${column.deals.length} · ${formatDealTotal(column.deals)}` : undefined,
      emptyText: "No deals in this stage",
      moreTo: "/deals",
      accepts: column.id !== "other",
      items: column.deals.map((deal) => {
        const closed = column.closed || isClosedStage(deal.stage_name ?? "");
        return {
          id: `deal-${deal.id}`,
          title: deal.title,
          subtitle: dealSubtitle(deal, closed),
          person: deal.contact_name ?? deal.organization_name ?? deal.title,
          photoUrl: deal.contact_id === null ? null : photos.get(deal.contact_id),
          alert: !closed && isDealOverdue(deal),
          to: "/deals",
          state: { editDeal: deal },
          onSelect: onSelect && (() => onSelect(deal)),
          // Someone else's deal lives in their stages, so it can't move into yours.
          movable: !deal.is_shared_with_me,
          linkKey: closed ? undefined : clientKey(deal),
        };
      }),
    }));
}
