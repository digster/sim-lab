// Front-wheel drive: the gearbox drives the front axle through an open
// differential; the rear wheels roll free. The front tyres steer and drive
// out of the same friction circle, and accelerating moves load off them
// onto the rear: off the line the front wheels spin first, and adding power
// in a corner takes grip the front needed for turning, so the nose runs
// wide. Most small and mid-sized cars are built this way: the engine sits
// over the driven wheels, so the layout is compact and cheap, and on a
// slippery road the weight on the front helps.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { caseSpeed, front, Layout, openAxle, spinning } from "../shared/layout.ts";

export class FrontDrive extends Layout {
  readonly driven = [true, true, false, false];
  private words = "";

  protected caseSpeed(wheels: Wheel[]): number {
    return caseSpeed(front(wheels));
  }

  protected drive(dt: number, torque: number, wheels: Wheel[]): void {
    openAxle(dt, torque, front(wheels));
    this.words = spinning(wheels);
  }

  status(): string {
    return this.words ? `front drive: ${this.words}` : "front drive: all the torque to the front axle";
  }
}

export function make(params: Params = {}): FrontDrive {
  return new FrontDrive(params.traction !== false);
}
