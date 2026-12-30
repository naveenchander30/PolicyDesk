import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

const push = vi.fn();
const signInWithPassword = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search)
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ auth: { signInWithPassword } })
}));

async function signIn(email: string, password: string) {
  const user = userEvent.setup();
  render(<AuthForm />);
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Log in" }));
}

describe("AuthForm", () => {
  beforeEach(() => {
    search = "";
    push.mockReset();
    signInWithPassword.mockReset().mockResolvedValue({ data: { session: {} }, error: null });
  });

  it("offers what the project allows", () => {
    search = "redirect=%2Fclients%3Fq%3D1";
    const { rerender } = render(<AuthForm ways={{ password: true, google: true }} />);
    expect(screen.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/auth/google?redirect=%2Fclients%3Fq%3D1");
    expect(screen.getByLabelText("Password")).toBeInTheDocument();

    rerender(<AuthForm ways={{ password: false, google: true }} />);
    expect(screen.getByRole("link", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(screen.queryByRole("link", { name: /Forgot/ })).toBeNull();

    rerender(<AuthForm />);
    expect(screen.queryByRole("link", { name: "Continue with Google" })).toBeNull();
  });

  it("says why Google did not lead in", () => {
    search = "error=google&error_code=signup_disabled";
    render(<AuthForm ways={{ password: false, google: true }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("This Google account may not use PolicyDesk.");
  });

  it("renders the login controls", () => {
    render(<AuthForm />);

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/forgot-password");
  });

  it("shows validation messages when submitted empty", async () => {
    const user = userEvent.setup();
    render(<AuthForm />);

    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(screen.getByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("sends the password exactly as typed, even a short one", async () => {
    await signIn("agent@example.test", " ab12 ");

    expect(signInWithPassword).toHaveBeenCalledWith({ email: "agent@example.test", password: " ab12 " });
  });

  it("returns to the page the agent asked for", async () => {
    search = "redirect=/payments?view=overdue";
    await signIn("agent@example.test", "password-1");

    await waitFor(() => expect(push).toHaveBeenCalledWith("/payments?view=overdue"), { timeout: 3000 });
  });

  it("says why sign-in failed", async () => {
    signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Invalid login credentials" } });
    await signIn("agent@example.test", "wrong");

    expect(await screen.findByText("Invalid login credentials")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
