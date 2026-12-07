/// <reference path="../../../sdk/web/simlab.d.ts" />
// The Magic Formula (model.ts) on the shared test rig (../shared/rig.ts).

import { rig } from "../shared/rig.ts";
import { model } from "./model.ts";

const r = rig(model);
export const setup = r.setup;
export const draw = r.draw;
export const pointer = r.pointer;
export const key = r.key;
