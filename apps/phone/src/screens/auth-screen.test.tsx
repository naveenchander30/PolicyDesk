import { fireEvent, render, screen } from "@testing-library/react-native";
import { AuthScreen } from "./auth-screen";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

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
    expect(screen.getByText(/Forgot your password\? Choose a new one in the web app/)).toBeTruthy();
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
});
