import type { Activity } from "@/lib/types/activity";
import type { Deal } from "@/lib/types/deal";

/** The API sends calendar dates as midnight UTC. Reads the calendar day itself,
 *  so it doesn't slip to the previous day west of UTC. */
function parseCalendarDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isBeforeToday(date: Date): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date < today;
}

export function isClosedStage(name: string): boolean {
  return /^(won|lost|closed)\b/i.test(name.trim());
}

export function isActivityOverdue(activity: Activity): boolean {
  return !activity.completed && !!activity.due_date && isBeforeToday(new Date(activity.due_date));
}

/** Only meaningful for deals that are still open. */
export function isDealOverdue(deal: Deal): boolean {
  return !!deal.expected_close_date && isBeforeToday(parseCalendarDate(deal.expected_close_date));
}

const SHORT_DATE: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/** For timestamps, such as when an activity is due. */
export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, SHORT_DATE);
}

/** The local day of a timestamp as "YYYY-MM-DD", for date pickers. Cutting the
 *  string instead would give the UTC day, which is a day early east of UTC. */
export function toDateInputValue(timestamp: string | null): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** For calendar dates, such as a deal's close date or a birthday. */
export function formatCalendarDate(value: string): string {
  return parseCalendarDate(value).toLocaleDateString(undefined, SHORT_DATE);
}

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    // Currency is free text in the API, so it may not be a valid ISO code.
    return `${currency} ${value.toLocaleString()}`;
  }
}

/** Sums deal values per currency; amounts in different currencies are never added together. */
export function formatDealTotal(deals: Deal[]): string {
  const totals = new Map<string, number>();
  for (const deal of deals) {
    totals.set(deal.currency, (totals.get(deal.currency) ?? 0) + Number(deal.value));
  }
  return [...totals].map(([currency, value]) => formatMoney(value, currency)).join(" + ");
}

export interface Segment {
  label: string;
  value: number;
  color: string;
}

export interface WeekSummary {
  label: string;
  completed: number;
  open: number;
  overdue: number;
}

const WEEKS_BEFORE = 3;
const WEEKS_AFTER = 2;

/** Counts activities by the week they're due, for a window around the current
 *  week. Weeks start on Monday; activities without a due date are left out. */
export function summarizeWeeks(activities: Activity[]): WeekSummary[] {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  const weeks: WeekSummary[] = [];
  for (let i = -WEEKS_BEFORE; i <= WEEKS_AFTER; i++) {
    // Calendar arithmetic rather than fixed milliseconds, so clock changes don't shift a week.
    const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i * 7);
    const end = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (i + 1) * 7);
    const due = activities.filter((a) => {
      if (!a.due_date) return false;
      const date = new Date(a.due_date);
      return date >= start && date < end;
    });
    const completed = due.filter((a) => a.completed).length;
    const overdue = due.filter(isActivityOverdue).length;
    weeks.push({
      label: i === 0 ? "This week" : start.toLocaleDateString(undefined, SHORT_DATE),
      completed,
      overdue,
      open: due.length - completed - overdue,
    });
  }
  return weeks;
}
