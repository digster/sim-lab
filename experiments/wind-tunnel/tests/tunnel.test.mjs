// The 3D tunnels: the lattice's arithmetic is consistent, the shapes are
// closed, and the vortex lattice agrees with lifting-line theory.
import { C19, moments, population, W19 } from "../car-3d/lattice.ts";
import { distance, surface } from "../car-3d/shapes.ts";
import { build, loads, rollUp, settle, SPAN } from "../wing-3d/vortices.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// The 19 directions: weights sum to 1, opposites are neighbours in the list, and second moments are isotropic.
near(W19.reduce((a, b) => a + b, 0), 1, 1e-12, "weights");
for (let i = 1; i < 19; i++) check(C19[i % 2 ? i + 1 : i - 1].every((v, k) => v === -C19[i][k] + 0 || (v === 0 && C19[i][k] === 0)), `direction ${i}'s opposite`);
for (const [a, b] of [[0, 0], [1, 1], [0, 1], [1, 2]]) near(C19.reduce((s, c, i) => s + W19[i] * c[a] * c[b], 0), a === b ? 1 / 3 : 0, 1e-12, `second moment ${a}${b}`);
// Ten numbers in, nineteen populations, the same ten numbers out: nothing is lost by keeping only those.
{
  const cell = [1.02, 0.08, -0.03, 0.05, 1e-3, -4e-4, -6e-4, 7e-4, -2e-4, 3e-4];
  const back = moments(C19.map((_, i) => population(i, cell)));
  cell.forEach((v, i) => near(back[i], v, 1e-12, `cell number ${i} after a round trip`));
}

// Every shape is one closed surface: each edge is shared by two triangles running opposite ways.
for (const shape of ["Saloon", "Sports car", "Lorry", "Ahmed body", "Wing", "Ball"]) {
  const m = { shape, ride: 0.05, wing: 18, lift: 0.09, attack: 8 };
  const mesh = surface((x, y, z) => distance(m, x, y, z), [-0.05, -0.05, -0.5], [1.08, 0.65, 0.5], 0.02);
  const edges = new Map();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [mesh.indices[i + k], mesh.indices[i + ((k + 1) % 3)]];
      edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const [e, n] of edges) {
    const [a, b] = e.split(",");
    if (edges.get(`${b},${a}`) !== n) open++;
  }
  check(mesh.indices.length > 600 && open === 0, `${shape}: ${open} open edges of ${edges.size}`);
}

const wing = (over) => {
  const w = build({ aspect: 8, taper: 1, sweep: 0, washout: 0, attack: 5, flap: 0, at: [0, 0, 1], ...over });
  return w;
};
const alone = (over, ground = false) => {
  const w = wing(over);
  settle([w], ground);
  return { w, ...loads([w], w, ground) };
};
// Lift against angle: Helmbold's formula, good for any straight wing, 2π A / (2 + √(A² + 4)).
for (const aspect of [3, 6, 12]) {
  const { lift } = alone({ aspect });
  const slope = lift / ((5 * Math.PI) / 180);
  near(slope / ((2 * Math.PI * aspect) / (2 + Math.sqrt(aspect * aspect + 4))), 1, 0.06, `lift slope at aspect ratio ${aspect}`);
}
// Drag from lift: C_L² / (π A), a little more for a plain rectangle, never less.
for (const [taper, most] of [[1, 1.1], [0.45, 1.04]]) {
  const { lift, drag } = alone({ taper });
  const over = drag / (lift ** 2 / (Math.PI * 8));
  // (This net of 4 × 28 panels finds about 4% too little.)
  check(over > 0.94 && over < most, `drag of a wing of taper ${taper} over the least possible: ${over}`);
}
// Near the ground a wing lifts more and drags less for its lift; upside down it presses down harder.
{
  const free = alone({ attack: 5 });
  const low = alone({ attack: 5, at: [0, 0, 0.12] }, true);
  check(low.lift > 1.1 * free.lift, `ground effect's lift: ${low.lift} against ${free.lift}`);
  check(low.drag / low.lift ** 2 < 0.5 * (free.drag / free.lift ** 2), "ground effect should halve drag for the same lift");
  const race = alone({ attack: -5, at: [0, 0, 0.12] }, true);
  check(race.lift < 1.05 * -free.lift, `an upside-down wing near the ground: ${race.lift}`);
}
// Two wings: behind and to the side of another's tip the air rises, and drag falls; straight behind, it sinks.
{
  const pair = (y) => {
    const lead = wing({ taper: 0.45 });
    const follow = wing({ taper: 0.45, at: [3, y, 1] });
    settle([lead, follow], false);
    return loads([lead, follow], follow, false);
  };
  const free = alone({ taper: 0.45 });
  const beside = pair(SPAN * 0.95);
  const behind = pair(0);
  check(beside.drag / beside.lift ** 2 < 0.75 * (free.drag / free.lift ** 2), `formation: ${beside.drag / beside.lift ** 2} against ${free.drag / free.lift ** 2}`);
  check(behind.lift < 0.85 * free.lift, "straight behind, the downwash costs lift");
}
// The wake's threads add up to nothing (what one side sheds the other sheds the other way), and roll in and sink.
{
  const { w } = alone({});
  const threads = rollUp(w, false, 60, 6);
  near(threads.reduce((s, t) => s + t.strength, 0), 0, 1e-12, "wake's total strength");
  const end = threads[0].points.slice(-3);
  check(Math.abs(end[1]) < SPAN / 2 && threads[14].points.at(-1) < 1, `the wake should draw in and sink: ${end}`);
}

console.log(`3D tunnels: ${failures} failures`);
if (failures > 0) process.exit(1);
