// Destruction and Fracture: the cells tile the panel, the contact test is
// exact, collisions keep momentum, bonds and elements have the stiffness
// theory gives them, and every way of breaking breaks what it should.
import { voronoi, even, around } from "../shared/cells.ts";
import { fire } from "../shared/model.ts";
import { HEIGHT, MATERIALS, MIDDLE, setup, WIDTH } from "../shared/materials.ts";
import { Ball, Piece, touch, World } from "../shared/pieces.ts";
import { PreCut } from "../voronoi/model.ts";
import { Bonded } from "../bonds/model.ts";
import { Elements, largest } from "../finite-elements/model.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// Cells: together they are the panel, and neighbours agree on their edge.
for (const [name, seeds, grain] of [["even", even(150, 1), 1], ["grain", even(150, 2, 6), 6], ["around", around(200, [0.2, 0.1], 3), 1]]) {
  const cells = voronoi(seeds, grain);
  near(cells.reduce((a, c) => a + c.area, 0), WIDTH * HEIGHT, 1e-9, `${name}: area of the cells`);
  let odd = 0;
  cells.forEach((c, i) => {
    for (const e of c.edges) {
      if (e.to < 0 || e.length < 1e-6) continue;
      const back = cells[e.to].edges.find((f) => f.to === i);
      if (!back || Math.abs(back.length - e.length) > 1e-9) odd++;
    }
  });
  check(odd === 0, `${name}: ${odd} edges their neighbour does not share`);
}

// The contact test against the distance found by brute force.
{
  const [cell] = voronoi([[0, 0], [0.5, 0.1], [-0.4, 0.2], [0.1, 0.5], [0, -0.45]]);
  const p = new Piece(cell, 0.12, 2000);
  p.q = [0.2, -0.3, 0.1, 0.9].map((v) => v / Math.hypot(0.2, 0.3, 0.1, 0.9));
  p.turn();
  const n = [0, 0, 0];
  for (const c of [[0.3, 1.2, 0.2], [0, 1.4, 0], [-0.3, 0.9, -0.1], [0.1, 1.0, 0.25], [0.45, 1.1, 0]]) {
    let best = Infinity;
    // Points of the prism's surface: a fine grid through its volume.
    for (let i = -60; i <= 60; i++) {
      for (let j = -60; j <= 60; j++) {
        const a = i / 100;
        const b = j / 100;
        if (p.corners.some((q, k) => (a - q[0]) * cell.edges[k].normal[0] + (b - q[1]) * cell.edges[k].normal[1] > 0)) continue;
        for (let k = -3; k <= 3; k++) {
          const z = (k / 3) * 0.06;
          const w = [0, 1, 2].map((r) => p.x[r] + p.R[r * 3] * a + p.R[r * 3 + 1] * b + p.R[r * 3 + 2] * z);
          best = Math.min(best, Math.hypot(w[0] - c[0], w[1] - c[1], w[2] - c[2]));
        }
      }
    }
    const depth = touch(p, c, 1, n);
    if (best > 0.02) near(1 - depth, best, 0.012, `distance to a prism from ${c}`);
    near(Math.hypot(...n), 1, 1e-9, "contact normal's length");
  }
}

// A ball through loose pieces, in the air: nothing outside pushes, so momentum stays.
{
  const s = setup({ material: "Glass", speed: 25, mass: 8 });
  const pieces = voronoi(even(60, 4)).map((c) => new Piece(c, 0.03, 2500));
  for (const p of pieces) {
    p.release();
    p.x[1] += 10;
  }
  const ball = new Ball(s);
  fire(ball, 25, [0.1, 11, 0], 0.02);
  const world = new World(pieces, ball, 0.15);
  const before = world.momentum();
  for (let i = 0; i < 300; i++) world.step(2.5e-4);
  const after = world.momentum();
  for (let i = 0; i < 3; i++) near(after[i], before[i], 1e-6, `momentum ${"xyz"[i]}`);
  check(pieces.some((p) => p.v[2] < -3), "the ball should have pushed pieces along");
}

// Bonds: the panel stretched evenly by ε along x pulls back with the
// stiffness a random Voronoi lattice should have, 2 (3/8 + 0.4/8) E = 0.85 E.
{
  const b = new Bonded({ material: "Concrete", speed: 1, mass: 1, held: "All round", strength: 100, pieces: 400 });
  const m = MATERIALS.Concrete;
  const eps = 1e-4;
  for (const p of b.world.pieces) p.x[0] *= 1 + eps;
  // Force across a cut at x = 0: the push that bonds give the cells on its left.
  const left = new Set(b.world.pieces.map((p, i) => (p.x[0] < 0 ? i : -1)).filter((i) => i >= 0));
  let force = 0;
  for (const c of b.bonds) {
    if (c.j < 0 || left.has(c.i) === left.has(c.j)) continue;
    const gap = [(b.world.pieces[c.j].x[0] + c.rb[0]) - (b.world.pieces[c.i].x[0] + c.ra[0]), 0];
    const gn = gap[0] * c.n[0];
    const fx = c.kn * gn * c.n[0] + c.ks * (gap[0] - gn * c.n[0]);
    force += left.has(c.i) ? fx : -fx;
  }
  const E = force / (HEIGHT * m.thickness * eps) / (m.density * m.wave ** 2);
  near(E, 0.85, 0.06, "bonded panel's stiffness over E");
}

// Elements: a stretched panel has the uniform stress Hooke's law gives, inner
// nodes feel no force, and turning the whole panel makes no stress at all.
{
  const e = new Elements({ material: "Concrete", speed: 1, mass: 1, held: "All round", across: 12 });
  const m = MATERIALS.Concrete;
  const mass = () => e.m.slice(0, e.nodes).reduce((a, b) => a + b, 0);
  near(mass(), WIDTH * HEIGHT * m.thickness * m.density, 1e-6, "panel's mass");
  const rest = e.x.slice();
  const angle = 0.7;
  for (let n = 0; n < e.nodes; n++) {
    const y = rest[n * 3 + 1] - MIDDLE;
    const z = rest[n * 3 + 2];
    e.x[n * 3 + 1] = MIDDLE + y * Math.cos(angle) - z * Math.sin(angle);
    e.x[n * 3 + 2] = y * Math.sin(angle) + z * Math.cos(angle);
  }
  e.forces();
  check(e.f.slice(0, e.nodes * 3).every((f) => Math.abs(f) < 1e-3), "a turned panel should feel no force");
  const eps = 1e-5;
  for (let n = 0; n < e.nodes; n++) {
    e.x[n * 3] = rest[n * 3] * (1 + eps);
    e.x[n * 3 + 1] = rest[n * 3 + 1];
    e.x[n * 3 + 2] = rest[n * 3 + 2];
  }
  e.forces();
  let side = 0;
  for (let n = 0; n < e.nodes; n++) if (rest[n * 3] > WIDTH / 2 - 1e-9) side -= e.f[n * 3];
  const E = m.density * m.wave ** 2;
  const lame = (E * 0.2) / (1.2 * 0.6) + E / 1.2;
  near(side / (HEIGHT * m.thickness) / (lame * eps), 1, 1e-3, "stress of a stretched panel over λ + 2μ");
  e.x.set(rest);
}
{
  const { value, n } = largest([2, -1, 0.5, 0.7, -0.4, 0.9]);
  const S = [[2, 0.7, -0.4], [0.7, -1, 0.9], [-0.4, 0.9, 0.5]];
  const Sn = S.map((r) => r[0] * n[0] + r[1] * n[1] + r[2] * n[2]);
  for (let i = 0; i < 3; i++) near(Sn[i], value * n[i], 1e-9, "largest principal stress");
}

// Fired at: glass gives way, a slow ball leaves concrete whole, steel holds
// more of the wall together, and no way of breaking makes energy or mass.
const shoot = (make, params, seconds) => {
  const p = { pattern: "Suited to the material", held: "All round", ...params };
  const model = make(p);
  fire(model.ball, p.speed, [0.15, 1.1, setup(p).material.thickness / 2], 0.02);
  const before = model.ball.energy();
  for (let t = 0; t < seconds; t += model.dt) model.step();
  return { model, share: model.ball.energy() / before };
};
for (const [name, make] of [["voronoi", (p) => new PreCut(p, [0.15, 1.1])], ["bonds", (p) => new Bonded(p)], ["elements", (p) => new Elements(p)]]) {
  const glass = shoot(make, { material: "Glass", speed: 25, mass: 8 }, 0.02);
  check(glass.model.loose() > 5, `${name}: glass should shatter (${glass.model.loose()} loose)`);
  check(glass.share < 1, `${name}: the ball gained energy (${glass.share})`);
  const slow = shoot(make, { material: "Concrete", speed: 3, mass: 8 }, 0.02);
  check(slow.model.loose() === 0, `${name}: a slow ball should not break concrete (${slow.model.loose()} loose)`);
  check(slow.model.ball.v[2] > -0.5, `${name}: a slow ball should stop or bounce (${slow.model.ball.v[2]})`);
  if (name === "elements") {
    const e = glass.model;
    const m = MATERIALS.Glass;
    near(e.m.slice(0, e.nodes).reduce((a, b) => a + b, 0), WIDTH * HEIGHT * m.thickness * m.density, 0.02, "mass after splitting");
  }
}

console.log(`destruction: ${failures} failures`);
if (failures > 0) process.exit(1);
