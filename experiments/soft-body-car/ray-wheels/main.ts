/// <reference path="../../../sdk/web/simlab.d.ts" />
// Soft Body on Ray Wheels (model.ts) on the proving ground (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Soft Body on Ray Wheels", [0.22, 0.38, 0.7]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
