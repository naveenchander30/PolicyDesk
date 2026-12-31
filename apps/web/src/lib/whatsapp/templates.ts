import { oneLine } from "@policydesk/shared/own-message";
import { type Answer, askMeta } from "./graph";
import { GAP, REMINDER_TEMPLATE, type Template } from "@policydesk/shared/template-text";

export type MetaTemplate = {
  name: string;
  language: string;
  status?: string;
  category?: string;
  parameter_format?: string;
  components?: { type: string; format?: string; text?: string; buttons?: { type: string; url?: string }[] }[];
};

const LONGEST_VALUE = 1000;

/**
 * Turns Meta's description into something to fill in. Null when it is not for
 * plain service messages, or has parts PolicyDesk cannot fill in: a picture, or
 * gaps outside the main text.
 */
export function readTemplate(template: MetaTemplate): Template | null {
  if (template.status?.toUpperCase() !== "APPROVED" || template.category?.toUpperCase() !== "UTILITY") return null;

  const part = (type: string) => template.components?.find((component) => component.type.toUpperCase() === type);
  const header = part("HEADER");
  const body = part("BODY")?.text;
  if (!body) return null;
  if (header && (header.format ?? "TEXT").toUpperCase() !== "TEXT") return null;
  if (header?.text?.includes("{{")) return null;
  if (part("BUTTONS")?.buttons?.some((button) => button.url?.includes("{{"))) return null;

  return {
    name: template.name,
    language: template.language,
    header: header?.text ?? "",
    body,
    footer: part("FOOTER")?.text ?? "",
    gaps: [...new Set([...body.matchAll(GAP)].map((match) => match[1]))],
    isNamed: template.parameter_format?.toUpperCase() === "NAMED"
  };
}

/** Why these values cannot be sent. Null when they can. */
export function whyNotFilledIn(template: Template, values: unknown): string | null {
  if (!Array.isArray(values) || values.length !== template.gaps.length || values.some((value) => typeof value !== "string" || !value.trim())) {
    return "Fill in every gap of the template.";
  }
  return values.some((value) => value.length > LONGEST_VALUE) ? "One of the values is too long." : null;
}

/** The template in the form that Meta's messages API expects. */
export function templateContent(template: Template, values: string[]) {
  return {
    type: "template" as const,
    template: {
      name: template.name,
      language: { code: template.language },
      components: values.length === 0 ? [] : [
        {
          type: "body",
          parameters: values.map((value, i) => ({
            type: "text",
            ...(template.isNamed && { parameter_name: template.gaps[i] }),
            text: oneLine(value)
          }))
        }
      ]
    }
  };
}

/** Every approved template that can be used here. */
export async function listTemplates(accessToken: string, accountId: string): Promise<Answer<Template[]>> {
  const templates: Template[] = [];
  let after = "";

  // An account holds up to 250 templates by default and 6,000 at most.
  for (let page = 0; page < 30; page++) {
    const answer = await askMeta<{ data: MetaTemplate[]; paging?: { next?: string; cursors?: { after?: string } } }>(
      accessToken,
      `${accountId}/message_templates?fields=name,language,status,category,parameter_format,components&status=APPROVED&limit=200` +
        (after && `&after=${encodeURIComponent(after)}`)
    );
    if (!answer.ok) return answer;
    templates.push(...answer.data.data.map(readTemplate).filter((template) => template !== null));
    after = answer.data.paging?.next ? (answer.data.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }

  return { ok: true, data: templates };
}

export function findReminderTemplate(templates: Template[]): Template | undefined {
  return templates.find(({ name, language, gaps }) =>
    name === REMINDER_TEMPLATE.name && language === REMINDER_TEMPLATE.language && gaps.length === REMINDER_TEMPLATE.values);
}

export const REMINDER_TEMPLATE_MISSING =
  `The template "${REMINDER_TEMPLATE.name}" is missing in your WhatsApp account, is not approved yet, or does not have ` +
  `${REMINDER_TEMPLATE.values} gaps. Settings shows how to add it.`;
