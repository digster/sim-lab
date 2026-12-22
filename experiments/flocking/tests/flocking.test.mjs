// Flocks, schools and crowds: neighbours found rightly, three kinds of school
// where Couzin found them, people who leave by the doors and never through a
// wall, and walkers who do not bump.
import { best, half, Walkers } from "../avoidance/orca.ts";
import { Flock } from "../birds/flock.ts";
import { Crowd, room, span, stand } from "../evacuation/crowd.ts";
import { School } from "../fish/school.ts";
import { random } from "../shared/kit.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Birds
{
  const rules = { apart: 1, along: 1, together: 1, heeds: 7, sight: 4, speed: 10, turn: 14, range: 45 };
  const f = new Flock(400, 1);
  f.step(1 / 60, rules);
  // The seven found by the index are the seven nearest.
  const who = new Int32Array(7);
  const how = new Float32Array(7);
  f.groups();
  for (const i of [0, 57, 399]) {
    f.neighbours(i, 7, 0, who, how);
    const all = Array.from({ length: 400 }, (_, j) => [j, Math.hypot(f.x[j * 3] - f.x[i * 3], f.x[j * 3 + 1] - f.x[i * 3 + 1], f.x[j * 3 + 2] - f.x[i * 3 + 2])])
      .filter(([j]) => j !== i)
      .sort((a, b) => a[1] - b[1]);
    near(Math.sqrt(how[6]), all[6][1], 1e-3, "the seventh nearest");
  }
  let together = 0;
  for (let i = 0; i < 1200; i++) {
    f.step(1 / 60, rules);
    if (i % 100 === 0) together = Math.max(together, f.groups().largest);
  }
  check(f.order() > 0.85, `they come to fly alike: ${f.order()}`);
  // Flocks part and join again, so it is the best of twenty seconds that counts.
  check(together > 0.95 && f.groups().count < 20, "and form one flock");
  const midges = new Flock(400, 1);
  for (let i = 0; i < 1200; i++) midges.step(1 / 60, { ...rules, along: 0 });
  check(midges.order() < f.order(), "without matching, less so");
  f.loose();
  for (let i = 0; i < 900; i++) f.step(1 / 60, rules);
  check(f.falcon.dive > 0 && f.x.every(Number.isFinite), "a falcon stoops and the flock lives");
}
// ---- Fish
{
  const zones = { apart: 1, along: 0, together: 12, blind: 90, turn: 120, noise: 0.05, speed: 3 };
  const state = (along) => {
    const s = new School(120, 1);
    for (let i = 0; i < 3000; i++) s.step(0.05, { ...zones, along });
    let [one, round] = [0, 0];
    for (let i = 0; i < 200; i++) {
      s.step(0.05, { ...zones, along });
      const o = s.order();
      one += o.one / 200;
      round += o.round / 200;
    }
    return { one, round };
  };
  const ball = state(0);
  const mill = state(1.5);
  const school = state(8);
  check(ball.one < 0.3 && ball.round < 0.3, `no middle ring, a loose ball: ${JSON.stringify(ball)}`);
  check(mill.round > 0.45 && mill.one < 0.4, `a narrow one, a mill: ${JSON.stringify(mill)}`);
  check(school.one > 0.55 && school.round < 0.3, `a wide one, a school: ${JSON.stringify(school)}`);
}
// ---- Leaving
{
  const place = room(1.2, 1);
  const c = new Crowd(place, 60, [{ x: 8, y: 6, r: 0.5 }], 1);
  // The way out is as long as it should be, round nothing and round corners.
  near(c.far[Math.round(6.5 / 0.25) * c.gw + Math.round(10 / 0.25)], 5.3, 0.4, "straight to the door");
  let [through, inside] = [0, 0];
  for (let i = 0; i < 200 * 70 && c.out < c.n; i++) {
    c.step(0.005, 1.5);
    if (i % 100) continue;
    for (let k = 0; k < c.n; k++) {
      if (c.state[k] !== 1) continue;
      if (c.x[k] < 1 || c.y[k] < 1 || c.y[k] > place.h - 1) through++;
      if (Math.hypot(c.x[k] - 8, c.y[k] - 6) < 0.5) inside++;
    }
  }
  check(c.out === c.n && c.exits.length === c.n, `all are out: ${c.out} of ${c.n}`);
  check(through === 0 && inside === 0, "nobody goes through a wall or a pillar");
  const time = (door, wish) => {
    const q = new Crowd(room(door, 1), 90, [], 2);
    while (q.out < 85 && q.time < 120) q.step(0.005, wish);
    return q.time;
  };
  check(time(2.4, 1.5) < 0.7 * time(1.2, 1.5), "a door twice as wide is well worth it");
  const s = new Crowd(stand(1.8), 200, [], 1);
  check(s.n === 200 && Array.from(s.x, (x, i) => Number.isFinite(s.far[Math.round(s.y[i] / 0.25) * s.gw + Math.round(x / 0.25)])).filter(Boolean).length > 180, "from the seats there is a way out");
  near(span({ ax: 0, ay: 0, bx: 2, by: 0 }, 1, 3)[0], 3, 1e-12, "distance to a wall");
}
// ---- Not bumping
{
  // Two head on: if each takes the velocity nearest its wish on the right side of its line, they miss.
  const r = 0.6;
  const mine = half(4, 0, 2, 0, r, 1, 0, 0.5, 4, 0.05);
  const theirs = half(-4, 0, -2, 0, r, -1, 0, 0.5, 4, 0.05);
  const a = best([mine], 1.3, 1, 0.001);
  const b = best([theirs], 1.3, -1, -0.001);
  let least = Infinity;
  for (let t = 0; t < 4; t += 0.02) least = Math.min(least, Math.hypot(4 + (b[0] - a[0]) * t, (b[1] - a[1]) * t));
  check(least > r * 0.99, `two who each give half pass at ${least}`);
  // What the programme returns is allowed by every line, and no allowed velocity tried at random is nearer the wish.
  const rand = random(6);
  for (let k = 0; k < 40; k++) {
    const lines = Array.from({ length: 4 }, () => {
      const t = rand() * 6.283;
      return { px: 0.9 * Math.sin(t), py: -0.9 * Math.cos(t), dx: Math.cos(t), dy: Math.sin(t) };
    });
    const wish = [rand() * 2 - 1, rand() * 2 - 1];
    const ok = (v) => lines.every((l) => l.dx * (v[1] - l.py) - l.dy * (v[0] - l.px) > -1e-6) && Math.hypot(...v) < 1.3 + 1e-6;
    const v = best(lines, 1.3, ...wish);
    const off = Math.hypot(v[0] - wish[0], v[1] - wish[1]);
    let better = false;
    let any = false;
    for (let q = 0; q < 400; q++) {
      const w = [rand() * 2.6 - 1.3, rand() * 2.6 - 1.3];
      if (!ok(w)) continue;
      any = true;
      if (Math.hypot(w[0] - wish[0], w[1] - wish[1]) < off - 1e-6) better = true;
    }
    check(!any || (ok(v) && !better), "the best allowed velocity");
  }
  const run = (scene, method, n) => {
    const w = new Walkers(scene, n, 1);
    let dither = 0;
    while (w.time < 60 && w.done < n) {
      w.step(0.05, method, 3);
      dither += w.dither * 0.05;
    }
    return { w, dither: dither / w.time };
  };
  const orca = run("Across a circle", "Half each (ORCA)", 24);
  const blind = run("Across a circle", "Eyes shut", 24);
  const alone = run("Across a circle", "Each alone", 24);
  check(orca.w.done === 24 && orca.w.bumps < 3, `all across, ${orca.w.bumps} bumps`);
  check(blind.w.bumps > 100, "with eyes shut they do bump");
  check(alone.dither > 1.8 * orca.dither, "each alone, they dither");
  check(run("Two streams", "Half each (ORCA)", 60).w.bumps === 0, "streams pass");
}

console.log(`flocking: ${failures} failures`);
if (failures > 0) process.exit(1);
