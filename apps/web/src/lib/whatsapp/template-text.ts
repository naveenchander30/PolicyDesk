import { oneLine } from "@/lib/messages/own-message";

export const REMINDER_TEMPLATE = { name: "payment_reminder_detail", language: "en", values: 2 };

/** An approved template that PolicyDesk can fill in. */
export type Template = {
  name: string;
  language: string;
  header: string;
  body: string;
  footer: string;
  /** The names of the gaps in the body, in order: "1", "2" or "client_name". */
  gaps: string[];
  isNamed: boolean;
};

export const GAP = /\{\{\s*(\w+)\s*\}\}/g;

/** What the client will read. */
export function fillIn(template: Template, values: string[]): string {
  const body = template.body.replace(GAP, (gap, name) => oneLine(values[template.gaps.indexOf(name)] ?? "") || gap);
  return [template.header, body, template.footer].filter(Boolean).join("\n\n");
}

/** What the help tells the agent to enter at Meta. A gap at the start or the end is not allowed there. */
export const REMINDER_TEMPLATE_TEXT =
  "Hello {{1}}, this is a reminder about your insurance payment. {{2}}. If you have already paid, please tell me.";
