// The speed profile and lap time of a line: the shared solver every Racing
// Line algorithm is judged by (and the minimum-lap-time one optimises).
//
// The car: 1400 kg, 150 kW, tyres gripping at μ times the load, the air's
// drag, and optionally downforce, which adds load (and so grip) as the
// square of the speed. Its grip is an ellipse: the sideways acceleration
// v² κ and the acceleration along the line share it,
//
//     (a_lat / a_max)² + (a_lon / a_max)² ≤ 1,   a_max = μ (g + D v² / m)
//
// and accelerating is also limited by the engine's power, P / (m v), less
// the drag. The solver:
//
//   1. each point's corner limit: the speed at which v² κ = a_max(v)
//   2. forwards round the lap (twice, so the start sees the end): from each
//      point's speed, the most the car can reach at the next with the grip
//      the corner leaves for accelerating, and the power
//   3. backwards (twice): the most it can have and still slow to the next
//      point's speed with the grip left for braking
//
// The lap time is the sum of each step's length over its mean speed.

import { curvatures, type Point } from "./track.ts";

export const G = 9.81;

export interface CarModel {
  mass: number;
  power: number;
  mu: number;
  /** Air drag ½ ρ Cd A (kg/m), downforce ½ ρ Cl A (kg/m). */
  drag: number;
  downforce: number;
}

export const ROAD_CAR: CarModel = { mass: 1400, power: 150000, mu: 1.0, drag: 0.42, downforce: 0 };

/** The car with a downforce setting: none, a road car's spoilers, a race car's wings. */
export function carFor(downforce: unknown): CarModel {
  const d = downforce === "Race car wings" ? 1.6 : downforce === "Road car spoilers" ? 0.15 : 0;
  return { ...ROAD_CAR, downforce: d };
}

/** The grip's limit (m/s²) at a speed. */
export function gripAt(car: CarModel, v: number): number {
  return car.mu * (G + (car.downforce * v * v) / car.mass);
}

export interface Profile {
  /** Speed at each point (m/s), the lap time (s), the curvature at each point (1/m). */
  speed: number[];
  time: number;
  curvature: number[];
  /** Distance from each point to the next (m). */
  step: number[];
}

/** The speed at which a corner of curvature κ uses all the grip: v² κ = μ (g + D v² / m). */
function cornerSpeed(car: CarModel, k: number): number {
  const top = 120;
  const room = Math.abs(k) - (car.mu * car.downforce) / car.mass;
  if (room <= 0) return top;
  return Math.min(top, Math.sqrt((car.mu * G) / room));
}

export function profile(points: Point[], car: CarModel): Profile {
  const n = points.length;
  const curvature = curvatures(points);
  const step = points.map((a, i) => {
    const b = points[(i + 1) % n]!;
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const v = curvature.map((k) => cornerSpeed(car, k));
  // What is left of the grip, along the line, at a speed through a curvature.
  const left = (u: number, k: number): number => {
    const a = gripAt(car, u);
    const lat = u * u * Math.abs(k);
    return a * Math.sqrt(Math.max(0, 1 - (lat / a) ** 2));
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const u = v[i]!;
      const power = car.power / (car.mass * Math.max(u, 1)) - (car.drag * u * u) / car.mass;
      const accel = Math.max(0, Math.min(left(u, curvature[i]!), power));
      v[j] = Math.min(v[j]!, Math.sqrt(u * u + 2 * accel * step[i]!));
    }
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      const u = v[j]!;
      const brake = left(u, curvature[j]!) + (car.drag * u * u) / car.mass;
      v[i] = Math.min(v[i]!, Math.sqrt(u * u + 2 * brake * step[i]!));
    }
  }
  let time = 0;
  for (let i = 0; i < n; i++) time += step[i]! / ((v[i]! + v[(i + 1) % n]!) / 2);
  return { speed: v, time, curvature, step };
}
