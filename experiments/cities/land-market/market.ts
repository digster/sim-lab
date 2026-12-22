// Shops, homes and the price of land. Shoppers spread their money over all the
// shops they can get to: more to big ones, less to far ones (Huff, 1963). A
// shop that takes more than its keep costs grows, one that takes less shrinks
// (Harris and Wilson, 1978). People would like to live near many shops, but so
// would everyone, and that is what makes land dear. Nobody chooses where the
// centre is.

import { gaussian, random } from "../shared/kit.ts";

export const W = 128;
export const H = 80;
export interface Terms {
  /** How much more than in proportion size draws (over 1 for centres), and what a square of travel costs. */
  size: number;
  travel: number;
  /** How dear land gets with crowding, and how much people mind price against access. */
  dear: number;
  mind: number;
  /** How readily shops grow and people move (a step). */
  quick: number;
}
/** Sums f over the whole plain with weights e^(−cost · distance), distance along streets: exact, in four runs. */
export function reach(f: Float64Array, cost: number, out: Float64Array): void {
  const k = Math.exp(-cost);
  out.set(f);
  const back = new Float64Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    const r = y * W;
    let s = 0;
    for (let x = W - 1; x >= 0; x--) {
      back[x] = s;
      s = (s + out[r + x]!) * k;
    }
    s = 0;
    for (let x = 0; x < W; x++) {
      const v = out[r + x]!;
      out[r + x] = v + s + back[x]!;
      s = (s + v) * k;
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = H - 1; y >= 0; y--) {
      back[y] = s;
      s = (s + out[y * W + x]!) * k;
    }
    s = 0;
    for (let y = 0; y < H; y++) {
      const v = out[y * W + x]!;
      out[y * W + x] = v + s + back[y]!;
      s = (s + v) * k;
    }
  }
}
export class Market {
  shops = new Float64Array(W * H);
  homes = new Float64Array(W * H);
  /** Money taken at each place, and the price of land there (1 on an empty plain). */
  takings = new Float64Array(W * H);
  price = new Float64Array(W * H).fill(1);
  access = new Float64Array(W * H);
  /** Where nothing can be built: water. */
  wet = new Uint8Array(W * H);
  step_ = 0;
  readonly people = W * H;
  private a = new Float64Array(W * H);
  private b = new Float64Array(W * H);
  constructor(seed = 1, water = false) {
    const rand = random(seed);
    for (let i = 0; i < W * H; i++) {
      this.shops[i] = 1 + 0.08 * gaussian(rand);
      this.homes[i] = 1;
    }
    if (water) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const bank = 40 + 10 * Math.sin(x / 19) + 5 * Math.sin(x / 7 + 1);
          if (Math.abs(y - bank) < 2.6 || y > H - 1 - 7 * Math.max(0, Math.sin(x / 31))) this.wet[y * W + x] = 1;
        }
      }
    }
    for (let i = 0; i < W * H; i++) if (this.wet[i]) this.shops[i] = this.homes[i] = 0;
  }
  step(t: Terms): void {
    this.step_++;
    const { shops, homes, takings, price, access, wet, a, b } = this;
    const n = W * H;
    for (let i = 0; i < n; i++) a[i] = shops[i]! ** t.size;
    reach(a, t.travel, access);
    // Each home's money is shared out over all shops: homes / access is what a unit of draw at its door is worth.
    for (let i = 0; i < n; i++) b[i] = homes[i]! / Math.max(access[i]!, 1e-12);
    reach(b, t.travel, takings);
    let all = 0;
    for (let i = 0; i < n; i++) {
      takings[i]! *= a[i]!;
      const use = homes[i]! + 0.35 * shops[i]!;
      price[i]! += ((1 + use) ** t.dear / 2 ** t.dear - price[i]!) * 0.3;
      if (wet[i]) continue;
      // Keep costs a unit a unit of shop, dearer where land is.
      shops[i] = Math.max(1e-4, shops[i]! + t.quick * (takings[i]! - shops[i]! * (0.75 + 0.25 * price[i]!)));
      // People's liking for a place: near shops, and cheap.
      b[i] = Math.exp(Math.min(30, 1.5 * Math.log(access[i]! + 1e-9) - t.mind * price[i]!));
      all += b[i]!;
    }
    for (let i = 0; i < n; i++) if (!wet[i]) homes[i]! += 0.1 * t.quick * ((this.people * b[i]!) / all - homes[i]!);
  }
  /** Shopping centres: places with more shop than anywhere within three squares and well above the average. Largest first. */
  centres(): { x: number; y: number; size: number }[] {
    const out: { x: number; y: number; size: number }[] = [];
    const { shops } = this;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = shops[y * W + x]!;
        if (v < 6) continue;
        let top = true;
        let sum = 0;
        for (let j = Math.max(0, y - 3); j <= Math.min(H - 1, y + 3) && top; j++) {
          for (let i = Math.max(0, x - 3); i <= Math.min(W - 1, x + 3); i++) {
            const o = shops[j * W + i]!;
            sum += o;
            if (o > v || (o === v && j * W + i < y * W + x)) {
              top = false;
              break;
            }
          }
        }
        if (top) out.push({ x, y, size: sum });
      }
    }
    return out.sort((p, q) => q.size - p.size);
  }
  plant(x: number, y: number, r: number, much: number): void {
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) if (!this.wet[j * W + i] && Math.hypot(i - x, j - y) <= r) this.shops[j * W + i] = Math.max(this.shops[j * W + i]!, much);
  }
}
