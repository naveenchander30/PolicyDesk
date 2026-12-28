import type { Metadata } from "next";
import { ExportLinks } from "@/features/transfer/export-links";
import { ImportDesk } from "@/features/transfer/import-desk";
import { fetchImports } from "@/features/transfer/import.server";
import { PastImports } from "@/features/transfer/past-imports";
import { fetchCount } from "@/lib/database";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import and export" };

export default async function ImportPage() {
  const supabase = await createServerSupabaseClient();
  const [imports, clients] = await Promise.all([
    fetchImports(supabase),
    fetchCount(supabase.from("clients").select("id", { count: "exact", head: true }))
  ]);

  return (
    <div className="import-page">
      <div className="page-header">
        <h1>Import and export</h1>
      </div>
      <ImportDesk isNew={clients === 0}>
        <PastImports imports={imports} />
        {clients > 0 && <ExportLinks />}
      </ImportDesk>
    </div>
  );
}
