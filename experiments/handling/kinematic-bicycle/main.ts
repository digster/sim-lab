/// <reference path="../../../sdk/web/simlab.d.ts" />
// The kinematic bicycle (model.ts) driven by the shared loop (../shared/sketch.ts): pick a
// manoeuvre, or take the wheel with W A S D.

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Kinematic Bicycle", "#9fb3c8");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
export const key = s.key;
