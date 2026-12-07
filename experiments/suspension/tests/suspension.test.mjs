// Property tests of the suspension models (run by scripts/experiment-tests.sh):
// the quarter car's simulated response to a sine road matches its transfer
// function; the half car with a dynamic index of 1 is two quarter cars;
// the full car's steady roll matches its formula and its load transfer
// follows its roll stiffness; and the effects the READMEs describe are
// measured: the damping trade, skyhook's comfort and its cost, Olley's rule,
// anti-roll bars over one-sided bumps.

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { QuarterCar, Rms, corner, passive, response, modes } = await import(`${root}/shared/quarter.ts`);
const { roadFor } = await import(`${root}/shared/road.ts`);
const quarter = await import(`${root}/quarter-car/model.ts`);
const sky = await import(`${root}/skyhook/model.ts`);
const half = await import(`${root}/half-car/model.ts`);
const full = await import(`${root}/full-car/model.ts`);
const G = 9.81;
const dt = 0.0005;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

// The quarter car against its transfer function: a 1 mm sine road (small
// enough that the tyre never leaves it), the steady amplitude of the body's
// acceleration and the tyre's load, within 1.5%.
const p = corner();
for (const f of [0.6, 1.15, 3, 8, 11.8, 18]) {
  const q = new QuarterCar(p);
  const damper = passive(p.c);
  const T = Math.max(20, 40 / f);
  let accel = 0;
  let load = 0;
  for (let t = 0; t < T; t += dt) {
    q.step(dt, 0.001 * Math.sin(2 * Math.PI * f * (t + dt)), damper);
    if (t > T - Math.max(3, 6 / f)) {
      accel = Math.max(accel, Math.abs(q.accel));
      load = Math.max(load, Math.abs(q.load - (p.ms + p.mu) * G));
    }
  }
  const r = response(p, f);
  check(Math.abs(accel / 0.001 / r.accel - 1) < 0.015, `quarter car at ${f} Hz: body ${(accel / 0.001).toFixed(1)} against ${r.accel.toFixed(1)}`);
  check(Math.abs(load / 0.001 / r.load - 1) < 0.015, `quarter car at ${f} Hz: tyre ${(load / 0.001).toFixed(0)} against ${r.load.toFixed(0)}`);
}
// Lightly damped, the response peaks at the two modes.
const light = corner(1.2, 0.05);
const [body, hop] = modes(light);
const gain = (f) => response(light, f).body;
check(gain(body) > gain(body * 0.8) && gain(body) > gain(body * 1.2), `body mode ${body} Hz is not a peak`);
const wheelGain = (f) => response(light, f).travel;
check(wheelGain(hop) > wheelGain(hop * 0.85) && wheelGain(hop) > wheelGain(hop * 1.15), `wheel mode ${hop} Hz is not a peak`);

// The half car with I = M a b: its front corner moves exactly as a quarter
// car of mass M b / L.
{
  const hp = half.halfCar(1.2, 1.2, 0.3, 1);
  const h = new half.HalfCar(hp);
  const msf = (hp.mass * hp.b) / (hp.a + hp.b);
  const q = new QuarterCar({ ms: msf, mu: hp.muf, ks: hp.kf, kt: hp.kt, c: hp.cf });
  const road = roadFor("Rough road", 20);
  let worst = 0;
  for (let t = 0; t < 8; t += dt) {
    const x = 20 * t;
    h.step(dt, road.height(x), road.height(x - hp.a - hp.b));
    q.step(dt, road.height(x), passive(hp.cf));
    worst = Math.max(worst, Math.abs(h.frontAccel - q.accel));
  }
  check(worst < 1e-9, `half car's front corner differs from the quarter car by ${worst} m/s²`);
}

// The full car's steady roll in a bend, and its load transfer, for several
// bar settings: the roll within 1% of φ = M h ay / (Kφ − M g h), the front
// axle's share of the load transfer within 1 point of its share of the
// roll stiffness.
for (const [front, rear] of [
  [15000, 5000],
  [0, 0],
  [40000, 40000],
  [5000, 30000],
]) {
  const fp = full.fullCar(front, rear);
  const c = new full.FullCar(fp);
  const road = full.bend();
  const v = 70 / 3.6;
  let held = null;
  for (let t = 0; v * t < 200 && held === null; t += dt) {
    const s = v * t;
    const ay = v * v * road.curvature(s);
    c.step(dt, [0, 0, 0, 0], ay);
    if (s > 180) held = { roll: c.s[4], loads: c.loads.slice(), ay };
  }
  const want = full.steadyRoll(fp, held.ay);
  check(Math.abs(held.roll / want - 1) < 0.01, `bars ${front}/${rear}: roll ${held.roll} against ${want}`);
  const tf = held.loads[1] - held.loads[0];
  const tr = held.loads[3] - held.loads[2];
  const K = full.rollStiffness(fp);
  check(Math.abs(tf / (tf + tr) - K.front / K.total) < 0.01, `bars ${front}/${rear}: front load transfer ${(tf / (tf + tr)).toFixed(3)} against roll stiffness ${(K.front / K.total).toFixed(3)}`);
}

/** Runs quarter cars over a road; returns each one's [body RMS, tyre load RMS share]. */
function ride(entries, scene, kmh) {
  const v = kmh / 3.6;
  const road = roadFor(scene, v);
  const cars = entries.map((e) => ({ e, q: new QuarterCar(e.corner), c: new Rms(), h: new Rms() }));
  for (let t = 0; t < road.duration(v); t += dt) {
    const zr = road.height(v * t);
    for (const k of cars) {
      k.q.step(dt, zr, k.e.damper);
      const still = (k.e.corner.ms + k.e.corner.mu) * G;
      k.c.add(k.q.accel, dt);
      k.h.add((k.q.load - still) / still, dt);
    }
  }
  return cars.map((k) => [k.c.value, k.h.value]);
}

// The damping trade on the rough road: soft damping lets the tyre's load
// swing more; hard damping shakes the body more.
const [soft] = ride(quarter.make({ damping: 0.1 }), "Rough road", 80);
const [mid] = ride(quarter.make({ damping: 0.3 }), "Rough road", 80);
const [hard] = ride(quarter.make({ damping: 0.7 }), "Rough road", 80);
check(soft[1] > mid[1] * 1.3, `soft damping should hold the road worse (${soft[1]} vs ${mid[1]})`);
check(hard[0] > mid[0] * 1.2, `hard damping should shake the body more (${hard[0]} vs ${mid[0]})`);

// Skyhook against the passive car: a smoother body (by more than 20%), paid
// for in tyre load.
const [passiveCar, skyCar] = ride(sky.make({ sky: 1 }), "Rough road", 80);
check(skyCar[0] < passiveCar[0] * 0.8, `skyhook body ${skyCar[0]} against passive ${passiveCar[0]}`);
check(skyCar[1] > passiveCar[1], `skyhook should hold the road less well (${skyCar[1]} vs ${passiveCar[1]})`);

// Olley's rule: a softer front pitches less on the rough road than a softer rear.
function pitching(front, rear) {
  const h = half.make({ front, rear });
  const road = roadFor("Rough road", 80 / 3.6);
  const r = new Rms();
  for (let t = 0; t < road.duration(80 / 3.6); t += dt) {
    const x = (80 / 3.6) * t;
    h.step(dt, road.height(x), road.height(x - h.wheelbase));
    r.add(h.s[3], dt);
  }
  return r.value;
}
const olley = pitching(1.1, 1.3);
const reversed = pitching(1.3, 1.1);
check(olley < reversed * 0.85, `Olley: pitch rate ${olley} against ${reversed}`);

// Anti-roll bars over bumps under one side: the bar carries the bump across,
// so the body rolls about more with stiff bars than with none.
function oneSided(bars) {
  const fp = full.fullCar(bars, bars);
  const c = new full.FullCar(fp);
  const road = full.oneSided();
  const v = 70 / 3.6;
  const r = new Rms();
  for (let t = 0; v * t < road.length - 40; t += dt) {
    const s = v * t;
    c.step(dt, full.corners(fp).map(([x, y]) => road.height(s + x, y)), 0);
    r.add(c.s[5], dt);
  }
  return r.value;
}
const none = oneSided(0);
const stiff = oneSided(40000);
check(stiff > none * 1.2, `one-sided bumps: roll rate with stiff bars ${stiff} against ${none} without`);

if (failures > 0) {
  console.error(`suspension: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("suspension: all checks passed");
