/// <reference path="../../../sdk/web/simlab.d.ts" />
// Pressure Wheels (model.ts) on the proving ground (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Pressure Wheels", [0.18, 0.5, 0.32]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
