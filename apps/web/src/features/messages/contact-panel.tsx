import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { Rosette } from "@/components/rosette";
import { MarkPaidButton } from "@/features/payments/mark-paid-button";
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
      <div className="chat-client">
        <p><Link href={`/clients/${client.id}`}>{client.name}</Link></p>
        <i>{client.phone}</i>
        {talk.contact_phone && talk.is_linked && <i>Writes from {talk.contact_phone}</i>}
      </div>

      <section>
        <h3>Open payments</h3>
        {client.payments.length === 0 && <p className="quiet">Nothing to pay.</p>}
        <ul className="chat-payments">
          {client.payments.map((open) => (
            <li key={open.id}>
              <Link href={`/policies/${open.policyId}`} id={`open-${open.id}`}>{open.label}</Link>
              <b>{formatRupees(open.owed)}</b>
              <i className={open.isOverdue ? "is-late" : undefined}>
                {open.isOverdue ? "overdue since" : "due"} {formatDate(open.due_date)}
              </i>
              {/* Clients often write that they have paid. */}
              <MarkPaidButton payment={open.payment} clientName={client.name} isQuiet describedBy={`open-${open.id}`} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Policies</h3>
        {client.policies.length === 0 && <p className="quiet">No policies yet.</p>}
        <ul className="chat-policies">
          {client.policies.map(({ id, name, typeName, facts }) => (
            <li key={id}>
              <Rosette facts={facts} typeName={typeName} size={44} />
              <Link href={`/policies/${id}`}>{name}</Link>
              <i>{facts.years === 0 ? "no full year recorded" : `${facts.years} ${facts.years === 1 ? "year" : "years"} paid`}</i>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Permission</h3>
        <PermissionStatus clientId={client.id} permission={client.permission} />
      </section>

      {talk.is_linked && <ClientChoice conversationId={talk.id} options={[]} linkedTo={client.id} />}
    </>
  );
}

function UnknownContact({ talk, options }: Omit<ContactPanelProps, "client">) {
  if (talk.client_matches > 1) {
    return (
      <>
        <h2>Who is this?</h2>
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
      <h2>Who is this?</h2>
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
