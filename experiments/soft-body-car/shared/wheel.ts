// A wheel made of nodes: two hub nodes on the axle (inner and outer), and a
// tread of `rays` nodes round each side, joined to both hub nodes by spokes
// and to each other round and across the tread. Nothing joins the tread to
// the hub but beams along radii, so the tread turns freely about the axle:
// the hub is its bearing. The drive and the brakes act as a torque on the
// tread nodes about the axle, with the reaction on chosen nodes of the car,
// and the tread grips the ground only by the friction at the nodes that
// touch it.
//
// Two kinds:
//
//   - plain: the spokes are springs that hold the tread out and carry the
//     load themselves;
//   - pressured: air pressure pushes the tread outwards, as BeamNG's
//     pressure wheels push on their tyres' triangles. The air's energy is
//     −p V, with V each side's ring's area (seen along the axle) times half
//     the tread's width, and each node is pushed by p times the gradient of
//     V: outwards, by p (w/2) half the distance between its neighbours. So
//     the push is the gradient of an energy and does no work round a turn
//     of the wheel (spreading each face's p A over its corners would not be,
//     and a freely rolling wheel would drive itself). The tread's ring of
//     beams is built taut against that push, so the tyre keeps its size,
//     and the push resists the tread being flattened: lower the pressure
//     and the tread flattens further over the ground, the contact patch
//     growing. If the tread is pinched against the rim hard enough
//     (a kerb taken fast), the tyre bursts: the pressure leaks away in a
//     few hundredths of a second and the tread sags onto the rim.
//
// A rim of SUPPORT beams (pushing only when a tread node comes within the
// rim's radius) stops any tread passing through the hub.

import { NodeBeam, SUPPORT, type BeamSpec, type V3 } from "./nodebeam.ts";

/** PSI to Pa. */
export const PSI = 6894.76;

export interface WheelSpec {
  radius: number;
  width: number;
  /** Nodes round each side of the tread. */
  rays: number;
  /** Each tread node's mass (kg). */
  treadMass: number;
  /** The tread nodes' friction coefficient. */
  mu: number;
  /** Spokes from each hub node to its own side's tread, and across to the other side's (which hold the tread square to the axle). */
  spoke: BeamSpec;
  cross: BeamSpec;
  tread: BeamSpec;
  /** Air pressure (Pa); 0 for a plain wheel. */
  pressure: number;
  /** The force (N) in a rim support at which the pinched tyre bursts. */
  burst: number;
  /** The rim's radius as a share of the tread's. */
  rim: number;
}

export const PLAIN: WheelSpec = {
  radius: 0.31,
  width: 0.2,
  rays: 16,
  treadMass: 0.45,
  mu: 1.0,
  spoke: { spring: 30000, damp: 15 },
  cross: { spring: 30000, damp: 15 },
  tread: { spring: 120000, damp: 30 },
  pressure: 0,
  burst: Number.POSITIVE_INFINITY,
  rim: 0.7,
};

export const PRESSURE: WheelSpec = {
  ...PLAIN,
  spoke: { spring: 12000, damp: 15 },
  cross: { spring: 30000, damp: 15 },
  tread: { spring: 600000, damp: 30 },
  pressure: 30 * PSI,
  burst: 3600,
};

/** How fast a burst tyre's pressure leaks away (1/s). */
const LEAK = 40;

export class NodeWheel {
  readonly spec: WheelSpec;
  readonly hubIn: number;
  readonly hubOut: number;
  /** The tread: the inner side's nodes, then the outer side's. */
  readonly tread: number[] = [];
  /** The rim's supports (beam indices). */
  readonly rims: number[] = [];
  /** −1 on the car's left, +1 on its right. */
  readonly side: number;
  /** The pressure now (Pa), and whether the tyre has burst. */
  pressure: number;
  burst = false;
  /** The tread's moment of inertia about the axle (kg m²), as last measured. */
  inertia = 0;

  /**
   * Builds the tread round the hub nodes (already in nb): `centre` is the
   * wheel's middle, `axis` the unit vector from the inner to the outer hub,
   * `up` a unit vector across it (where the first spoke points).
   */
  constructor(nb: NodeBeam, hubIn: number, hubOut: number, centre: V3, axis: V3, up: V3, side: number, spec: WheelSpec) {
    this.spec = spec;
    this.hubIn = hubIn;
    this.hubOut = hubOut;
    this.side = side;
    this.pressure = spec.pressure;
    const n = spec.rays;
    const w = [axis[1] * up[2] - axis[2] * up[1], axis[2] * up[0] - axis[0] * up[2], axis[0] * up[1] - axis[1] * up[0]];
    const inner: number[] = [];
    const outer: number[] = [];
    for (const [list, offset] of [
      [inner, -spec.width / 2],
      [outer, spec.width / 2],
    ] as const) {
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / n;
        const c = Math.cos(a) * spec.radius;
        const s = Math.sin(a) * spec.radius;
        const p: V3 = [0, 1, 2].map((d) => centre[d]! + axis[d]! * offset + up[d]! * c + w[d]! * s) as V3;
        list.push(nb.node(p, spec.treadMass, spec.mu));
      }
    }
    this.tread.push(...inner, ...outer);
    // The ring is built taut against the air's push on it: each node is
    // pushed out by p × (its share of the tread's area), held by a hoop
    // tension T = F / (2 sin(π/n)) in the ring's two beams.
    const push = spec.pressure * ((2 * Math.PI * spec.radius) / n) * (spec.width / 2);
    const hoop = push / (2 * Math.sin(Math.PI / n));
    const chord = 2 * spec.radius * Math.sin(Math.PI / n);
    const ring: BeamSpec = { ...spec.tread, precompression: 1 - hoop / (spec.tread.spring * chord) };
    for (let k = 0; k < n; k++) {
      const next = (k + 1) % n;
      for (const [list, own, other] of [
        [inner, hubIn, hubOut],
        [outer, hubOut, hubIn],
      ] as const) {
        // Round the ring; the spokes to both hub nodes; the rim's support.
        nb.beam(list[k]!, list[next]!, ring);
        nb.beam(own, list[k]!, spec.spoke);
        nb.beam(other, list[k]!, spec.cross);
        this.rims.push(nb.beam(own, list[k]!, { spring: 400000, damp: 300, kind: SUPPORT, precompression: spec.rim }));
      }
      // Across the tread, and crossed between neighbours (so it resists
      // twisting); and from each node to the next but one round each side
      // (so a hard landing cannot buckle the ring inwards at one node).
      nb.beam(inner[k]!, outer[k]!, spec.tread);
      nb.beam(inner[k]!, outer[next]!, spec.tread);
      nb.beam(outer[k]!, inner[next]!, spec.tread);
      const skip = (k + 2) % n;
      const periphery: BeamSpec = { spring: spec.tread.spring / 3, damp: spec.tread.damp };
      nb.beam(inner[k]!, inner[skip]!, periphery);
      nb.beam(outer[k]!, outer[skip]!, periphery);
    }
  }

  /** The hub's centre and velocity, and the unit axle pointing to the car's right. */
  private hub(nb: NodeBeam): { c: V3; v: V3; a: V3 } {
    const p = 3 * this.hubIn;
    const q = 3 * this.hubOut;
    const c: V3 = [0, 1, 2].map((d) => 0.5 * (nb.x[p + d]! + nb.x[q + d]!)) as V3;
    const v: V3 = [0, 1, 2].map((d) => 0.5 * (nb.v[p + d]! + nb.v[q + d]!)) as V3;
    const ax: V3 = [0, 1, 2].map((d) => (nb.x[q + d]! - nb.x[p + d]!) * this.side) as V3;
    const l = Math.hypot(...ax) || 1;
    return { c, v, a: [ax[0] / l, ax[1] / l, ax[2] / l] };
  }

  /** How fast the tread turns about the axle (rad/s, + rolling forwards); measures its inertia too. */
  spin(nb: NodeBeam): number {
    const { a } = this.hub(nb);
    // About the tread's own centre (its centroid), so a tread pushed off the
    // hub's centre does not read as a turn.
    const g = centroid(nb, this.tread);
    let num = 0;
    let den = 0;
    for (const i of this.tread) {
      const p = 3 * i;
      const r = [nb.x[p]! - g.c[0], nb.x[p + 1]! - g.c[1], nb.x[p + 2]! - g.c[2]];
      const along = r[0]! * a[0] + r[1]! * a[1] + r[2]! * a[2];
      const rx = r[0]! - along * a[0];
      const ry = r[1]! - along * a[1];
      const rz = r[2]! - along * a[2];
      const ux = nb.v[p]! - g.v[0];
      const uy = nb.v[p + 1]! - g.v[1];
      const uz = nb.v[p + 2]! - g.v[2];
      const m = nb.m[i]!;
      // m (r × u) · a
      num += m * ((ry * uz - rz * uy) * a[0] + (rz * ux - rx * uz) * a[1] + (rx * uy - ry * ux) * a[2]);
      den += m * (rx * rx + ry * ry + rz * rz);
    }
    this.inertia = den;
    // Rolling forwards turns the wheel about the car's left: minus the right axle.
    return -num / den;
  }

  /**
   * Turns the tread with a torque T (N m, + driving forwards) about the
   * axle, and puts the reaction on the `reaction` nodes (a pure couple on
   * each set, so no net force appears from nowhere).
   */
  torque(nb: NodeBeam, T: number, reaction: number[]): void {
    if (T === 0) return;
    const { a } = this.hub(nb);
    const tau: V3 = [-T * a[0], -T * a[1], -T * a[2]];
    couple(nb, this.tread, tau, a, true);
    if (reaction.length > 0) couple(nb, reaction, [-tau[0], -tau[1], -tau[2]], a, false);
  }

  /**
   * The brake: friction of up to `capacity` (N m) between the tread and the
   * upright that carries it (the `reaction` nodes, where the caliper is),
   * against their turning relative to each other. Near rest it is a damper
   * on that relative turning, as stiff as the step allows: the upright's
   * nodes are light, and a brake that tried to stop the tread outright
   * each step would throw them about and chatter. Returns the torque.
   */
  brake(nb: NodeBeam, dt: number, capacity: number, reaction: number[]): number {
    if (capacity <= 0) return 0;
    const { c, v, a } = this.hub(nb);
    const tread = this.spin(nb);
    const carrier = turning(nb, reaction, c, v, a);
    const relative = tread - carrier.omega;
    // Damping c with c dt (1/I_tread + 1/I_upright) = 1: half the stability limit.
    const damping = 1 / (dt * (1 / this.inertia + 1 / Math.max(carrier.inertia, 1e-6)));
    const T = -Math.max(-capacity, Math.min(capacity, damping * relative));
    this.torque(nb, T, reaction);
    return T;
  }

  /**
   * The air (call each step after the beams' forces): pushes each tread
   * node out by p times the gradient of the air's volume; a pinch hard
   * enough bursts the tyre, and a burst tyre's pressure leaks away.
   */
  air(nb: NodeBeam, dt: number): void {
    if (this.spec.pressure <= 0) return;
    if (!this.burst && this.rims.some((b) => -nb.force[b]! > this.spec.burst)) this.burst = true;
    if (this.burst) this.pressure *= Math.exp(-LEAK * dt);
    const p = this.pressure;
    if (p < 1) return;
    const n = this.spec.rays;
    const { a } = this.hub(nb);
    const x = nb.x;
    const half = this.spec.width / 2;
    for (const start of [0, n]) {
      // The ring's area seen along a, A = ½ Σ (x_k × x_k+1) · a; its sign
      // says which way round the ring runs.
      let area = 0;
      for (let k = 0; k < n; k++) {
        const i = 3 * this.tread[start + k]!;
        const j = 3 * this.tread[start + ((k + 1) % n)]!;
        area += (x[i + 1]! * x[j + 2]! - x[i + 2]! * x[j + 1]!) * a[0] + (x[i + 2]! * x[j]! - x[i]! * x[j + 2]!) * a[1] + (x[i]! * x[j + 1]! - x[i + 1]! * x[j]!) * a[2];
      }
      // ∂A/∂x_k = ½ (x_k+1 − x_k−1) × a.
      const s = 0.5 * p * half * Math.sign(area);
      for (let k = 0; k < n; k++) {
        const j = 3 * this.tread[start + ((k + 1) % n)]!;
        const h = 3 * this.tread[start + ((k + n - 1) % n)]!;
        const ex = x[j]! - x[h]!;
        const ey = x[j + 1]! - x[h + 1]!;
        const ez = x[j + 2]! - x[h + 2]!;
        nb.push(this.tread[start + k]!, s * (ey * a[2] - ez * a[1]), s * (ez * a[0] - ex * a[2]), s * (ex * a[1] - ey * a[0]));
      }
    }
  }

  /** The tread nodes touching the ground, for the contact patch. */
  patch(nb: NodeBeam, height = 0.003): number[] {
    return this.tread.filter((i) => nb.x[3 * i + 1]! < height);
  }
}

/**
 * How fast some nodes turn about the axis a through c, which moves at v
 * (rad/s, + as a wheel rolling forwards, about −a), and their moment of
 * inertia about it.
 */
export function turning(nb: NodeBeam, nodes: number[], c: V3, v: V3, a: V3): { omega: number; inertia: number } {
  let num = 0;
  let den = 0;
  for (const i of nodes) {
    const p = 3 * i;
    const r = [nb.x[p]! - c[0], nb.x[p + 1]! - c[1], nb.x[p + 2]! - c[2]];
    const along = r[0]! * a[0] + r[1]! * a[1] + r[2]! * a[2];
    const rx = r[0]! - along * a[0];
    const ry = r[1]! - along * a[1];
    const rz = r[2]! - along * a[2];
    const m = nb.m[i]!;
    const ux = nb.v[p]! - v[0];
    const uy = nb.v[p + 1]! - v[1];
    const uz = nb.v[p + 2]! - v[2];
    num += m * ((ry * uz - rz * uy) * a[0] + (rz * ux - rx * uz) * a[1] + (rx * uy - ry * ux) * a[2]);
    den += m * (rx * rx + ry * ry + rz * rz);
  }
  return { omega: den > 0 ? -num / den : 0, inertia: den };
}

/** The mass-weighted centre and velocity of some nodes. */
export function centroid(nb: NodeBeam, nodes: number[]): { c: V3; v: V3 } {
  const c: V3 = [0, 0, 0];
  const v: V3 = [0, 0, 0];
  let m = 0;
  for (const i of nodes) {
    const w = nb.m[i]!;
    m += w;
    for (let d = 0; d < 3; d++) {
      c[d] = c[d]! + w * nb.x[3 * i + d]!;
      v[d] = v[d]! + w * nb.v[3 * i + d]!;
    }
  }
  return { c: [c[0] / m, c[1] / m, c[2] / m], v: [v[0] / m, v[1] / m, v[2] / m] };
}

/**
 * Applies a torque τ about the axle a as forces on `nodes`: each gets
 * (τ × r)/Σ|r|² (weighted by mass if `byMass`), with r its offset from the
 * set's centroid across the axle, so the forces add to no net force and
 * exactly τ of torque.
 */
export function couple(nb: NodeBeam, nodes: number[], tau: V3, a: V3, byMass: boolean): void {
  const c: V3 = [0, 0, 0];
  let total = 0;
  for (const i of nodes) {
    const w = byMass ? nb.m[i]! : 1;
    total += w;
    for (let d = 0; d < 3; d++) c[d] = c[d]! + w * nb.x[3 * i + d]!;
  }
  for (let d = 0; d < 3; d++) c[d] = c[d]! / total;
  const offsets = nodes.map((i) => {
    const r: V3 = [nb.x[3 * i]! - c[0], nb.x[3 * i + 1]! - c[1], nb.x[3 * i + 2]! - c[2]];
    const along = r[0] * a[0] + r[1] * a[1] + r[2] * a[2];
    return [r[0] - along * a[0], r[1] - along * a[1], r[2] - along * a[2]] as V3;
  });
  let sum = 0;
  nodes.forEach((i, k) => {
    const r = offsets[k]!;
    sum += (byMass ? nb.m[i]! : 1) * (r[0] * r[0] + r[1] * r[1] + r[2] * r[2]);
  });
  if (sum <= 0) return;
  nodes.forEach((i, k) => {
    const r = offsets[k]!;
    const w = (byMass ? nb.m[i]! : 1) / sum;
    nb.push(i, w * (tau[1] * r[2] - tau[2] * r[1]), w * (tau[2] * r[0] - tau[0] * r[2]), w * (tau[0] * r[1] - tau[1] * r[0]));
  });
}
