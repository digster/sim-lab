// The Drive Layouts scenes, each a scripted run that measures one thing the
// layout changes:
//
//   Launch               full throttle from rest on a chosen surface: 0–50
//                        and 0–100 km/h, and the grip-limited acceleration
//   Hill start on snow   pulling away up a 14% slope of packed snow
//   Power in a corner    a steady circle, then the steering held and full
//                        throttle: does the car run wide or tighten?
//   Lift-off in a corner the same circle nearer the limit, then the throttle
//                        shut: the load moves forwards and the car tucks in
//   Circuit              a lap of a small circuit at a planned speed
//
// Every scene drives the same car, so the layouts can be compared in the
// same conditions; the surface, the weight distribution and traction
// control are parameters.

import { CAR, G } from "./car.ts";
import type { FourWheelCar, Params } from "./fourwheel.ts";
import { surface } from "./tyre.ts";
import { bend, Path, type Point, type Scene } from "./world.ts";

export const SCENES = ["Launch", "Hill start on snow", "Power in a corner", "Lift-off in a corner", "Circuit"];

const SNOW = "rgba(214, 226, 240, 0.16)";
const KMH = 3.6;

/** Throttle that holds a speed (a little proportional control around a cruising share). */
function hold(target: number, u: number): { throttle: number; brake: number } {
  const e = target - u;
  return { throttle: Math.max(0, Math.min(1, 0.2 + 0.6 * e)), brake: e < -1.5 ? Math.min(1, -0.2 * e) : 0 };
}

/**
 * Full throttle from rest after a second on the brakes, to 100 km/h (or
 * 30 s), then braking to a stop. Measured: the times to 50 and 100 km/h,
 * and the mean acceleration from 10 to 30 km/h, where the tyres limit it on
 * every surface but the driest (the engine, through the converter, can give
 * about 1 g there).
 */
function launch(road: unknown): Scene {
  const s = surface(road);
  const line: Point[] = [
    [-20, 0],
    [1100, 0],
  ];
  let t10: number | null = null;
  let t30: number | null = null;
  let t50: number | null = null;
  let t100: number | null = null;
  let stop = false;
  return {
    name: "Launch",
    start: { x: 0, y: 0, heading: 0, speed: 0 },
    view: 70,
    centre: [120, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: s.name === "Dry" ? [] : [{ points: [[-20, -4], [1100, -4], [1100, 4], [-20, 4]], colour: SNOW, label: s.name.toLowerCase() }],
    surfaceAt: () => s,
    grade: 0,
    pedals: (t, car) => {
      if (t < 1) return { throttle: 0, brake: 1 };
      if (!stop && (car.u >= 100 / KMH || t > 31)) stop = true;
      return stop ? { throttle: 0, brake: 0.6 } : { throttle: 1, brake: 0 };
    },
    done: (t, car) => (stop && car.u < 0.3) || t > 80,
    measure(t: number, car: FourWheelCar): void {
      const v = car.u * KMH;
      if (t10 === null && v >= 10) t10 = t;
      if (t30 === null && v >= 30) t30 = t;
      if (t50 === null && v >= 50) t50 = t - 1;
      if (t100 === null && v >= 100) t100 = t - 1;
    },
    notes: () => {
      if (t30 === null || t10 === null) return [];
      const grip = (20 / KMH / (t30 - t10) / G).toFixed(2);
      // Times as they come; "not in 30 s" once the run has given up.
      const time = (t: number | null): string => (t !== null ? `${t.toFixed(2)} s` : stop ? "not in 30 s" : "…");
      return [`0–50 ${time(t50)}, 0–100 ${time(t100)}`, `10–30 km/h at ${grip} g`];
    },
  };
}

/**
 * A hill start: 14% of packed snow, from rest, a second on the brakes, then
 * full throttle. Climbing moves load off the front axle (the slope tips the
 * weight back), so the front-driven car has the least grip where it needs
 * it most. Measured: the time to climb 50 m, or how far it got in 25 s.
 */
function hill(): Scene {
  const s = surface("Snow");
  const line: Point[] = [
    [-30, 0],
    [120, 0],
  ];
  let t50: number | null = null;
  let best = 0;
  let worst = 0;
  let over = false;
  return {
    name: "Hill start on snow",
    start: { x: 0, y: 0, heading: 0, speed: 0 },
    view: 50,
    centre: [30, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: [{ points: [[-30, -4], [120, -4], [120, 4], [-30, 4]], colour: SNOW, label: "snow, 14% up" }],
    surfaceAt: () => s,
    grade: 0.14,
    pedals: (t) => (t < 1 ? { throttle: 0, brake: 1 } : t50 !== null || t > 25 ? { throttle: 0, brake: 1 } : { throttle: 1, brake: 0 }),
    done: (t, car) => (t50 !== null && Math.abs(car.u) < 0.3) || t > 27,
    measure(t: number, car: FourWheelCar): void {
      best = Math.max(best, car.x);
      worst = Math.min(worst, car.x);
      if (t50 === null && car.x >= 50) t50 = t - 1;
      if (t > 25) over = true;
    },
    notes: () => {
      if (t50 !== null) return [`climbed 50 m in ${t50.toFixed(1)} s`];
      if (!over) return [];
      return best > 1 ? [`got ${best.toFixed(1)} m up in 24 s`] : [`could not climb: slid ${(-worst).toFixed(1)} m back`];
    },
  };
}

/** A lead-in and then two laps of a circle turning left (centre (0, r)). */
function circle(r: number): Point[] {
  return bend(40, r, 4 * Math.PI, 0);
}

/**
 * A steady circle of 20 m, then the steering held where it is and the
 * throttle changed: `lateral` is the share of the road's grip used before
 * the change, `after` the throttle after it. Measured: how much of what the
 * steering asks for (a neutral car's yaw rate, v tan δ / L) the car turns,
 * before and 1.5 s after the change (below 100% it runs wider than the
 * steering asks, above it turns tighter), how far outside (+) or inside (−)
 * the circle it then is, and whether it spun. This car, like most,
 * understeers more the faster it goes, so speeding up alone lowers the
 * share a little whatever the layout.
 */
function corner(road: unknown, name: string, lateral: number, after: number): Scene {
  const s = surface(road);
  const r = 20;
  const speed = Math.sqrt(lateral * s.mu * G * r);
  const line = circle(r);
  const change = 9;
  let held: number | null = null;
  let before = 0;
  let later: { share: number; offset: number } | null = null;
  let offset0 = 0;
  let slip = 0;
  /** The yaw rate as a share of a neutral car's for the steering. */
  const share = (car: FourWheelCar): number => (car.r * CAR.wheelbase) / Math.max(1e-3, car.u * Math.tan(car.steer));
  const offset = (car: FourWheelCar): number => Math.hypot(car.x, car.y - r) - r;
  return {
    name,
    start: { x: -40, y: 0, heading: 0, speed },
    view: 70,
    centre: [0, r],
    path: new Path(line),
    roads: [{ points: line, width: 9 }],
    patches: s.name === "Dry" ? [] : [{ points: Array.from({ length: 48 }, (_, i): Point => [(r + 6) * Math.sin((2 * Math.PI * i) / 48), r - (r + 6) * Math.cos((2 * Math.PI * i) / 48)]), colour: SNOW, label: "" }],
    surfaceAt: () => s,
    grade: 0,
    steer: (t, car) => {
      if (t < change) return undefined;
      held ??= car.steer;
      return held;
    },
    pedals: (t, car) => (t < change ? hold(speed, car.u) : { throttle: after, brake: 0 }),
    done: (t) => t > change + 3,
    measure(t: number, car: FourWheelCar): void {
      if (t < change) {
        // Averaged over the last half second before the change.
        if (t > change - 0.5) before += (share(car) - before) * Math.min(1, 0.001 / 0.1);
        else before = share(car);
        offset0 = offset(car);
      } else {
        slip = Math.max(slip, Math.abs(Math.atan2(car.v, Math.max(Math.abs(car.u), 0.1))));
        if (later === null && t >= change + 1.5) later = { share: share(car), offset: offset(car) - offset0 };
      }
    },
    notes: () => {
      if (later === null) return [`circling at ${(speed * KMH).toFixed(0)} km/h`];
      const moved = later.offset >= 0 ? `${later.offset.toFixed(1)} m wide` : `${(-later.offset).toFixed(1)} m inside`;
      const spun = (slip * 180) / Math.PI > 25;
      return [
        `turns ${Math.round(before * 100)}% → ${Math.round(later.share * 100)}% of what the steering asks`,
        spun ? `spun (sideslip ${((slip * 180) / Math.PI).toFixed(0)}°)` : `${moved} of the circle 1.5 s on`,
      ];
    },
  };
}

/** Catmull-Rom spline through closed control points, about 1 m apart. */
function spline(control: Point[]): Point[] {
  const out: Point[] = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n]!;
    const p1 = control[i]!;
    const p2 = control[(i + 1) % n]!;
    const p3 = control[(i + 2) % n]!;
    const steps = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** Curvature (1/m) at each point of a closed polyline, from its neighbours 2 points away. */
function curvatures(points: Point[]): number[] {
  const n = points.length;
  return points.map((_, i) => {
    const [ax, ay] = points[(i - 2 + n) % n]!;
    const [bx, by] = points[i]!;
    const [cx, cy] = points[(i + 2) % n]!;
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    const d = Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) * Math.hypot(cx - ax, cy - ay);
    return d > 1e-9 ? Math.abs((2 * cross) / d) : 0;
  });
}

/**
 * The speed to drive at each point of a closed loop: the corner limits (at
 * `lateral`), then a forward pass for acceleration and a backward one for
 * braking, each with the grip left over from cornering (a friction
 * ellipse), as Vehicle Handling's planner.
 */
function plan(points: Point[], lateral: number, braking: number, accel: number, top: number): number[] {
  const n = points.length;
  const k = curvatures(points);
  const gap = points.map((p, i) => Math.hypot(points[(i + 1) % n]![0] - p[0], points[(i + 1) % n]![1] - p[1]));
  const v = k.map((c) => Math.min(top, Math.sqrt(lateral / Math.max(c, 1e-6))));
  const left = (limit: number, u: number, c: number): number => limit * Math.sqrt(Math.max(0, 1 - ((u * u * c) / lateral) ** 2));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const j = (i - 1 + n) % n;
      v[i] = Math.min(v[i]!, Math.sqrt(v[j]! ** 2 + 2 * left(accel, v[j]!, k[j]!) * gap[j]!));
    }
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      v[i] = Math.min(v[i]!, Math.sqrt(v[j]! ** 2 + 2 * left(braking, v[j]!, k[j]!) * gap[i]!));
    }
  }
  return v;
}

/**
 * A lap of a small circuit (Vehicle Handling's: a hairpin, a sweeper and an
 * S-bend, about 700 m), driven at a speed planned for the surface's grip,
 * the throttle squeezed out of each corner as the grip allows. The first
 * lap is from a rolling start; the second is timed.
 */
function circuit(road: unknown): Scene {
  const s = surface(road);
  const control: Point[] = [
    [0, 0],
    [80, 0],
    [130, 10],
    [150, 50],
    [120, 85],
    [80, 75],
    [55, 95],
    [70, 130],
    [30, 150],
    [-30, 130],
    [-60, 90],
    [-55, 40],
    [-40, 10],
  ];
  const loop = spline(control);
  const speeds = plan(loop, 0.8 * s.mu * G, 0.6 * s.mu * G, 0.5 * s.mu * G, 45);
  const lap = new Path([...loop, loop[0]!]).length;
  // Two laps and a little more, end to end, so distances along it count up.
  const line: Point[] = [...loop, ...loop, ...loop.slice(0, 60)];
  const path = new Path(line);
  const speedAt = (along: number): number => {
    const d = ((along % lap) + lap) % lap;
    return speeds[Math.min(speeds.length - 1, Math.floor((d / lap) * speeds.length))]!;
  };
  let first: number | null = null;
  let second: number | null = null;
  let wide = 0;
  return {
    name: "Circuit",
    start: { x: 0, y: 0, heading: 0, speed: Math.min(12, speeds[0]!) },
    view: 110,
    centre: [45, 75],
    path,
    roads: [{ points: [...loop, loop[0]!, loop[1]!], width: 10 }],
    patches: [],
    surfaceAt: () => s,
    grade: 0,
    pedals: (_t, car, along) => {
      if (Number.isNaN(along) || second !== null) return { throttle: 0, brake: second !== null ? 0.5 : 0 };
      // The slowest of what the plan wants over the next half second. The
      // throttle is squeezed as the road allows: none while the tyres are
      // busy turning at 60% of the grip or more (a friction ellipse for
      // the rest), and never more than 1.2 × μ of it. A driver who floors
      // it out of corners on snow spins the rear-driven cars (a tyre
      // spinning at its peak slip has almost no grip left sideways).
      const preview = Math.min(speedAt(along + 2), speedAt(along + 2 + 0.5 * car.u));
      const e = preview - car.u;
      const room = Math.sqrt(Math.max(0, 1 - (Math.abs(car.ay) / (0.6 * s.mu * G)) ** 2));
      return { throttle: e > 0 ? Math.min(1.2 * s.mu, room, 0.3 + 1.5 * e) : 0, brake: e < -0.3 ? Math.min(1, -0.5 * e) : 0 };
    },
    done: (t, car) => (second !== null && car.u < 0.3) || t > 300,
    measure(t: number, car: FourWheelCar, along: number): void {
      if (Number.isNaN(along)) return;
      if (first === null && along >= lap) first = t;
      if (second === null && first !== null && along >= 2 * lap) second = t;
      if (first !== null && second === null) {
        const [px, py] = path.at(along);
        const [qx, qy] = path.at(along + 1);
        const len = Math.hypot(qx - px, qy - py) || 1;
        wide = Math.max(wide, Math.abs(((qx - px) * (car.y - py) - (qy - py) * (car.x - px)) / len));
      }
    },
    notes: () => {
      if (second === null || first === null) return [];
      return [`lap ${(second - first).toFixed(2)} s`, `off the line by up to ${wide.toFixed(1)} m`];
    },
  };
}

export function sceneFor(params: Params): Scene {
  switch (params.scene) {
    case "Hill start on snow":
      return hill();
    case "Power in a corner":
      return corner(params.surface, "Power in a corner", 0.6, 1);
    case "Lift-off in a corner":
      return corner(params.surface, "Lift-off in a corner", 0.9, 0);
    case "Circuit":
      return circuit(params.surface);
    default:
      return launch(params.surface);
  }
}
