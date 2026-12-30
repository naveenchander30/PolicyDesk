import { act, fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking } from "react-native";
import { connectLink } from "@policydesk/shared/connect";
import App from "../../App";

// These tests run the whole app without settings from a build, as it is after installing the file from GitHub.

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/lib/env", () => ({ getSupabaseEnv: () => null }));

const HOME = "https://policydesk.example.com";
const OTHER = "https://other.example.com";
const answerOf = (project: string) => ({
  app: "policydesk",
  version: 1,
  supabaseUrl: `https://${project}.supabase.co`,
  publicKey: "sb_publishable_1",
});

let answers: Record<string, { status?: number; body?: unknown; url?: string }>;
let asked: string[];
/** The navigation listens for links too, so there is more than one. */
let listeners: Set<(event: { url: string }) => void>;

async function network(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  asked.push(url);
  if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
  if (url.includes("/auth/v1/token")) {
    return new Response(JSON.stringify({
      access_token: "access", refresh_token: "refresh", token_type: "bearer", expires_in: 3600, user: { id: "agent-1" },
    }), { headers: { "content-type": "application/json" } });
  }
  if (url.includes("/auth/v1/settings")) return new Response(JSON.stringify({ external: { email: true, google: false } }));
  if (url.includes("/rest/v1/rpc/ensure_instalments")) return new Response("0");
  if (url.includes("supabase.co")) return new Response("[]", { headers: { "content-range": "*/0" } });
  const answer = answers[url.replace("/api/connect", "")];
  if (!answer) throw new TypeError("Network request failed");
  const response = new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  return Object.defineProperty(response, "url", { value: answer.url ?? url });
}

const pass = (seconds = 1) => act(() => jest.advanceTimersByTimeAsync(seconds * 1000));
const press = async (name: string) => {
  fireEvent.press(screen.getAllByRole("button", { name }).at(-1)!);
  await pass();
};
const enter = async (address: string) => {
  fireEvent.changeText(screen.getAllByLabelText("Address of your PolicyDesk").at(-1)!, address);
  await press("Continue");
};
const openLink = async (address: string) => {
  act(() => listeners.forEach((listener) => listener({ url: connectLink(address) })));
  await pass();
};
const start = async () => {
  render(<App />);
  await pass();
};
const loginIsShown = () => screen.queryByRole("header", { name: "Log in" }) !== null;
const stored = async () => JSON.parse((await AsyncStorage.getItem("policydesk-server")) ?? "null");

const connectHome = () =>
  AsyncStorage.setItem("policydesk-server", JSON.stringify({ address: HOME, url: "https://home.supabase.co", anonKey: "sb_publishable_1" }));
const signIn = () =>
  AsyncStorage.setItem(
    "sb-home-auth-token",
    JSON.stringify({
      access_token: "access",
      refresh_token: "refresh",
      token_type: "bearer",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: "agent-1" },
    }),
  );

let repairStorage = () => {};
/** The storage in tests is made of mocks already, so Jest cannot put their work back by itself. */
function breakStorage(method: "getItem" | "removeItem", message: string) {
  const mock = jest.mocked(AsyncStorage[method]) as jest.Mock;
  const works = mock.getMockImplementation();
  mock.mockImplementation(() => Promise.reject(new Error(message)));
  repairStorage = () => mock.mockImplementation(works);
}

describe("choosing the server", () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await AsyncStorage.clear();
    answers = { [HOME]: { body: answerOf("home") }, [OTHER]: { body: answerOf("other") } };
    asked = [];
    listeners = new Set();
    globalThis.fetch = network as typeof fetch;
    jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
    jest.spyOn(Linking, "addEventListener").mockImplementation((_type, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) } as never;
    });
  });

  afterEach(() => {
    screen.unmount();
    repairStorage();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("asks for the address once, and saves it only after a yes", async () => {
    await start();
    expect(loginIsShown()).toBe(false);
    await enter("policydesk.example.com");
    expect(screen.getByText("Connect to this address?")).toBeTruthy();
    expect(screen.getByText("policydesk.example.com")).toBeTruthy();
    expect(await stored()).toBeNull();

    await press("Yes, connect");
    expect(loginIsShown()).toBe(true);
    expect(screen.getByText("Connected to policydesk.example.com")).toBeTruthy();
    expect(await stored()).toMatchObject({ address: HOME, url: "https://home.supabase.co" });

    screen.unmount();
    await start();
    expect(loginIsShown()).toBe(true);
  });

  it("goes back to the address after a no", async () => {
    await start();
    await enter(HOME);
    await press("No");
    expect(screen.getByLabelText("Address of your PolicyDesk")).toHaveProp("value", HOME);
    expect(await stored()).toBeNull();
  });

  it("looks up the address of a link, but asks before it saves it", async () => {
    jest.spyOn(Linking, "getInitialURL").mockResolvedValue(connectLink(HOME));
    await start();
    expect(screen.getByText("Connect to this address?")).toBeTruthy();
    expect(await stored()).toBeNull();
    expect(asked).toEqual([`${HOME}/api/connect`]);
  });

  it.each([
    ["policydesk", {}, "This is not an address. It looks like policydesk.example.com."],
    ["http://policydesk.example.com", {}, "The address must begin with https://. Only one in your own network can do without."],
    ["nobody.example.com", {}, "nobody.example.com does not answer. Check the address and your connection."],
    [HOME, { status: 404, body: "Not found" }, "There is no PolicyDesk at policydesk.example.com, or it is too old for this app."],
    [HOME, { body: { app: "something" } }, "There is no PolicyDesk at policydesk.example.com, or it is too old for this app."],
    [HOME, { status: 503, body: {} }, "policydesk.example.com has a problem. Try again later, or tell the person who set it up."],
    [HOME, { body: { ...answerOf("home"), version: 2 } }, "This app is too old for policydesk.example.com. Install the newest one."],
    [HOME, { body: { ...answerOf("home"), publicKey: "sb_secret_1" } }, "policydesk.example.com gives a secret key to everybody, so it is not safe to use. Tell the person who set it up."],
    [HOME, { body: { ...answerOf("home"), supabaseUrl: "http://192.168.1.5:54321" } }, "policydesk.example.com keeps its records where this phone cannot reach them."],
    [HOME, { body: answerOf("home"), url: `${OTHER}/api/connect` }, "policydesk.example.com leads to another address. Enter the one that the browser shows in the end."],
  ])("says what is wrong with %s %j", async (address, answer, message) => {
    if (Object.keys(answer).length > 0) answers[HOME] = answer;
    await start();
    await enter(address);
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText("Connect to this address?")).toBeNull();
  });

  it("warns about an address in the own network that has no https", async () => {
    answers["http://192.168.1.5:3000"] = { body: { ...answerOf("home"), supabaseUrl: "http://192.168.1.5:54321" } };
    await start();
    await enter("192.168.1.5:3000");
    expect(screen.getByText(/^This connection is not encrypted/)).toBeTruthy();
  });

  describe("while somebody is signed in", () => {
    beforeEach(async () => {
      await connectHome();
      await signIn();
      await AsyncStorage.setItem("something-of-home", "x");
      await start();
      expect(screen.getByText("Sign out")).toBeTruthy();
      asked = [];
    });

    it("changes nothing when a link to another server is turned down", async () => {
      await openLink(OTHER);
      expect(screen.getByText("other.example.com")).toBeTruthy();
      expect(screen.getByText(/^This phone is connected to policydesk\.example\.com now\. It is signed out there first/)).toBeTruthy();
      await press("No");
      expect(screen.queryByText("Connect to this address?")).toBeNull();
      expect(screen.getByText("Sign out")).toBeTruthy();
      expect(await stored()).toMatchObject({ address: HOME });
      expect(await AsyncStorage.getItem("sb-home-auth-token")).not.toBeNull();
    });

    it("signs out and removes everything before it moves to another server", async () => {
      await openLink(OTHER);
      await press("Yes, connect");
      await pass(6);
      expect(asked.some((url) => url.startsWith("https://home.supabase.co/auth/v1/logout"))).toBe(true);
      expect(await AsyncStorage.getAllKeys()).toEqual(["policydesk-server"]);
      expect(await stored()).toMatchObject({ address: OTHER });
      expect(loginIsShown()).toBe(true);
      expect(screen.getByText("Connected to other.example.com")).toBeTruthy();
    });

    it("stays where it is when signing out fails", async () => {
      await openLink(OTHER);
      breakStorage("removeItem", "Storage is full");
      await press("Yes, connect");
      await pass(6);
      expect(await stored()).toMatchObject({ address: HOME });
      expect(screen.getByText("Storage is full")).toBeTruthy();
    });

    it("does nothing with a link to its own server", async () => {
      await openLink(`${HOME}/`);
      expect(asked).toEqual([`${HOME}/api/connect`]);
      expect(screen.queryByText("Connect to this address?")).toBeNull();
      // The next link is looked at again.
      await openLink(OTHER);
      expect(screen.getByText("other.example.com")).toBeTruthy();
    });

    it("does nothing with a link to its own server when that does not answer", async () => {
      answers = {};
      await openLink(HOME);
      expect(screen.queryByText("Connect to this address?")).toBeNull();
      expect(screen.getByText("Sign out")).toBeTruthy();
    });

    it("offers to connect again when its own server has a new key", async () => {
      answers[HOME] = { body: { ...answerOf("home"), publicKey: "sb_publishable_2" } };
      await openLink(HOME);
      expect(screen.getByText("Connect to this address?")).toBeTruthy();
      await press("Yes, connect");
      await pass(6);
      expect(await stored()).toMatchObject({ address: HOME, anonKey: "sb_publishable_2" });
      expect(loginIsShown()).toBe(true);
    });
  });

  it("lets somebody who is not signed in use another address", async () => {
    await connectHome();
    await start();
    await press("Use another address");
    await enter(OTHER);
    await press("Yes, connect");
    expect(screen.getByText("Connected to other.example.com")).toBeTruthy();
  });

  it("signs in after the same address was entered again", async () => {
    await connectHome();
    await start();
    await press("Use another address");
    await enter(HOME);
    await press("Yes, connect");
    fireEvent.changeText(screen.getByLabelText("Email"), "asha@example.test");
    fireEvent.changeText(screen.getByLabelText("Password"), "a-good-password");
    await press("Log in");
    await pass(6);
    expect(loginIsShown()).toBe(false);
    expect(screen.getByText("Sign out")).toBeTruthy();
  });

  it("says so when the phone's storage cannot be read", async () => {
    breakStorage("getItem", "No");
    await start();
    expect(screen.getByText("Could not read what this phone has stored.")).toBeTruthy();
    repairStorage();
    await press("Try again");
    expect(screen.getByLabelText("Address of your PolicyDesk")).toBeTruthy();
  });
});
