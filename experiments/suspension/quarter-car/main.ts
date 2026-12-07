/// <reference path="../../../sdk/web/simlab.d.ts" />
// Quarter Car (model.ts) on the shared roads (../shared/road.ts, ../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Quarter Car");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
