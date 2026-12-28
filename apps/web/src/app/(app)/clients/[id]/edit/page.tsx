import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientForm } from "@/features/clients/client-form";
import { DeleteClient } from "@/features/clients/delete-client";
import { fetchClient } from "@/features/clients/client.queries.server";

export const metadata: Metadata = { title: "Edit client" };

export default async function EditClientPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const client = await fetchClient(id);
  if (!client) notFound();

  return (
    <>
      <ClientForm client={client} />
      <DeleteClient client={client} />
    </>
  );
}
