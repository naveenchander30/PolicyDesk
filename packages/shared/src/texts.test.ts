import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fill } from "./texts";

const files = readdirSync(__dirname).filter((name) => /^(?!texts\.).*(?<!\.test)\.ts$/.test(name));

describe("texts", () => {
  // A text that is written anywhere else would stay English in a translation.
  it.each(files)("%s has no text of its own", (name) => {
    const code = readFileSync(join(__dirname, name), "utf8").replace(/\/\*[^]*?\*\/|(^|\s)\/\/.*$/gm, "");
    const literals = [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g)].map(([, a, b]) => a ?? b);
    // Capital letter and several words. The headings and entries of spreadsheets are in small letters, and the path of
    // the logo has no words.
    expect(literals.filter((text) => /^[A-Z₹].*\s\S/.test(text) && /[a-z]{2}/.test(text))).toEqual([]);
  });

  it("fills gaps, and does not hide a missing value", () => {
    expect(fill("{a} and {b}", { a: 1, b: "{a}" })).toBe("1 and {a}");
    expect(() => fill("{a}", {})).toThrow('"a"');
  });
});
