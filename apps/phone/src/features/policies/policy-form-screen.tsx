import { useCallback, useState } from "react";
import { AmountField } from "@/components/amount-field";
import { ChoiceField } from "@/components/choice-field";
import { DateField, isDay } from "@/components/date-field";
import { Form } from "@/components/form";
import { Loaded, useLoad } from "@/components/load";
import { AMOUNT_HELP, parseRupees } from "@policydesk/shared/money";
import { newId } from "@/lib/new-id";
import { fetchClients } from "@/features/clients/client.queries";
import { Client } from "@/features/clients/client.types";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries";
import { InsuranceType } from "@/features/insurance-types/insurance-type.types";
import { useAppRoute } from "@/navigation/routes";
import { createPolicy, fetchPolicy, updatePolicy } from "./policy.queries";
import { Policy } from "./policy.types";

export default function PolicyFormScreen() {
  const params: { id?: string; clientId?: string } | undefined = useAppRoute<"PolicyCreate" | "PolicyEdit">().params;
  const id = params?.id;

  const load = useLoad(
    useCallback(async (signal: AbortSignal) => {
      const [clients, types, policy] = await Promise.all([
        fetchClients(signal),
        fetchInsuranceTypes(signal),
        id ? fetchPolicy(id, signal) : null,
      ]);
      return { clients, types, policy };
    }, [id]),
  );

  return <Loaded load={load}>{(data) => <PolicyForm {...data} forClientId={params?.clientId} />}</Loaded>;
}

type Props = {
  clients: Client[];
  types: InsuranceType[];
  policy: Policy | null;
  forClientId?: string;
};

function PolicyForm({ clients, types, policy, forClientId }: Props) {
  const [newPolicyId] = useState(newId);
  const [clientId, setClientId] = useState(policy?.client_id ?? forClientId ?? "");
  const [typeId, setTypeId] = useState(policy?.insurance_type_id ?? "");
  const [premium, setPremium] = useState(policy?.premium_amount?.toString() ?? "");
  const [signedOn, setSignedOn] = useState(policy?.signed_on ?? "");
  const [expiresOn, setExpiresOn] = useState(policy?.expires_on ?? "");

  async function save(signal: AbortSignal) {
    const premiumAmount = parseRupees(premium);
    if (!clientId) throw new Error("Choose a client.");
    if (!typeId) throw new Error("Choose an insurance type.");
    if (premium.trim() && premiumAmount === null) throw new Error(AMOUNT_HELP);
    if (signedOn && !isDay(signedOn)) throw new Error("Enter a valid signing date, or leave it empty.");
    if (expiresOn && !isDay(expiresOn)) throw new Error("Enter a valid expiry date, or leave it empty.");

    const input = {
      client_id: clientId,
      insurance_type_id: typeId,
      premium_amount: premiumAmount,
      signed_on: signedOn || null,
      expires_on: expiresOn || null,
      status: policy?.status ?? "active",
    };
    await (policy ? updatePolicy(policy.id, input, signal) : createPolicy(newPolicyId, input, signal));
  }

  return (
    <Form saveLabel={policy ? "Save changes" : "Create policy"} onSave={save}>
      <ChoiceField
        label="Client"
        choices={clients.map(({ id, name, phone }) => ({ id, label: name, detail: phone }))}
        emptyText="There are no clients yet. Add the client first."
        value={clientId}
        onChange={setClientId}
      />
      <ChoiceField
        label="Insurance type"
        choices={types.map(({ id, name }) => ({ id, label: name }))}
        emptyText="There are no insurance types yet. Add them in the PolicyDesk web app."
        value={typeId}
        onChange={setTypeId}
      />
      <AmountField label="Premium (₹)" value={premium} onChange={setPremium} />
      <DateField label="Signed on" value={signedOn} onChange={setSignedOn} optional />
      <DateField label="Expires on" value={expiresOn} onChange={setExpiresOn} optional />
    </Form>
  );
}
