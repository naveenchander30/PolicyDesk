import { describe, expect, it } from "vitest";
import { DARK, LIGHT } from "./tokens";

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe.each([["light", LIGHT], ["dark", DARK]])("%s colours", (_name, colors) => {
  it("have enough contrast to read every text", () => {
    for (const ground of [colors.ground, colors.panel]) {
      for (const name of ["text", "dim", "lateText"] as const) {
        expect(contrast(colors[name], ground), `${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const name of ["stageText", "stageDim", "stageLate"] as const) {
      expect(contrast(colors[name], colors.stage), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(colors.onPaid, colors.paid)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.ground, colors.text)).toBeGreaterThanOrEqual(4.5);
  });

  it("have enough contrast to see every line of a drawing", () => {
    for (const ground of [colors.ground, colors.panel]) {
      for (const name of ["late", "dim", "motor", "health", "life", "pine", "plum", "umber", "slate"] as const) {
        expect(contrast(colors[name], ground), `${name} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
