/// <reference path="../../../sdk/web/simlab.d.ts" />
// The limited-slip differential (model.ts) on the rear axle, in the shared scenes
// (../shared/scenes.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Limited-Slip", "#5bd6a0");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
