import { describe, expect, it } from "vitest";
import { dayLabel, freeTextUntil, mayMeanStop, permissionIn, statusText, timeInIndia, timeLeft, whyNotAllowed } from "./message-rules";

const NOW = new Date("2026-12-22T06:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

describe("the 24 hours for a free text", () => {
  it.each([
    ["just now", 0, true],
    ["23 hours 59 minutes ago", 24 * 60 - 1, true],
    ["exactly 24 hours ago", 24 * 60, false],
    ["two days ago", 48 * 60, false]
  ])("after a message %s", (_, minutes, isOpen) => {
    const until = freeTextUntil({ last_inbound_at: ago(minutes), last_inbound_to: "n1" }, "n1", NOW);
    expect(until !== null).toBe(isOpen);
  });

  it("does not open for someone who never wrote, or who wrote to another number", () => {
    expect(freeTextUntil({ last_inbound_at: null, last_inbound_to: null }, "n1", NOW)).toBeNull();
    expect(freeTextUntil({ last_inbound_at: ago(1), last_inbound_to: "old" }, "n1", NOW)).toBeNull();
  });

  it("says how long is left without promising too much", () => {
    const inMinutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
    expect(timeLeft(inMinutes(310.9), NOW)).toBe("5 hours 10 minutes");
    expect(timeLeft(inMinutes(60), NOW)).toBe("1 hour");
    expect(timeLeft(inMinutes(1), NOW)).toBe("1 minute");
    expect(timeLeft(inMinutes(0.5), NOW)).toBe("less than a minute");
  });
});

it("shows days and times of India", () => {
  expect(timeInIndia("2026-12-22T06:00:00Z")).toBe("11:30 am");
  expect(timeInIndia("2026-12-21T18:35:00Z")).toBe("12:05 am");
  expect(timeInIndia("2026-12-22T06:30:00Z")).toBe("12:00 pm");
  expect(dayLabel("2026-12-21T18:35:00Z", NOW)).toBe("Today");
  expect(dayLabel("2026-12-21T18:25:00Z", NOW)).toBe("Yesterday");
  expect(dayLabel("2026-12-20T18:25:00Z", NOW)).toBe("20 Dec 2026");
});

it.each([
  ["STOP", false], [" Stop. ", false], ["please stop", false], ["Unsubscribe", false], ["Don't message me", false],
  ["बंद करो", false], ["START", true], ["Stop by at 5 pm", null], ["Don't stop the policy", null],
  ["Can we start in January?", null], ["", null]
])("reads %j as a permission of %s", (text, allowed) => {
  expect(permissionIn(text)).toBe(allowed);
});

it.each([
  "Stop!!", "STOPPP", "stop 🙏", "Pls stop", "stop it", "Stop sending me messages", "stop all messages please", "Stop messaging me",
  "Please don't send me any more messages", "dont msg me", "do not text me again", "no more reminders", "I don't want these messages",
  "Remove me from this list", "opt out", "STOP. Thank you sir",
  "message mat bhejo", "Mujhe message mat bhejo", "msg mat karo", "Msg mat kijiye please", "mujhe ab message mat bhejna",
  "whatsapp mat karo bhai", "Message band karo", "message bhejna band karo", "band kar do", "msg band kar dijiye", "message nahi chahiye",
  "mat bhejo message", "मैसेज मत भेजो", "मुझे मैसेज मत भेजिए", "कृपया मैसेज भेजना बंद करें", "संदेश न भेजें", "बंद कर दो", "मैसेज नहीं चाहिए"
])("understands %j as a request to stop", (text) => {
  expect(permissionIn(text)).toBe(false);
  expect(mayMeanStop(text)).toBe(false);
});

it.each([
  "Stop by at 5 pm", "Don't stop the policy", "stop karo yaar ye sab", "Policy band karo", "Please stop the auto debit", "mat bhejo",
  "Don't send the papers today", "I told you to stop", "भाई ये सब बंद करो अब"
])("leaves it to the agent what %j means", (text) => {
  expect(permissionIn(text)).toBeNull();
  expect(mayMeanStop(text)).toBe(true);
});

it.each([
  "Hello", "START", "Thanks, message received", "Can we start in January?", "message kar dena", "Papers bhej diya", "Bus stand ke paas", "",
  `We met at the bus stop and talked about the policy for my son, who starts college next year in ${"Pune ".repeat(5)}`
])("sees no request to stop in %j", (text) => {
  expect(permissionIn(text)).not.toBe(false);
  expect(mayMeanStop(text)).toBe(false);
});

it("needs a recorded permission, and respects a stop", () => {
  expect(whyNotAllowed(null)).toMatch(/not recorded/);
  expect(whyNotAllowed({ allowed: false })).toMatch(/asked not to be messaged/);
  expect(whyNotAllowed({ allowed: true })).toBeNull();
});

it("does not claim that a stuck message is still being sent", () => {
  expect(statusText({ status: "pending", sent_at: ago(1) }, NOW)).toBe("Sending");
  expect(statusText({ status: "pending", sent_at: ago(3) }, NOW)).toBe("Not sure if it was sent");
});
