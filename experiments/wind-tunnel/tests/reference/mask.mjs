// Writes a shape as cells for tunnel.c, placed as main.ts places it.
import { distance } from "../../car-3d/shapes.ts";
import { SIZES } from "../../car-3d/lattice.ts";
const [shape, size = "Medium", over = "{}"] = process.argv.slice(2);
const p = { ride: 0.055, wing: 18, lift: 0.09, attack: 8, gap: 0, spoiler: true, ...JSON.parse(over) };
const m = { shape, ride: p.ride, wing: p.wing, lift: p.spoiler ? p.lift : 0, attack: p.attack };
const [n, ny, nz] = SIZES[size].n;
const nx = Math.round(n * (p.gap > 0 ? 4 / 3 : 1));
const scale = n * 0.36;
const ahead = p.gap > 0 ? 1 + p.gap : 0;
const x0 = scale * (p.gap > 0 ? 0.2 + ahead : 0.2 / 0.36);
const cells = new Uint8Array(nx * ny * nz);
const shadow = new Set();
for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
  const [x, y, z] = [(i + 0.5 - x0) / scale, (j + 0.5) / scale, (k + 0.5 - nz / 2) / scale];
  if (Math.abs(z) > 0.6 || y > 0.75) continue;
  if (x > -0.1 && x < 1.1 && distance(m, x, y, z) < 0) {
    cells[(k * ny + j) * nx + i] = 1;
    shadow.add(j * nz + k);
  } else if (ahead && x + ahead > -0.1 && x + ahead < 1.1 && distance(m, x + ahead, y, z) < 0) cells[(k * ny + j) * nx + i] = 2;
}
const area = shape === "Wing" ? 0.5 * 0.84 * scale * scale : shadow.size;
process.stdout.write(`${nx} ${ny} ${nz} ${scale} ${area}\n`);
process.stdout.write(cells);
