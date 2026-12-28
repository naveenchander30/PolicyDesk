import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { BackHandler } from "react-native";
import { AuthScreen } from "./auth-screen";

const mockReset = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: { auth: { resetPasswordForEmail: (email: string) => mockReset(email) } },
}));

describe("AuthScreen", () => {
  // Stops the drawing above the form, which nothing here waits for.
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    screen.unmount();
    jest.useRealTimers();
  });

  it("renders login controls", () => {
    render(<AuthScreen />);

    expect(screen.getByRole("header", { name: "Log in" })).toBeTruthy();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
    expect(screen.getByText("No account yet? Contact your agency admin.")).toBeTruthy();
  });

  it("lets the phone fill in a saved password", () => {
    render(<AuthScreen />);

    expect(screen.getByLabelText("Password")).toHaveProp("autoComplete", "current-password");
    expect(screen.getByLabelText("Password")).toHaveProp("textContentType", "password");
  });

  it("shows validation messages when submitted empty", () => {
    render(<AuthScreen />);

    fireEvent.press(screen.getByRole("button", { name: "Log in" }));

    expect(screen.getByText("Email is required.")).toBeTruthy();
    expect(screen.getByText("Password is required.")).toBeTruthy();
  });

  describe("with a forgotten password", () => {
    const LINK_SENT = /^If there is an account with this email address, a link to choose a new password is on its way\./;

    async function send(email = "asha@example.com") {
      render(<AuthScreen />);
      fireEvent.changeText(screen.getByLabelText("Email"), email);
      fireEvent.press(screen.getByRole("button", { name: "Forgot your password?" }));
      await act(async () => fireEvent.press(screen.getByRole("button", { name: "Send link" })));
    }

    beforeEach(() => mockReset.mockReset().mockResolvedValue({ error: null }));

    it("sends a link to the address that was typed already", async () => {
      await send(" asha@example.com ");
      expect(mockReset).toHaveBeenCalledWith("asha@example.com");
      expect(screen.getByText(LINK_SENT)).toBeTruthy();

      fireEvent.press(screen.getByRole("button", { name: "Back to log in" }));
      expect(screen.getByRole("header", { name: "Log in" })).toBeTruthy();
    });

    it("says the same when the server refuses, because that would tell whether the account exists", async () => {
      mockReset.mockResolvedValue({ error: Object.assign(new Error("For security purposes, wait"), { status: 429 }) });
      await send();
      expect(screen.getByText(LINK_SENT)).toBeTruthy();
      expect(screen.queryByText(/security purposes/)).toBeNull();
    });

    it("asks to try again without a connection, and for an address when there is none", async () => {
      mockReset.mockResolvedValue({ error: new AuthRetryableFetchError("Network request failed", 0) });
      await send();
      expect(screen.getByText("Could not reach the server. Check your connection and try again.")).toBeTruthy();
      expect(screen.queryByText(LINK_SENT)).toBeNull();

      fireEvent.changeText(screen.getByLabelText("Email"), "asha");
      await act(async () => fireEvent.press(screen.getByRole("button", { name: "Send link" })));
      expect(screen.getByText("Enter the email address of your account.")).toBeTruthy();
      expect(mockReset).toHaveBeenCalledTimes(1);
    });

    it("goes back to the log in form with the phone's own Back", () => {
      const listen = jest.spyOn(BackHandler, "addEventListener");
      render(<AuthScreen />);
      fireEvent.press(screen.getByRole("button", { name: "Forgot your password?" }));
      const [, back] = listen.mock.lastCall!;
      act(() => expect(back()).toBe(true));
      expect(screen.getByRole("header", { name: "Log in" })).toBeTruthy();
    });
  });
});
