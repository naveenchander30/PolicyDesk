import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchOpenQuestions } from "@/lib/messages/own-message.server";
import { AppShell } from "@/components/app-shell";

export default async function ProtectedLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }

  // The question can wait. Without it the pages must still work.
  const openQuestions = await fetchOpenQuestions(supabase).catch(() => []);

  return <AppShell openQuestions={openQuestions}>{children}</AppShell>;
}
