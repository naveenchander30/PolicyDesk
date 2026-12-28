import type { Metadata } from "next";
import { ClientForm } from "@/features/clients/client-form";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { name, phone, conversation } = await searchParams;
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  return <ClientForm name={one(name)} phone={one(phone)} conversationId={one(conversation)} />;
}
