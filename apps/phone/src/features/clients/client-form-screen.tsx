import { useCallback, useState } from "react";
import { TextInput } from "react-native-paper";
import { Form } from "@/components/form";
import { Loaded, useLoad } from "@/components/load";
import { newId } from "@/lib/new-id";
import { useAppRoute } from "@/navigation/routes";
import { createClient, fetchClient, updateClient } from "./client.queries";
import { Client } from "./client.types";

export default function ClientFormScreen() {
  const id = useAppRoute<"ClientCreate" | "ClientEdit">().params?.id;
  const load = useLoad(useCallback(async (signal: AbortSignal) => (id ? fetchClient(id, signal) : null), [id]));

  return <Loaded load={load}>{(client) => <ClientForm client={client} />}</Loaded>;
}

function ClientForm({ client }: { client: Client | null }) {
  const [newClientId] = useState(newId);
  const [name, setName] = useState(client?.name ?? "");
  const [email, setEmail] = useState(client?.email ?? "");
  const [phone, setPhone] = useState(client?.phone ?? "");
  const [notes, setNotes] = useState(client?.notes ?? "");

  async function save(signal: AbortSignal) {
    if (!name.trim()) throw new Error("Name is required.");
    if (!phone.trim()) throw new Error("Phone is required.");

    const input = {
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      notes: notes.trim() || null,
    };
    await (client ? updateClient(client.id, input, signal) : createClient(newClientId, input, signal));
  }

  return (
    <Form saveLabel={client ? "Update" : "Create"} onSave={save}>
      <TextInput accessibilityLabel="Name" label="Name *" value={name} onChangeText={setName} mode="outlined" />
      <TextInput
        accessibilityLabel="Phone"
        label="Phone *"
        value={phone}
        onChangeText={setPhone}
        mode="outlined"
        keyboardType="phone-pad"
      />
      <TextInput
        accessibilityLabel="Email"
        label="Email"
        value={email}
        onChangeText={setEmail}
        mode="outlined"
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        accessibilityLabel="Notes"
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        mode="outlined"
        multiline
        numberOfLines={3}
      />
    </Form>
  );
}
