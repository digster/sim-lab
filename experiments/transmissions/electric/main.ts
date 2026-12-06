/// <reference path="../../../sdk/web/simlab.d.ts" />
// The electric motor on one reduction (model.ts) in the shared launch run (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Electric, One Gear", "#e8ecf4");
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
