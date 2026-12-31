import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Composer, OUTGOING_PLACE } from "./composer";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

let answer: (response: Response) => void;
const fetched = vi.fn();

beforeEach(() => {
  fetched.mockReset().mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  vi.stubGlobal("fetch", fetched);
  Element.prototype.scrollIntoView = vi.fn();
  const now = new Date();
  render(
    <>
      <div id={OUTGOING_PLACE} />
      <Composer
        conversationId="c1" now={now.toISOString()} freeUntil={new Date(now.getTime() + 3_600_000).toISOString()}
        noTemplateReason={null} proposals={[]} shownIds={[]}
      />
    </>
  );
});

afterEach(() => vi.unstubAllGlobals());

const field = () => screen.getByLabelText("Message");
const write = (value: string) => fireEvent.change(field(), { target: { value } });
const sent = (n: number) => JSON.parse(fetched.mock.calls[n][1].body);

it("sends with Enter and shows the message at once", async () => {
  write(" Hello ");
  fireEvent.keyDown(field(), { key: "Enter" });

  expect(field()).toHaveValue("");
  expect(await screen.findByText("Hello")).toBeInTheDocument();
  expect(sent(0)).toMatchObject({ conversationId: "c1", text: "Hello" });
  answer(Response.json({ status: "sent" }));
  await waitFor(() => expect(screen.queryByText("Hello")).not.toBeInTheDocument());
});

it.each([{ shiftKey: true }, { isComposing: true }])("does not send with Enter and %o", (keys) => {
  write("Hello");
  fireEvent.keyDown(field(), { key: "Enter", ...keys });
  expect(fetched).not.toHaveBeenCalled();
});

it("leaves Enter to the keyboard of a phone", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  write("Hello");
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(fetched).not.toHaveBeenCalled();
});

it("brings a message back that did not go out, and after it what was typed meanwhile", async () => {
  write("First");
  fireEvent.keyDown(field(), { key: "Enter" });
  write("Second");
  fireEvent.keyDown(field(), { key: "Enter" });
  await waitFor(() => expect(fetched).toHaveBeenCalledOnce());

  answer(Response.json({ error: "WhatsApp is not available." }, { status: 503 }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(field()).toHaveValue("First");

  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(field()).toHaveValue("Second");
  await waitFor(() => expect(fetched).toHaveBeenCalledTimes(2));
  expect(sent(1).text).toBe("First");
});
