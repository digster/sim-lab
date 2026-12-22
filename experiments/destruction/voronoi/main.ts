/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared panel, ball and camera (../shared/sketch.ts), broken
// by this algorithm's model (model.ts).

import { sketch } from "../shared/sketch.ts";
import { PreCut } from "./model.ts";

export const { setup, draw, pointer, key } = sketch("Pre-Cut Voronoi", (params, aim) => new PreCut(params, aim));
