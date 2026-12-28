import { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { AmountField } from "@/components/amount-field";
import { ChoiceField } from "@/components/choice-field";
import { DateField, isDay } from "@/components/date-field";
import { Form } from "@/components/form";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { dayInIndia } from "@policydesk/shared/dates";
import { AMOUNT_HELP, parseRupees } from "@policydesk/shared/money";
import { newId } from "@/lib/new-id";
import { fetchPolicies } from "@/features/policies/policy.queries";
import { policyDetail, policyLabel } from "@/features/policies/policy-label";
import { PolicyWithDetails } from "@/features/policies/policy.types";
import { useAppRoute } from "@/navigation/routes";
import { useColors } from "@/theme";
import { createPayment } from "./payment.queries";
import { PaymentInput } from "./payment.types";

export default function PaymentFormScreen() {
  const { params } = useAppRoute<"PaymentCreate">();
  const load = useLoad(fetchPolicies);

  return <Loaded load={load}>{(policies) => <PaymentForm policies={policies} forPolicyId={params?.policyId} />}</Loaded>;
}

function PaymentForm({ policies, forPolicyId = "" }: { policies: PolicyWithDetails[]; forPolicyId?: string }) {
  const [newPaymentId] = useState(newId);
  const [policyId, setPolicyId] = useState(forPolicyId);
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [paidOn, setPaidOn] = useState(dayInIndia());
  const colors = useColors();

  async function save(signal: AbortSignal) {
    const amountDue = parseRupees(amount);
    if (!policyId) throw new Error("Choose a policy.");
    if (amountDue === null) throw new Error(AMOUNT_HELP);
    if (!isDay(dueDate)) throw new Error("Enter a valid due date.");
    if (alreadyPaid && !isDay(paidOn)) throw new Error("Enter a valid date for the payment.");

    const input: PaymentInput = {
      policy_id: policyId,
      amount_due: amountDue,
      due_date: dueDate,
      ...(alreadyPaid ? { status: "paid", amount_paid: amountDue, paid_on: paidOn } : { status: "pending" }),
    };
    await createPayment(newPaymentId, input, signal);
  }

  return (
    <Form saveLabel="Create Payment" onSave={save}>
      <ChoiceField
        label="Policy"
        choices={policies.map((policy) => ({
          id: policy.id,
          label: `${policy.clients.name} - ${policyLabel(policy)}`,
          detail: policyDetail(policy),
        }))}
        emptyText="There are no policies yet. Add the policy first."
        value={policyId}
        onChange={setPolicyId}
      />
      <AmountField label="Amount due (₹)" value={amount} onChange={setAmount} />
      <DateField label="Due date" value={dueDate} onChange={setDueDate} />
      <View style={styles.switchRow}>
        <Text variant="strong">Already paid</Text>
        <Switch
          accessibilityLabel="Already paid"
          value={alreadyPaid}
          onValueChange={setAlreadyPaid}
          trackColor={{ false: colors.rule, true: colors.dim }}
          thumbColor={alreadyPaid ? colors.text : colors.dim}
          // In a browser the thumb of a switch that is on has a colour of its own.
          {...{ activeThumbColor: colors.text }}
          ios_backgroundColor={colors.rule}
        />
      </View>
      {alreadyPaid ? <DateField label="Paid on" value={paidOn} onChange={setPaidOn} /> : null}
    </Form>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
