// Molten metal freezing in a mould, seen in section: a grid of squares, each
// sand, chill (a block of cold iron set in the sand), metal or nothing.
//
// Metal that freezes gives off a great deal of heat without getting colder,
// so what is followed is not the temperature but the heat content
// ("enthalpy"): temperature is read off it, and stands still while the metal
// freezes. Heat flows from hot squares to cold ones.
//
// Metal also shrinks as it freezes, by about 6%. While a pool of liquid is
// left, its level drops to make up for it. Once the way in has frozen shut
// there is nothing to make up with, and a hole is left inside.

export const W = 144;
export const H = 84;
/** Side of a square (m). */
export const CELL = 0.0025;
export const SAND = 0;
export const METAL = 1;
export const CHILL = 2;
export const HOLE = 3;

export interface Alloy {
  name: string;
  /** Freezes from `starts` down to `ends` (°C); poured at. */
  starts: number;
  ends: number;
  pour: number;
  density: number;
  heat: number;
  /** Heat given off by freezing (J/kg), and carried (W/(m K)). */
  latent: number;
  conducts: number;
  /** Share of its volume lost as it freezes. */
  shrinks: number;
}
export const ALLOYS: readonly Alloy[] = [
  { name: "Aluminium", starts: 615, ends: 555, pour: 700, density: 2500, heat: 1000, latent: 390e3, conducts: 90, shrinks: 0.066 },
  { name: "Steel", starts: 1510, ends: 1450, pour: 1580, density: 7200, heat: 700, latent: 270e3, conducts: 32, shrinks: 0.04 },
  { name: "Bronze", starts: 1000, ends: 850, pour: 1100, density: 8500, heat: 420, latent: 200e3, conducts: 60, shrinks: 0.055 },
];

/** The mould's own stuff: heat carried (W/(m K)) and held (J/(m³ K)). */
export const SANDY = { conducts: 1, holds: 1.7e6 };
export const IRON = { conducts: 50, holds: 3.7e6 };

export class Mould {
  readonly alloy: Alloy;
  readonly kind = new Uint8Array(W * H);
  /** Temperature (°C), and for metal the share still liquid. */
  readonly hot = new Float32Array(W * H).fill(20);
  readonly wet = new Float32Array(W * H);
  /** Heat above freezing's end, over ρc: a temperature that counts the freezing in (°C). */
  private store = new Float32Array(W * H);
  /** When each square froze (s), and shrinkage still to be made good (squares). */
  readonly froze = new Float32Array(W * H);
  private owed = new Float32Array(W * H);
  readonly pool = new Int32Array(W * H);
  time = 0;
  private readonly jump: number;
  private flow = new Float32Array(W * H);

  constructor(alloy: Alloy) {
    this.alloy = alloy;
    this.jump = alloy.latent / alloy.heat; // freezing, as degrees' worth of heat
  }
  /** Fills the hollow with metal. */
  pour(): void {
    const { pour } = this.alloy;
    for (let i = 0; i < this.kind.length; i++) {
      this.froze[i] = 0;
      this.owed[i] = 0;
      if (this.kind[i] === HOLE) this.kind[i] = METAL;
      if (this.kind[i] === METAL) {
        this.hot[i] = pour;
        this.wet[i] = 1;
        this.store[i] = pour + this.jump;
      } else {
        this.hot[i] = 20;
        this.store[i] = 20;
        this.wet[i] = 0;
      }
    }
    this.time = 0;
  }
  /** Longest step that is safe (s). */
  step(): number {
    const metal = this.alloy.conducts / (this.alloy.density * this.alloy.heat);
    return (0.22 * CELL * CELL) / Math.max(metal, IRON.conducts / IRON.holds);
  }

  /** Temperature and liquid share from the heat held. */
  private read(i: number): void {
    const { starts, ends } = this.alloy;
    const s = this.store[i]!;
    const top = starts + this.jump;
    if (s >= top) {
      this.hot[i] = s - this.jump;
      this.wet[i] = 1;
    } else if (s <= ends) {
      this.hot[i] = s;
      this.wet[i] = 0;
    } else {
      // Between the two ends of freezing the heat given off is spread evenly over the drop.
      const f = (s - ends) / (top - ends);
      this.wet[i] = f;
      this.hot[i] = ends + f * (starts - ends);
    }
  }

  /** `count` steps of heat flowing between neighbours. */
  run(count: number): void {
    const { kind, hot, store, flow, alloy } = this;
    const dt = this.step();
    // Heat carried across an edge between two kinds, and what a square holds, over CELL².
    const carry = [SANDY.conducts, alloy.conducts, IRON.conducts, 0.03];
    // (A hole holds next to nothing; it is given more than that so that long steps stay steady.)
    const holds = [SANDY.holds, alloy.density * alloy.heat, IRON.holds, 2e5];
    // Metal and chill only touch here and there, so heat crosses between them less well.
    const between = new Float32Array(16);
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        const series = (2 * carry[a]! * carry[b]!) / (carry[a]! + carry[b]!);
        const film = (a === METAL && b === CHILL) || (a === CHILL && b === METAL) ? 3000 * CELL : Infinity;
        between[a * 4 + b] = 1 / (1 / series + 1 / film);
      }
    }
    const scale = holds.map((c) => dt / (c * CELL * CELL));
    for (let n = 0; n < count; n++) {
      flow.fill(0);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const k = kind[i]! * 4;
          const t = hot[i]!;
          if (x < W - 1) {
            const q = between[k + kind[i + 1]!]! * (hot[i + 1]! - t);
            flow[i]! += q;
            flow[i + 1]! -= q;
          }
          if (y < H - 1) {
            const q = between[k + kind[i + W]!]! * (hot[i + W]! - t);
            flow[i]! += q;
            flow[i + W]! -= q;
          } else {
            // The top is open to the air, and hot metal glows.
            const e = t + 273;
            flow[i]! -= CELL * (kind[i] === METAL ? 15 * (t - 20) + 0.4 * 5.67e-8 * (e ** 4 - 293 ** 4) : 10 * (t - 20));
          }
        }
      }
      this.time += dt;
      for (let i = 0; i < kind.length; i++) {
        const k = kind[i]!;
        store[i]! += flow[i]! * scale[k]!;
        if (k !== METAL) {
          hot[i] = store[i]!;
          continue;
        }
        const was = this.wet[i]!;
        this.read(i);
        const lost = was - this.wet[i]!;
        this.owed[i]! += lost * alloy.shrinks;
        if (was > 0 && this.wet[i] === 0) this.froze[i] = this.time;
      }
    }
  }

  private queue = new Int32Array(W * H);
  /**
   * Finds the pools of liquid left (squares still at least a third liquid,
   * joined side to side) and lets each make good what has shrunk out of it:
   * its highest squares empty. What freezes with no pool beside it keeps its
   * debt as pores too small to see. Returns how many pools there are.
   */
  feed(): number {
    const { kind, wet, pool, owed, queue } = this;
    pool.fill(-1);
    let pools = 0;
    for (let s = 0; s < kind.length; s++) {
      if (pool[s] !== -1 || kind[s] !== METAL || wet[s]! < 0.33) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = s;
      pool[s] = pools;
      let debt = 0;
      while (head < tail) {
        const i = queue[head++]!;
        const x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j < 0 || j >= kind.length || kind[j] !== METAL) continue;
          // What froze next to the pool drew on it.
          debt += owed[j]!;
          owed[j] = 0;
          if (pool[j] === -1 && wet[j]! >= 0.33) {
            pool[j] = pools;
            queue[tail++] = j;
          }
        }
      }
      while (debt >= 1 && tail > 0) {
        // The highest square of the pool; among equals, the wettest, which is its middle.
        let best = -1;
        for (let q = 0; q < tail; q++) {
          const i = queue[q]!;
          if (kind[i] !== METAL) continue;
          const row = Math.floor(i / W);
          if (best < 0 || row > Math.floor(best / W) || (row === Math.floor(best / W) && wet[i]! > wet[best]!)) best = i;
        }
        if (best < 0) break;
        kind[best] = HOLE;
        this.store[best] = this.hot[best]!;
        wet[best] = 0;
        debt--;
      }
      owed[s] = owed[s]! + debt;
      pools++;
    }
    return pools;
  }
  /** Share of all the metal that has frozen. */
  frozen(): number {
    let all = 0;
    let liquid = 0;
    for (let i = 0; i < this.kind.length; i++) {
      if (this.kind[i] !== METAL) continue;
      all++;
      liquid += this.wet[i]!;
    }
    return all ? 1 - liquid / all : 1;
  }
}
