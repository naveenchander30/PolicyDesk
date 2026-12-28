import { notFound } from "next/navigation";
import { ClientForm } from "@/features/clients/client-form";
import { fetchClient } from "@/features/clients/client.queries.server";

export default async function EditClientPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const client = await fetchClient(id);
  if (!client) notFound();

  return <ClientForm client={client} />;
}
