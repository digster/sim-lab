// Cloth that folds on itself, tears, is cut, sewn and worn.
import { capsule, Fabric, SETTING, sheet } from "../shared/fabric.ts";
import { crossings, pierces } from "../self-collision/crossings.ts";
import { figure, poseOf, spread, stand, between } from "../garment/body.ts";
import { GARMENTS, pattern } from "../garment/pattern.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);
const square = (n, place, room = 1) => {
  const s = sheet(n, n, 1, 1, place);
  return new Fabric(s.places, s.flat, s.triangles, room);
};
const mean = (f) => f.length.reduce((a, _, e) => a + Math.max(0, f.strain(e)) / f.length.length, 0);

// ---- The mesh
{
  const f = square(9, (u, v) => [u, 1 - v, 0]);
  check(f.count === 81 && f.triangles.length === 3 * 128, "a sheet of 8 by 8 squares");
  // Euler: corners - edges + triangles = 1 for a disc; and every edge inside has a fold.
  near(f.count - f.length.length + f.triangles.length / 3, 1, 0, "corners, edges and triangles");
  check(f.across.length === f.length.length - 32, "a fold over every edge but those of the rim");
  near(f.w.reduce((a, w) => a + 1 / w, 0), f.density, 1e-6, "it weighs what a square metre weighs");
  check(f.length.every((l, e) => Math.abs(l - f.apart(f.edges[2 * e], f.edges[2 * e + 1])) < 1e-6), "and starts unstretched");
}
// ---- Hanging
{
  const f = square(16, (u, v) => [u, 2 - v, 0.01 * u]);
  for (const p of [0, 15]) f.hold(p);
  f.link();
  for (let i = 0; i < 240; i++) f.step(1 / 60, { ...SETTING, itself: false });
  check(f.finite() && mean(f) < 0.07, `cloth hangs and hardly stretches (${(100 * mean(f)).toFixed(1)}%)`);
  check(f.x[1] === 2 && f.x[46] === 2, "held corners stay");
}
// ---- Cloth on cloth
{
  check(pierces([0, 0, -1, 0, 0, 1, -1, -1, 0, 1, -1, 0, 0, 1, 0], 0, 3, 6, 9, 12), "an edge through a triangle");
  check(!pierces([2, 0, -1, 2, 0, 1, -1, -1, 0, 1, -1, 0, 0, 1, 0], 0, 3, 6, 9, 12), "and one beside it");
  const run = (itself) => {
    const s = sheet(12, 90, 0.26, 2, (u, v) => [0.26 * u, 0.05 + 2 * (1 - v), 0.012 * Math.sin(9 * v)]);
    const f = new Fabric(s.places, s.flat, s.triangles, 1);
    for (let i = 0; i < 12; i++) f.hold(i);
    f.link();
    for (let k = 0; k < 200; k++) f.step(1 / 60, { ...SETTING, itself, thickness: 0.024 }, (share) => {
      for (let i = 0; i < 12; i++) f.x[3 * i + 1] = Math.max(0.4, 2.05 - (0.5 * (k + share)) / 60);
    });
    check(f.finite(), "a folding ribbon stays in one piece");
    return crossings(f);
  };
  const [on, off] = [run(true), run(false)];
  check(on <= 2, `folds lie on each other (${on} edges through)`);
  check(off > 100, `where they are not told to, they do not (${off})`);
}
// ---- Things
{
  const f = square(20, (u, v) => [u - 0.5, 1.05, v - 0.5]);
  const ball = capsule([0, 0.6, 0], [0, 0.6, 0], 0.3);
  f.capsules = [ball];
  const set = { ...SETTING, itself: false, friction: 0.8 };
  for (let i = 0; i < 150; i++) f.step(1 / 60, set);
  const inside = () => Array.from({ length: f.count }, (_, p) => Math.hypot(f.x[3 * p], f.x[3 * p + 1] - 0.6, f.x[3 * p + 2])).filter((d) => d < 0.299).length;
  check(inside() === 0, "nothing gets into the ball");
  // Two corners on the ball, on either side of its top.
  const turn = () => Math.atan2(f.x[3 * 193 + 2] - f.x[3 * 186 + 2], f.x[3 * 193] - f.x[3 * 186]);
  const before = turn();
  ball.spin = [0, 1 / 60 / set.steps, 0];
  for (let i = 0; i < 60; i++) f.step(1 / 60, set);
  const went = Math.abs(((turn() - before + 9.42478) % 6.28319) - 3.14159);
  // Not exactly: the corners that hang down lag behind, and swing on.
  check(went > 0.7 && went < 1.35, `a ball turning by one radian takes the cloth along (${went.toFixed(2)})`);
  check(inside() === 0, "and still keeps it out");
}
// ---- Tearing and cutting
{
  const f = square(12, (u, v) => [u, 1 - v, 0], 3);
  const area = () => {
    let a = 0;
    for (let i = 0; i < f.triangles.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((c) => 2 * f.triangles[i + c]);
      a += 0.5 * Math.abs((f.flat[q] - f.flat[p]) * (f.flat[r + 1] - f.flat[p + 1]) - (f.flat[q + 1] - f.flat[p + 1]) * (f.flat[r] - f.flat[p]));
    }
    return a;
  };
  const pieces = () => {
    const to = Array.from({ length: f.count }, (_, i) => i);
    const root = (i) => (to[i] === i ? i : (to[i] = root(to[i])));
    for (let i = 0; i < f.edges.length; i += 2) to[root(f.edges[i])] = root(f.edges[i + 1]);
    return new Set(to.map((_, i) => root(i))).size;
  };
  check(pieces() === 1, "whole");
  check(f.tear(0.3) === 0, "unstretched cloth does not tear");
  const cuts = f.cut([0.5, 0.5, 3], [0.52, -2, -3], [0.52, 4, -3]);
  check(cuts >= 10 && pieces() === 2, `a cut from top to bottom leaves two (${pieces()}, ${cuts} corners)`);
  near(area(), 1, 1e-6, "and loses no cloth");
  near(f.w.subarray(0, f.count).reduce((a, w) => a + (w > 0 ? 1 / w : 0), 0), f.density, 1e-5, "nor weight");
  check(f.cut([5, 5, 3], [6, 6, 0], [7, 6, 0]) === 0, "a cut beside it does nothing");
  // Pulled to twice its width it goes, and not before.
  const g = square(12, (u, v) => [1.2 * u, 1 - v, 0], 3);
  check(g.tear(0.25) === 0, "20% is borne where 25% are allowed");
  for (let i = 0; i < g.count; i++) g.x[3 * i] *= 1.7;
  check(g.tear(0.25) > 0 && g.count > 144, "100% are not");
  // A point holds nothing: two triangles that share one corner come apart.
  const h = new Fabric([0, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0], [0, 0, 1, 0, 0, 1, -1, 0, 0, -1], [0, 1, 2, 0, 3, 4], 2);
  h.free();
  check(h.count === 6, "pieces joined by a point are parted");
}
// ---- Garments
{
  const b = figure();
  stand(b, spread());
  check(b.every((c) => [...c.a, ...c.b].every(Number.isFinite)), "the figure stands");
  near(b[6].a[1], b[8].b[1], 0.02, "with its arms straight out");
  for (const moves of ["Stands", "Walks", "Twirls", "Dances"]) {
    let fastest = 0;
    let was = null;
    for (let i = 0; i < 1200; i++) {
      stand(b, poseOf(moves, i / 120));
      const now = b.flatMap((c) => [...c.a, ...c.b]);
      if (was) now.forEach((v, q) => (fastest = Math.max(fastest, Math.abs(v - was[q]) * 120)));
      was = now;
    }
    check(fastest < 9, `${moves}: nothing jumps (${fastest.toFixed(1)} m/s at most)`);
    near(Math.hypot(...[0, 1, 2].map((q) => b[10].a[q] - b[10].b[q])), 0.42, 0.012, "and bones keep their length");
  }
  for (const garment of GARMENTS) {
    const cut = pattern(garment, 18);
    const f = new Fabric(cut.places, cut.flat, cut.triangles, 1);
    check((cut.seams.length > 0) === (garment !== "Poncho"), `${garment}: sewn, if it needs to be`);
    stand(b, spread());
    f.capsules = b;
    f.sew(cut.seams);
    const gaps = f.gap.slice();
    let open = 0;
    for (let i = 0; i < 240; i++) {
      const t = i / 60;
      if (t >= 1.5 && f.gap.length > 0) {
        for (let s = 0; s < f.gap.length; s++) open = Math.max(open, f.apart(f.seams[2 * s], f.seams[2 * s + 1]));
        f.join();
      }
      for (let s = 0; s < f.gap.length; s++) f.gap[s] = gaps[s] * Math.max(0, 1 - t / 1.27);
      f.step(1 / 60, { ...SETTING, gravity: t < 1.2 ? 0 : t < 1.5 ? -1.5 : -9.81, drag: t < 1.5 ? 6 : 0.5, thickness: 0.018, friction: t < 1.5 ? 0 : 0.2 }, (share) => {
        const k = Math.min(1, Math.max(0, (t + share / 60 - 1.5) / 1.1));
        stand(b, between(spread(), poseOf("Dances", Math.max(0, t - 2.6)), k));
      });
    }
    let high = 0;
    for (let p = 0; p < f.count; p++) high = Math.max(high, f.x[3 * p + 1]);
    check(open < 0.03, `${garment}: seams close (${(1000 * open).toFixed(0)} mm)`);
    check(f.finite() && high > (garment === "Skirt" ? 0.95 : 1.3), `${garment}: stays on (${high.toFixed(2)} m)`);
    check(mean(f) < 0.09, `${garment}: and is hardly stretched (${(100 * mean(f)).toFixed(1)}%)`);
  }
}

console.log(`cloth, folded, torn and worn: ${failures} failures`);
if (failures > 0) process.exit(1);
