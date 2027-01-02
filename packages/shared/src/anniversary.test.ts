import { expect, it } from "vitest";
import { anniversary } from "./anniversary";

it.each([["2027-01-31", "2028-01-31"], ["2028-02-29", "2029-02-28"], ["2027-12-31", "2028-12-31"], ["", ""]])("a year after %j is %j", (day, next) => {
  expect(anniversary(day)).toBe(next);
});
