/**
 * Writes the data of an SVG path made of curves, with one decimal and in steps from point to point, which is about half
 * as long as with full positions. Each step starts from the rounded position, so rounding never adds up.
 */
export class PathWriter {
  d: string;
  readonly startX: number;
  private x: number;
  private y: number;

  constructor(x: number, y: number) {
    this.startX = x;
    this.x = tenths(x);
    this.y = tenths(y);
    this.d = `M${this.x / 10} ${this.y / 10}`;
  }

  curveTo(...positions: [x1: number, y1: number, x2: number, y2: number, x: number, y: number]) {
    const steps = positions.map((position, i) => tenths(position) - (i % 2 === 0 ? this.x : this.y));
    this.d += "c";
    steps.forEach((step, i) => {
      this.d += (i > 0 && step >= 0 ? " " : "") + String(step / 10).replace(/^(-?)0\./, "$1.");
    });
    this.x += steps[4];
    this.y += steps[5];
  }
}

const tenths = (number: number) => Math.round(number * 10);
