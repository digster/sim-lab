/// <reference path="../../../sdk/web/simlab.d.ts" />
// The torque-vectoring differential (model.ts) on the rear axle, in the shared scenes
// (../shared/scenes.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Torque Vectoring", "#c77dff");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
