// The minimum-curvature line: the line that bends least, summed round the
// lap, solved in ../shared/curvature.ts (the Minimum Lap Time algorithm
// starts from it too).

import { MinimumCurvature } from "../shared/curvature.ts";

export function make(): MinimumCurvature {
  return new MinimumCurvature();
}
