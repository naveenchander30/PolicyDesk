import { createInterface } from "node:readline";

/** What the setup says and asks. The tests answer in place of a person. */
export type Terminal = {
  say: (text?: string) => void;
  ask: (question: string) => Promise<string>;
  /** Shows nothing while it is typed or pasted. */
  askHidden: (question: string) => Promise<string>;
};

/** Something that stops the setup, in words for the person in front of it. */
export class Stop extends Error {}

export function realTerminal(): Terminal {
  const { stdin, stdout } = process;
  const say = (text = "") => console.log(text);

  function read(question: string, isHidden: boolean): Promise<string> {
    if (!stdin.isTTY) throw new Stop("The setup asks a few questions. Start it in a terminal window, by itself.");
    return new Promise((resolve, reject) => {
      const lines = createInterface({ input: stdin, output: stdout, terminal: true });
      if (isHidden) {
        // The library writes every key back through this. Only the question may appear.
        const quiet = lines as unknown as { _writeToOutput: (text: string) => void };
        quiet._writeToOutput = (text) => void (text.startsWith(question) && stdout.write(question));
      }
      let isAnswered = false;
      lines.question(question, (answer) => {
        isAnswered = true;
        lines.close();
        if (isHidden) stdout.write("\n");
        resolve(answer.trim());
      });
      lines.on("close", () => {
        if (!isAnswered) reject(new Stop("\nStopped. Run the same command again to go on."));
      });
    });
  }
  return { say, ask: (question) => read(question, false), askHidden: (question) => read(question, true) };
}

export async function askYes({ ask, say }: Terminal, question: string, usual: boolean): Promise<boolean> {
  for (;;) {
    const answer = (await ask(`${question} ${usual ? "[Y/n]" : "[y/N]"} `)).toLowerCase();
    if (answer === "") return usual;
    if (["y", "yes"].includes(answer)) return true;
    if (["n", "no"].includes(answer)) return false;
    say("Type y for yes or n for no.");
  }
}

/** Asks for one of a few things by its number. The first is the usual one. */
export async function choose<T>({ ask, say }: Terminal, question: string, options: { label: string; value: T }[]): Promise<T> {
  say(question);
  options.forEach(({ label }, i) => say(`  ${i + 1}  ${label}`));
  for (;;) {
    const answer = await ask(`Number [1]: `);
    const option = options[answer === "" ? 0 : Number(answer) - 1];
    if (option) return option.value;
    say(`Type a number from 1 to ${options.length}.`);
  }
}
