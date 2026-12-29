// A QR code for a short text such as an address: bytes, error correction M, versions 1 to 6. The longer codes would need
// more tables, and nobody has an address of more than 106 letters.

/** For each version: the number of error correction bytes of one block, and the data bytes of each block. */
const BLOCKS = [[10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]]] as const;

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

/** Multiplies in the field of 256 elements that QR codes use. */
function times(a: number, b: number): number {
  let product = 0;
  for (; b > 0; b >>= 1) {
    if (b & 1) product ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
  }
  return product;
}

/** The error correction bytes (Reed-Solomon) of one block. */
function correction(data: number[], count: number): number[] {
  // The product of (x - 2^i), without its first coefficient, which is 1.
  let divisor = [1];
  for (let i = 0, root = 1; i < count; i++, root = times(root, 2)) {
    divisor = [...divisor, 0].map((value, j) => value ^ (j > 0 ? times(divisor[j - 1], root) : 0));
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  data.forEach((_, i) => {
    const factor = rest[i];
    divisor.forEach((value, j) => (rest[i + j] ^= times(value, factor)));
  });
  return rest.slice(data.length);
}

/** All bytes of the code in the order in which they are drawn. */
function allBytes(text: Uint8Array, version: number): number[] {
  const [count, sizes] = BLOCKS[version - 1];
  const room = sizes.reduce((sum, size) => sum + size, 0);
  // "These are bytes" (0100), how many, the bytes, and a zero as the end.
  const bits = [0b0100, ...[...text].flatMap((byte) => [byte >> 4, byte & 15]), 0];
  bits.splice(1, 0, text.length >> 4, text.length & 15);
  const data = Array.from({ length: bits.length / 2 }, (_, i) => bits[2 * i] * 16 + bits[2 * i + 1]);
  for (let i = 0; data.length < room; i++) data.push(i % 2 === 0 ? 0xec : 0x11);

  let start = 0;
  const blocks = sizes.map((size) => data.slice(start, (start += size)));
  const corrections = blocks.map((block) => correction(block, count));
  return [blocks, corrections].flatMap((parts) => parts[0].flatMap((_, i) => parts.map((part) => part[i])));
}

/** How hard a code is to read. The scanner's rules ask for the mask with the lowest value. */
function penalty(rows: boolean[][]): number {
  const size = rows.length;
  let points = 0;
  for (const lines of [rows, rows.map((_, x) => rows.map((row) => row[x]))]) {
    for (const line of lines) {
      const text = line.map(Number).join("");
      for (const run of text.match(/0{5,}|1{5,}/g) ?? []) points += run.length - 2;
      points += 40 * (text.match(/(?=00001011101|10111010000)/g) ?? []).length;
    }
  }
  for (let y = 1; y < size; y++) {
    for (let x = 1; x < size; x++) {
      if (rows[y][x] === rows[y - 1][x] && rows[y][x] === rows[y][x - 1] && rows[y][x] === rows[y - 1][x - 1]) points += 3;
    }
  }
  const dark = rows.flat().filter(Boolean).length / size ** 2;
  return points + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}

/** The rows of the code from top to bottom, true for a dark square. Null if the text is too long. */
export function qrCode(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = 1 + BLOCKS.findIndex(([, sizes]) => bytes.length + 2 <= sizes.reduce((sum, size) => sum + size, 0));
  if (version === 0) return null;

  const size = 17 + 4 * version;
  const fixed: (boolean | undefined)[][] = Array.from({ length: size }, () => Array(size).fill(undefined));
  /** Draws squares around a centre. The distance from it decides which are dark. */
  function draw(centerX: number, centerY: number, reach: number, isDark: (distance: number) => boolean) {
    for (let y = centerY - reach; y <= centerY + reach; y++) {
      for (let x = centerX - reach; x <= centerX + reach; x++) {
        if (x >= 0 && y >= 0 && x < size && y < size) fixed[y][x] = isDark(Math.max(Math.abs(x - centerX), Math.abs(y - centerY)));
      }
    }
  }
  for (let i = 0; i < size; i++) fixed[6][i] = fixed[i][6] = i % 2 === 0;
  if (version > 1) draw(size - 7, size - 7, 2, (distance) => distance !== 1);
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) draw(x, y, 4, (distance) => distance !== 2 && distance !== 4);

  function drawFormat(mask: number) {
    // Correction M is 00. The ten bits after the mask let a scanner repair them.
    let rest = mask << 10;
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
    const format = ((mask << 10) | rest) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const isDark = ((format >> i) & 1) === 1;
      // Both copies skip the dotted lines.
      if (i < 8) fixed[8][size - 1 - i] = isDark;
      else fixed[size - 15 + i][8] = isDark;
      if (i < 8) fixed[i + Number(i > 5)][8] = isDark;
      else fixed[8][14 - i + Number(i === 8)] = isDark;
    }
    fixed[size - 8][8] = true;
  }
  drawFormat(0);

  const isFree = fixed.map((row) => row.map((square) => square === undefined));
  const bits = allBytes(bytes, version).flatMap((byte) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => ((byte >> i) & 1) === 1));
  const data = fixed.map((row) => row.map(() => false));
  let next = 0;
  // Two columns at a time, from the right, first up and then down. The dotted column is left out.
  for (let right = size - 1, isUp = true; right > 0; right -= right === 8 ? 3 : 2, isUp = !isUp) {
    for (let step = 0; step < size; step++) {
      const y = isUp ? size - 1 - step : step;
      for (const x of [right, right - 1]) if (isFree[y][x]) data[y][x] = bits[next++] ?? false;
    }
  }

  const codes = MASKS.map((isTurned, mask) => {
    drawFormat(mask);
    return fixed.map((row, y) => row.map((square, x) => (isFree[y][x] ? data[y][x] !== isTurned(x, y) : square!)));
  });
  const points = codes.map(penalty);
  return codes[points.indexOf(Math.min(...points))];
}
