/// <reference path="../../../sdk/web/simlab.d.ts" />
// Raycast with Tyre Model (model.ts) on the shared circuit (../shared/sketch.ts).

import { sketch } from "../shared/sketch.ts";
import { make } from "./model.ts";

const s = sketch(make, "Raycast with Tyre Model", [0.85, 0.35, 0.15]);
export const setup = s.setup;
export const draw = s.draw;
export const key = s.key;
