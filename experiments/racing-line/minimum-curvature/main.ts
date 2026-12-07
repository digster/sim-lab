/// <reference path="../../../sdk/web/simlab.d.ts" />
// Minimum Curvature (model.ts) on the shared tracks (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Minimum Curvature");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
