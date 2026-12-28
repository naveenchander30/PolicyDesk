// Every text that this package produces, in one place, so that a translation only
// needs a second object of the same shape. "{name}" is a gap that fill() fills in.
export const TEXTS = {
  payment: {
    amountMissing: "Enter the amount that is due.",
    dueDateMissing: "Enter the day it is due.",
    dateWrong: "This is not a day in the calendar.",
    receivedMissing: "Enter the amount that was received.",
    paidOnMissing: "Enter the day it was paid.",
    paidOnLater: "The day it was paid cannot be after today."
  }
} as const;

/** Puts values into the gaps of a text. A gap without a value is a mistake in the program. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, gap: string) => {
    if (values[gap] === undefined) throw new Error(`Nothing to fill in for "${gap}".`);
    return String(values[gap]);
  });
}
