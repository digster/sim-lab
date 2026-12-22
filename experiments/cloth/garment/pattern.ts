// Patterns: flat pieces of cloth, and which edges are sewn to which. As a
// tailor's, they are drawn lying flat, front beside back; here at the height at
// which they will be worn, so they need only be hung before and behind the body.

export interface Cut {
  places: number[];
  flat: number[];
  triangles: number[];
  /** Corners to be sewn together, two and two. */
  seams: number[];
}
export const GARMENTS = ["Summer dress", "Long gown", "Skirt", "Shirt", "Poncho"] as const;
export type Garment = (typeof GARMENTS)[number];
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Two pieces alike, front and back, each a grid drawn into shape by `outline` (u from -1 to 1 across, v from 0 at the hem to 1). */
function twoPieces(across: number, up: number, outline: (u: number, v: number, back: boolean) => [number, number], sewn: (i: number, j: number, y: number) => boolean, apart: number): Cut {
  const cut: Cut = { places: [], flat: [], triangles: [], seams: [] };
  const n = across * up;
  for (const back of [false, true]) {
    const first = cut.places.length / 3;
    for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
      const [x, y] = outline((2 * i) / (across - 1) - 1, j / (up - 1), back);
      // Hung a little round the body, so that the edges are not far from each other.
      cut.places.push(x * 0.96, y, (back ? -1 : 1) * (apart - 0.35 * Math.min(Math.abs(x), 0.3)));
      cut.flat.push(x + (back ? 3 : 0), y);
      if (!back && sewn(i, j, y)) cut.seams.push(j * across + i, n + j * across + i);
    }
    for (let j = 0; j + 1 < up; j++) for (let i = 0; i + 1 < across; i++) {
      const a = first + j * across + i;
      const [b, c, d] = [a + 1, a + across, a + across + 1];
      if ((i + j) % 2 === 0) cut.triangles.push(a, c, d, a, d, b);
      else cut.triangles.push(a, c, b, b, c, d);
    }
  }
  return cut;
}
/** Cut out of a plain grid along its lines. `edge` says of a corner on the outline whether it is sewn. */
function outOfGrid(cell: number, low: [number, number], high: [number, number], inside: (x: number, y: number) => boolean, pieces: 1 | 2, place: (x: number, y: number, back: boolean) => [number, number, number], edge: (x: number, y: number) => boolean): Cut {
  const cut: Cut = { places: [], flat: [], triangles: [], seams: [] };
  const [w, h] = [Math.round((high[0] - low[0]) / cell), Math.round((high[1] - low[1]) / cell)];
  const at = (i: number, j: number): [number, number] => [low[0] + ((high[0] - low[0]) * i) / w, low[1] + ((high[1] - low[1]) * j) / h];
  const taken = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < w && j < h && inside(...(at(i + 0.5, j + 0.5)));
  const numbers: Map<number, number>[] = [];
  for (let k = 0; k < pieces; k++) {
    const number = new Map<number, number>();
    numbers.push(number);
    const corner = (i: number, j: number): number => {
      const key = j * 4096 + i;
      let n = number.get(key);
      if (n === undefined) {
        n = cut.places.length / 3;
        number.set(key, n);
        const [x, y] = at(i, j);
        cut.places.push(...place(x, y, k === 1));
        cut.flat.push(x + 3 * k, y);
      }
      return n;
    };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!taken(i, j)) continue;
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
      if ((i + j) % 2 === 0) cut.triangles.push(a, c, d, a, d, b);
      else cut.triangles.push(a, c, b, b, c, d);
    }
  }
  if (pieces === 2) for (const [key, n] of numbers[0]!) {
    const [i, j] = [key % 4096, Math.floor(key / 4096)];
    const whole = taken(i, j) && taken(i - 1, j) && taken(i, j - 1) && taken(i - 1, j - 1);
    if (!whole && edge(...at(i, j))) cut.seams.push(n, numbers[1]!.get(key)!);
  }
  return cut;
}
/** `fine`: how many corners along the hem of a dress. What has shoulders is hung a little high, so that those seams close above the body and not through it. */
export function pattern(garment: Garment, fine: number): Cut {
  const cut = drawn(garment, fine);
  if (garment !== "Skirt" && garment !== "Poncho") for (let i = 1; i < cut.places.length; i += 3) cut.places[i]! += 0.09;
  return cut;
}
function drawn(garment: Garment, fine: number): Cut {
  if (garment === "Skirt") {
    const up = Math.round(fine * 0.75);
    // Little at the waist, much at the hem.
    return twoPieces(fine, up, (u, v) => [u * (0.19 + 0.55 * (1 - v) ** 0.9), 0.55 + 0.52 * v], (i) => i === 0 || i === fine - 1, 0.19);
  }
  if (garment === "Shirt") {
    const cell = 1 / fine;
    return outOfGrid(cell, [-0.5, 0.86], [0.5, 1.45], (x, y) => (Math.abs(x) < 0.29 || y > 1.23) && !(Math.abs(x) < 0.1 && y > 1.39), 2, (x, y, back) => [x, y, (back ? -1 : 1) * 0.17], (x, y) => y > 0.861 && Math.abs(x) < 0.499 && !(Math.abs(x) < 0.099 && y > 1.36));
  }
  if (garment === "Poncho") {
    // One square with a hole for the head, laid over the shoulders cornerwise.
    const cell = 1.15 / (fine * 1.15);
    const r = Math.SQRT1_2;
    return outOfGrid(cell, [-0.6, -0.6], [0.6, 0.6], (x, y) => Math.hypot(x, y) > 0.115, 1, (x, y) => [(x + y) * r, 1.56, (y - x) * r], () => false);
  }
  const long = garment === "Long gown";
  const [hem, flare] = long ? [0.1, 0.5] : [0.52, 0.42];
  const up = Math.round(fine * (long ? 1.85 : 1.45));
  const half = (y: number): number => {
    if (y > 1.2) return 0.29 - 0.13 * smooth(1.2, 1.36, y);
    const waist = 0.215 + 0.075 * smooth(1.08, 1.2, y);
    const hips = 0.33 + flare * Math.max(0, (0.92 - y) / (0.92 - 0.52)) * (long ? 0.45 : 0.6);
    return y > 1.07 ? waist : 0.215 + (hips - 0.215) * smooth(1.07, 0.92, y);
  };
  const strap = 0.62;
  return twoPieces(fine, up, (u, v, back) => {
    const a = Math.abs(u);
    // The neckline dips between the straps, in front more than behind.
    const top = 1.45 - (a < strap ? (back ? 0.05 : 0.1) * Math.cos(((a / strap) * Math.PI) / 2) ** 0.7 : 0);
    const y = hem + (top - hem) * v;
    return [u * half(y), y];
  }, (i, j, y) => ((i === 0 || i === fine - 1) && y < 1.205) || (j === up - 1 && Math.abs((2 * i) / (fine - 1) - 1) >= strap - 0.01), 0.21);
}
