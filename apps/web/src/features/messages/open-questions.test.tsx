import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { OpenQuestions } from "./open-questions";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["sent", /Did you send the WhatsApp message to Asha/, "Yes, I sent it", "/api/messages/own", { id: "m1", sent: true }],
  ["stop", /Does Asha want no more WhatsApp messages/, "Yes, stop messages", "/api/messages/stop", { id: "m1", stop: true }]
] as const)("asks about %s and passes the answer on", async (about, question, button, path, body) => {
  const network = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", network);
  render(<OpenQuestions questions={[{ id: "m1", about, name: "Asha", text: "stop karo yaar" }]} />);
  expect(screen.getByRole("listitem")).toHaveTextContent(question);
  expect(screen.getByText("stop karo yaar")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: button }));
  expect(network).toHaveBeenCalledExactlyOnceWith(path, expect.objectContaining({ method: "PATCH", body: JSON.stringify(body) }));
});
