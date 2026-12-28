import { NextResponse } from "next/server";
import { previewImport } from "@/features/transfer/import.server";
import { withImportFile } from "@/features/transfer/import-request";

export const maxDuration = 60;

/** Shows what an import would do. Nothing is written, and the file is not kept. */
export function POST(request: Request) {
  return withImportFile(request, async ({ supabase }, { file, choices }) =>
    NextResponse.json(await previewImport(supabase, file, choices))
  );
}
