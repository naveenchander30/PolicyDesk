import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LOGO } from "./logo";

const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

it("is the same mark in the apps and in every file", () => {
  const files = ["mark-light", "mark-dark", "icon", "logo-light", "logo-dark", "card", "github-card"];
  for (const name of files) expect(file(`brand/${name}.svg`), name).toContain(LOGO);
  expect(file("apps/web/src/app/icon.svg")).toBe(file("brand/icon.svg"));
});
