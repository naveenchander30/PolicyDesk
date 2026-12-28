import { NextResponse } from "next/server";
import { fetchImports, runImport } from "@/features/transfer/import.server";
import { withImportFile } from "@/features/transfer/import-request";
import { asAgent, refuse } from "@/lib/auth/agent";
import { isUuid } from "@/lib/text";

export const maxDuration = 60;

/** Earlier imports, latest first. */
export function GET(request: Request) {
  return asAgent(request, async ({ supabase }) => NextResponse.json({ imports: await fetchImports(supabase) }));
}

/** Imports the file as the agent saw it in the preview. */
export function POST(request: Request) {
  return withImportFile(request, async ({ supabase }, { file, fileName, choices, options }) => {
    const { id, fingerprint } = options;
    if (!isUuid(id) || typeof fingerprint !== "string") return refuse(400, "Look at the preview first.");

    const answer = await runImport(supabase, { id, fileName, file, choices, fingerprint });
    if ("added" in answer) return NextResponse.json(answer);
    return NextResponse.json(
      { error: "Something changed since the preview. Nothing was imported. Look at it again.", preview: answer.changed },
      { status: 409 }
    );
  });
}
