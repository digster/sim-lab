/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared panel, ball and camera (../shared/sketch.ts), broken
// by this algorithm's model (model.ts).

import { sketch } from "../shared/sketch.ts";
import { Bonded } from "./model.ts";

export const { setup, draw, pointer, key } = sketch("Breakable Bonds", (params) => new Bonded(params));
