// Property tests of the Gears experiment (run by scripts/experiment-tests.sh):
// involute teeth touch without overlapping at every angle (so the speed
// ratio is exact), the contact ratio counts the teeth in mesh, the gearbox's
// ratios and synchronising behave, and the planetary set obeys Willis's
// equation and balances torque and power.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { outline, internalOutline, meshExternal, meshInternal, radii } = await import(`${root}/shared/involute.ts`);
const { pair, contacts, follower, contactPoint } = await import(`${root}/gear-pair/model.ts`);
const box = await import(`${root}/layshaft-gearbox/model.ts`);
const { Shifter } = await import(`${root}/layshaft-gearbox/driver.ts`);
const planetary = await import(`${root}/planetary/model.ts`);

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const DEG = Math.PI / 180;

/** Points of an outline turned by `a` about the origin, then moved by (dx, 0). */
const place = (pts, a, dx = 0) => pts.map(([x, y]) => [dx + x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
function inside([px, py], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
function distance([px, py], poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const [bx, by] = poly[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + dx * t - px, ay + dy * t - py));
  }
  return best;
}

// Gear pairs: across one tooth pitch, gear 2 (turned by `follower`, the
// exact ratio) touches gear 1 (within 0.5% of a module) and never digs into
// it by more than that: involute flanks stay conjugate at every angle.
for (const [z1, z2, deg] of [
  [17, 40, 20],
  [20, 20, 20],
  [12, 50, 25],
  [24, 36, 14.5],
]) {
  const p = pair(z1, z2, 0.004, deg * DEG);
  const tol = 0.005 * 0.004;
  const g1 = outline(p.g1, 60);
  const g2 = outline(p.g2, 60);
  let worstGap = 0;
  let worstDig = 0;
  for (let i = 0; i < 24; i++) {
    const t1 = ((2 * Math.PI) / z1) * (i / 24);
    const a = place(g1, t1);
    // Only gear 1's teeth near the mesh matter.
    const near = a.filter(([x, y]) => x > p.r1.root * 0.7 && Math.abs(y) < 3 * p.g1.module);
    const b = place(g2, follower(p, t1), p.centre).filter(([x, y]) => x < p.centre - p.r2.root * 0.9 && Math.abs(y) < 3 * p.g1.module);
    let gap = Infinity;
    for (const pt of b) {
      const d = distance(pt, near);
      if (inside(pt, a)) worstDig = Math.max(worstDig, d);
      else gap = Math.min(gap, d);
    }
    worstGap = Math.max(worstGap, gap);
  }
  if (process.env.SHOW) console.log(`${z1}/${z2} at ${deg}°: gap ${(worstGap * 1e6).toFixed(2)} µm, overlap ${(worstDig * 1e6).toFixed(2)} µm`);
  check(worstGap < tol, `${z1}/${z2} at ${deg}°: teeth part by up to ${(worstGap * 1e6).toFixed(1)} µm`);
  check(worstDig < tol, `${z1}/${z2} at ${deg}°: teeth overlap by up to ${(worstDig * 1e6).toFixed(1)} µm`);
  // The contact ratio is the average number of pairs in mesh.
  let sum = 0;
  for (let i = 0; i < 1000; i++) sum += contacts(p, ((2 * Math.PI) / z1) * ((i + 0.5) / 1000)).length;
  check(Math.abs(sum / 1000 - p.contactRatio) < 0.01, `${z1}/${z2}: ${sum / 1000} pairs on average, contact ratio ${p.contactRatio}`);
  // ...and every contact point lies on gear 1's flank.
  for (const s of contacts(p, 0.03)) check(distance(contactPoint(p, s), place(g1, 0.03)) < tol, `${z1}/${z2}: contact at s = ${s} off the flank`);
}

// The layshaft gearbox: in each gear with the clutch up, the output turns at
// input / ratio, and the ratios are the teeth's.
check(Math.abs(box.ratio(1) - (33 / 23) * (40 / 16)) < 1e-12 && box.ratio(4) === 1 && box.ratio("R") < 0, "gearbox ratios from the teeth");
for (const g of box.GEARS) {
  const b = new box.Gearbox();
  b.start(g, g === "R" ? -3 : 8);
  for (let i = 0; i < 500; i++) b.step(0.001, { throttle: 0.3, brake: 0, clutch: 0, lever: g });
  check(Math.abs(b.output - b.input / box.ratio(g)) < 1e-9, `gear ${g}: output ${b.output}, input/ratio ${b.input / box.ratio(g)}`);
}
// The script drives up to fifth, synchronising each change in under 0.3 s.
{
  const b = new box.Gearbox();
  const s = new Shifter();
  b.start(1, 4);
  const times = [];
  let top = 0;
  for (let i = 0; i < 40000; i++) {
    b.step(0.001, s.controls(0.001, b, new Set()));
    for (const e of b.events) times.push(Number(/after (\d+) ms/.exec(e)[1]));
    b.events = [];
    if (typeof b.engaged === "number") top = Math.max(top, b.engaged);
  }
  check(top === 5, `the script reaches fifth (got ${top})`);
  check(times.length >= 4 && Math.max(...times) < 300, `synchronising times ${times.join(", ")} ms`);
}
// Without synchromesh: changing up at once grinds (the input shaft is too
// fast), and engages once it has slowed to the new gear's speed.
{
  const b = new box.Gearbox();
  b.synchromesh = false;
  b.start(1, 6);
  for (let i = 0; i < 300; i++) b.step(0.001, { throttle: 0.5, brake: 0, clutch: 1, lever: 2 });
  check(b.grinding && b.engaged === "N", "crash box: grinds straight after the lever moves");
  let n = 0;
  while (b.engaged !== 2 && n++ < 5000) b.step(0.001, { throttle: 0, brake: 0, clutch: 1, lever: 2 });
  check(b.engaged === 2, "crash box: engages once the speeds match");
}
// Reverse has no synchroniser: at rest with the input shaft still spinning
// it grinds; once the shaft stops, it goes in.
{
  const b = new box.Gearbox();
  b.start("N", 0);
  b.input = 80;
  for (let i = 0; i < 100; i++) b.step(0.001, { throttle: 0, brake: 1, clutch: 1, lever: "R" });
  check(b.grinding, "reverse grinds while the input shaft spins");
  let n = 0;
  while (b.engaged !== "R" && n++ < 20000) b.step(0.001, { throttle: 0, brake: 1, clutch: 1, lever: "R" });
  check(b.engaged === "R", "reverse goes in once the input shaft has stopped");
}

// The planetary set: Willis's equation, torque and power balance, and the
// textbook ratios (sun 30, ring 72).
const zs = 30;
const zr = planetary.RING_TEETH;
for (const a of planetary.ARRANGEMENTS) {
  const s = planetary.solve(a, 1500, 150, zs, 2000);
  const willis = zs * s.speed.sun + zr * s.speed.ring - (zs + zr) * s.speed.carrier;
  check(Math.abs(willis) < 1e-9, `${a.name}: Willis ${willis}`);
  const t = s.torque.sun + s.torque.ring + s.torque.carrier;
  check(Math.abs(t) < 1e-9, `${a.name}: torques add to ${t}`);
  const power = s.torque.sun * s.speed.sun + s.torque.ring * s.speed.ring + s.torque.carrier * s.speed.carrier;
  check(Math.abs(power) < 1e-6, `${a.name}: powers add to ${power}`);
}
const ratio = (name) => planetary.solve(planetary.ARRANGEMENTS.find((a) => a.name.startsWith(name)), 1500, 150, zs).ratio;
check(Math.abs(ratio("Sun in, ring held") - (1 + zr / zs)) < 1e-12, "sun in, ring held: 1 + zr/zs");
check(Math.abs(ratio("Carrier in, ring held") - 1 / (1 + zr / zs)) < 1e-12, "carrier in, ring held: overdrive");
check(Math.abs(ratio("Ring in, sun held") - (1 + zs / zr)) < 1e-12, "ring in, sun held: 1 + zs/zr");
check(Math.abs(ratio("Carrier in, sun held") - 1 / (1 + zs / zr)) < 1e-12, "carrier in, sun held: overdrive");
check(Math.abs(ratio("Sun in, carrier held") + zr / zs) < 1e-12, "sun in, carrier held: −zr/zs, reverse");
check(Math.abs(ratio("Sun and ring locked") - 1) < 1e-12, "locked: direct drive");
// Every planet meshes with sun and ring at once (the assembly condition
// (zs + zr) / 3 whole), at any sun and carrier angles.
for (const sun of [18, 24, 30, 36]) {
  const zp = planetary.planetTeeth(sun);
  for (const [as, ac] of [
    [0, 0],
    [0.7, 0.2],
    [2.1, -1.3],
  ]) {
    const ring = ((sun + zr) * ac - sun * as + (zp - 1) * Math.PI) / zr;
    for (let k = 0; k < 3; k++) {
      const b = ac + (2 * Math.PI * k) / 3;
      const bySun = meshExternal(sun, as, zp, b);
      const byRing = meshInternal(zr, ring, zp, b);
      const pitch = (2 * Math.PI) / zp;
      const off = (((bySun - byRing) % pitch) + pitch) % pitch;
      check(Math.min(off, pitch - off) < 1e-9, `sun ${sun}: planet ${k} meshes with sun and ring (off by ${off})`);
    }
  }
}
check(Math.abs(radii({ teeth: 72, module: 0.002, pressure: 0.35 }).pitch - 0.072) < 1e-12 && internalOutline({ teeth: 72, module: 0.002, pressure: 0.35 }).length > 0, "ring geometry");

if (failures > 0) {
  console.error(`${failures} gears test(s) failed`);
  process.exit(1);
}
console.log("gears: all checks passed");
