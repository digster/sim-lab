/// <reference path="../../../sdk/web/simlab.d.ts" />
// Raycast Vehicle (model.ts) on the shared circuit (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Raycast Vehicle", [0.2, 0.45, 0.85]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
