import { StyleSheet, View } from "react-native";
import { graceOf, graceText } from "@policydesk/shared/grace";
import { TEXTS } from "@policydesk/shared/texts";
import { Text } from "@/components/text";
import type { ClientWithPolicies } from "@/features/clients/client.types";

type Props = { policy: Pick<ClientWithPolicies["policies"][number], "frequency" | "grace_days" | "insurance_types" | "payments"> };

/** How much time is left to pay late, always as a guide and never as a promise. Nothing when no payment is late. */
export function GraceNote({ policy }: Props) {
  const grace = graceOf(policy, policy.payments);
  const text = graceText(grace);
  if (!text) return null;
  return (
    <View style={styles.note}>
      <Text variant="strong" color={grace.state === "over" ? "lateText" : "text"}>{text}</Text>
      <Text variant="small" color="dim">{TEXTS.grace.help}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 14, gap: 4 },
});
