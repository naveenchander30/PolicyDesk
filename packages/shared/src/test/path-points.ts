/** Every point that a path from PathWriter goes through, without the control points of its curves. */
export function points(d: string): [x: number, y: number][] {
  const found: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const [, command, text] of d.matchAll(/([Mc])([^Mcz]+)/g)) {
    const numbers = text.match(/-?(\d+(\.\d+)?|\.\d+)/g)!.map(Number);
    [x, y] = command === "M" ? [numbers[0], numbers[1]] : [x + numbers[4], y + numbers[5]];
    found.push([x, y]);
  }
  return found;
}
