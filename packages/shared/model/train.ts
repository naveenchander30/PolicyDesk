// Teaches the network that recognises columns, and writes what it learned to src/column-weights.ts. Takes a
// minute or two and needs nothing but Node: npm run train -w @policydesk/shared
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUCKETS, CLASSES, describeColumns, HIDDEN, type Input, LOOK, run, type Weights } from "../src/column-model";
import { inventSheet, randomFrom } from "./examples";

const SHEETS = Number(process.env.SHEETS ?? 5_000);
const ROUNDS = Number(process.env.ROUNDS ?? 4);
const random = randomFrom(20261231);
type Lesson = Input & { answer: number };

const lessons = (count: number): Lesson[] =>
  Array.from({ length: count }, () => inventSheet(random)).flatMap(({ kind, headings, rows, meanings }) =>
    describeColumns(headings, rows, kind).map((input, i) => ({ ...input, answer: CLASSES.indexOf(meanings[i]) }))
  );

const started = Date.now();
const school = lessons(SHEETS);
const exam = lessons(2_000);
console.log(`${school.length} columns, ${Math.round((Date.now() - started) / 1000)} s`);

const layer = (size: number, spread: number) => Float64Array.from({ length: size }, () => (random() - 0.5) * spread);
const weights = {
  pieces: layer(BUCKETS * HIDDEN, 0.3), look: layer(LOOK * HIDDEN, 0.5), start: layer(HIDDEN, 0.1),
  out: layer(HIDDEN * CLASSES.length, 0.5), outStart: layer(CLASSES.length, 0.1)
} satisfies Weights;

// Adagrad: pieces that are rare still learn quickly.
const seen = Object.fromEntries(Object.entries(weights).map(([name, values]) => [name, new Float64Array(values.length).fill(1e-3)])) as typeof weights;
function learn(name: keyof typeof weights, i: number, slope: number, rate: number) {
  seen[name][i] += slope * slope;
  weights[name][i] -= (rate * slope) / Math.sqrt(seen[name][i]);
}

const right = (lessons: Lesson[], weights: Weights) =>
  lessons.filter((lesson) => { const { chances } = run(lesson, weights); return chances.indexOf(Math.max(...chances)) === lesson.answer; }).length / lessons.length;

for (let round = 0; round < ROUNDS; round++) {
  const rate = 0.05 * (1 - round / (ROUNDS + 1));
  for (let i = school.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [school[i], school[j]] = [school[j], school[i]]; }
  for (const lesson of school) {
    // Now and then it sees only the values or only a part of the heading, so that it does not lean on either.
    const part = random() < 0.08 ? 0 : random() < 0.3 ? 0.7 : 1;
    const pieces = part === 1 ? lesson.pieces : lesson.pieces.filter(() => random() < part);
    const { hidden, chances } = run({ pieces, look: lesson.look }, weights);
    // A little doubt in every answer keeps the chances honest.
    const error = chances.map((chance, c) => chance - (c === lesson.answer ? 0.96 : 0.04 / (CLASSES.length - 1)));
    const back = new Float64Array(HIDDEN);
    for (let h = 0; h < HIDDEN; h++) {
      if (hidden[h] === 0) continue;
      for (let c = 0; c < CLASSES.length; c++) back[h] += error[c] * weights.out[h * CLASSES.length + c];
      for (let c = 0; c < CLASSES.length; c++) learn("out", h * CLASSES.length + c, error[c] * hidden[h], rate);
      learn("start", h, back[h], rate);
    }
    error.forEach((slope, c) => learn("outStart", c, slope, rate));
    const scale = pieces.length ? 1 / Math.sqrt(pieces.length) : 0;
    for (const piece of pieces) for (let h = 0; h < HIDDEN; h++) if (back[h]) learn("pieces", piece * HIDDEN + h, back[h] * scale, rate);
    lesson.look.forEach((value, i) => { if (value) for (let h = 0; h < HIDDEN; h++) if (back[h]) learn("look", i * HIDDEN + h, back[h] * value, rate); });
  }
  console.log(`round ${round + 1}: ${(right(exam, weights) * 100).toFixed(1)} % of new invented columns, ${Math.round((Date.now() - started) / 1000)} s`);
}

// One byte for each number is exact enough, and keeps the file small.
const small = Object.entries(weights).map(([name, values]) => {
  const largest = values.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const bytes = Int8Array.from(values, (value) => Math.round((value / largest) * 127));
  return { name, step: largest / 127, bytes };
});
const read = Object.fromEntries(small.map(({ name, step, bytes }) => [name, Float64Array.from(bytes, (byte) => byte * step)])) as unknown as Weights;
console.log(`as bytes: ${(right(exam, read) * 100).toFixed(1)} %`);

const lines = small.map(({ name, step, bytes }) => `  ${name}: [${step}, "${Buffer.from(bytes.buffer).toString("base64")}"]`);
writeFileSync(
  join(import.meta.dirname, "../src/column-weights.ts"),
  `// Written by packages/shared/model/train.ts. What the network for column-model.ts learned: the size of one step, and one byte per number.\nexport const COLUMN_WEIGHTS = {\n${lines.join(",\n")}\n} as const;\n`
);
