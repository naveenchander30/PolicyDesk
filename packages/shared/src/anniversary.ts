import { isDay } from "./dates";

/** Clamp the day to the last day of a shorter month, including leap years. */
export function shiftMonth(day: string, months: number): string {
  const date = new Date(day + "T00:00:00Z");
  const target = date.getUTCMonth() + months;
  date.setUTCMonth(target + 1, 0);
  date.setUTCDate(Math.min(Number(day.slice(8)), date.getUTCDate()));
  const result = date.toISOString().slice(0, 10);
  return isDay(result) ? result : "";
}

export function anniversary(day: string) {
  return isDay(day) ? shiftMonth(day, 12) : "";
}
