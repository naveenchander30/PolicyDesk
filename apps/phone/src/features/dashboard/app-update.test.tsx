import { AppState, Platform } from "react-native";
import { act, screen } from "@testing-library/react-native";
import { openApp, press, tables, useTestApp } from "../test-app";
import { askServer } from "@/lib/ask-server";
import { startActivityAsync } from "expo-intent-launcher";

const mockFiles = new Map<string, number>();
let mockArrives = 0;
let mockVersion: number | undefined;

jest.mock("@/lib/ask-server", () => ({ ...jest.requireActual("@/lib/ask-server"), askServer: jest.fn() }));
jest.mock("expo-intent-launcher", () => ({ startActivityAsync: jest.fn().mockResolvedValue({ resultCode: 0 }) }));
jest.mock("expo-constants", () => {
  const actual = jest.requireActual("expo-constants");
  const constants = Object.create(actual.default, { expoConfig: { get: () => ({ android: { versionCode: mockVersion } }) } });
  return { ...actual, __esModule: true, default: constants };
});
jest.mock("expo-file-system", () => {
  class Directory {
    get exists() { return mockFiles.size > 0; }
    create() {}
    delete() { mockFiles.clear(); }
  }
  class File {
    name: string;
    constructor(_folder: unknown, name: string) { this.name = name; }
    get exists() { return mockFiles.has(this.name); }
    get size() { return mockFiles.get(this.name) ?? 0; }
    get contentUri() { return `content://update/${this.name}`; }
    static createDownloadTask = jest.fn((_url: string, file: File) => ({
      downloadAsync: async () => {
        if (mockArrives === 0) throw new Error("network");
        mockFiles.set(file.name, mockArrives);
      },
    }));
  }
  return { Directory, File, Paths: { cache: "cache" } };
});

const { File } = jest.requireMock("expo-file-system");
const release = { version: "1.1.0", versionCode: 1001000, size: 25_700_000, url: "https://github.com/a/b/PolicyDesk.apk" };
const offered = () => screen.queryByText("PolicyDesk 1.1.0 is ready");

describe("a new version of the app", () => {
  useTestApp();

  beforeEach(() => {
    tables.clients = [{ id: "c1", name: "Asha" }];
    mockFiles.clear();
    mockVersion = 1000000;
    mockArrives = release.size;
    jest.mocked(startActivityAsync).mockClear();
    File.createDownloadTask.mockClear();
    jest.mocked(askServer).mockReset().mockImplementation(async () => ({ release }) as never);
  });

  it("is offered on Today, downloaded once and handed to Android", async () => {
    await openApp();
    if (Platform.OS !== "android") return expect(offered()).toBeNull();
    expect(offered()).toBeTruthy();
    expect(screen.getByText("26 MB. You stay signed in.")).toBeTruthy();
    await press("Update");
    expect(startActivityAsync).toHaveBeenCalledWith("android.intent.action.VIEW", {
      data: "content://update/PolicyDesk-1.1.0.apk", type: "application/vnd.android.package-archive", flags: 1,
    });
    // Android sent the agent to its settings first, or they said no.
    await press("Update");
    expect(startActivityAsync).toHaveBeenCalledTimes(2);
    expect(File.createDownloadTask).toHaveBeenCalledTimes(1);
  });

  it("is not offered when this one is the newest, was never released, or the server cannot say", async () => {
    mockVersion = release.versionCode;
    mockFiles.set("PolicyDesk-1.1.0.apk", 1);
    await openApp();
    expect(offered()).toBeNull();
    if (Platform.OS === "android") expect(mockFiles.size).toBe(0);
    screen.unmount();

    mockVersion = undefined;
    await openApp();
    expect(offered()).toBeNull();
    screen.unmount();

    mockVersion = 1000000;
    jest.mocked(askServer).mockRejectedValue(new Error("old server"));
    await openApp();
    expect(offered()).toBeNull();
  });

  it("is never opened when it did not arrive whole, and can be tried again", async () => {
    await openApp();
    if (Platform.OS !== "android") return;
    mockArrives = 100;
    await press("Update");
    expect(screen.getByText("The update did not arrive whole. Try again.")).toBeTruthy();
    mockArrives = 0;
    await press("Try again");
    expect(screen.getByText("The update could not be downloaded. Check your connection and try again.")).toBeTruthy();
    expect(startActivityAsync).not.toHaveBeenCalled();
    mockArrives = release.size;
    await press("Try again");
    expect(startActivityAsync).toHaveBeenCalledTimes(1);
  });

  it("is looked for again when the app comes back after a failure", async () => {
    const listeners = jest.spyOn(AppState, "addEventListener");
    jest.mocked(askServer).mockRejectedValueOnce(new Error("no connection"));
    await openApp();
    expect(offered()).toBeNull();
    if (Platform.OS !== "android") return;
    await act(async () => listeners.mock.calls.forEach(([, listener]) => listener("active")));
    expect(offered()).toBeTruthy();
  });
});
