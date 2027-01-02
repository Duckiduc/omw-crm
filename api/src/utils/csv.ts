import { toDateOnly } from "./formatDate.ts";

/** Text a spreadsheet would run as a formula gets a leading apostrophe. Phone numbers stay as they are. */
function safe(text: string): string {
  return /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s().-]*$/.test(text)) ? `'${text}` : text;
}

function cell(value: unknown, separator: string): string {
  if (value === null || value === undefined) return "";
  const text = value instanceof Date
    ? (value.getUTCHours() || value.getUTCMinutes() ? value.toISOString() : toDateOnly(value)!)
    : Array.isArray(value)
    ? safe(value.join(", "))
    : typeof value === "string"
    ? safe(value)
    : String(value);
  return text.includes(separator) || /["\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** French spreadsheets expect semicolons, English ones commas. */
export const separatorFor = (language: "fr" | "en") => (language === "fr" ? ";" : ",");

export function csvLine(values: unknown[], separator: string): string {
  return values.map((value) => cell(value, separator)).join(separator) + "\r\n";
}

// Without this mark, Excel misreads accents.
export const BOM = "\uFEFF";
