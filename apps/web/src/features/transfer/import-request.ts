import { errorMessage } from "@policydesk/shared/errors";
import { type Agent, asAgent, refuse } from "@/lib/auth/agent";
import { LARGEST_IMPORT, UnreadableFile } from "@/lib/tables/table";
import { type ImportChoices, readChoices } from "./import.server";

const TOO_LARGE = "This file is larger than 4 MB. Split it, or copy only the rows you need into a new file.";

/** What comes along with a file: the choices, and more when it is a confirmation. */
export type ImportRequest = { file: Uint8Array; fileName: string; choices: ImportChoices; options: Record<string, unknown> };

/** Reads a form with "file" and "options" (JSON) for the signed-in agent. */
export function withImportFile(
  request: Request,
  work: (agent: Agent, input: ImportRequest) => Promise<Response>
): Promise<Response> {
  return asAgent(request, async (agent) => {
    // Looked at before anything is read into memory.
    const length = Number(request.headers.get("content-length"));
    if (!length) return refuse(411, "The file did not arrive.");
    if (length > LARGEST_IMPORT + 1024 * 1024) return refuse(413, TOO_LARGE);

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) return refuse(400, "Choose a CSV or Excel file that is not empty.");
    if (file.size > LARGEST_IMPORT) return refuse(413, TOO_LARGE);

    let options: Record<string, unknown>;
    try {
      options = JSON.parse(String(form!.get("options") ?? "{}"));
    } catch {
      return refuse(400, "The choices for this file are incomplete.");
    }
    const choices = readChoices(options);
    if (!choices) return refuse(400, "The choices for this file are incomplete.");

    try {
      return await work(agent, { file: new Uint8Array(await file.arrayBuffer()), fileName: file.name, choices, options });
    } catch (error) {
      if (error instanceof UnreadableFile) return refuse(422, error.message);
      return refuse(502, `Nothing was imported. ${errorMessage(error)}`);
    }
  });
}
