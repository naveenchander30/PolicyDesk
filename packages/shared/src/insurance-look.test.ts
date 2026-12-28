import { describe, expect, it } from "vitest";
import { insuranceLook } from "./insurance-look";

describe("insuranceLook", () => {
  it.each([
    ["Motor", 8, "motor"],
    [" motor (private car) ", 8, "motor"],
    ["Vehicle", 8, "motor"],
    ["HEALTH", 5, "health"],
    ["Mediclaim", 5, "health"],
    ["Term life", 10, "life"]
  ])("knows %s", (name, waves, color) => {
    expect(insuranceLook(name)).toEqual({ waves, color });
  });

  it("does not take part of another word for a known type", () => {
    expect(["motor", "health", "life"]).not.toContain(insuranceLook("Lifestyle").color);
  });

  // Written down, because a changed look would make agents mix up policies they have learned to recognise.
  it("gives every other type a look that never changes", () => {
    const names = ["Travel", "Home", "Fire", "Marine", "Business", "Crop", "Two-wheeler", "यात्रा"];
    expect(names.map((name) => Object.values(insuranceLook(name)).join(" "))).toMatchInlineSnapshot(`
      [
        "7 pine",
        "6 umber",
        "12 umber",
        "9 slate",
        "9 pine",
        "12 pine",
        "9 pine",
        "9 slate",
      ]
    `);
    expect(insuranceLook("travel ")).toEqual(insuranceLook("Travel"));
  });
});
