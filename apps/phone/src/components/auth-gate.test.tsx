import { act, fireEvent, render, screen } from "@testing-library/react-native";
import App from "../../App";

// These tests run the whole app: the real login form, gate, screens and Supabase
// library. Only the network, the phone's storage and the clock are replaced.

const EMAIL = "agent@example.test";
const PASSWORD = " pass word ";
const SESSION_KEY = "sb-project-auth-token";
const UNREACHABLE = "Could not reach PolicyDesk. Check your connection.";

const mockPhoneStorage = new Map<string, string>();
let mockSupabaseModule: typeof import("@/lib/supabase");

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockPhoneStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockPhoneStorage.set(key, value),
    removeItem: async (key: string) => void mockPhoneStorage.delete(key),
  },
}));

jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockSupabaseModule.supabase;
  },
  signOut: () => mockSupabaseModule.signOut(),
}));

let network: "working" | "failing" | "silent" | "cannot renew";
let acceptedRefreshToken: string;
let dataRequestTokens: (string | null)[];
let signOutScopes: (string | null)[];

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

function newSession(expiresInSeconds: number) {
  acceptedRefreshToken = `refresh-${Math.random()}`;
  return {
    access_token: `access-${Math.random()}`,
    refresh_token: acceptedRefreshToken,
    token_type: "bearer",
    expires_in: expiresInSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user: { id: "agent-1", email: EMAIL },
  };
}

async function fakeServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (network === "failing") throw new TypeError("fetch failed: Unable to resolve host");
  if (network === "silent") {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new TypeError("fetch failed: canceled")));
    });
  }

  const url = new URL(String(input));

  if (network === "cannot renew" && url.pathname.startsWith("/auth/")) return reply(503, { message: "Unavailable" });

  if (url.pathname.startsWith("/rest/")) {
    dataRequestTokens.push(new Headers(init?.headers).get("authorization"));
    return reply(200, [], { "content-range": "*/0" });
  }

  if (url.pathname === "/auth/v1/logout") {
    signOutScopes.push(url.searchParams.get("scope"));
    return new Response(null, { status: 204 });
  }

  const sent = JSON.parse(String(init?.body));
  const accepted =
    url.searchParams.get("grant_type") === "password"
      ? sent.email === EMAIL && sent.password === PASSWORD
      : sent.refresh_token === acceptedRefreshToken;

  return accepted
    ? reply(200, newSession(3600))
    : reply(400, { code: "invalid_credentials", message: "Invalid login credentials" });
}

/** Opens the app as after a restart: only what the phone has stored is left. */
function startApp() {
  jest.isolateModules(() => {
    mockSupabaseModule = jest.requireActual("@/lib/supabase");
  });
  render(<App />);
}

function closeApp() {
  screen.unmount();
  mockSupabaseModule.supabase.auth.stopAutoRefresh();
}

const pass = (seconds: number) => act(() => jest.advanceTimersByTimeAsync(seconds * 1000));

const storeSession = (expiresInSeconds: number) =>
  mockPhoneStorage.set(SESSION_KEY, JSON.stringify(newSession(expiresInSeconds)));

const loginIsShown = () => screen.queryByRole("header", { name: "Log in" }) !== null;
const appIsShown = () => screen.queryAllByText("Policies").length > 0;

async function signIn(email: string, password: string) {
  fireEvent.changeText(screen.getByLabelText("Email"), email);
  fireEvent.changeText(screen.getByLabelText("Password"), password);
  fireEvent.press(screen.getByRole("button", { name: "Log in" }));
  await pass(1);
}

describe("signing in and staying signed in", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, "error").mockImplementation(() => {}); // The library reports every failed renewal here.
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "public-key";
    globalThis.fetch = fakeServer;
    mockPhoneStorage.clear();
    network = "working";
    dataRequestTokens = [];
    signOutScopes = [];
  });

  afterEach(() => {
    closeApp();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("opens the app after the right password, and again after a restart", async () => {
    startApp();
    await pass(1);
    expect(loginIsShown()).toBe(true);

    await signIn(EMAIL, "wrong");
    expect(screen.getByText("Invalid login credentials")).toBeTruthy();
    expect(appIsShown()).toBe(false);

    await signIn(` ${EMAIL} `, PASSWORD);
    expect(appIsShown()).toBe(true);
    expect(loginIsShown()).toBe(false);

    closeApp();
    startApp();
    await pass(1);
    expect(appIsShown()).toBe(true);
  });

  it.each(["failing", "silent"] as const)("says so when there is a %s network while signing in", async (trouble) => {
    startApp();
    await pass(1);
    network = trouble;
    await signIn(EMAIL, PASSWORD);
    await pass(15);
    expect(screen.getByText("Could not reach the server. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
  });

  it("asks for data as the signed-in agent", async () => {
    startApp();
    await pass(1);
    await signIn(EMAIL, PASSWORD);

    const { access_token } = JSON.parse(mockPhoneStorage.get(SESSION_KEY)!);
    expect(dataRequestTokens.length).toBeGreaterThan(0);
    expect(new Set(dataRequestTokens)).toEqual(new Set([`Bearer ${access_token}`]));
  });

  it("returns to the login form after signing out, and leaves other devices signed in", async () => {
    storeSession(3600);
    startApp();
    await pass(1);
    expect(appIsShown()).toBe(true);

    fireEvent.press(screen.getByRole("button", { name: "Sign Out" }));
    await pass(1);
    expect(loginIsShown()).toBe(true);
    expect(appIsShown()).toBe(false);
    expect(mockPhoneStorage.has(SESSION_KEY)).toBe(false);
    expect(signOutScopes).toEqual(["local"]);
  });

  it("shows that it is signing out, and does so once", async () => {
    storeSession(3600);
    startApp();
    await pass(1);
    network = "silent";
    fireEvent.press(screen.getByRole("button", { name: "Sign Out" }));
    await pass(1);
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeDisabled();
    fireEvent.press(screen.getByRole("button", { name: "Sign Out" }));
    expect(loginIsShown()).toBe(false);
    await pass(5);
    expect(loginIsShown()).toBe(true);
  });

  describe.each(["failing", "silent", "cannot renew"] as const)("signing out on a %s network", (trouble) => {
    it.each([
      ["valid", 3600, 0],
      ["expired", -60, 0],
      // The app has been trying to renew the session for a while.
      ["expired", -60, 14],
      ["expired", -60, 40],
    ])("removes a session that is %s (%i s, %i s later) within seconds, for good", async (_, expiresIn, wait) => {
      storeSession(3600);
      startApp();
      await pass(1);
      storeSession(expiresIn);
      network = trouble;
      if (wait) fireEvent.press(screen.getAllByText("Clients").at(-1)!);
      await pass(wait);
      if (wait) fireEvent.press(screen.getAllByText("Dashboard").at(-1)!);
      await pass(1);
      fireEvent.press(screen.getByRole("button", { name: "Sign Out" }));
      await pass(6);
      expect(loginIsShown()).toBe(true);
      expect(mockPhoneStorage.has(SESSION_KEY)).toBe(false);

      // Nothing that was still under way brings the session back.
      network = "working";
      await pass(60);
      expect(loginIsShown()).toBe(true);
      expect(mockPhoneStorage.has(SESSION_KEY)).toBe(false);

      await signIn(EMAIL, PASSWORD);
      expect(appIsShown()).toBe(true);
    });
  });

  it("opens with a stored session that is still valid when there is no connection", async () => {
    storeSession(3600);
    network = "failing";
    startApp();
    await pass(1);
    expect(appIsShown()).toBe(true);
  });

  it("renews an expired session", async () => {
    storeSession(-60);
    startApp();
    await pass(1);
    expect(appIsShown()).toBe(true);
  });

  it("shows the login form when the expired session is refused", async () => {
    storeSession(-60);
    acceptedRefreshToken = "another one";
    startApp();
    await pass(1);
    expect(loginIsShown()).toBe(true);
  });

  it.each(["failing", "silent"] as const)(
    "says so within 20 seconds when the session expires in the open app and the network is %s",
    async (trouble) => {
      const unanswered = "Could not reach the server. Check your connection and try again.";
      storeSession(3600);
      startApp();
      await pass(1);
      storeSession(-60);
      network = trouble;
      fireEvent.press(screen.getAllByText("Clients").at(-1)!);

      // Each of these leaves requests behind that wait for the session.
      for (let attempt = 0; attempt < 3; attempt++) {
        await pass(20);
        expect(screen.getByText(unanswered)).toBeTruthy();
        expect(screen.queryByLabelText("Loading")).toBeNull();
        fireEvent.press(screen.getByRole("button", { name: "Try again" }));
      }

      network = "working";
      await pass(20);
      expect(screen.queryByText(unanswered)).toBeNull();
      expect(screen.getByText("No clients yet")).toBeTruthy();
    },
  );

  it("sends no data request with only the public key when the session cannot be renewed", async () => {
    storeSession(3600);
    startApp();
    await pass(1);
    dataRequestTokens = [];
    storeSession(-60);
    network = "cannot renew";
    fireEvent.press(screen.getAllByText("Clients").at(-1)!);
    await pass(20);
    expect(screen.getByText("Could not reach the server. Check your connection and try again.")).toBeTruthy();

    await pass(120);
    expect(dataRequestTokens).toEqual([]);
  });

  // A failing network refuses every request at once. A silent one never answers.
  describe.each(["failing", "silent"] as const)("when an expired session meets a %s network", (trouble) => {
    // The library pauses up to 13 seconds between two attempts, and an attempt without an answer lasts 15.
    const LONGEST_PAUSE = 16;

    beforeEach(() => {
      storeSession(-60);
      network = trouble;
      startApp();
    });

    it("says so after ten seconds and keeps the agent signed in", async () => {
      await pass(9);
      expect(screen.queryByText(UNREACHABLE)).toBeNull();
      await pass(1);
      expect(screen.getByText(UNREACHABLE)).toBeTruthy();

      // The library needs almost a minute to give up. That must not end in the login form.
      await pass(120);
      expect(screen.getByText(UNREACHABLE)).toBeTruthy();
      expect(loginIsShown()).toBe(false);
    });

    it("opens by itself once the connection is back", async () => {
      await pass(60);
      network = "working";
      await pass(LONGEST_PAUSE);
      expect(appIsShown()).toBe(true);
    });

    it("tries again when asked", async () => {
      await pass(10);
      fireEvent.press(screen.getByRole("button", { name: "Try again" }));
      expect(screen.queryByText(UNREACHABLE)).toBeNull();
      await pass(10);
      expect(screen.getByText(UNREACHABLE)).toBeTruthy();

      network = "working";
      fireEvent.press(screen.getByRole("button", { name: "Try again" }));
      await pass(LONGEST_PAUSE);
      expect(appIsShown()).toBe(true);
    });
  });
});
