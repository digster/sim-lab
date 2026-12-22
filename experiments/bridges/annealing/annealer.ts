// Shape annealing: letting a bridge wander into a good shape (Reddy and
// Cagan, 1995; Shea and Cagan's eifForm grew domes the same way).
//
// The bridge is a strip of triangles between the road and one other chord,
// so forces can be found whatever the members' sizes and every member can be
// given exactly the steel its worst lorry asks for. What is left to choose
// is the shape: where the chord's joints are, how many there are, and which
// way the diagonals lean. Make a small random change; if the bridge gets
// lighter keep it, and if it gets heavier keep it anyway with a chance that
// shrinks as the "temperature" falls. Early on it wanders freely, out of
// poor shapes; at the end it only improves.

import { BAY, type Bridge, E, influence, type Joint, length, type Member, SPAN, weight, YIELD } from "../shared/bridge.ts";
import { gaussian, random } from "../shared/kit.ts";
import { GRAVITY } from "../shared/traffic.ts";

export interface Brief {
  /** The lorry it must carry (tonnes, on two axles 3 m apart), anywhere. */
  tonnes: number;
  /** Room for the bridge above the road, or below it (m). */
  room: number;
  below: boolean;
  safety: number;
}
export interface Design {
  bridge: Bridge;
  /** Steel, and plates at the joints (tonnes). */
  cost: number;
}
/** The plates and bolts at a joint (tonnes): what stops it from using hundreds of tiny members. */
const GUSSET = 0.02;
const BAYS = SPAN / BAY;
/** The slimmest tube worth welding (cm²): it also carries the odds and ends the sizing leaves out. */
const LEAST = 6;

/** The least area (cm²) that stands a force: by yielding, or for a push by buckling too. */
function needs(force: number, L: number, safety: number): number {
  const f = Math.abs(force) * safety;
  const plain = f / YIELD;
  return force >= 0 ? plain : Math.max(plain, Math.sqrt((f * (L * 100) ** 2) / (Math.PI ** 2 * E * 0.6)));
}

/** Gives a bridge the least steel that carries the brief's lorry anywhere, and counts it. */
export function sized(bridge: Bridge, brief: Brief): Design {
  const road = Array.from({ length: BAYS - 1 }, (_, k) => bridge.joints.findIndex((j) => j.y === 0 && Math.abs(j.x - (k + 1) * BAY) < 0.01));
  const lengths = bridge.members.map((m) => length(bridge, m));
  if (lengths.some((L) => L < 0.6)) return { bridge, cost: Infinity };
  const half = (brief.tonnes * GRAVITY) / 2;
  for (let round = 0; round < 2; round++) {
    const lines = influence(bridge, road);
    if (!lines || lines.some((l) => l.some((v) => !Number.isFinite(v) || Math.abs(v) > 80))) return { bridge, cost: Infinity };
    // Its own weight, near enough, hangs on the road's joints: half of each member beside them, and an even share of the rest.
    const own = bridge.members.reduce((a, m, i) => a + weight(m, lengths[i]!), 0) / BAYS;
    bridge.members.forEach((m, i) => {
      const L = lengths[i]!;
      let dead = 0;
      for (const l of lines) dead += l[i]! * own;
      let most = dead;
      let least = dead;
      // The lorry's two axles creep across, each shared between the joints either side.
      const at = (x: number): number => {
        if (x <= 0 || x >= SPAN) return 0;
        const k = Math.floor(x / BAY);
        const t = x / BAY - k;
        return (k > 0 ? lines[k - 1]![i]! * (1 - t) : 0) + (k < BAYS - 1 ? lines[k]![i]! * t : 0);
      };
      for (let x = -1.5; x <= SPAN + 1.5; x += 0.75) {
        const f = dead + half * (at(x - 1.5) + at(x + 1.5));
        most = Math.max(most, f);
        least = Math.min(least, f);
      }
      m.area = Math.max(needs(most, L, brief.safety), needs(Math.min(least, 0), L, brief.safety), m.kind === "deck" ? 4 : LEAST);
    });
  }
  const steel = bridge.members.reduce((a, m, i) => a + weight({ ...m, kind: "steel" }, lengths[i]!), 0) / GRAVITY;
  return { bridge, cost: steel + GUSSET * bridge.joints.length };
}

/** The shape: the chord's joints from left to right, and the walk that lays the triangles (true: the next joint of the road, false: of the chord). */
interface Plan {
  chord: Joint[];
  walk: boolean[];
}

export class Annealer {
  readonly brief: Brief;
  now: Design;
  best: Design;
  /** The temperature: how many tonnes worse a change may be and still have a fair chance. */
  heat: number;
  steps = 0;
  accepted = 0;
  readonly history: { step: number[]; now: number[]; best: number[] } = { step: [], now: [], best: [] };
  private plan: Plan;
  private rand: () => number;
  private cooling: number;
  readonly start: number;

  constructor(options: Brief & { seed: number; slow: number }) {
    this.brief = options;
    this.rand = random(options.seed);
    const side = options.below ? -1 : 1;
    // A plain Warren truss to begin with.
    const chord = Array.from({ length: BAYS }, (_, i) => ({ x: (i + 0.5) * BAY, y: side * Math.min(3, options.room) }));
    const walk: boolean[] = [];
    for (let i = 0; i < BAYS; i++) walk.push(true, false);
    walk.pop();
    this.plan = { chord, walk };
    this.now = this.best = sized(this.raise(this.plan), options);
    this.start = this.now.cost;
    this.heat = this.start * 0.05;
    this.cooling = Math.exp(Math.log(0.004) / (9000 * options.slow));
  }

  /** The bridge a plan describes. */
  private raise(p: Plan): Bridge {
    const joints: Joint[] = Array.from({ length: BAYS + 1 }, (_, i) => ({ x: i * BAY, y: 0, ...(i === 0 ? { fx: true, fy: true } : i === BAYS ? { fy: true } : {}) }));
    const members: Member[] = [];
    const add = (a: number, b: number, kind: "deck" | "steel"): void => {
      members.push({ a, b, kind, area: 30 });
    };
    joints.push(...p.chord.map((j) => ({ ...j })));
    const top = BAYS + 1;
    let i = 0;
    let j = 0;
    add(0, top, "steel");
    for (const road of p.walk) {
      if (road) {
        add(i, i + 1, "deck");
        i++;
      } else {
        add(top + j, top + j + 1, "steel");
        j++;
      }
      add(i, top + j, "steel");
    }
    return { joints, members };
  }

  /** A small random change of shape, or null if it would not make sense. */
  private change(): Plan | null {
    const { rand } = this;
    const p: Plan = { chord: this.plan.chord.map((j) => ({ ...j })), walk: [...this.plan.walk] };
    const n = p.chord.length;
    const r = rand();
    const reach = 0.12 + 1.1 * Math.sqrt(this.heat / (this.start * 0.05));
    if (r < 0.7) {
      const j = p.chord[Math.floor(rand() * n)]!;
      j.x += gaussian(rand) * reach * 0.8;
      j.y += gaussian(rand) * reach * 0.6;
    } else if (r < 0.86) {
      // Two neighbouring steps of the walk swapped: one diagonal leans the other way.
      const k = Math.floor(rand() * (p.walk.length - 1));
      if (p.walk[k] === p.walk[k + 1]) return null;
      [p.walk[k], p.walk[k + 1]] = [p.walk[k + 1]!, p.walk[k]!];
    } else if (r < 0.93) {
      if (n >= 13) return null;
      const k = Math.floor(rand() * (n - 1));
      p.chord.splice(k + 1, 0, { x: (p.chord[k]!.x + p.chord[k + 1]!.x) / 2, y: (p.chord[k]!.y + p.chord[k + 1]!.y) / 2 + gaussian(rand) * 0.3 });
      p.walk.splice(this.nth(p.walk, k), 0, false);
    } else {
      if (n <= 3) return null;
      const k = Math.floor(rand() * n);
      p.chord.splice(k, 1);
      p.walk.splice(this.nth(p.walk, Math.min(k, n - 2)), 1);
    }
    // In order from left to right, with room between, and inside the space allowed.
    const side = this.brief.below ? -1 : 1;
    for (let i = 0; i < p.chord.length; i++) {
      const j = p.chord[i]!;
      if (j.x < 0.4 || j.x > SPAN - 0.4 || (i > 0 && j.x < p.chord[i - 1]!.x + 0.5) || side * j.y < 0.6) return null;
      j.y = side * Math.min(this.brief.room, side * j.y);
    }
    return p;
  }
  /** Where the k-th step along the chord is in the walk. */
  private nth(walk: boolean[], k: number): number {
    let seen = -1;
    return walk.findIndex((road) => !road && ++seen === k);
  }

  step(): void {
    this.steps++;
    this.heat *= this.cooling;
    const plan = this.change();
    if (plan) {
      const next = sized(this.raise(plan), this.brief);
      const worse = next.cost - this.now.cost;
      if (worse <= 0 || this.rand() < Math.exp(-worse / this.heat)) {
        this.now = next;
        this.plan = plan;
        this.accepted++;
        if (next.cost < this.best.cost) this.best = next;
      }
    }
    if (this.steps % 50 === 0) {
      this.history.step.push(this.steps);
      this.history.now.push(this.now.cost);
      this.history.best.push(this.best.cost);
    }
  }
  /** Cold enough that nothing more will change. */
  get done(): boolean {
    return this.heat < this.start * 0.05 * 0.003;
  }
}
