// Property tests of the tyre models (run by scripts/experiment-tests.sh):
// the brush model's bristles add up to its closed form, the Magic Formula's
// peak and slope are its coefficients, no model gives more than friction
// allows, LuGre holds a parked car where a slip formula creeps, and the
// shared slip lag (used by the vehicle experiments) settles to the slip and
// holds a braked car at rest.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { brushForce, brushAligningTorque } = await import(`${root}/shared/brush.ts`);
const { magicFormula, surface, SURFACES, TyreSlip, peakSlip, tyreForce, TYRE } = await import(`${root}/shared/tyre.ts`);
const { brushTread } = await import(`${root}/brush/model.ts`);
const { linearForce } = await import(`${root}/linear/model.ts`);
const { magicForce } = await import(`${root}/magic-formula/model.ts`);
const { lugreSteady, model: lugre } = await import(`${root}/lugre/model.ts`);
const { SlopeScene, TowScene } = await import(`${root}/lugre/scenes.ts`);
const { friction } = await import(`${root}/lugre/model.ts`);

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const DEG = Math.PI / 180;
const dry = surface("Dry");
const rigInput = (alpha, kappa, load = 4000, s = dry) => ({ alpha, kappa, load, surface: s, speed: 20 });

// The brush model: 400 bristles summed match the closed form within 0.5% of
// μFz, for force and aligning torque, from no slip to full sliding.
for (const deg of [0.5, 1, 2, 4, 6, 8, 10, 15]) {
  const out = brushTread(rigInput(deg * DEG, 0), { stiffness: 19, patch: 14 });
  const f = brushForce(Math.tan(deg * DEG), 19 * 4000, 1, 4000);
  const m = brushAligningTorque(Math.tan(deg * DEG), 19 * 4000, 1, 4000, 0.07);
  check(Math.abs(out.fy - f) < 20, `brush ${deg}°: bristles ${out.fy.toFixed(1)} N, closed form ${f.toFixed(1)} N`);
  check(Math.abs(out.mz - m) < 0.005 * 4000 * 0.07, `brush ${deg}°: torque ${out.mz.toFixed(2)} vs ${m.toFixed(2)} N m`);
}
// ...the aligning torque peaks and falls while the force still rises.
{
  let peakAt = 0;
  let best = 0;
  for (let d = 0.1; d < 12; d += 0.1) {
    const m = brushTread(rigInput(d * DEG, 0), {}).mz;
    if (m > best) [best, peakAt] = [m, d];
  }
  const fAtPeak = brushTread(rigInput(peakAt * DEG, 0), {}).fy;
  check(fAtPeak < 0.8 * 4000, `brush: torque peaks (${peakAt.toFixed(1)}°) before the force nears μFz (${fAtPeak.toFixed(0)} N)`);
  check(brushTread(rigInput(15 * DEG, 0), {}).mz < 1e-6, "brush: no aligning torque once the whole patch slides");
}

// The Magic Formula: the peak is D and the slope at zero slip is B·C·D.
for (const s of SURFACES) {
  let peak = 0;
  for (let x = 0; x < 1.5; x += 0.0005) peak = Math.max(peak, magicFormula(x, s.b, s.c, s.mu, s.e));
  check(Math.abs(peak - s.mu) < 1e-4, `${s.name}: peak ${peak} = D = ${s.mu}`);
  const slope = magicFormula(1e-6, s.b, s.c, s.mu, s.e) / 1e-6;
  check(Math.abs(slope - s.b * s.c * s.mu) < 1e-3 * slope, `${s.name}: slope ${slope} = BCD = ${s.b * s.c * s.mu}`);
  check(Math.abs(magicFormula(peakSlip(s), s.b, s.c, s.mu, s.e) - s.mu) < 1e-6, `${s.name}: peakSlip finds the peak`);
}
// ...and the "brush model's shape" preset follows the brush curve within 2% RMS of μFz.
{
  let sum = 0;
  for (let i = 1; i <= 120; i++) {
    const x = (0.6 * i) / 120;
    const brush = brushForce(x, 19, 1, 1);
    sum += (magicFormula(x, 10.9, 1.74, 1, 1) - brush) ** 2;
  }
  check(Math.sqrt(sum / 120) < 0.02, `MF fitted to the brush: RMS ${Math.sqrt(sum / 120)}`);
}

// No model gives more than friction allows: |F| ≤ μ Fz (the Magic Formula's
// μ with load sensitivity; LuGre's static μ plus its small viscous term).
for (const s of SURFACES) {
  for (let i = 0; i < 400; i++) {
    const alpha = (Math.random() - 0.5) * 40 * DEG;
    const kappa = (Math.random() - 0.5) * 1.2;
    const load = 1000 + Math.random() * 7000;
    const inp = rigInput(alpha, kappa, load, s);
    for (const [name, f, cap] of [
      ["linear", linearForce(inp, {}), s.mu * load],
      ["brush", brushTread(inp, {}, 100), s.mu * load],
      ["magic formula", magicForce(inp, { b: s.b, c: s.c, e: s.e }), s.mu * load * Math.max(0.5, 1 - 0.15 * (load / 4000 - 1))],
      ["lugre", lugreSteady(inp, {}), s.mu * load * 1.05],
    ]) {
      check(Math.hypot(f.fx, f.fy) <= cap * (1 + 1e-9), `${name} on ${s.name}: |F| ${Math.hypot(f.fx, f.fy)} > ${cap}`);
    }
  }
}

// LuGre's slope of steady force at small slip matches the other models' (19 per unit slip).
{
  const f = lugreSteady(rigInput(0, 0.001), {}).fx / 4000;
  check(Math.abs(f / 0.001 - 19) < 1, `LuGre slip stiffness ${f / 0.001} ≈ 19`);
}
// ...and at speed its dynamic force settles onto the steady curve.
{
  lugre.reset();
  let out;
  for (let i = 0; i < 500; i++) out = lugre.step(rigInput(5 * DEG, 0), 0.001, {});
  const steady = lugreSteady(rigInput(5 * DEG, 0), {});
  check(Math.abs(out.fy - steady.fy) < 0.01 * steady.fy, `LuGre settles: ${out.fy} vs ${steady.fy}`);
}

// Parked on a 30% slope: LuGre holds still after a few millimetres of
// twist, the slip formula creeps (at about 8 mm/s); on a slope steeper than
// static friction allows (110%), both slide.
{
  const f = friction(dry, {});
  const scene = new SlopeScene();
  for (let i = 0; i < 60000; i++) scene.step(0.001, 30, dry, f);
  check(Math.abs(scene.lugre.x) < 0.005 && Math.abs(scene.lugre.v) < 1e-6, `LuGre holds on 30%: moved ${scene.lugre.x} m`);
  check(scene.formula.x > 0.3 && scene.formula.v > 0.005, `slip formula creeps on 30%: ${scene.formula.x} m, ${scene.formula.v} m/s`);
  const steep = new SlopeScene();
  for (let i = 0; i < 5000; i++) steep.step(0.001, 110, dry, f);
  check(steep.lugre.v > 0.5, `LuGre slides on 110%: ${steep.lugre.v} m/s`);
}

// Towed with locked wheels at 5 cm/s, friction falling with speed (Stribeck
// 0.1 m/s): LuGre sticks and slips (the rope's force swings by more than
// 2 kN), the slip formula slides steadily (it swings by less than 0.1 kN).
{
  const f = friction(dry, { stribeck: 0.1 });
  const scene = new TowScene();
  let lo = [Infinity, Infinity];
  let hi = [0, 0];
  for (let i = 0; i < 80000; i++) {
    scene.step(0.001, 0.05, dry, f);
    if (i > 40000) {
      lo = [Math.min(lo[0], scene.ropeLugre), Math.min(lo[1], scene.ropeFormula)];
      hi = [Math.max(hi[0], scene.ropeLugre), Math.max(hi[1], scene.ropeFormula)];
    }
  }
  check(hi[0] - lo[0] > 2000, `LuGre stick-slip: rope ${lo[0]}–${hi[0]} N`);
  check(hi[1] - lo[1] < 100, `slip formula steady: rope ${lo[1]}–${hi[1]} N`);
}

// The shared slip lag: at steady speed its slip settles to κ and tan α
// within a few relaxation lengths, and its force is then the plain formula's.
{
  const lag = new TyreSlip();
  let force;
  for (let i = 0; i < 200; i++) force = lag.update(0.001, 20, -20 * Math.tan(4 * DEG), 20 * 1.05, dry, 4000);
  check(Math.abs(lag.sx - 0.05) < 1e-3 && Math.abs(lag.sy - Math.tan(4 * DEG)) < 1e-3, `slip lag settles: ${lag.sx}, ${lag.sy}`);
  const plain = tyreForce(dry, 4000, 0.05, Math.tan(4 * DEG));
  check(Math.abs(force[0] - plain[0]) < 5 && Math.abs(force[1] - plain[1]) < 5, "slip lag force matches the formula at speed");
}
// ...and a braked car on a 20% slope (four lagged tyres, wheels locked) stops
// within centimetres and stays stopped.
for (const s of [dry, surface("Wet")]) {
  const tyres = [0, 1, 2, 3].map(() => new TyreSlip());
  const mass = 1400;
  const theta = Math.atan(0.2);
  const load = (mass * 9.81 * Math.cos(theta)) / 4;
  let x = 0;
  let v = 0;
  let maxAfter = 0;
  for (let i = 0; i < 20000; i++) {
    let f = mass * 9.81 * Math.sin(theta);
    for (const t of tyres) f += t.update(0.001, v, 0, 0, s, load)[0];
    v += (0.001 * f) / mass;
    x += v * 0.001;
    if (i > 10000) maxAfter = Math.max(maxAfter, Math.abs(v));
  }
  check(Math.abs(x) < 0.1 && maxAfter < 1e-4, `${s.name}: braked car on 20% stops (moved ${x} m, speed ${maxAfter} m/s)`);
}
check(TYRE.radius > 0, "tyre constants");

if (failures > 0) {
  console.error(`${failures} tyre test(s) failed`);
  process.exit(1);
}
console.log("tyre models: all checks passed");
