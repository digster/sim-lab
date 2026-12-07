// A run of the transmissions sketch, with no drawing: the car at the line,
// a full-throttle launch to 140 km/h, braking to a stop, and again, timing
// 0–100 km/h each time, until you take over (W throttle, S brake, and the
// manual's own keys; R gives it back to the script).

import { surface, type Surface, TYRE } from "./tyre.ts";
import { type Controls, type Drivetrain, StraightCar } from "./vehicle.ts";

/** Seconds waiting at the line, and the speed (m/s) the launch runs to. */
export const WAIT = 1.5;
export const TOP = 140 / 3.6;

const DRIVING = new Set(["KeyW", "KeyS", "ArrowUp", "ArrowDown", "KeyC", "KeyN", "KeyK", "Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"]);

export class Run {
  readonly car = new StraightCar();
  readonly train: Drivetrain;
  readonly surface: Surface;
  manual = false;
  time = 0;
  phase: "wait" | "go" | "stop" = "wait";
  private phaseTime = 0;
  private launchAt = 0;
  /** This launch's 0–100 km/h time (s), and the last completed one. */
  zeroTo100: number | null = null;
  lastZeroTo100: number | null = null;
  /** [time, tractive force (N), engine speed (rad/s), gear] once a frame, for the chart. */
  history: [number, number, number, string][] = [];
  /** The scripted driver's throttle factor for wheelspin (1: none). */
  private grip = 1;
  /** The controls used this step. */
  controls: Controls = { throttle: 0, brake: 1, clutch: 1, gear: null };

  constructor(train: Drivetrain, road: unknown) {
    this.train = train;
    this.surface = surface(road);
    this.train.reset(0);
    this.car.reset(0);
  }

  /** A key went down: driving keys hand the car over. */
  key(code: string): void {
    if (DRIVING.has(code)) this.manual = true;
  }

  step(dt: number, keys: ReadonlySet<string> = new Set()): void {
    this.time += dt;
    this.phaseTime += dt;
    let c: Controls;
    if (this.manual) {
      c = {
        throttle: keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0,
        brake: keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0,
        clutch: 0,
        gear: null,
      };
      if (this.train.keys) c = this.train.keys(c, keys);
    } else {
      const v = this.car.v;
      if (this.phase === "wait" && this.phaseTime > WAIT) this.next("go");
      else if (this.phase === "go" && (v >= TOP || this.phaseTime > 40)) this.next("stop");
      else if (this.phase === "stop" && v < 0.2) this.next("wait");
      c = this.phase === "go" ? { throttle: 1, brake: 0, clutch: 0, gear: null } : { throttle: 0, brake: this.phase === "stop" ? 0.6 : 1, clutch: 0, gear: null };
      if (this.train.script) c = this.train.script(dt, c, v);
      // A careful driver (or traction control): ease the throttle once the
      // driven wheels slip more than 10%, so they do not spin up, but never
      // below a third (or the engine bogs and the wheels drag the car back),
      // and open it again quickly once they grip.
      const slip = (this.train.wheels * TYRE.radius - v) / Math.max(v, 2);
      const want = Math.max(0.35, Math.min(1, 1 - 3 * (slip - 0.1)));
      this.grip += (want - this.grip) * Math.min(1, dt / (want > this.grip ? 0.06 : 0.12));
      c = { ...c, throttle: c.throttle * this.grip };
    }
    this.controls = c;
    this.car.step(dt, c, this.train, this.surface);
    if (!this.manual && this.phase === "go" && this.zeroTo100 === null && this.car.v >= 100 / 3.6) {
      this.zeroTo100 = this.time - this.launchAt;
      this.lastZeroTo100 = this.zeroTo100;
    }
  }

  private next(phase: "wait" | "go" | "stop"): void {
    this.phase = phase;
    this.phaseTime = 0;
    if (phase === "go") {
      this.launchAt = this.time;
      this.zeroTo100 = null;
    }
  }

  /** Records the chart's point (once a frame). */
  record(): void {
    this.history.push([this.time, this.car.drive, this.train.engineSpeed(), this.train.gear()]);
    while (this.history.length > 0 && this.history[0]![0] < this.time - 12) this.history.shift();
  }
}
