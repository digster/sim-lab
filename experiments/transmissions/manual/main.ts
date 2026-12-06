/// <reference path="../../../sdk/web/simlab.d.ts" />
// The manual gearbox and clutch (model.ts) in the shared launch run (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Manual", "#5b8def");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
