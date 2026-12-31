"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";
import { fillIn, REMINDER_TEMPLATE, type Template } from "@policydesk/shared/template-text";
import { useSendMessage } from "./use-send-message";

function useTemplates() {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const answer = await askServer<{ templates: Template[] }>("/api/messages/templates", "GET");
      setTemplates(answer.templates);
      setError(null);
    } catch (error) {
      setError(errorMessage(error));
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { templates, error, load };
}

/** Choose an approved template, fill its gaps, see the result, send. */
export function TemplateForm({ conversationId, proposals }: { conversationId: string; proposals: string[] }) {
  const { templates, error: loadError, load } = useTemplates();
  const { send, isSending, error } = useSendMessage(conversationId);
  const [chosen, setChosen] = useState<Template | null>(null);
  const [values, setValues] = useState<string[]>([]);

  if (loadError) {
    return (
      <>
        <p className="field-error" role="alert">Could not load your templates. {loadError}</p>
        <button type="button" className="button-secondary" onClick={load}>Try again</button>
      </>
    );
  }
  if (!templates) return <p role="status">Loading templates...</p>;
  if (templates.length === 0) return <p>Your WhatsApp account has no approved service template yet. Settings shows how to add one.</p>;

  function choose(key: string) {
    const template = templates!.find((option) => keyOf(option) === key) ?? null;
    setChosen(template);
    // Only for our own template is it known what belongs where.
    const isKnown = template?.name === REMINDER_TEMPLATE.name;
    setValues((template?.gaps ?? []).map((_, i) => (i === 0 || isKnown ? (proposals[i] ?? "") : "")));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!chosen) return;
    send({ template: { name: chosen.name, language: chosen.language, values } }, () => choose(""));
  }

  return (
    <form method="post" onSubmit={handleSubmit}>
      <label>
        <span>Template</span>
        <select value={chosen ? keyOf(chosen) : ""} onChange={(e) => choose(e.target.value)} disabled={isSending}>
          <option value="">Choose</option>
          {templates.map((template) => (
            <option key={keyOf(template)} value={keyOf(template)}>{template.name.replaceAll("_", " ")} ({template.language})</option>
          ))}
        </select>
      </label>

      {chosen && (
        <>
          {chosen.gaps.map((gap, i) => (
            <label key={gap}>
              <span>Text for {`{{${gap}}}`}</span>
              <textarea
                rows={2}
                value={values[i]}
                onChange={(e) => setValues(values.map((value, j) => (j === i ? e.target.value : value)))}
                disabled={isSending}
                required
              />
            </label>
          ))}
          <p className="field-hint">Keep it to the service. With an offer in it, Indian rules count it as advertising. WhatsApp may charge you for a template.</p>
          <p id="template-preview">The client will read:</p>
          <blockquote className="template-preview" aria-labelledby="template-preview">{fillIn(chosen, values)}</blockquote>
        </>
      )}

      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={isSending || !chosen || values.some((value) => !value.trim())}>
          {isSending ? "Sending..." : "Send template"}
        </button>
      </div>
    </form>
  );
}

const keyOf = (template: Template) => `${template.name} ${template.language}`;
