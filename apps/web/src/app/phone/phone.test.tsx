import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/connect/route";
import { qrCode } from "@/lib/qr-code";
import PhonePage from "./page";

let requestHeaders: Record<string, string>;
vi.mock("next/headers", () => ({ headers: async () => new Headers(requestHeaders) }));

const show = async (headers: Record<string, string>) => {
  requestHeaders = headers;
  render(await PhonePage());
};

describe("the page for a phone", () => {
  it("shows a code of its own address and opens the app with it", async () => {
    await show({ host: "10.0.0.7:3000", "x-forwarded-host": "policydesk.example", "x-forwarded-proto": "https" });
    expect(screen.getByRole("img", { name: "QR code of https://policydesk.example/phone" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open in PolicyDesk" })).toHaveAttribute(
      "href", "policydesk://connect?address=https%3A%2F%2Fpolicydesk.example"
    );
    expect(screen.getByRole("link", { name: "Get the Android app" })).toHaveAttribute(
      "href", "https://github.com/naveenchander30/PolicyDesk/releases/latest"
    );
  });

  it("says that a phone cannot reach this computer's own address", async () => {
    await show({ host: "localhost:3000" });
    expect(screen.getByText(/A phone cannot reach http:\/\/localhost:3000/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR code/ })).toBeNull();
  });
});

describe("GET /api/connect", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("gives the phone app the two public values, from any address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_abc");
    const answer = GET();
    expect(answer.headers.get("access-control-allow-origin")).toBe("*");
    expect(await answer.json()).toEqual({ app: "policydesk", version: 1, supabaseUrl: "https://project.supabase.co", publicKey: "sb_publishable_abc" });
  });

  it("never passes on a secret key", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const key of ["sb_secret_abc", `x.${btoa(JSON.stringify({ role: "service_role" }))}.y`]) {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", key);
      const answer = GET();
      expect(answer.status).toBe(500);
      expect(await answer.text()).not.toContain(key);
      expect(String(log.mock.lastCall)).not.toContain(key);
    }
  });
});

describe("qrCode", () => {
  // Read with a scanner (zbar) once, together with codes of every other size.
  it("draws the code that a scanner has read", () => {
    const rows = qrCode("https://p.example/phone")!;
    expect(rows.map((row) => row.map((isDark) => (isDark ? "#" : ".")).join("")).join("\n")).toMatchInlineSnapshot(`
      "#######.....##....#######
      #.....#..###.####.#.....#
      #.###.#.#.#.#.###.#.###.#
      #.###.#.###..###..#.###.#
      #.###.#.#.#.#.#.#.#.###.#
      #.....#.#..##..#..#.....#
      #######.#.#.#.#.#.#######
      ........#.#.#..##........
      #.#####..#...##...#####..
      #.........##.#..#......#.
      .###..#.####...#.#...#.##
      ...###.##..#...#........#
      ###..##....##########.###
      #..###..##...#..#..#.#.#.
      #.#.#.################.##
      #.##...##..#..#######...#
      #.....#.##.#.##.#####.#..
      ........#...##.##...##...
      #######..#...##.#.#.#.###
      #.....#.#...#...#...##.#.
      #.###.#.#...#########.###
      #.###.#.#.#......##.#####
      #.###.#.##.##.##.#...##.#
      #.....#....#..###..###..#
      #######.##.##.....#######"
    `);
  });

  it("is as large as the text needs, and gives up on one that is too long", () => {
    expect(["a", "a".repeat(15), "a".repeat(43), "a".repeat(106)].map((text) => qrCode(text)!.length)).toEqual([21, 25, 33, 41]);
    expect(qrCode("a".repeat(107))).toBeNull();
  });
});
