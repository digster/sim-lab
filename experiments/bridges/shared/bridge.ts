// Bridges as joints and members, what the members can stand, and the
// equilibrium that says what they have to.
//
// Lengths in metres, forces in kilonewtons. A steel member is a square tube:
// its area sets what it stands in tension (area × yield stress), and in
// compression the lesser of that and Euler's buckling load π² E I / L²,
// which falls with the square of its length. A cable only pulls.

export type Kind = "steel" | "deck" | "cable";
export interface Joint {
  x: number;
  y: number;
  /** Held by the bank or a pier: along, and up. */
  fx?: boolean;
  fy?: boolean;
}
export interface Member {
  a: number;
  b: number;
  kind: Kind;
  /** Cross-section (cm²). */
  area: number;
}
export interface Bridge {
  joints: Joint[];
  members: Member[];
}

/** The river's width, and the length of one stretch of deck. */
export const SPAN = 30;
export const BAY = 3;
/** Steel: stiffness (kN/cm²), yield stress (kN/cm²) and weight (kN per metre and cm²). */
export const E = 21000;
export const YIELD = 25;
const HEAVY = 0.0077;
/** The road on top of the deck (kN/m), and how strong a cable's wire is against steel plate. */
export const ROAD = 3;
const WIRE = 5;
/** A tube of area A has a second moment of 0.6 A² (cm⁴): a square one with walls a sixteenth of its side. */
const TUBE = 0.6;

export const length = (b: Bridge, m: Member): number => Math.hypot(b.joints[m.a]!.x - b.joints[m.b]!.x, b.joints[m.a]!.y - b.joints[m.b]!.y);

/** What a member can take: pulled, and pushed (kN). */
export function strength(m: Member, L: number): { pull: number; push: number } {
  if (m.kind === "cable") return { pull: m.area * YIELD * WIRE, push: 0 };
  const squash = m.area * YIELD;
  return { pull: squash, push: Math.min(squash, (Math.PI ** 2 * E * TUBE * m.area ** 2) / (L * 100) ** 2) };
}
/** A force (positive when pulled) as a share of what breaks the member. */
export function use(m: Member, L: number, force: number): number {
  const s = strength(m, L);
  return force >= 0 ? force / s.pull : m.kind === "cable" ? 0 : -force / s.push;
}
export const weight = (m: Member, L: number): number => L * m.area * HEAVY + (m.kind === "deck" ? L * ROAD : 0);

/** Point loads on the deck: where, and how heavy (kN). */
export interface Load {
  x: number;
  force: number;
}

/** Shares each load between the two joints of the deck member under it; loads off the bridge rest on the banks. */
export function spread(b: Bridge, loads: Load[], out: Float64Array): void {
  for (const l of loads) {
    for (const m of b.members) {
      if (m.kind !== "deck") continue;
      const p = b.joints[m.a]!;
      const q = b.joints[m.b]!;
      const lo = Math.min(p.x, q.x);
      const hi = Math.max(p.x, q.x);
      if (l.x < lo || l.x >= hi) continue;
      const t = (l.x - p.x) / (q.x - p.x);
      out[m.a * 2 + 1] = out[m.a * 2 + 1]! - l.force * (1 - t);
      out[m.b * 2 + 1] = out[m.b * 2 + 1]! - l.force * t;
      break;
    }
  }
}

export interface Solved {
  /** Force in each member (kN, positive pulled) and the bending moment at its worse end (kN m, rigid joints only). */
  force: Float64Array;
  moment: Float64Array;
  /** How far each joint has moved (m): x then y. */
  moved: Float64Array;
}

/**
 * Equilibrium by the direct stiffness method: every member is a spring, the
 * joints settle where the springs balance the loads, K u = f. With pinned
 * joints a member only pulls or pushes; with rigid ones it also bends, and
 * joints turn. Null when nothing balances: the bridge is a mechanism.
 */
export function solve(b: Bridge, loads: Load[], rigid = false, own = true): Solved | null {
  const slack = new Set<number>();
  for (let round = 0; round < 12; round++) {
    const s = balance(b, loads, rigid, own, slack);
    if (!s) return null;
    // A cable that came out pushed is hanging loose: leave it out and try again.
    let changed = false;
    b.members.forEach((m, i) => {
      if (m.kind !== "cable") return;
      if (!slack.has(i) && s.force[i]! < -1e-6) {
        slack.add(i);
        changed = true;
      }
    });
    if (!changed) return s;
  }
  return null;
}

function balance(b: Bridge, loads: Load[], rigid: boolean, own: boolean, slack: Set<number>): Solved | null {
  const n = b.joints.length;
  const d = rigid ? 3 : 2;
  const f = new Float64Array(n * 2);
  spread(b, loads, f);
  // Unknowns: the free movements (and turns) of joints that something holds on to.
  const index = new Int32Array(n * d).fill(-1);
  const busy = new Uint8Array(n);
  b.members.forEach((m, i) => {
    if (slack.has(i)) return;
    busy[m.a] = busy[m.b] = 1;
    if (!own) return;
    const w = weight(m, length(b, m)) / 2;
    f[m.a * 2 + 1] = f[m.a * 2 + 1]! - w;
    f[m.b * 2 + 1] = f[m.b * 2 + 1]! - w;
  });
  let size = 0;
  b.joints.forEach((j, i) => {
    if (!busy[i]) return;
    if (!j.fx) index[i * d] = size++;
    if (!j.fy) index[i * d + 1] = size++;
    if (rigid) index[i * d + 2] = size++;
  });
  const K = Array.from({ length: size }, () => new Float64Array(size + 1));
  b.joints.forEach((_, i) => {
    if (index[i * d]! >= 0) K[index[i * d]!]![size] = f[i * 2]!;
    if (index[i * d + 1]! >= 0) K[index[i * d + 1]!]![size] = f[i * 2 + 1]!;
  });
  const local = b.members.map((m, i) => {
    if (slack.has(i)) return null;
    const p = b.joints[m.a]!;
    const q = b.joints[m.b]!;
    const L = length(b, m);
    const c = (q.x - p.x) / L;
    const s = (q.y - p.y) / L;
    const k = (E * m.area) / L;
    // Six (or four) numbers per end-pair: stretching, and with rigid joints bending (EI in kN m²).
    const EI = rigid && m.kind !== "cable" ? (E * TUBE * m.area ** 2 * (m.kind === "deck" ? 6 : 1)) / 1e4 : 0;
    const at = rigid ? [m.a * 3, m.a * 3 + 1, m.a * 3 + 2, m.b * 3, m.b * 3 + 1, m.b * 3 + 2] : [m.a * 2, m.a * 2 + 1, m.b * 2, m.b * 2 + 1];
    const stretch = rigid ? [-c, -s, 0, c, s, 0] : [-c, -s, c, s];
    const rows: { g: number[]; k: number }[] = [{ g: stretch, k }];
    if (EI) {
      // Bending as two springs: the ends turning together against the line between them, and turning apart.
      const v = [s / L, -c / L, 0, -s / L, c / L, 0];
      const both = v.map((x, a) => -2 * x + (a === 2 || a === 5 ? 1 : 0));
      const apart = [0, 0, 1, 0, 0, -1];
      rows.push({ g: both, k: (3 * EI) / L }, { g: apart, k: EI / L });
    }
    for (const { g, k: stiff } of rows) {
      for (let a = 0; a < at.length; a++) {
        const r = index[at[a]!]!;
        if (r < 0 || g[a] === 0) continue;
        for (let e = 0; e < at.length; e++) {
          const q_ = index[at[e]!]!;
          if (q_ >= 0) K[r]![q_] = K[r]![q_]! + stiff * g[a]! * g[e]!;
        }
      }
    }
    return { at, rows, k, EI, L };
  });
  if (!eliminate(K, size)) return null;
  const u = (dof: number): number => (index[dof]! < 0 ? 0 : K[index[dof]!]![size]!);
  const force = new Float64Array(b.members.length);
  const moment = new Float64Array(b.members.length);
  local.forEach((l, i) => {
    if (!l) return;
    force[i] = l.k * l.rows[0]!.g.reduce((a, g, e) => a + g * u(l.at[e]!), 0);
    if (l.EI) {
      const [both, apart] = [1, 2].map((r) => l.rows[r]!.k * l.rows[r]!.g.reduce((a, g, e) => a + g * u(l.at[e]!), 0)) as [number, number];
      moment[i] = Math.max(Math.abs(both + apart), Math.abs(both - apart));
    }
  });
  const moved = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    moved[i * 2] = u(i * d);
    moved[i * 2 + 1] = u(i * d + 1);
  }
  // A bridge that sags by metres has not found a balance worth the name.
  return moved.some((v) => !Number.isFinite(v) || Math.abs(v) > 6) ? null : { force, moment, moved };
}

/**
 * Forces in a pinned bridge for 1 kN on each inner joint of
 * the road in turn: rows of members, one row a joint. Any traffic is a mix of
 * these. Null for a mechanism. One elimination serves all the loads at once.
 */
export function influence(b: Bridge, road: number[]): Float64Array[] | null {
  const index = new Int32Array(b.joints.length * 2).fill(-1);
  let n = 0;
  b.joints.forEach((j, i) => {
    if (!j.fx) index[i * 2] = n++;
    if (!j.fy) index[i * 2 + 1] = n++;
  });
  const K = Array.from({ length: n }, () => new Float64Array(n + road.length));
  road.forEach((j, c) => {
    if (index[j * 2 + 1]! >= 0) K[index[j * 2 + 1]!]![n + c] = -1;
  });
  const parts = b.members.map((m) => {
    const p = b.joints[m.a]!;
    const q = b.joints[m.b]!;
    const L = Math.hypot(p.x - q.x, p.y - q.y) || 1e-9;
    const g = [-(q.x - p.x) / L, -(q.y - p.y) / L, (q.x - p.x) / L, (q.y - p.y) / L];
    const at = [index[m.a * 2]!, index[m.a * 2 + 1]!, index[m.b * 2]!, index[m.b * 2 + 1]!];
    const k = (E * m.area) / L;
    for (let r = 0; r < 4; r++) if (at[r]! >= 0) for (let c = 0; c < 4; c++) if (at[c]! >= 0) K[at[r]!]![at[c]!] = K[at[r]!]![at[c]!]! + k * g[r]! * g[c]!;
    return { g, at, k };
  });
  if (!eliminate(K, n, road.length)) return null;
  return road.map((_, c) => Float64Array.from(parts, ({ g, at, k }) => k * at.reduce((a, r, e) => a + (r < 0 ? 0 : g[e]! * K[r]![n + c]!), 0)));
}

/** Gauss elimination in place with the right-hand sides as the last columns; false when the matrix has no inverse. */
function eliminate(K: Float64Array[], n: number, sides = 1): boolean {
  let most = 0;
  for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(K[i]![i]!));
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(K[r]![i]!) > Math.abs(K[p]![i]!)) p = r;
    if (Math.abs(K[p]![i]!) < most * 1e-9) return false;
    [K[i], K[p]] = [K[p]!, K[i]!];
    const a = K[i]!;
    for (let r = i + 1; r < n; r++) {
      const row = K[r]!;
      const f = row[i]! / a[i]!;
      if (f === 0) continue;
      for (let c = i; c < n + sides; c++) row[c] = row[c]! - f * a[c]!;
    }
  }
  for (let side = n; side < n + sides; side++) {
    for (let i = n - 1; i >= 0; i--) {
      let s = K[i]![side]!;
      for (let c = i + 1; c < n; c++) s -= K[i]![c]! * K[c]![side]!;
      K[i]![side] = s / K[i]![i]!;
    }
  }
  return true;
}

// ---------------------------------------------------------------- designs

/** Builds a bridge from points and links, merging points that coincide. */
class Maker {
  readonly b: Bridge = { joints: [], members: [] };
  private area: number;
  constructor(area: number) {
    this.area = area;
  }
  at(x: number, y: number, hold: "" | "pin" | "roller" = ""): number {
    let i = this.b.joints.findIndex((j) => Math.abs(j.x - x) < 0.01 && Math.abs(j.y - y) < 0.01);
    if (i < 0) i = this.b.joints.push({ x, y }) - 1;
    const j = this.b.joints[i]!;
    if (hold) j.fy = true;
    if (hold === "pin") j.fx = true;
    return i;
  }
  link(a: number, b: number, kind: Kind = "steel", scale = 1): void {
    if (a !== b && !this.b.members.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a))) this.b.members.push({ a, b, kind, area: this.area * scale });
  }
  /** The road across: joints every bay, pinned at the left bank and on a roller at the right. */
  deck(): number[] {
    const n = SPAN / BAY;
    const row = Array.from({ length: n + 1 }, (_, i) => this.at(i * BAY, 0, i === 0 ? "pin" : i === n ? "roller" : ""));
    for (let i = 0; i < n; i++) this.link(row[i]!, row[i + 1]!, "deck");
    return row;
  }
}

/** Ready-made bridges, with members of `area` cm². */
export const DESIGNS: Record<string, (area: number) => Bridge> = {
  "Warren truss": (area) => {
    const m = new Maker(area);
    const low = m.deck();
    // Triangles all the way: a row of joints above, halfway between those below.
    const top = low.slice(1).map((_, i) => m.at((i + 0.5) * BAY, 3));
    top.forEach((t, i) => {
      m.link(low[i]!, t);
      m.link(t, low[i + 1]!);
      if (i) m.link(top[i - 1]!, t);
    });
    return m.b;
  },
  "Pratt truss": (area) => {
    const m = new Maker(area);
    const low = m.deck();
    const n = low.length - 1;
    // Uprights, and diagonals that lean so that the long ones are pulled.
    const top = low.map((_, i) => (i === 0 || i === n ? -1 : m.at(i * BAY, 3.5)));
    m.link(low[0]!, top[1]!);
    m.link(low[n]!, top[n - 1]!);
    for (let i = 1; i < n; i++) {
      m.link(low[i]!, top[i]!);
      if (i > 1) m.link(top[i - 1]!, top[i]!);
      if (i < n / 2) m.link(top[i]!, low[i + 1]!);
      if (i > n / 2) m.link(top[i]!, low[i - 1]!);
    }
    return m.b;
  },
  Arch: (area) => {
    const m = new Maker(area);
    const low = m.deck();
    const n = low.length - 1;
    // A curved truss that springs from the banks below the road and rises over it, the road hung from it.
    const rib = (i: number, rise: number, foot: number): number => m.at(i * BAY, foot + (rise - foot) * (1 - ((2 * i) / n - 1) ** 2), i === 0 || i === n ? "pin" : "");
    const a = low.map((_, i) => rib(i, 5.2, -3));
    const c = low.map((_, i) => rib(i, 6.6, -1.4));
    for (let i = 0; i <= n; i++) {
      m.link(a[i]!, c[i]!);
      if (i < n) {
        m.link(a[i]!, a[i + 1]!, "steel", 1.3);
        m.link(c[i]!, c[i + 1]!);
        if (i < n / 2) m.link(c[i]!, a[i + 1]!);
        else m.link(a[i]!, c[i + 1]!);
      }
      if (i > 0 && i < n) m.link(low[i]!, a[i]!, m.b.joints[a[i]!]!.y > 0 ? "cable" : "steel", m.b.joints[a[i]!]!.y > 0 ? 0.3 : 1);
    }
    return m.b;
  },
  "Cable-stayed": (area) => {
    const m = new Maker(area);
    const low = m.deck();
    const n = low.length - 1;
    // Two masts on piers in the river, stays fanning to the road and back to the banks.
    for (const [i, bank] of [[3, -9], [n - 3, SPAN + 9]] as const) {
      const foot = m.at(i * BAY, -8, "pin");
      const head = m.at(i * BAY, 8.5);
      m.link(foot, low[i]!, "steel", 2.5);
      m.link(low[i]!, head, "steel", 2.5);
      m.link(head, m.at(bank, 0, "pin"), "cable", 0.6);
      for (const k of [i - 2, i - 1, i + 1, i + 2]) if (k > 0 && k < n) m.link(head, low[k]!, "cable", 0.4);
    }
    // The road itself must be stiff enough to reach from stay to stay: a shallow truss under it.
    const under = low.map((_, i) => (i < n ? m.at((i + 0.5) * BAY, -1.4) : -1));
    for (let i = 0; i < n; i++) {
      m.link(low[i]!, under[i]!, "steel", 0.7);
      m.link(under[i]!, low[i + 1]!, "steel", 0.7);
      if (i) m.link(under[i - 1]!, under[i]!, "steel", 0.7);
    }
    return m.b;
  },
  "Ladder (no triangles)": (area) => {
    const m = new Maker(area * 2);
    const low = m.deck();
    const n = low.length - 1;
    const top = low.map((_, i) => m.at(i * BAY, 3));
    for (let i = 0; i <= n; i++) {
      m.link(low[i]!, top[i]!);
      if (i) m.link(top[i - 1]!, top[i]!);
    }
    return m.b;
  },
  "Just the road": (area) => {
    const m = new Maker(area);
    m.deck();
    return m.b;
  },
};
