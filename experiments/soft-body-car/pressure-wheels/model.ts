// Pressure wheels: the beam suspension and node wheels of the second car,
// with tyres held up by air. The air pushes each tread node outwards by the
// pressure times the gradient of the air's volume, as BeamNG's pressure
// wheels push on their tyres' triangles; the tread's ring is built taut
// against it and the spokes are soft, so the pressure decides how far the
// tread flattens over the ground. A tread pinched hard against the rim (a
// kerb taken fast) bursts the tyre, and the car rolls on.

import { layout, type SoftCar } from "../shared/car.ts";
import { NodeCar } from "../shared/corners.ts";
import { RUNS } from "../shared/course.ts";
import type { Params } from "../shared/params.ts";
import { PRESSURE, PSI } from "../shared/wheel.ts";

export function make(params: Params = {}): SoftCar {
  const run = RUNS[String(params.run)] ?? RUNS["Kerb, ramp and wall"]!;
  const psi = typeof params.pressure === "number" ? params.pressure : 30;
  const car = new NodeCar(run.start, layout(params.drive), { ...PRESSURE, pressure: psi * PSI }, "Pressure wheels");
  car.finish(run.speed);
  return car;
}
