// One run of a manoeuvre, with no drawing: a car, the driver, the course,
// and what the manoeuvre measures. The sketch (sketch.ts) draws it; the
// tests drive it in Node.
//
// What each manoeuvre measures:
// - Skidpad: the fastest the car held the 40 m circle (within 2 m of it),
//   and its lateral acceleration there.
// - Step steer: the yaw rate's steady value and its overshoot.
// - Lane change: the furthest the car strayed from the path.
// - Sine with dwell: the yaw rate one second after the steering ends, as a
//   share of its peak (the US and UN stability-control rule: under 35%),
//   and the largest sideslip (a car that spins right round can be turning
//   slowly again a second later).
// - Lift off in a turn: how much the yaw rate grows after the lift.
// - Circuit: lap times.

import { G } from "./car.ts";
import { circuit, type Course, laneChange, skidpad, straight } from "./course.ts";
import { Driver, LIFT_AT, SINE, SINE_END, STEP_AT, STEP_HOLD } from "./driver.ts";
import { surface as surfaceNamed, type Surface } from "./tyre.ts";
import { num, type Params, type Vehicle } from "./vehicle.ts";

const DEG = Math.PI / 180;

/** The speed of the straight-line tests (m/s), from the parameter in km/h (80, as the standards drive them). */
export function testSpeed(params: Params): number {
  return num(params, "speed", 80) / 3.6;
}

/** The course for a manoeuvre on a surface. */
export function courseFor(manoeuvre: string, s: Surface, params: Params): Course {
  switch (manoeuvre) {
    case "Step steer":
      return straight(testSpeed(params), "Step steer");
    case "Lane change":
      return laneChange(testSpeed(params));
    case "Sine with dwell":
      return straight(testSpeed(params), "Sine with dwell");
    case "Lift off in a turn":
      // The 40 m circle at 0.8 of the surface's grip.
      return { ...skidpad(Math.sqrt(0.8 * s.mu * G * 40), 0), name: "Lift off in a turn" };
    case "Circuit":
      return circuit(s.mu);
    default:
      return skidpad(Math.min(12, Math.sqrt(0.3 * s.mu * G * 40)), 0.35 * Math.sqrt(s.mu));
  }
}

export class Run {
  readonly car: Vehicle;
  readonly driver = new Driver();
  readonly course: Course;
  readonly surface: Surface;
  readonly manoeuvre: string;
  readonly params: Params;
  /** Measurements, filled in as the run goes. */
  held = { speed: 0, ay: 0 };
  step_ = { peak: 0, steady: 0, samples: 0 };
  sine = { peak: 0, after: Number.NaN, sideslip: 0 };
  stray = 0;
  lift = { before: Number.NaN, peak: 0 };
  laps: number[] = [];
  private lapStart = 0;
  private lastAlong = 0;

  constructor(make: () => Vehicle, manoeuvre: string, params: Params) {
    this.car = make();
    this.manoeuvre = manoeuvre;
    this.params = params;
    this.surface = surfaceNamed(params.surface);
    this.course = courseFor(manoeuvre, this.surface, params);
    this.car.reset(this.course.start);
  }

  /** One physics step of dt seconds, with the keys held now. */
  step(dt: number, keys: ReadonlySet<string> = new Set()): void {
    const controls = this.driver.controls(
      dt,
      this.car,
      this.course,
      this.manoeuvre,
      { stepSteer: num(this.params, "stepSteer", 2) * DEG, sineAmplitude: num(this.params, "sineAmplitude", 10) * DEG, mu: this.surface.mu },
      keys,
    );
    this.car.step(dt, controls, this.surface, this.params);
    if (!this.driver.manual) this.measure();
  }

  private measure(): void {
    const car = this.car;
    const t = this.driver.time;
    switch (this.manoeuvre) {
      case "Skidpad": {
        const off = Math.abs(Math.hypot(car.x, car.y - 40) - 40);
        if (t > 3 && off < 2) {
          const speed = Math.hypot(car.u, car.v);
          if (speed > this.held.speed) this.held = { speed, ay: Math.abs(car.ay) };
        }
        break;
      }
      case "Step steer":
        if (t > STEP_AT) {
          const r = Math.abs(car.r);
          this.step_.peak = Math.max(this.step_.peak, r);
          if (t > STEP_AT + STEP_HOLD - 1) {
            this.step_.steady += (r - this.step_.steady) / ++this.step_.samples;
          }
        }
        break;
      case "Lane change": {
        if (car.x > -10 && car.x < 120) {
          const along = this.course.path.nearest(car.x, car.y, this.driver.along);
          const [px, py] = this.course.path.at(along);
          this.stray = Math.max(this.stray, Math.hypot(car.x - px, car.y - py));
        }
        break;
      }
      case "Sine with dwell":
        if (t > SINE.start && t < SINE_END) this.sine.peak = Math.max(this.sine.peak, Math.abs(car.r));
        if (Number.isNaN(this.sine.after) && t >= SINE_END + 1) this.sine.after = Math.abs(car.r);
        if (t > SINE.start) this.sine.sideslip = Math.max(this.sine.sideslip, Math.abs(Math.atan2(car.v, Math.abs(car.u))));
        break;
      case "Lift off in a turn":
        if (t < LIFT_AT) this.lift.before = Math.abs(car.r);
        else if (t < LIFT_AT + 2) this.lift.peak = Math.max(this.lift.peak, Math.abs(car.r));
        break;
      case "Circuit": {
        const along = this.driver.along;
        if (Number.isFinite(along)) {
          if (along < this.lastAlong - this.course.path.length / 2) {
            if (this.lapStart > 0) this.laps.push(t - this.lapStart);
            this.lapStart = t;
          }
          this.lastAlong = along;
        }
        break;
      }
    }
  }

  /** What the run has measured so far, as short lines for the view. */
  notes(): string[] {
    if (this.driver.spun) return ["spun: starting again"];
    const kmh = (v: number): string => `${(v * 3.6).toFixed(0)} km/h`;
    switch (this.manoeuvre) {
      case "Skidpad":
        return this.held.speed > 0 ? [`held the circle to ${kmh(this.held.speed)}, ${(this.held.ay / G).toFixed(2)} g`] : [];
      case "Step steer":
        return this.step_.samples > 0
          ? [`yaw rate ${((this.step_.steady * 180) / Math.PI).toFixed(1)}°/s, overshoot ${((this.step_.peak / this.step_.steady - 1) * 100).toFixed(0)}%`]
          : [];
      case "Lane change":
        return [`furthest from the path: ${this.stray.toFixed(2)} m`];
      case "Sine with dwell": {
        if (Number.isNaN(this.sine.after)) return [];
        const sideslip = (this.sine.sideslip * 180) / Math.PI;
        return [
          `yaw rate 1 s after: ${((this.sine.after / Math.max(this.sine.peak, 1e-9)) * 100).toFixed(0)}% of its peak (rule: < 35%)`,
          sideslip > 30 ? `spun (sideslip reached ${sideslip.toFixed(0)}°)` : `largest sideslip ${sideslip.toFixed(1)}°`,
        ];
      }
      case "Lift off in a turn":
        return this.lift.peak > 0 ? [`yaw rate after lifting: ${((this.lift.peak / this.lift.before - 1) * 100).toFixed(0)}% up`] : [];
      case "Circuit":
        return this.laps.length > 0 ? [`last lap ${this.laps[this.laps.length - 1]!.toFixed(1)} s`] : [];
      default:
        return [];
    }
  }
}
