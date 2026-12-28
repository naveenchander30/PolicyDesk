import type { Colors } from "./tokens";

export type LineColor = keyof Pick<Colors, "motor" | "health" | "life" | "pine" | "plum" | "umber" | "slate">;

/** How policies of one insurance type are drawn: how many waves a ring has, and its colour. */
export type InsuranceLook = { waves: number; color: LineColor };

// Agents name their own types, so "Motor (private car)" and "Vehicle" have to be recognised too.
const KNOWN: { words: RegExp; look: InsuranceLook }[] = [
  { words: /\b(motor|vehicle)\b/, look: { waves: 8, color: "motor" } },
  { words: /\b(health|mediclaim)\b/, look: { waves: 5, color: "health" } },
  { words: /\blife\b/, look: { waves: 10, color: "life" } }
];

const OTHER_WAVES = [6, 7, 9, 12];
const OTHER_COLORS: LineColor[] = ["pine", "plum", "umber", "slate"];

/** The same name always gives the same look, in both apps and whatever other types there are. */
export function insuranceLook(typeName: string): InsuranceLook {
  const name = typeName.trim().toLowerCase();
  const known = KNOWN.find(({ words }) => words.test(name));
  if (known) return known.look;

  let hash = 2166136261;
  for (const letter of name) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
  // The lowest bits of this hash hardly differ between similar names, so the higher ones choose.
  const choice = (hash >>> 16) % (OTHER_WAVES.length * OTHER_COLORS.length);
  return {
    waves: OTHER_WAVES[choice % OTHER_WAVES.length],
    color: OTHER_COLORS[Math.floor(choice / OTHER_WAVES.length)]
  };
}
