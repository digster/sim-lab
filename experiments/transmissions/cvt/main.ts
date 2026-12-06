/// <reference path="../../../sdk/web/simlab.d.ts" />
// The continuously variable transmission (model.ts) in the shared launch run (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "CVT", "#5bd6a0");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
