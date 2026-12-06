/// <reference path="../../../sdk/web/simlab.d.ts" />
// Front-Wheel Drive (model.ts) in the shared scenes (../shared/scenes.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Front-Wheel Drive", "#7aa2f7");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
