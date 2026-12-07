/// <reference path="../../../sdk/web/simlab.d.ts" />
// Skyhook (model.ts) on the shared roads (../shared/road.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Skyhook");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
