/// <reference path="../../../sdk/web/simlab.d.ts" />
// All-Wheel Drive (model.ts) in the shared scenes (../shared/scenes.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "All-Wheel Drive", "#5bd6a0");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
