// Every date in PolicyDesk is a day in India. India has one time zone and no
// daylight saving, so a fixed offset gives the same answer on the server, in the
// browser and on the phone, whatever their own time zone is.
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The date in India at a given moment (now, if left out), as "YYYY-MM-DD". */
export function dayInIndia(moment: Date = new Date()): string {
  return new Date(moment.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** "2026-12-22" plus 10 days is "2027-01-01". */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** How many days `to` is after `from`. Negative when it is before. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Whether a text is a real day written as "YYYY-MM-DD". "2026-02-30" is not. */
export function isDay(text: unknown): text is string {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** The first day of the month that contains `day`, and of the month after it. */
export function monthRange(day: string): { start: string; nextStart: string } {
  const start = `${day.slice(0, 7)}-01`;
  return { start, nextStart: `${addDays(start, 31).slice(0, 7)}-01` };
}

/** Shows a date or a database timestamp as "15 Dec 2026". */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";

  let day = value;
  if (value.length > 10) {
    const hasTimeZone = /(Z|[+-]\d{2}(:?\d{2})?)$/.test(value);
    day = dayInIndia(new Date(hasTimeZone ? value : `${value}Z`));
  }

  return `${formatDay(day)} ${Number(day.slice(0, 4))}`;
}

/** "2026-12-15" as "15 Dec", for days that are close enough to need no year. */
export function formatDay(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1]}`;
}
