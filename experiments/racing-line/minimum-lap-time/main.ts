/// <reference path="../../../sdk/web/simlab.d.ts" />
// Minimum Lap Time (model.ts) on the shared tracks (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Minimum Lap Time");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
