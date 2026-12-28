import type { Metadata } from "next";
import { ClientList } from "@/features/clients/client-list";
import { fetchClients } from "@/features/clients/client.queries.server";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({
  searchParams
}: {
  searchParams: Promise<{ find?: string | string[] }>;
}) {
  const { find } = await searchParams;
  const clients = await fetchClients();

  return (
    <div>
      <div className="page-header">
        <h1>Clients</h1>
      </div>
      <ClientList clients={clients} startsWithSearch={find !== undefined} />
    </div>
  );
}
