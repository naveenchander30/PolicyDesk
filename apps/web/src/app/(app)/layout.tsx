import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchOpenQuestions } from "@/lib/messages/own-message.server";
import { databaseState } from "@/lib/database-state.server";
import { AppShell } from "@/components/app-shell";
import { DatabaseProblem } from "@/components/database-problem";
import { TryAgainButton } from "@/components/try-again-button";
import { InstalmentProgress } from "@/features/policies/instalment-progress";
import { instalmentsReady } from "@/features/policies/instalments-ready.server";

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

  const database = await databaseState(supabase);
  if (database !== "ready") return <DatabaseProblem state={database} />;

  // The question can wait. Without it the pages must still work.
  const [openQuestions, instalments] = await Promise.all([fetchOpenQuestions(supabase).catch(() => []), instalmentsReady()]);

  return (
    <AppShell openQuestions={openQuestions}>
      {instalments === "unfinished" && <InstalmentProgress />}
      {instalments === "failed" && (
        <p className="notice is-late app-notice" role="alert">
          New instalments could not be created. Payments may be missing here. <TryAgainButton />
        </p>
      )}
      {children}
    </AppShell>
  );
}
