import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";
import { ToastProvider } from "./toast-context";

const push = vi.fn();
const signOut = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  usePathname: () => "/dashboard"
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ auth: { signOut } })
}));

function renderShell() {
  render(
    <ToastProvider>
      <AppShell>
        <h1>Dashboard</h1>
      </AppShell>
    </ToastProvider>
  );
}

describe("AppShell", () => {
  beforeEach(() => {
    push.mockReset();
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  it("renders navigation and page content", () => {
    renderShell();

    expect(screen.getByText("PolicyDesk")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard"
    );
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("goes to the login page after signing out", async () => {
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(push).toHaveBeenCalledWith("/login");
  });

  it("signs out this browser only", async () => {
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("says so when signing out failed", async () => {
    signOut.mockResolvedValue({ error: { message: "Failed to fetch" } });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText(/could not sign you out/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
