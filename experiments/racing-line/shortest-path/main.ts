/// <reference path="../../../sdk/web/simlab.d.ts" />
// Shortest Path (model.ts) on the shared tracks (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Shortest Path");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
