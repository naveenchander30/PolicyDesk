import { StyleSheet, useWindowDimensions, View } from "react-native";
import { currentPayment, policyFacts, rosetteInWords } from "@policydesk/shared/rosette";
import { Rosette } from "@/components/rosette";
import { Text } from "@/components/text";
import { FONTS, useColors } from "@/theme";
import type { ClientWithPolicies } from "@/features/clients/client.types";

type Props = {
  policy: Pick<ClientWithPolicies["policies"][number], "frequency" | "insurance_types" | "payments">;
  draws: boolean;
};

/** The large drawing of a policy, and below it what it says. */
export function PolicyDrawing({ policy, draws }: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const current = currentPayment(policy.payments);
  const facts = policyFacts(policy.payments, policy.frequency, undefined, current);
  const words = rosetteInWords(facts, current);

  return (
    <View>
      <View style={styles.drawing}>
        <Rosette facts={facts} typeName={policy.insurance_types.name} size={Math.min(width - 80, 280)} draws={draws} />
      </View>
      <Text color="dim" style={[styles.words, { borderTopColor: colors.rule }]}>
        <Text style={styles.years}>{words.years}</Text> {words.ring}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  drawing: { alignItems: "center", paddingVertical: 18 },
  words: { borderTopWidth: 1, paddingTop: 13 },
  years: { fontFamily: FONTS.bold },
});
