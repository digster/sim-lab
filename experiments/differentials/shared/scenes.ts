// The Differentials scenes: where a differential matters.
//
// - Split-μ launch: the left lane is ice, the right dry tarmac, the car
//   straddling the line, so its left wheels are on ice. The throttle set
//   (the Throttle parameter) from rest for eight seconds; measured: the
//   speed and distance after five, and how far the car yawed.
// - Tight turn: full lock at walking pace (see tightTurn).
// - Hairpin exit: a 14 m hairpin entered at 0.8 of the grip (38 km/h dry),
//   the throttle set from the apex; the inside rear wheel is light.
//   Measured: the speed 40 m after the hairpin, how wide the car ran on the
//   way out, and how fast the inside rear wheel spun.
//
// The throttle is the driver's, held (no traction control): at full
// throttle this car's 150 kW, doubled by the converter at the launch,
// spins any rear wheel whatever the differential does.

import type { FourWheelCar, Params } from "./fourwheel.ts";
import { surface } from "./tyre.ts";
import { bend, Path, type Point, type Scene } from "./world.ts";

export const SCENES = ["Split-μ launch", "Tight turn", "Hairpin exit"] as const;

const ICE = "rgba(180, 220, 255, 0.28)";

function splitLaunch(throttle: number): Scene {
  const dry = surface("Dry");
  const ice = surface("Ice");
  const line: Point[] = [
    [-20, 0],
    [400, 0],
  ];
  let at5: { speed: number; distance: number } | null = null;
  let heading = 0;
  let spinL = 0;
  let spinR = 0;
  return {
    name: "Split-μ launch",
    start: { x: 0, y: 0, heading: 0, speed: 0 },
    view: 60,
    centre: [100, 0],
    path: new Path(line),
    roads: [{ points: line, width: 8 }],
    patches: [
      {
        points: [
          [-20, 0],
          [400, 0],
          [400, 4],
          [-20, 4],
        ],
        colour: ICE,
        label: "ice",
      },
    ],
    surfaceAt: (_x, y) => (y > 0 ? ice : dry),
    grade: 0,
    pedals: (t) => (t < 1 ? { throttle: 0, brake: 1 } : t < 9 ? { throttle, brake: 0 } : { throttle: 0, brake: 0.6 }),
    done: (t, car) => t > 9 && car.u < 0.3,
    measure(t: number, car: FourWheelCar): void {
      if (t > 1 && t < 9) heading = Math.max(heading, Math.abs(car.heading));
      if (t > 1 && t <= 6) {
        spinL = Math.max(spinL, car.wheels[2]!.omega * 0.31 - car.u);
        spinR = Math.max(spinR, car.wheels[3]!.omega * 0.31 - car.u);
      }
      if (at5 === null && t >= 6) at5 = { speed: car.u, distance: car.x };
    },
    notes: () =>
      at5
        ? [
            `5 s after the launch: ${(at5.speed * 3.6).toFixed(0)} km/h, ${at5.distance.toFixed(0)} m`,
            `yawed ${((heading * 180) / Math.PI).toFixed(1)}°; rear wheels spun ${(spinL * 3.6).toFixed(0)} / ${(spinR * 3.6).toFixed(0)} km/h faster than the car`,
          ]
        : [],
  };
}

function hairpin(road: unknown, throttle: number): Scene {
  const s = surface(road);
  const r = 14;
  const line = bend(60, r, Math.PI, 160);
  const apex = 60 + (r * Math.PI) / 2;
  // In at 0.8 of the surface's grip, so the inside rear wheel is light.
  const entry = Math.sqrt(0.8 * s.mu * 9.81 * r);
  const exit = 60 + r * Math.PI + 40;
  let exitSpeed: number | null = null;
  let wide = 0;
  let inside = 0;
  return {
    name: "Hairpin exit",
    start: { x: -55, y: 0, heading: 0, speed: entry },
    view: 70,
    centre: [0, r],
    path: new Path(line),
    roads: [{ points: line, width: 9 }],
    patches: [],
    surfaceAt: () => s,
    grade: 0,
    pedals: (_t, car, along) => {
      if (along < apex) return { throttle: Math.max(0, Math.min(1, 0.3 * (entry - car.u))), brake: 0 };
      if (along < exit + 40) return { throttle, brake: 0 };
      return { throttle: 0, brake: 0.6 };
    },
    done: (t, car, along) => (along > exit + 40 && car.u < 0.3) || t > 40,
    measure(_t: number, car: FourWheelCar, along: number): void {
      if (along > apex && along < exit) {
        // How far outside the line the car runs (the line turns left).
        const path = new Path(line);
        const [px, py] = path.at(along);
        const [qx, qy] = path.at(along + 1);
        const len = Math.hypot(qx - px, qy - py) || 1;
        const across = ((qx - px) * (car.y - py) - (qy - py) * (car.x - px)) / len;
        wide = Math.max(wide, -across);
        inside = Math.max(inside, car.wheels[2]!.omega * 0.31 - Math.hypot(car.u, car.v));
      }
      if (exitSpeed === null && along >= exit) exitSpeed = car.u;
    },
    notes: () =>
      exitSpeed !== null
        ? [`40 m after the hairpin: ${(exitSpeed * 3.6).toFixed(1)} km/h`, `ran ${wide.toFixed(2)} m wide; inside rear spun up to ${(inside * 3.6).toFixed(0)} km/h`]
        : [],
  };
}

/**
 * A tight turn at walking pace: full lock held (30°) and 8 km/h, for 20 s.
 * The outside rear wheel must travel further than the inside one; an open
 * differential lets it, a locked one does not, so its tyres scrub and wind
 * the axle up, and the car turns a wider circle. Measured: the circle's
 * radius (speed over yaw rate) against the geometry's, and the difference
 * in the rear wheels' torques.
 */
function tightTurn(road: unknown): Scene {
  const s = surface(road);
  const lock = (30 * Math.PI) / 180;
  const circle: Point[] = Array.from({ length: 200 }, (_, i): Point => {
    const a = (2 * Math.PI * i) / 199;
    return [6 * Math.sin(a), 6 - 6 * Math.cos(a)];
  });
  let radius = 0;
  let windup = 0;
  let samples = 0;
  return {
    name: "Tight turn",
    start: { x: 0, y: 0, heading: 0, speed: 2.2 },
    view: 30,
    centre: [0, 6],
    path: new Path(circle),
    roads: [],
    patches: [
      {
        points: Array.from({ length: 64 }, (_, i): Point => [12 * Math.cos((2 * Math.PI * i) / 64), 6 + 12 * Math.sin((2 * Math.PI * i) / 64)]),
        colour: "rgba(42, 47, 56, 0.9)",
        label: "",
      },
    ],
    surfaceAt: () => s,
    grade: 0,
    steer: () => lock,
    pedals: (_t, car) => ({ throttle: Math.max(0, Math.min(1, 0.15 + 0.6 * (2.2 - car.u))), brake: 0 }),
    done: (t) => t > 20,
    measure(t: number, car: FourWheelCar): void {
      if (t < 8) return;
      samples++;
      radius += (Math.hypot(car.u, car.v) / Math.max(Math.abs(car.r), 1e-6) - radius) / samples;
      windup += (Math.abs(car.wheels[3]!.drive - car.wheels[2]!.drive) - windup) / samples;
    },
    notes: () => {
      if (samples === 0) return [];
      // The geometry's circle for the centre of gravity at this lock.
      const rear = 2.6 / Math.tan(lock);
      const ideal = Math.hypot(rear, 1.35);
      return [`circle ${radius.toFixed(2)} m (geometry: ${ideal.toFixed(2)} m)`, `rear wheels' torques differ by ${Math.round(windup)} N m`];
    },
  };
}

export function sceneFor(params: Params): Scene {
  if (params.scene === "Tight turn") return tightTurn(params.surface);
  const throttle = (typeof params.throttle === "number" ? params.throttle : 35) / 100;
  return params.scene === "Hairpin exit" ? hairpin(params.surface, throttle) : splitLaunch(throttle);
}
