// The car's body as nodes and beams: a 3D frame of eleven cross-sections
// from tail to nose, each a floor pair and a belt-line pair of nodes, with a
// roof pair over the four cabin sections; beams along each edge, across
// each section, and crossed diagonally in every face, so every bay is a
// braced box. Ahead of the front axle and behind the rear one the beams are
// weaker (the crumple zones), the cabin's stronger. Faces of the skin are
// quads of these nodes, drawn as the frame moves.
//
// The car's own axes: x forward, y up, z to the right; built with its nose
// along +x, the ground at y = 0.

import { NodeBeam, type BeamSpec, type V3 } from "./nodebeam.ts";

/** The cross-sections along the car (m from its middle), and the four that carry the roof. */
export const COLUMNS = [-2.2, -1.8, -1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35, 1.8, 2.2];
const ROOFED = [-0.9, -0.45, 0, 0.45];
/** Heights (m above the ground) and half-widths of the floor, belt line and roof. */
export const FLOOR = { y: 0.36, z: 0.75 };
export const BELT = { y: 0.86, z: 0.78 };
const ROOF = { y: 1.36, z: 0.62 };
/** Where the axles are (m along). */
export const AXLES = { front: 1.35, rear: -1.35 };

/** Beam numbers by zone (BeamNG's units: N/m, N s/m, N). */
export const SPECS: Record<"cabin" | "crumple" | "roof", BeamSpec> = {
  cabin: { spring: 6e6, damp: 300, deform: 250000, strength: 600000 },
  crumple: { spring: 3e6, damp: 200, deform: 45000, strength: 150000 },
  roof: { spring: 4e6, damp: 250, deform: 120000, strength: 400000 },
};

export type Part = "body" | "glass" | "under";

/** The body as built: its nodes by place, the skin's quads, and which nodes are the cabin's. */
export interface Body {
  /** [column][0 left, 1 right]. */
  floor: [number, number][];
  belt: [number, number][];
  roof: ([number, number] | null)[];
  faces: { q: [number, number, number, number]; part: Part }[];
  cabin: number[];
  nodes: number[];
}

/** A place in the car's axes, moved to where the car is built (heading 0: its axes are the world's, offset). */
export type Place = (p: V3) => V3;

/** Builds the body into nb; `mass` is spread over its nodes, `engine` more on the front floor. */
export function buildBody(nb: NodeBeam, place: Place, mass: number, engine = 150): Body {
  const floor: [number, number][] = [];
  const belt: [number, number][] = [];
  const roof: ([number, number] | null)[] = [];
  const nodes: number[] = [];
  const add = (p: V3): number => {
    const i = nb.node(place(p), 1, 0.6);
    nodes.push(i);
    return i;
  };
  for (const x of COLUMNS) {
    const end = Math.abs(x) > 2;
    const beltY = end ? BELT.y - 0.12 : BELT.y;
    floor.push([add([x, FLOOR.y, -FLOOR.z]), add([x, FLOOR.y, FLOOR.z])]);
    belt.push([add([x, beltY, -BELT.z]), add([x, beltY, BELT.z])]);
    roof.push(ROOFED.includes(x) ? [add([x, ROOF.y, -ROOF.z]), add([x, ROOF.y, ROOF.z])] : null);
  }
  const zone = (x: number): BeamSpec => (x > AXLES.front || x < AXLES.rear ? SPECS.crumple : SPECS.cabin);
  const join = (i: number, j: number, spec: BeamSpec): void => {
    nb.beam(i, j, spec);
  };
  /** A braced quad: its four edges are added by the caller; this adds both diagonals. */
  const cross = (q: [number, number, number, number], spec: BeamSpec): void => {
    join(q[0], q[2], spec);
    join(q[1], q[3], spec);
  };
  const faces: Body["faces"] = [];
  for (let c = 0; c < COLUMNS.length; c++) {
    const spec = zone(COLUMNS[c]!);
    const [fl, fr] = floor[c]!;
    const [bl, br] = belt[c]!;
    // The cross-section: its four edges and both diagonals.
    join(fl, fr, spec);
    join(bl, br, spec);
    join(fl, bl, spec);
    join(fr, br, spec);
    cross([fl, fr, br, bl], spec);
    const top = roof[c];
    if (top) {
      join(top[0], top[1], SPECS.roof);
      join(bl, top[0], SPECS.roof);
      join(br, top[1], SPECS.roof);
      cross([bl, br, top[1], top[0]], SPECS.roof);
    }
    if (c + 1 < COLUMNS.length) {
      const s = zone((COLUMNS[c]! + COLUMNS[c + 1]!) / 2);
      const [gl, gr] = floor[c + 1]!;
      const [hl, hr] = belt[c + 1]!;
      // Along the four edges, and crossed in the floor, the top and both sides.
      join(fl, gl, s);
      join(fr, gr, s);
      join(bl, hl, s);
      join(br, hr, s);
      cross([fl, gl, gr, fr], s);
      cross([bl, hl, hr, br], s);
      cross([fl, gl, hl, bl], s);
      cross([fr, gr, hr, br], s);
      faces.push({ q: [fl, gl, hl, bl], part: "body" }, { q: [fr, br, hr, gr], part: "body" }, { q: [fl, fr, gr, gl], part: "under" });
      const next = roof[c + 1];
      if (top && next) {
        join(top[0], next[0], SPECS.roof);
        join(top[1], next[1], SPECS.roof);
        cross([top[0], next[0], next[1], top[1]], SPECS.roof);
        cross([bl, hl, next[0], top[0]], SPECS.roof);
        cross([br, hr, next[1], top[1]], SPECS.roof);
        faces.push({ q: [top[0], top[1], next[1], next[0]], part: "body" });
        faces.push({ q: [bl, hl, next[0], top[0]], part: "glass" }, { q: [br, top[1], next[1], hr], part: "glass" });
      } else if (!top && !next) {
        // The bonnet and the boot lid.
        faces.push({ q: [bl, br, hr, hl], part: "body" });
      }
    }
  }
  // The windscreen and the rear window: from the roof's ends to the belt
  // line one section further out, with the side windows' triangles.
  const first = roof.findIndex((r) => r !== null);
  const last = roof.length - 1 - [...roof].reverse().findIndex((r) => r !== null);
  for (const [r, out, between] of [
    [last, last + 2, last + 1],
    [first, first - 2, first - 1],
  ] as const) {
    const top = roof[r]!;
    const [ol, or] = belt[out]!;
    const [ml, mr] = belt[between]!;
    join(top[0], ol, SPECS.roof);
    join(top[1], or, SPECS.roof);
    join(top[0], ml, SPECS.roof);
    join(top[1], mr, SPECS.roof);
    cross([top[0], top[1], or, ol], SPECS.roof);
    faces.push({ q: [top[0], ol, or, top[1]], part: "glass" });
    const [bl, br] = belt[r]!;
    faces.push({ q: [bl, ml, ol, top[0]], part: "glass" }, { q: [br, top[1], or, mr], part: "glass" });
  }
  // The nose and the tail.
  for (const c of [0, COLUMNS.length - 1]) {
    const [fl, fr] = floor[c]!;
    const [bl, br] = belt[c]!;
    faces.push({ q: [fl, fr, br, bl], part: "body" });
  }
  // Mass: spread evenly, the engine's over the four nodes of the front axle's section and the one ahead.
  const each = (mass - engine) / nodes.length;
  for (const i of nodes) nb.setMass(i, each);
  const front = COLUMNS.indexOf(AXLES.front);
  for (const c of [front, front + 1]) for (const i of [...floor[c]!, ...belt[c]!]) nb.setMass(i, each + engine / 8);
  const cabin = COLUMNS.flatMap((x, c) => (x > AXLES.rear && x < AXLES.front ? [...floor[c]!, ...belt[c]!, ...(roof[c] ?? [])] : []));
  return { floor, belt, roof, faces, cabin, nodes };
}

/** The car's frame from its body: centre of mass, velocity, and its forward, up and right axes. */
export function frameOf(nb: NodeBeam, body: Body): { centre: V3; velocity: V3; forward: V3; up: V3; right: V3 } {
  let m = 0;
  const centre: V3 = [0, 0, 0];
  const velocity: V3 = [0, 0, 0];
  for (const i of body.nodes) {
    const w = nb.m[i]!;
    m += w;
    for (let d = 0; d < 3; d++) {
      centre[d] = centre[d]! + w * nb.x[3 * i + d]!;
      velocity[d] = velocity[d]! + w * nb.v[3 * i + d]!;
    }
  }
  for (let d = 0; d < 3; d++) {
    centre[d] = centre[d]! / m;
    velocity[d] = velocity[d]! / m;
  }
  const mean = (list: number[]): V3 => {
    const s: V3 = [0, 0, 0];
    for (const i of list) for (let d = 0; d < 3; d++) s[d] = s[d]! + nb.x[3 * i + d]! / list.length;
    return s;
  };
  const cabinSections = [3, 4, 5, 6];
  const back = mean(body.floor[2]!.concat(body.belt[2]!));
  const front = mean(body.floor[8]!.concat(body.belt[8]!));
  const low = mean(cabinSections.flatMap((c) => body.floor[c]!));
  const high = mean(cabinSections.flatMap((c) => body.belt[c]!));
  const forward = unit([front[0] - back[0], front[1] - back[1], front[2] - back[2]]);
  const rough = unit([high[0] - low[0], high[1] - low[1], high[2] - low[2]]);
  const right = unit(crossV(forward, rough));
  const up = crossV(right, forward);
  return { centre, velocity, forward, up, right };
}

export function unit(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function crossV(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function dotV(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
