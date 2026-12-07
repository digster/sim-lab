/// <reference path="../../../sdk/web/simlab.d.ts" />
// Rigid Body (model.ts) driven into the wall (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Rigid Body");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
