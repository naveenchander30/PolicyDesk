import { useCallback, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { type Permission, PERMISSION_SOURCES } from "@policydesk/shared/chat";
import { byDueDate, listPayments, paymentsToMention } from "@policydesk/shared/own-message";
import { fillIn, REMINDER_TEMPLATE, type Template } from "@policydesk/shared/template-text";
import { ChoiceField } from "@/components/choice-field";
import { Form } from "@/components/form";
import { Empty } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { fetchClient } from "@/features/clients/client.queries";
import { askServer, NoAnswer } from "@/lib/ask-server";
import { newId } from "@/lib/new-id";
import { useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { fetchPermission, recordPermission, sendMessage } from "./message.queries";

const keyOf = ({ name, language }: Template) => `${name} ${language}`;
const SOURCES = ["in_person", "phone_call", "form", "other"].map((id) => ({ id, label: PERMISSION_SOURCES[id] }));

/** Sends one of the messages that Meta has approved, with the client's name and payments filled in. */
export default function TemplateFormScreen() {
  const { conversationId, clientId } = useAppRoute<"TemplateCreate">().params;
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [{ templates }, client, permission] = await Promise.all([
          askServer<{ templates: Template[] }>("/api/messages/templates", "GET"),
          fetchClient(clientId, signal),
          fetchPermission(conversationId, signal),
        ]);
        const payments = client.policies
          .flatMap((policy) => paymentsToMention(policy as never, policy.payments as never))
          .sort(byDueDate);
        return { templates, permission, proposals: [client.name, listPayments(payments)] };
      },
      [clientId, conversationId],
    ),
  );

  return (
    <View style={styles.container}>
      <Loaded load={load}>
        {({ templates, permission, proposals }) =>
          permission?.allowed === false ? (
            <Empty text="This client asked not to be messaged" />
          ) : templates.length === 0 ? (
            <Empty text="No approved message yet">
              <Text color="dim" style={styles.centered}>Settings on the PolicyDesk website shows how to add one at Meta.</Text>
            </Empty>
          ) : (
            <TemplateForm conversationId={conversationId} clientId={clientId} templates={templates} permission={permission} proposals={proposals} />
          )
        }
      </Loaded>
    </View>
  );
}

type FormProps = { conversationId: string; clientId: string; templates: Template[]; permission: Permission | null; proposals: string[] };

function TemplateForm({ conversationId, clientId, templates, permission, proposals }: FormProps) {
  const colors = useColors();
  // Only for our own template is it known what belongs where.
  const valuesFor = ({ name, gaps }: Template) => gaps.map((_, i) => (i === 0 || name === REMINDER_TEMPLATE.name ? (proposals[i] ?? "") : ""));
  const [chosen, setChosen] = useState<Template>(() => templates.find(({ name }) => name === REMINDER_TEMPLATE.name) ?? templates[0]);
  const [values, setValues] = useState(() => valuesFor(chosen));
  const [source, setSource] = useState("");
  const isRecorded = useRef(false);
  const waiting = useRef<{ id: string; content: string } | null>(null);

  function choose(key: string) {
    const template = templates.find((option) => keyOf(option) === key)!;
    setChosen(template);
    setValues(valuesFor(template));
  }

  async function send(signal: AbortSignal) {
    if (values.some((value) => !value.trim())) throw new Error("Fill in every text first.");
    if (!permission && !isRecorded.current) {
      if (!source) throw new Error("Choose how the client agreed to WhatsApp messages. WhatsApp requires that they did.");
      await recordPermission(clientId, source, signal);
      isRecorded.current = true;
    }
    const template = { name: chosen.name, language: chosen.language, values };
    const content = JSON.stringify(template);
    // A message keeps its id until its result is known, and the server sends an id only once.
    if (waiting.current?.content !== content) waiting.current = { id: newId(), content };
    try {
      const answer = await sendMessage(waiting.current.id, conversationId, { template });
      waiting.current = null;
      if (answer.status === "failed") throw new Error(answer.problem ?? "Not sent.");
    } catch (error) {
      if (error instanceof NoAnswer) throw new Error(`${error.message} The message may have been sent. Press Send again: it goes out only once.`, { cause: error });
      waiting.current = null;
      throw error;
    }
  }

  return (
    <Form saveLabel="Send" onSave={send}>
      <ChoiceField
        label="Message"
        choices={templates.map((template) => ({ id: keyOf(template), label: template.name.replaceAll("_", " "), detail: template.language }))}
        emptyText=""
        value={keyOf(chosen)}
        onChange={choose}
        isShort
      />
      {chosen.gaps.map((gap, i) => (
        <TextField
          key={`${keyOf(chosen)} ${gap}`}
          label={`Text ${i + 1}`}
          value={values[i]}
          onChangeText={(text) => setValues(values.map((value, j) => (j === i ? text : value)))}
          multiline={i > 0}
        />
      ))}
      {permission ? null : (
        <View style={styles.agreed}>
          <ChoiceField label="How did the client agree to WhatsApp messages?" choices={SOURCES} emptyText="" value={source} onChange={setSource} isShort />
          <Text variant="small" color="dim">WhatsApp requires that they agreed. You are asked only once for each client.</Text>
        </View>
      )}
      <View style={[styles.preview, { backgroundColor: colors.panel }]}>
        <Text variant="quiet" color="dim">The client will read:</Text>
        <Text>{fillIn(chosen, values)}</Text>
      </View>
      <Text variant="small" color="dim">WhatsApp may charge you for this message.</Text>
    </Form>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { textAlign: "center" },
  agreed: { gap: 6 },
  preview: { ...COLUMN, gap: 6, padding: EDGE * 0.8 },
});
