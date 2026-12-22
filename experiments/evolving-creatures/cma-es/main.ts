/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared show (../shared/sketch.ts), with the creatures
// evolved by this algorithm (evolver.ts).

import { sketch } from "../shared/sketch.ts";
import { Adaptation } from "./evolver.ts";

export const { setup, draw, pointer, key } = sketch("CMA-ES", (task, params) => new Adaptation(task, params));
