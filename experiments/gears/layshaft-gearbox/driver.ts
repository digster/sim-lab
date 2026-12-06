// Who works the pedals and the lever: a script that drives up through the
// gears and back down, until you take over. Keys: 1–5 and R choose a gear,
// N neutral, C holds the clutch down, W the throttle, S the brake;
// Backspace hands the car back to the script.
//
// The script changes up at 4500 rpm (clutch down, lever across, wait for
// the synchroniser, clutch up while opening the throttle again), up to
// fifth and 115 km/h; then it brakes and changes down at 1700 rpm (with a
// blip of throttle as the clutch comes up) to second, and starts again.

import { type Controls, type Gear, type Gearbox, RPM } from "./model.ts";

type Phase = "drive" | "clutch-in" | "select" | "clutch-out";

const TAKE_OVER = new Set(["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "KeyR", "KeyN", "Digit0", "KeyC", "KeyW", "KeyS"]);

export class Shifter {
  manual = false;
  lever: Gear = 1;
  private phase: Phase = "drive";
  private timer = 0;
  private target: Gear = 1;
  private braking = false;

  reset(): void {
    this.manual = false;
    this.lever = 1;
    this.phase = "drive";
    this.timer = 0;
    this.target = 1;
    this.braking = false;
  }

  /** A key went down: gear keys move the lever, any control key takes over. */
  key(code: string): void {
    if (TAKE_OVER.has(code)) this.manual = true;
    const gears: Record<string, Gear> = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, KeyR: "R", KeyN: "N", Digit0: "N" };
    const g = gears[code];
    if (g !== undefined) this.lever = g;
  }

  /** The lever was moved by the pointer (a click on the gate). */
  select(g: Gear): void {
    this.manual = true;
    this.lever = g;
  }

  controls(dt: number, box: Gearbox, keys: ReadonlySet<string>): Controls {
    if (this.manual) {
      return {
        throttle: keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0,
        brake: keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0,
        clutch: keys.has("KeyC") || keys.has("ShiftLeft") ? 1 : 0,
        lever: this.lever,
      };
    }
    this.timer += dt;
    const rpm = box.engine * RPM;
    const gear = box.engaged;
    const speed = box.speed();
    switch (this.phase) {
      case "drive":
        if (!this.braking && typeof gear === "number" && gear < 5 && rpm > 4500) this.begin((gear + 1) as Gear);
        else if (gear === 5 && speed > 32) this.braking = true;
        if (this.braking) {
          if (typeof gear === "number" && gear > 2 && rpm < 1700) this.begin((gear - 1) as Gear);
          else if (gear === 2 && speed < 6) this.braking = false;
          return { throttle: 0, brake: 0.3, clutch: 0, lever: this.lever };
        }
        return { throttle: 0.75, brake: 0, clutch: 0, lever: this.lever };
      case "clutch-in": {
        const down = Math.min(1, this.timer / 0.12);
        if (this.timer >= 0.12) this.next("select");
        return { throttle: 0, brake: this.braking ? 0.3 : 0, clutch: down, lever: this.lever };
      }
      case "select":
        this.lever = this.target;
        if (box.engaged === this.target || this.timer > 1.5) this.next("clutch-out");
        return { throttle: 0, brake: this.braking ? 0.3 : 0, clutch: 1, lever: this.lever };
      case "clutch-out": {
        const up = Math.min(1, this.timer / 0.35);
        if (this.timer >= 0.35) this.next("drive");
        // Up: throttle comes back as the clutch bites. Down: a blip, so the
        // engine is already near its new speed when the clutch takes hold.
        const throttle = this.braking ? 0.35 * (1 - up) : 0.75 * up;
        return { throttle, brake: this.braking ? 0.3 : 0, clutch: 1 - up, lever: this.lever };
      }
      default:
        return { throttle: 0, brake: 0, clutch: 0, lever: this.lever };
    }
  }

  private begin(target: Gear): void {
    this.target = target;
    this.next("clutch-in");
  }

  private next(phase: Phase): void {
    this.phase = phase;
    this.timer = 0;
  }
}
