import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { ClientChoice } from "./client-choice";
import type { ChatClient, ClientOption, Conversation } from "./message.types";
import { PermissionStatus } from "./permission-form";

type ContactPanelProps = {
  talk: Conversation;
  client: ChatClient | null;
  /** The clients to choose from, when it is not known which one this is. */
  options: ClientOption[];
};

/** Who this is, what they still have to pay, and whether they may be messaged. */
export function ContactPanel({ talk, client, options }: ContactPanelProps) {
  if (!client) return <UnknownContact talk={talk} options={options} />;

  return (
    <>
      <p><Link href={`/clients/${client.id}`}>{client.name}</Link>, {client.phone}</p>
      {talk.contact_phone && talk.is_linked && <p>Writes from {talk.contact_phone}</p>}

      <h3>Open payments</h3>
      {client.payments.length === 0 && <p>Nothing to pay.</p>}
      <ul>
        {client.payments.map((payment) => (
          <li key={payment.id}>
            <Link href={`/policies/${payment.policyId}`}>{payment.label}</Link>: {formatRupees(payment.owed)},{" "}
            {payment.isOverdue ? "overdue since" : "due"} {formatDate(payment.due_date)}
          </li>
        ))}
      </ul>

      <h3>Policies</h3>
      {client.policies.length === 0 && <p>No policies yet.</p>}
      <ul>
        {client.policies.map(({ id, name }) => <li key={id}><Link href={`/policies/${id}`}>{name}</Link></li>)}
      </ul>

      <h3>Permission</h3>
      <PermissionStatus clientId={client.id} permission={client.permission} />

      {talk.is_linked && <ClientChoice conversationId={talk.id} options={[]} canUnlink />}
    </>
  );
}

function UnknownContact({ talk, options }: Omit<ContactPanelProps, "client">) {
  if (talk.client_matches > 1) {
    return (
      <>
        <p>{talk.client_matches} clients have the number {talk.contact_phone}. Which one is this?</p>
        <ClientChoice conversationId={talk.id} options={options} />
      </>
    );
  }

  const facts = new URLSearchParams({ conversation: talk.id });
  if (talk.contact_name) facts.set("name", talk.contact_name);
  if (talk.contact_phone) facts.set("phone", talk.contact_phone);
  return (
    <>
      <p>
        {talk.contact_phone
          ? `No client has the number ${talk.contact_phone}.`
          : "This person hides their phone number on WhatsApp, so PolicyDesk cannot find the client."}
      </p>
      <Link className="button" href={`/clients/new?${facts}`}>Add as client</Link>
      {options.length > 0 && <ClientChoice conversationId={talk.id} options={options} />}
    </>
  );
}
