/// <reference path="../../../sdk/web/simlab.d.ts" />
// Arcade (model.ts) on the shared circuit (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Arcade", [0.85, 0.75, 0.2]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
