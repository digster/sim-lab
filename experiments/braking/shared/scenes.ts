// The Braking scenes, each a scripted stop that measures one thing brake
// control changes:
//
//   Straight stop         full pedal from 100 km/h on a chosen road:
//                         the distance, against the best the tyres allow
//   Split-μ stop          the same with the left wheels on ice: how far,
//                         and how much the car turns
//   Brake and swerve      an obstacle in the lane too close to stop for:
//                         full pedal and a lane change round it
//   Repeated stops        130 to 30 km/h ten times over, then 100 to 0:
//                         the discs heat and the pads fade
//
// The pedal goes down over 0.15 s; the driver steers along the scene's
// line by pure pursuit (world.ts) whatever the wheels do.

import { CAR, G } from "./car.ts";
import type { FourWheelCar, Params } from "./fourwheel.ts";
import { peakMu, surface } from "./tyre.ts";
import { Path, type Point, type Scene } from "./world.ts";

export const SCENES = ["Straight stop", "Split-μ stop", "Brake and swerve", "Repeated stops"];

const ICE = "rgba(190, 225, 255, 0.32)";
const SLIPPERY = "rgba(214, 226, 240, 0.16)";
const KMH = 3.6;
const START = 100 / KMH;
const FAST = 130 / KMH;

/**
 * The shortest stop the tyres allow from v (m/s) on a surface: every tyre at
 * its peak grip with the load shared evenly (the peak falls with load, so
 * even sharing is the best case), the rear tyres' 10% more, and rolling
 * resistance and the air's drag at full speed helping all the way. No
 * brake control can beat it.
 */
export function bestStop(road: unknown, v: number): number {
  const s = surface(road);
  const quarter = (CAR.mass * G) / 4;
  const mu = (peakMu(s, quarter) * (2 + 2 * CAR.rearGrip)) / 4;
  const decel = G * (mu + CAR.rolling) + (CAR.drag * v * v) / CAR.mass;
  return (v * v) / (2 * decel);
}

/** The pedal: on from `at` (s), down over 0.15 s. */
function pedal(t: number, at: number): number {
  return Math.max(0, Math.min(1, (t - at) / 0.15));
}

/** A stop's measures: where the pedal went on, where the car stopped. */
function stopMeter() {
  let from: number | null = null;
  let t0 = 0;
  let to: number | null = null;
  let t1 = 0;
  return {
    measure(t: number, car: FourWheelCar, braking: boolean): void {
      if (from === null && braking) {
        from = car.travelled;
        t0 = t;
      }
      if (from !== null && to === null && car.u < 0.05) {
        to = car.travelled;
        t1 = t;
      }
    },
    done: (): boolean => to !== null,
    distance: (): number => (from !== null && to !== null ? to - from : Number.NaN),
    time: (): number => t1 - t0,
  };
}

/** Full pedal from 100 km/h in a straight line. */
function straight(road: unknown): Scene {
  const s = surface(road);
  const line: Point[] = [
    [-40, 0],
    [500, 0],
  ];
  const meter = stopMeter();
  const best = bestStop(road, START);
  return {
    name: "Straight stop",
    start: { x: -30, y: 0, heading: 0, speed: START },
    view: 70,
    centre: [30, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: s.name === "Dry" ? [] : [{ points: [[-40, -4], [500, -4], [500, 4], [-40, 4]], colour: SLIPPERY, label: s.name.toLowerCase() }],
    surfaceAt: () => s,
    grade: 0,
    pedals: (t) => ({ throttle: 0, brake: pedal(t, 0.5) }),
    done: (t) => (meter.done() && t > 1) || t > 60,
    measure(t: number, car: FourWheelCar): void {
      meter.measure(t, car, t >= 0.5);
    },
    notes: () =>
      meter.done()
        ? [`stopped in ${meter.distance().toFixed(1)} m, ${meter.time().toFixed(2)} s`, `the tyres' best: ${best.toFixed(1)} m`]
        : [`the tyres' best: ${best.toFixed(1)} m`],
  };
}

/** Full pedal from 100 km/h with the left wheels on ice and the right on dry tarmac. */
function splitStop(): Scene {
  const dry = surface("Dry");
  const ice = surface("Ice");
  const line: Point[] = [
    [-40, 0],
    [400, 0],
  ];
  const meter = stopMeter();
  let yaw = 0;
  let drift = 0;
  let steer = 0;
  return {
    name: "Split-μ stop",
    start: { x: -30, y: 0, heading: 0, speed: START },
    view: 70,
    centre: [60, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: [{ points: [[-40, 0], [400, 0], [400, 4], [-40, 4]], colour: ICE, label: "ice" }],
    surfaceAt: (_x, y) => (y > 0 ? ice : dry),
    grade: 0,
    pedals: (t) => ({ throttle: 0, brake: pedal(t, 0.5) }),
    done: (t) => (meter.done() && t > 1) || t > 40,
    measure(t: number, car: FourWheelCar): void {
      meter.measure(t, car, t >= 0.5);
      if (t >= 0.5 && !meter.done()) {
        yaw = Math.max(yaw, Math.abs(car.heading));
        drift = Math.max(drift, Math.abs(car.y));
        steer = Math.max(steer, Math.abs(car.steer));
      }
    },
    notes: () =>
      meter.done()
        ? [`stopped in ${meter.distance().toFixed(1)} m`, `turned up to ${((yaw * 180) / Math.PI).toFixed(1)}°, ${drift.toFixed(2)} m off the line, steering ${((steer * 180) / Math.PI).toFixed(1)}°`]
        : [],
  };
}

/** Where the swerve's obstacle stands (m): its near and far faces, and half its width. */
export const OBSTACLE = { near: 36, far: 40, half: 1 };

/**
 * An obstacle 36 m ahead in the lane, at 100 km/h: too close to stop for
 * (the tyres' best on a dry road is 36 m). Full pedal and, at the same
 * moment, a lane change 3.5 m to the left over 30 m. Measured: whether the
 * car clears the obstacle (its body 0.9 m either side of its centre line),
 * and by how much, or the speed it hits at.
 */
function swerve(road: unknown): Scene {
  const s = surface(road);
  const line: Point[] = [];
  for (let x = -40; x < 0; x += 1) line.push([x, 0]);
  for (let x = 0; x <= 30; x += 1) line.push([x, (3.5 * (1 - Math.cos((Math.PI * x) / 30))) / 2]);
  for (let x = 31; x <= 300; x += 1) line.push([x, 3.5]);
  const meter = stopMeter();
  let hit: number | null = null;
  let clearance = Number.POSITIVE_INFINITY;
  const halfLength = CAR.length / 2;
  return {
    name: "Brake and swerve",
    start: { x: -30, y: 0, heading: 0, speed: START },
    view: 70,
    centre: [30, 2],
    path: new Path(line),
    roads: [
      { points: [[-40, 0], [300, 0]], width: 8 },
      { points: [[-40, 3.5], [300, 3.5]], width: 8 },
    ],
    patches: [
      ...(s.name === "Dry" ? [] : [{ points: [[-40, -4], [300, -4], [300, 7.5], [-40, 7.5]] as Point[], colour: SLIPPERY, label: s.name.toLowerCase() }]),
      {
        points: [
          [OBSTACLE.near, -OBSTACLE.half],
          [OBSTACLE.far, -OBSTACLE.half],
          [OBSTACLE.far, OBSTACLE.half],
          [OBSTACLE.near, OBSTACLE.half],
        ],
        colour: "#e0a040",
        label: "",
      },
    ],
    surfaceAt: () => s,
    grade: 0,
    pedals: (_t, car) => ({ throttle: 0, brake: Math.max(0, Math.min(1, car.x / (0.15 * START))) }),
    done: (t) => (meter.done() && t > 2) || t > 60,
    measure(t: number, car: FourWheelCar): void {
      meter.measure(t, car, car.x >= 0);
      // Alongside the obstacle: the car's nearest side against its face.
      if (car.x + halfLength >= OBSTACLE.near && car.x - halfLength <= OBSTACLE.far) {
        const gap = Math.abs(car.y) - CAR.width / 2 - OBSTACLE.half;
        clearance = Math.min(clearance, gap);
        if (gap < 0 && hit === null) hit = Math.hypot(car.u, car.v);
      }
    },
    notes: () => {
      if (!meter.done()) return [];
      const what = hit !== null ? `hit the obstacle at ${(hit * KMH).toFixed(0)} km/h` : Number.isFinite(clearance) ? `cleared the obstacle by ${clearance.toFixed(2)} m` : "stopped short of the obstacle";
      return [what, `stopped in ${meter.distance().toFixed(1)} m`];
    },
  };
}

/** One stop of the repeated ones: from 130 to 30 km/h, its distance and the front discs' temperature after. */
export interface Stop {
  distance: number;
  temperature: number;
}

/**
 * Ten stops from 130 to 30 km/h, full pedal, each followed by full
 * throttle back to 130 km/h (about 12 s a round: as much heat as a hard
 * mountain descent), then one from 100 km/h to rest, to set against the
 * cold straight stop: the kind of test magazines use for fade. Each stop's
 * distance and the front discs' temperature are kept. `temperature` reads
 * the brakes.
 */
function repeated(road: unknown, temperature: () => number): Scene {
  const s = surface(road);
  const line: Point[] = [
    [-40, 0],
    [4000, 0],
  ];
  const stops: Stop[] = [];
  let braking = true;
  let final = false;
  let from = 0;
  let last: number | null = null;
  const meter = stopMeter();
  return {
    name: "Repeated stops",
    start: { x: -30, y: 0, heading: 0, speed: FAST },
    view: 80,
    centre: [600, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: [],
    surfaceAt: () => s,
    grade: 0,
    pedals: (t, car) => {
      if (t < 0.5) return { throttle: 0, brake: 0 };
      if (final) return { throttle: 0, brake: 1 };
      if (braking && car.u < 30 / KMH) {
        stops.push({ distance: car.travelled - from, temperature: temperature() });
        braking = false;
      } else if (!braking && car.u >= (stops.length >= 10 ? START : FAST)) {
        // Back at speed: the next stop, or after ten the last, to rest.
        braking = true;
        final = stops.length >= 10;
        from = car.travelled;
      }
      return braking ? { throttle: 0, brake: 1 } : { throttle: 1, brake: 0 };
    },
    done: (t) => meter.done() || t > 200,
    measure(t: number, car: FourWheelCar): void {
      if (t >= 0.5 && stops.length === 0 && from === 0) from = car.travelled;
      if (final) {
        meter.measure(t, car, true);
        if (meter.done() && last === null) last = temperature();
      }
    },
    notes: () => {
      if (stops.length === 0) return ["10 stops from 130 to 30 km/h, then 100 to 0"];
      const first = stops[0]!;
      const latest = stops[stops.length - 1]!;
      const lines = [`stop 1: ${first.distance.toFixed(1)} m; stop ${stops.length}: ${latest.distance.toFixed(1)} m (front discs ${Math.round(latest.temperature)} °C)`];
      if (meter.done()) lines.push(`then 100 to 0 km/h in ${meter.distance().toFixed(1)} m, discs at ${Math.round(last ?? 0)} °C`);
      return lines;
    },
  };
}

/** The brakes' state a scene can read (the repeated stops read the front discs' temperature). */
export interface Brakes {
  temperature: number[];
}

export function sceneFor(params: Params, brakes: Brakes): Scene {
  const front = (): number => (brakes.temperature[0]! + brakes.temperature[1]!) / 2;
  switch (params.scene) {
    case "Split-μ stop":
      return splitStop();
    case "Brake and swerve":
      return swerve(params.surface);
    case "Repeated stops":
      return repeated(params.surface, front);
    default:
      return straight(params.surface);
  }
}
