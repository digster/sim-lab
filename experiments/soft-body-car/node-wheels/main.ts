/// <reference path="../../../sdk/web/simlab.d.ts" />
// Beam Suspension and Node Wheels (model.ts) on the proving ground (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Beam Suspension and Node Wheels", [0.7, 0.18, 0.14]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
