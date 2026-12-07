// Beam suspension and node wheels: every part of the car is nodes and
// beams. The corners (../shared/corners.ts) are wishbones, uprights, tie
// rods and coilovers built from beams, and each wheel (../shared/wheel.ts)
// is two hub nodes and a tread of 32 nodes on spring spokes, turning freely
// about its axle and gripping the ground only by friction at the nodes that
// touch it. No tyre formula: the tread's grip comes from its nodes sticking
// and sliding as the wheel turns over them.

import { layout, type SoftCar } from "../shared/car.ts";
import { NodeCar } from "../shared/corners.ts";
import { RUNS } from "../shared/course.ts";
import type { Params } from "../shared/params.ts";
import { PLAIN } from "../shared/wheel.ts";

export function make(params: Params = {}): SoftCar {
  const run = RUNS[String(params.run)] ?? RUNS["Kerb, ramp and wall"]!;
  const car = new NodeCar(run.start, layout(params.drive), PLAIN, "Node wheels");
  car.finish(run.speed);
  return car;
}
