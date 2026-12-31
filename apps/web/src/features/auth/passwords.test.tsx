import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { PasswordSettings } from "@/features/settings/password-settings";
import { LINK_INVALID, LINK_SENT } from "@/lib/auth/recovery";
import { ForgotPasswordForm } from "./forgot-password-form";
import { NewPasswordForm } from "./new-password-form";

const auth = { signInWithPassword: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() };
vi.mock("@/lib/supabase/browser", () => ({ createBrowserSupabaseClient: () => ({ auth, from: () => ({ delete: () => ({ neq: forgotten }) }) }) }));

const fetched = vi.fn();
const forgotten = vi.fn();
const answers = (status: number, body: unknown) => fetched.mockResolvedValue(Response.json(body, { status }));
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
});

describe("a forgotten password", () => {
  it("sends the address and shows the answer in place of the form", async () => {
    answers(200, { message: LINK_SENT });
    render(<ForgotPasswordForm isLinkInvalid={false} />);
    await type("Email", "asha@example.test");
    await press("Send link");

    expect(await screen.findByText(LINK_SENT)).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(fetched).toHaveBeenCalledWith("/api/auth/forgot-password", expect.objectContaining({ body: '{"email":"asha@example.test"}' }));
  });

  it("does not send something that is no address", async () => {
    render(<ForgotPasswordForm isLinkInvalid={false} />);
    await type("Email", "asha");
    await press("Send link");

    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter the email address of your account.");
    expect(fetched).not.toHaveBeenCalled();
  });

  it("keeps the form when the request fails", async () => {
    answers(503, { error: "The server is not responding." });
    render(<ForgotPasswordForm isLinkInvalid={false} />);
    await type("Email", "asha@example.test");
    await press("Send link");

    expect(await screen.findByText("The server is not responding.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("asha@example.test");
  });

  it("says that an old link no longer works", () => {
    render(<ForgotPasswordForm isLinkInvalid />);
    expect(screen.getByText(LINK_INVALID)).toBeInTheDocument();
  });
});

describe("choosing a new password", () => {
  it("says whose password was changed, and that other devices may still be signed in", async () => {
    answers(200, { email: "asha@example.test", othersSignedOut: false });
    render(<NewPasswordForm />);
    await type("New password", "a long password");
    await press("Save password");

    expect(await screen.findByText(/The password for asha@example.test is changed. Other devices may still/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute("href", "/today");
  });

  it("leads to the log-in page when the link did not leave the agent signed in", async () => {
    answers(200, { email: "asha@example.test", signedIn: false, othersSignedOut: true });
    render(<NewPasswordForm />);
    await type("New password", "a long password");
    await press("Save password");
    expect(await screen.findByRole("link", { name: "Log in with your new password" })).toHaveAttribute("href", "/login");
  });

  it("leads to a new link when this one is used up", async () => {
    answers(410, { error: LINK_INVALID });
    render(<NewPasswordForm />);
    await type("New password", "a long password");
    await press("Save password");

    expect(await screen.findByText(LINK_INVALID, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Send a new link" })).toHaveAttribute("href", "/forgot-password");
  });

  it("shows at the field why the password was refused, and shows the password on request", async () => {
    answers(400, { error: "Too easy to guess." });
    render(<NewPasswordForm />);
    await type("New password", "aaaaaaaaaa");
    await press("Save password");
    await press("Show new password");

    expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(/Too easy to guess/);
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
  });

  it("does not send a password that is too short", async () => {
    render(<NewPasswordForm />);
    await type("New password", "short");
    await press("Save password");

    expect(screen.getByText("This password is too short.")).toBeInTheDocument();
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("changing the password in the settings", () => {
  beforeEach(() => {
    auth.signInWithPassword.mockReset().mockResolvedValue({ error: null });
    auth.updateUser.mockReset().mockResolvedValue({ error: null });
    auth.signOut.mockReset().mockResolvedValue({ error: null });
    render(<ToastProvider><PasswordSettings email="asha@example.test" /></ToastProvider>);
  });

  it("changes it after checking the current one, and signs out the other devices", async () => {
    await type("Current password", "old password");
    await type("New password", "new password");
    await press("Change password");

    expect(await screen.findByText("Password changed. Other devices are signed out.")).toBeInTheDocument();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "asha@example.test", password: "old password" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "new password" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
    // They must not go on showing messages.
    expect(forgotten).toHaveBeenCalled();
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it.each(["invalid_credentials", undefined])("changes nothing without the right current password (code %s)", async (code) => {
    auth.signInWithPassword.mockResolvedValue({ error: { code, message: "Invalid login credentials" } });
    await type("Current password", "wrong");
    await type("New password", "new password");
    await press("Change password");

    expect(await screen.findByText("This is not your current password.")).toBeInTheDocument();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("asks for both passwords", async () => {
    await press("Change password");

    expect(screen.getByText("Enter your current password.")).toBeInTheDocument();
    expect(screen.getByText("This password is too short.")).toBeInTheDocument();
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});
