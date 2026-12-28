import { addDays, dayInIndia } from "@policydesk/shared/dates";
import { type DueRange, dueRange } from "@policydesk/shared/due-list";

export const DUE_SPANS = [
  { span: "this-week", label: "This week" },
  { span: "next-week", label: "Next week" },
  { span: "this-month", label: "This month" },
  { span: "next-month", label: "Next month" }
] as const;

export type DueSpan = (typeof DUE_SPANS)[number]["span"];

export const spanOf = (text: unknown): DueSpan => DUE_SPANS.find(({ span }) => span === text)?.span ?? "this-week";

export function rangeOf(span: DueSpan, today: string = dayInIndia()): DueRange {
  const unit = span.endsWith("week") ? "week" : "month";
  const current = dueRange(unit, today);
  return span.startsWith("next") ? dueRange(unit, addDays(current.until, 1)) : current;
}

/** "Asha", "Asha and Bela", "Asha, Bela and Chitra" */
export function namesInWords(names: string[]): string {
  const different = [...new Set(names)];
  return [different.slice(0, -1).join(", "), different.at(-1)].filter(Boolean).join(" and ");
}
