import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchClient } from "@/features/clients/client.queries.server";
import { fetchPoliciesByClient } from "@/features/policies/policy.queries.server";
import { PolicyList } from "@/features/policies/policy-list";
import { ClientPaymentSummary } from "@/features/clients/client-payment-summary";
import { fetchPermission } from "@/features/messages/message.queries.server";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { PermissionStatus } from "@/features/messages/permission-form";
import { StartChatButton } from "@/features/messages/start-chat-button";
import { byDueDate, paymentsToMention } from "@/lib/messages/own-message";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchConnection } from "@/lib/whatsapp/connection";
import { formatDate } from "@policydesk/shared/dates";

export default async function ClientDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const client = await fetchClient(id);
  if (!client) notFound();

  const [policies, permission, connection] = await Promise.all([
    fetchPoliciesByClient(id),
    fetchPermission(id),
    fetchConnection(await createServerSupabaseClient())
  ]);
  const openPayments = policies.flatMap((policy) => paymentsToMention(policy, policy.payments)).sort(byDueDate);

  return (
    <div>
      <Link href="/clients" className="back-link">&larr; Back to Clients</Link>
      <h1>{client.name}</h1>

      <dl className="detail-list">
        <dt>Phone</dt>
        <dd>{client.phone}</dd>

        <dt>Email</dt>
        <dd>{client.email || "—"}</dd>

        <dt>Notes</dt>
        <dd>{client.notes || "—"}</dd>

        <dt>Added</dt>
        <dd>{formatDate(client.created_at)}</dd>
      </dl>

      <div className="form-actions">
        <Link href={`/clients/${id}/edit`} className="button">
          Edit Client
        </Link>
        <OwnMessageButton client={client} payments={openPayments} />
        {connection && <StartChatButton clientId={id} />}
      </div>

      <h2>Policies</h2>
      <PolicyList policies={policies} clientId={id} />

      <ClientPaymentSummary policies={policies} />

      <h2>WhatsApp messages</h2>
      <PermissionStatus clientId={id} permission={permission} />
    </div>
  );
}
