// The field sampled on a regular grid: what the three meshers start from.
// n cells per side over -HALF..HALF, so (n + 1)³ samples at the cells'
// corners. A mesher only ever sees these numbers (and, for dual
// contouring, the field's gradient where the surface crosses a cell edge).

import { HALF, type Field } from "./field.ts";

export class Grid {
  /** Cells per side. */
  readonly n: number;
  /** Samples per side (n + 1). */
  readonly side: number;
  /** A cell's width. */
  readonly h: number;
  /** The field at every corner: index i + side (j + side k). */
  readonly values: Float32Array;

  constructor(n: number) {
    this.n = n;
    this.side = n + 1;
    this.h = (2 * HALF) / n;
    this.values = new Float32Array(this.side ** 3);
  }

  /** Samples the field at every corner. */
  sample(f: Field): void {
    const { side, h, values } = this;
    let k = 0;
    for (let z = 0; z < side; z++) {
      const pz = -HALF + z * h;
      for (let y = 0; y < side; y++) {
        const py = -HALF + y * h;
        for (let x = 0; x < side; x++) values[k++] = f(-HALF + x * h, py, pz);
      }
    }
  }

  index(i: number, j: number, k: number): number {
    return i + this.side * (j + this.side * k);
  }

  /** The world position of a corner coordinate (fractional allowed). */
  position(i: number, j: number, k: number): [number, number, number] {
    return [-HALF + i * this.h, -HALF + j * this.h, -HALF + k * this.h];
  }
}
