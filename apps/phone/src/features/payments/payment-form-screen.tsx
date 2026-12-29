import { useState } from "react";
import { AmountField } from "@/components/amount-field";
import { ChoiceField } from "@/components/choice-field";
import { DateField } from "@/components/date-field";
import { Form } from "@/components/form";
import { Loaded, useLoad } from "@/components/load";
import { SwitchField } from "@/components/switch-field";
import { dayInIndia } from "@policydesk/shared/dates";
import { AMOUNT_HELP, parseRupees } from "@policydesk/shared/money";
import { checkPayment } from "@policydesk/shared/payment-correction";
import { newId } from "@/lib/new-id";
import { fetchPolicies } from "@/features/policies/policy.queries";
import { policyDetail, policyLabel } from "@/features/policies/policy-label";
import { PolicyWithDetails } from "@/features/policies/policy.types";
import { useAppRoute } from "@/navigation/routes";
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

  async function save(signal: AbortSignal) {
    const amountDue = parseRupees(amount);
    if (!policyId) throw new Error("Choose a policy.");
    if (amountDue === null) throw new Error(AMOUNT_HELP);
    const checked = checkPayment({
      amount_due: amountDue,
      due_date: dueDate || null,
      status: alreadyPaid ? "paid" : "pending",
      amount_paid: alreadyPaid ? amountDue : 0,
      paid_on: alreadyPaid ? paidOn || null : null,
    });
    if ("problems" in checked) throw new Error(Object.values(checked.problems)[0]);

    const input: PaymentInput = {
      policy_id: policyId,
      amount_due: amountDue,
      due_date: dueDate,
      ...(alreadyPaid ? { status: "paid", amount_paid: amountDue, paid_on: paidOn } : { status: "pending" }),
    };
    await createPayment(newPaymentId, input, signal);
  }

  return (
    <Form saveLabel="Create payment" onSave={save}>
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
      <SwitchField label="Already paid" value={alreadyPaid} onChange={setAlreadyPaid} />
      {alreadyPaid ? <DateField label="Paid on" value={paidOn} onChange={setPaidOn} /> : null}
    </Form>
  );
}
