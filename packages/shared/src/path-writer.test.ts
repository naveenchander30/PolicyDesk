import { describe, expect, it } from "vitest";
import { PathWriter } from "./path-writer";
import { points } from "./test/path-points";

describe("PathWriter", () => {
  it("writes short steps", () => {
    const path = new PathWriter(10, -5);
    path.curveTo(10.5, -5, 11, -4.25, 12, -6);
    expect(path.d).toBe("M10 -5c.5 0 1 .8 2-1");
  });

  it("stays exact over many steps", () => {
    const path = new PathWriter(0, 0);
    for (let i = 1; i <= 3000; i++) path.curveTo(0, 0, 0, 0, i / 3, i / 7);
    const [x, y] = points(path.d).at(-1)!;
    expect(x).toBeCloseTo(1000, 0);
    expect(y).toBeCloseTo(3000 / 7, 0);
  });
});
