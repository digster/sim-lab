/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared show (../shared/sketch.ts), with the creatures
// evolved by this algorithm (evolver.ts).

import { sketch } from "../shared/sketch.ts";
import { Genetic } from "./evolver.ts";

export const { setup, draw, pointer, key } = sketch("Genetic Algorithm", (task, params) => new Genetic(task, params));
