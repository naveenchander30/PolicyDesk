import { createClient } from "@supabase/supabase-js";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { ChatMessages } from "./chat-messages";
import type { Message } from "./message.types";
import { useMessagePulse } from "./use-message-pulse";
import { ChatVersion } from "./use-message-states";

const TALK = "00000000-0000-4000-8000-000000000001";
const refresh = vi.fn();
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => `/messages/${TALK}` }));

const supabase = createClient("http://database.test", "public-key", { auth: { persistSession: false, autoRefreshToken: false } });
vi.mock("@/lib/supabase/browser", () => ({ createBrowserSupabaseClient: () => supabase }));

const message: Message = {
  id: "m1", direction: "out", sent_from: "connection", kind: "text", body: "Good morning", status: "sent", problem: null,
  media_id: null, media_type: null, media_name: null, sent_at: "2026-12-22T06:00:00Z"
};

let pulse: object;
let states: object[];
const messages = [message];

function Screen() {
  const { chat } = useMessagePulse();
  return <ChatVersion value={chat}><ChatMessages conversationId={TALK} messages={messages} /></ChatVersion>;
}

beforeEach(() => {
  pulse = { version: "1", unread: 0, chat: "a" };
  states = [{ id: "m1", status: "sent", problem: null }];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (input: string) => {
    if (input.startsWith("/api")) return Response.json({ saved: 0 });
    return Response.json(input.includes("message_pulse") ? pulse : states);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

const wait = () => act(() => vi.advanceTimersByTimeAsync(5_100));

it("follows a message until it is read without loading the screen again, and loads it for a new one", async () => {
  render(<ToastProvider><Screen /></ToastProvider>);
  await wait();
  expect(screen.getByText(/· Sent/)).toBeInTheDocument();

  pulse = { version: "1", unread: 0, chat: "b" };
  states = [{ id: "m1", status: "read", problem: null }];
  await wait();
  expect(screen.getByText(/· Read/)).toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();

  pulse = { version: "2", unread: 1, chat: "c" };
  await wait();
  expect(refresh).toHaveBeenCalledOnce();
});
