import { versionOf } from "./set-version";

it("gives every later version a higher number", () => {
  expect(versionOf("v1.2.3")).toEqual({ version: "1.2.3", versionCode: 1002003 });
  const numbers = ["v0.0.1", "v0.1.0", "v0.10.0", "v1.0.0", "v1.0.12", "v2.0.0", "v999.999.999"].map((tag) => versionOf(tag).versionCode);
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  // The highest number that Android accepts.
  expect(numbers.at(-1)).toBeLessThan(2_100_000_000);
});

it("gives an edition the number of its version", () => {
  expect(versionOf("v1.2.3-client")).toEqual({ version: "1.2.3-client", versionCode: 1002003 });
});

it("refuses what is not a version", () => {
  for (const tag of ["", "1.2.3", "v1.2", "v0.0.0", "v1.2.3-", "v1.2.3-Client", "v1.2.3-a.1", "v01.2.3", "v1.1000.0", 'v1.2.3"; rm']) {
    expect(() => versionOf(tag)).toThrow("It looks like v1.2.3.");
  }
});
