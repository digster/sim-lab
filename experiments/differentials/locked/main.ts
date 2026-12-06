/// <reference path="../../../sdk/web/simlab.d.ts" />
// The locked differential (spool) (model.ts) on the rear axle, in the shared scenes
// (../shared/scenes.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Locked", "#ff8c42");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
