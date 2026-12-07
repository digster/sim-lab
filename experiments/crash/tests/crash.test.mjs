// Property tests of the crash cars (run by scripts/experiment-tests.sh):
// every joule is accounted for; the car settles on its tyres with their
// loads summing to its weight; the rigid car leaves at e times its speed;
// the crumpling car rebounds slower and peaks lower than the springy one,
// its mean deceleration agrees with v² / (2 × crush), its peak is set by
// its yield force until the crumple zone runs out; a beam that has bent
// keeps its new length and never carries more than its deform force, and
// the elastic car keeps its shape.

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { TYRE, WALL, G } = await import(`${root}/shared/truss.ts`);
const make = {};
for (const m of ["rigid", "elastic", "plastic"]) make[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

const STEP = 5e-5;
/** Runs a crash for `secs`, returning its numbers: the worst energy error, the peak 3 ms deceleration (g), the most crush (m), the rebound (km/h), and the mean deceleration from first touch to standstill (g). */
function crash(model, params, secs = 0.35, each = () => {}) {
  const car = make[model](params);
  const arrived = car.total();
  const speeds = [];
  let worst = 0;
  let peak = 0;
  let most = 0;
  let stopped = Number.NaN;
  for (let i = 0; i * STEP < secs; i++) {
    car.step(STEP);
    each(car);
    worst = Math.max(worst, Math.abs(car.total() / arrived - 1));
    most = Math.max(most, car.crush());
    if (i % 2 === 1) {
      speeds.push(car.cabinVelocity()[0]);
      if (speeds.length > 30) peak = Math.max(peak, (speeds.at(-31) - speeds.at(-1)) / 0.003 / G);
    }
    if (Number.isNaN(stopped) && car.cabinVelocity()[0] <= 0) stopped = car.time;
  }
  const v = (params.speed ?? 56) / 3.6;
  return { car, worst, peak, most, rebound: -car.cabinVelocity()[0] * 3.6, mean: v / (stopped - car.touched) / G, byCrush: (v * v) / (2 * most) / G };
}

// Energy: kinetic + stored + dissipated stays what the car arrived with.
const runs = {};
for (const model of ["rigid", "elastic", "plastic"]) {
  for (const speed of [30, 56, 90]) {
    const r = crash(model, { speed });
    runs[`${model} ${speed}`] = r;
    check(r.worst < 0.01, `${model} at ${speed} km/h: energy drifts ${(r.worst * 100).toFixed(2)}%`);
  }
}

// At rest on its tyres, their loads sum to the car's weight.
{
  const car = make.elastic({ speed: 0 });
  const weight = car.m.reduce((s, m) => s + m, 0) * G;
  const load = car.wheels.reduce((s, i) => s + TYRE.k * Math.max(0, TYRE.radius - car.x[i][1]), 0);
  check(Math.abs(load / weight - 1) < 0.01, `resting tyre loads ${load.toFixed(0)} N against the weight ${weight.toFixed(0)} N`);
  check(car.x.every((p) => p[0] < WALL), "the car starts clear of the wall");
}

// The rigid car leaves at e times the speed it arrived with.
for (const e of [0, 0.5, 1]) {
  const r = crash("rigid", { restitution: e });
  check(Math.abs(r.rebound - e * 56) < 0.02 * 56, `rigid, e = ${e}: rebounds at ${r.rebound.toFixed(1)} km/h, not ${(e * 56).toFixed(1)}`);
}

// Crumpling against springing back, at 56 km/h: slower rebound, lower peak; the rigid car's peak is higher still.
{
  const [rigid, elastic, plastic] = ["rigid", "elastic", "plastic"].map((m) => runs[`${m} 56`]);
  check(plastic.rebound < 0.25 * elastic.rebound, `plastic rebounds at ${plastic.rebound.toFixed(1)} km/h against elastic ${elastic.rebound.toFixed(1)}`);
  check(plastic.peak < 0.5 * elastic.peak && elastic.peak < rigid.peak, `peaks out of order: rigid ${rigid.peak.toFixed(0)}, elastic ${elastic.peak.toFixed(0)}, plastic ${plastic.peak.toFixed(0)} g`);
  check(elastic.rebound > 0.6 * 56, `the elastic car rebounds at only ${elastic.rebound.toFixed(1)} km/h`);
}

// The crumpling car's mean deceleration agrees with v² / (2 × crush); its
// peak is set by its yield force (about the same at 30 and 56 km/h) until
// the crumple zone runs out (90 km/h).
for (const speed of [30, 56, 90]) {
  const r = runs[`plastic ${speed}`];
  check(Math.abs(r.mean / r.byCrush - 1) < 0.2, `plastic at ${speed} km/h: mean ${r.mean.toFixed(1)} g against v²/(2 crush) ${r.byCrush.toFixed(1)} g`);
}
{
  const [slow, mid, fast] = [30, 56, 90].map((s) => runs[`plastic ${s}`]);
  check(Math.abs(slow.peak / mid.peak - 1) < 0.25, `plastic peaks at 30 and 56 km/h differ: ${slow.peak.toFixed(0)}, ${mid.peak.toFixed(0)} g`);
  check(fast.peak > 2 * mid.peak && fast.most > 1.1, `at 90 km/h the crumple zone should run out: peak ${fast.peak.toFixed(0)} g, crush ${fast.most.toFixed(2)} m`);
}

// A bent beam keeps its new length and never pulls or pushes past its
// deform force; the elastic car keeps its shape.
{
  let over = 0;
  const r = crash("plastic", {}, 0.35, (car) => {
    for (const b of car.beams) {
      if (b.broken) continue;
      const spring = (b.spec.spring * (b.length - b.rest)) / b.rest;
      over = Math.max(over, Math.abs(spring) / b.spec.deform - 1);
    }
  });
  check(over < 1e-9, `a beam's spring force passed its deform force by ${(over * 100).toFixed(3)}%`);
  const bent = r.car.beams.filter((b) => Math.abs(b.rest / b.first - 1) > 0.01);
  check(bent.length > 5 && r.car.crush() > 0.5, `the plastic car should stay crushed: ${bent.length} beams bent, crush ${r.car.crush().toFixed(2)} m`);
  const elastic = runs["elastic 56"].car;
  check(elastic.beams.every((b) => b.rest === b.first) && elastic.crush() < 0.05, `the elastic car should keep its shape: crush ${elastic.crush().toFixed(3)} m`);
}

if (failures > 0) {
  console.error(`crash: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("crash: all checks passed");
