// Property tests of the racing lines (run by scripts/experiment-tests.sh):
// every line stays on the track; the shortest path is the shortest and the
// minimum-curvature line has the least curvature (the sum of squared second
// differences it minimises); the speed profile stays inside the grip
// ellipse; a circle gives the textbook lap time; and the lap times come out
// in the order the README gives.

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { stations, TRACKS, linePoints, lineLength } = await import(`${root}/shared/track.ts`);
const { profile, carFor, gripAt, G } = await import(`${root}/shared/profile.ts`);
const NAMES = ["centreline", "shortest-path", "minimum-curvature", "minimum-lap-time"];
const make = {};
for (const m of NAMES) make[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

/** The sum of squared second differences, what the minimum-curvature line minimises. */
function bend(points) {
  const n = points.length;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = points[(i - 1 + n) % n];
    const b = points[i];
    const c = points[(i + 1) % n];
    s += (a[0] - 2 * b[0] + c[0]) ** 2 + (a[1] - 2 * b[1] + c[1]) ** 2;
  }
  return s;
}

for (const downforce of ["None", "Race car wings"]) {
  const car = carFor(downforce);
  for (const track of Object.keys(TRACKS)) {
    const st = stations(TRACKS[track], 12);
    const lines = {};
    for (const name of NAMES) {
      const f = make[name]();
      f.reset(st, car);
      while (!f.iterate(1e9)) {}
      lines[name] = f.alpha;
      check(f.alpha.every((a) => Math.abs(a) <= st.room + 1e-9), `${track}: ${name} leaves the track`);
    }
    const pts = Object.fromEntries(NAMES.map((n) => [n, linePoints(st, lines[n])]));
    const length = Object.fromEntries(NAMES.map((n) => [n, lineLength(pts[n])]));
    const curve = Object.fromEntries(NAMES.map((n) => [n, bend(pts[n])]));
    const lap = Object.fromEntries(NAMES.map((n) => [n, profile(pts[n], car).time]));
    for (const n of NAMES) {
      check(length["shortest-path"] <= length[n] + 1e-6, `${track}: ${n} (${length[n].toFixed(2)} m) is shorter than the shortest path (${length["shortest-path"].toFixed(2)} m)`);
      check(curve["minimum-curvature"] <= curve[n] * (1 + 1e-6), `${track}: ${n} bends less than the minimum-curvature line`);
    }
    check(lap["minimum-lap-time"] <= lap["minimum-curvature"] + 1e-9 && lap["minimum-curvature"] < lap.centreline && lap["minimum-curvature"] < lap["shortest-path"], `${track} (${downforce}): laps out of order ${JSON.stringify(lap)}`);

    // Inside the grip ellipse: the tyres' share of each step's change of
    // speed and the corner's sideways acceleration within μ (g + D v² / m),
    // taken where the solver takes them (an accelerating step at its start,
    // a braking step at its end, where the air's drag helps it slow).
    const p = profile(pts["minimum-lap-time"], car);
    const n = p.speed.length;
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const v = p.speed[i];
      const next = p.speed[j];
      const along = (next * next - v * v) / (2 * p.step[i]);
      const [u, k, tyre] = along >= 0 ? [v, p.curvature[i], along] : [next, p.curvature[j], -along - (car.drag * next * next) / car.mass];
      const a = gripAt(car, u);
      worst = Math.max(worst, ((u * u * Math.abs(k)) / a) ** 2 + (Math.max(0, tyre) / a) ** 2);
    }
    check(worst < 1.05, `${track} (${downforce}): the profile leaves the grip ellipse (${worst.toFixed(3)})`);
  }
}

// A true circle of 60 m, no downforce: a lap of it at the grip's limit is 2π R / √(μ g R).
{
  const car = carFor("None");
  const R = 60;
  const ring = Array.from({ length: 126 }, (_, i) => [R * Math.cos((2 * Math.PI * i) / 126), R * Math.sin((2 * Math.PI * i) / 126)]);
  const time = profile(ring, car).time;
  const textbook = (2 * Math.PI * R) / Math.sqrt(car.mu * G * R);
  check(Math.abs(time / textbook - 1) < 0.002, `circle: lap ${time.toFixed(3)} s against ${textbook.toFixed(3)} s`);
}

if (failures > 0) {
  console.error(`racing line: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("racing line: all checks passed");
