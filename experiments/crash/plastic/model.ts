// Elastic-plastic beams, with BeamNG's four numbers on each beam: spring,
// damping, the force at which it bends for good (deform) and the force at
// which it breaks. The crumple zone's beams yield at 130 kN, the cabin's at
// 400 kN, the rear's at 150 kN: the front folds up and turns the car's
// energy into bent metal while the cabin slows over the length it crushes,
// so the cabin's deceleration peaks far lower than a rigid or springy car's
// and the car hardly bounces back.

import { type Specs, Truss } from "../shared/truss.ts";
import type { Params } from "../shared/params.ts";

export function specs(crumple = 130000): Specs {
  return {
    crumple: { spring: 1.4e7, damp: 1500, deform: crumple, break: 3 * crumple },
    cabin: { spring: 5e7, damp: 1500, deform: 400000, break: 600000 },
    rear: { spring: 3e7, damp: 1500, deform: 150000, break: 300000 },
  };
}

export function make(params: Params = {}): Truss {
  const crumple = typeof params.crumple === "number" ? params.crumple * 1000 : 130000;
  return new Truss(specs(crumple)).launch((typeof params.speed === "number" ? params.speed : 56) / 3.6);
}
