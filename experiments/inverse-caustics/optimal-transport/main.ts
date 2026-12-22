/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared bench (../shared/sketch.ts), its glass shaped by this
// algorithm's solver (solver.ts).

import { sketch } from "../shared/sketch.ts";
import { num } from "../shared/kit.ts";
import { Transport } from "./solver.ts";

export const { setup, draw, pointer, key } = sketch("Optimal Transport", (g, D, params) => new Transport(g, D, num(params, "pace", 0.5)));
