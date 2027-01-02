// @vitest-environment node
import { expect, it } from "vitest";
import { newestRelease, versionCodeOf } from "./app-release.server";

const release = (tag_name: string, more = {}) => ({
  tag_name, draft: false, assets: [{ name: "PolicyDesk.apk", size: 25, browser_download_url: `https://github.com/a/b/${tag_name}` }], ...more
});

it("finds the highest version of its own edition, whatever the order", () => {
  const all = [release("v1.9.0"), release("v1.10.0-client"), release("v1.10.0"), release("v2.0.0-client"), release("v1.2.0")];
  expect(newestRelease(all, "")).toEqual({ version: "1.10.0", versionCode: 1010000, size: 25, url: "https://github.com/a/b/v1.10.0" });
  expect(newestRelease(all, "-client")).toMatchObject({ version: "2.0.0", url: "https://github.com/a/b/v2.0.0-client" });
});

it("leaves out drafts, releases without the app and other tags", () => {
  expect(newestRelease([release("v3.0.0", { draft: true }), release("v2.0.0", { assets: [] }), release("nightly")], "")).toBeNull();
});

// The same numbers as in apps/phone/scripts/set-version.test.ts.
it("counts versions as the build does", () => {
  expect(versionCodeOf("v1.2.3", "")).toBe(1002003);
  expect(versionCodeOf("v1.2.3-client", "-client")).toBe(1002003);
  for (const tag of ["v1.2.3-client", "1.2.3", "v1.2", "v1.2.3-"]) expect(versionCodeOf(tag, "")).toBeNull();
});
