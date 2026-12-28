import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTS } from "@policydesk/shared/texts";
import { ToastProvider } from "@/components/toast-context";
import { uuid } from "@/test/fake-data-api";
import { PolicyDocuments } from "./policy-documents";

const refresh = vi.fn();
const upload = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "agent" } } }) } })
}));
vi.mock("./policy-files", () => ({ uploadPolicyFile: (...values: unknown[]) => upload(...values) }));

const saved = { id: uuid(7), policy_id: uuid(1), file_name: "motor.pdf", size: 1_500_000, created_at: "2026-12-20T06:00:00Z" };
const pdf = new File(["%PDF-1.4"], "health.pdf", { type: "application/pdf" });
let requests: string[];
let answers: Response[];

const show = (files = [saved]) => render(<ToastProvider><PolicyDocuments policyId={uuid(1)} files={files} /></ToastProvider>);
const choose = () => fireEvent.change(screen.getByLabelText("PDF of the policy", { selector: "input" }), { target: { files: [pdf] } });

describe("PolicyDocuments", () => {
  beforeEach(() => {
    refresh.mockReset();
    upload.mockReset().mockResolvedValue(undefined);
    requests = [];
    answers = [];
    vi.stubGlobal("fetch", async (path: string, { method }: RequestInit) => {
      requests.push(`${method} ${path}`);
      return answers.shift() ?? Response.json({ size: 8 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["during the upload", () => upload.mockRejectedValue(new Error(TEXTS.file.policyGone))],
    ["just after it", () => answers.push(Response.json({ error: "Not found" }, { status: 404 }))]
  ])("offers no other try when the policy was deleted %s", async (_when, prepare) => {
    prepare();
    show([]);
    choose();
    expect(await screen.findByText(`health.pdf was not saved. ${TEXTS.file.policyGone}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the clients" })).toHaveAttribute("href", "/clients");
  });

  it("lists documents as downloads, and says when there are none", () => {
    show().unmount();
    show();
    expect(screen.getByRole("link", { name: "motor.pdf" })).toHaveAttribute("href", `/api/policies/files/${uuid(7)}`);
    expect(screen.getByText("1.4 MB, added 20 Dec 2026")).toBeInTheDocument();
  });

  it("says that a document is saved only after the server has looked at it", async () => {
    let finish = (_answer: Response) => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => { finish = resolve; }));
    show([]);
    expect(screen.getByText("No documents. Add the PDF of the policy to have it at hand.")).toBeInTheDocument();
    choose();
    expect(await screen.findByText("Uploading health.pdf...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uploading..." })).toBeDisabled();
    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(screen.queryByText("Saved health.pdf.")).not.toBeInTheDocument();
    await waitFor(() => { finish(Response.json({ size: 8 })); expect(screen.getByText("Saved health.pdf.")).toBeInTheDocument(); });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("tries again with the same document, so that none is saved twice", async () => {
    show([]);
    answers = [Response.json({ error: "Only PDF files can be kept here." }, { status: 422 })];
    choose();
    expect(await screen.findByText("health.pdf was not saved. Only PDF files can be kept here.")).toHaveAttribute("role", "alert");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Saved health.pdf.")).toBeInTheDocument();
    const ids = upload.mock.calls.map(([, , id]) => id);
    expect(ids).toEqual([ids[0], ids[0]]);
    expect(requests).toEqual([`POST /api/policies/files/${ids[0]}`, `POST /api/policies/files/${ids[0]}`]);
  });

  it("asks before it deletes", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Delete motor.pdf" }));
    expect(screen.getByText("Delete motor.pdf? This cannot be undone.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(requests).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Delete motor.pdf" }));
    answers = [new Response(null, { status: 204 })];
    await userEvent.click(screen.getByRole("button", { name: "Delete it" }));
    expect(await screen.findByText("Deleted motor.pdf.")).toBeInTheDocument();
    expect(requests).toEqual([`DELETE /api/policies/files/${uuid(7)}`]);
  });
});
