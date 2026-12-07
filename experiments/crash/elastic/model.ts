// Elastic beams: the car as nodes and beams that bend but never give, with
// a little damping. It squashes against the wall, stores the car's energy
// in its beams like a spring, and springs back off the wall at nearly the
// speed it arrived: what a car would do if it were made of rubber, and why
// one is not.

import { type Specs, Truss } from "../shared/truss.ts";
import type { Params } from "../shared/params.ts";

export const SPECS: Specs = {
  crumple: { spring: 1.4e7, damp: 1500, deform: Number.POSITIVE_INFINITY, break: Number.POSITIVE_INFINITY },
  cabin: { spring: 5e7, damp: 1500, deform: Number.POSITIVE_INFINITY, break: Number.POSITIVE_INFINITY },
  rear: { spring: 3e7, damp: 1500, deform: Number.POSITIVE_INFINITY, break: Number.POSITIVE_INFINITY },
};

export function make(params: Params = {}): Truss {
  return new Truss(SPECS).launch((typeof params.speed === "number" ? params.speed : 56) / 3.6);
}
