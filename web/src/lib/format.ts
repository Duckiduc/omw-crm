import i18n from "@/lib/i18n";

/** All dates, numbers and amounts on screen go through here, in the user's language. */
const locale = () => (i18n.language === "en" ? "en-GB" : "fr-FR");

/** Calendar dates arrive as "2026-06-08" and are never moved by a time zone. */
export function parseDay(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The local day of a date as "YYYY-MM-DD", for date fields. */
export const toDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const toTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
/** A local day and time, as the moment the API stores. */
export const toMoment = (day: string, time: string) => (day ? new Date(`${day}T${time || "09:00"}`).toISOString() : "");

const sameYear = (date: Date) => date.getFullYear() === new Date().getFullYear();

export function formatDay(value: string | Date): string {
  const date = typeof value === "string" ? parseDay(value) : value;
  return date.toLocaleDateString(locale(), {
    day: "numeric",
    month: "short",
    year: sameYear(date) ? undefined : "numeric",
  });
}
export const formatMoment = (value: string) => formatDay(new Date(value));
export function formatMomentWithTime(value: string): string {
  const date = new Date(value);
  return `${formatDay(date)}, ${date.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`;
}
export function formatMonth(value: string): string {
  return parseDay(`${value}-01`).toLocaleDateString(locale(), { month: "long", year: "numeric" });
}
/** "il y a 3 jours", "tomorrow". */
export function formatRelative(value: string): string {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((start(new Date(value)) - start(new Date())) / 86_400_000);
  const format = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (Math.abs(days) < 31) return format.format(days, "day");
  if (Math.abs(days) < 365) return format.format(Math.round(days / 30.4), "month");
  return format.format(Math.round(days / 365), "year");
}

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale(), options).format(value);

/** Totals of long lists. The API stops counting at 10,000. */
export const formatCount = (value: number) => formatNumber(value) + (value >= 10_000 ? "+" : "");

export function formatMoney(value: number | string, currency: string, compact = false): string {
  const amount = Number(value);
  const options: Intl.NumberFormatOptions = compact && Math.abs(amount) >= 10_000
    ? { notation: "compact", maximumFractionDigits: 1 }
    : { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 };
  try {
    return formatNumber(amount, { style: "currency", currency, ...options });
  } catch {
    return `${formatNumber(amount)} ${currency}`;
  }
}

/** Amounts in different currencies are listed side by side, never added together. */
export const formatTotals = (totals: { currency: string; value: number }[], compact = true) =>
  totals.map((total) => formatMoney(total.value, total.currency, compact)).join(" + ");

export function formatSize(bytes: number): string {
  const [value, unit] = bytes < 1e6 ? [Math.max(1, bytes / 1e3), "kilobyte"] : [bytes / 1e6, "megabyte"];
  return formatNumber(value, { style: "unit", unit, maximumFractionDigits: value < 10 ? 1 : 0 });
}

const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0));
export const isPast = (day: string | null) => !!day && parseDay(day) < startOfToday();
export const isOverdue = (moment: string | null) => !!moment && new Date(moment) < startOfToday();

/** Reads an amount typed the French or the English way: "1 250,50", "1,250.50". Null when it isn't one. */
export function parseAmount(text: string): number | null {
  let value = text.replace(/[\s\u00a0\u202f€$£]/g, "");
  if (!value) return 0;
  if (/^\d{1,3}([.,]\d{3})+$/.test(value)) {
    // Money has no thousandths, so these are thousands.
    value = value.replace(/[.,]/g, "");
  }
  // With both signs, the last one marks the decimals.
  const comma = value.lastIndexOf(",");
  const dot = value.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) value = comma > dot ? value.replaceAll(".", "") : value.replaceAll(",", "");
  value = value.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(value) ? Math.round(Number(value) * 100) / 100 : null;
}
