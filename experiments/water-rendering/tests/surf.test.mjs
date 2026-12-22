// The shallow-water solver against what is known exactly: still water stays
// still over any bed, no water is lost, a dam break has Stoker's shape, and
// waves grow as they shoal.
import { G, Shallow } from "../breaking-waves/shallow.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// A lake at rest over bumps and an island that stands out of it.
{
  const s = new Shallow(40, 30, 0.5, (x, y) => -2 + 3 * Math.exp(-((x - 10) ** 2 + (y - 7) ** 2) / 6) + 0.4 * Math.sin(x) * Math.sin(y * 0.8378), () => 0);
  const v = s.volume();
  for (let i = 0; i < 200; i++) s.step(0.03);
  const worst = Math.max(...s.p.map(Math.abs), ...s.q.map(Math.abs));
  check(worst < 1e-10, `still water moved: ${worst}`);
  near(s.volume(), v, 1e-9, "still water's volume");
}
// Sloshing between walls: none lost.
{
  const s = new Shallow(60, 20, 0.5, (x) => -1.5 + 0.06 * x, (x, y) => 0.5 * Math.exp(-((x - 8) ** 2 + (y - 5) ** 2) / 4));
  const v = s.volume();
  for (let i = 0; i < 600; i++) s.step(Math.min(0.03, s.limit()));
  near(s.volume() / v, 1, 1e-6, "volume after sloshing onto a beach");
}
// A dam break onto shallower water (Stoker, 1957): a bore of height h_m running at speed s.
{
  const [hl, hr] = [2, 0.5];
  const s = new Shallow(800, 1, 0.1, () => 0, (x) => (x < 40 ? hl : hr));
  s.roughness = 0;
  while (s.time < 4) s.step(Math.min(s.limit(), 4 - s.time));
  // The middle depth satisfies u from the rarefaction = u behind the bore; found by bisection.
  let [a, b] = [hr, hl];
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    const f = 2 * (Math.sqrt(G * hl) - Math.sqrt(G * m)) - (m - hr) * Math.sqrt((G * (m + hr)) / (2 * m * hr));
    if (f > 0) a = m;
    else b = m;
  }
  const speed = Math.sqrt((G * a * (a + hr)) / (2 * hr));
  near(s.h[Math.round((40 + 0.6 * speed * 4) / 0.1)], a, 0.01, "depth behind the bore");
  let front = 0;
  for (let i = 0; i < 800; i++) if (s.h[i] > (a + hr) / 2) front = (i + 1) * 0.1;
  near(front, 40 + speed * 4, 0.25, "where the bore has got to");
}
// A small wave moving into shallower water grows as depth^(−1/4) (Green's law).
{
  const bed = (x) => (x < 100 ? -8 : x < 300 ? -8 + (7 * (x - 100)) / 200 : -1);
  const s = new Shallow(1000, 1, 0.5, bed, () => 0);
  s.roughness = 0;
  const T = 12;
  s.inflow = (_y, t) => (t < T ? 0.01 * Math.sin((Math.PI * t) / T) ** 2 : 0);
  let deep = 0;
  let shallow = 0;
  while (s.time < 85) {
    s.step(s.limit());
    deep = Math.max(deep, s.h[100] - 8);
    shallow = Math.max(shallow, s.h[700] - 1);
  }
  near(deep, 0.01, 4e-4, "the wave that was sent in");
  near(shallow / deep, 8 ** 0.25, 0.12, "growth from 8 m of water to 1 m (the solver flattens peaks a little)");
}

console.log(`surf: ${failures} failures`);
if (failures > 0) process.exit(1);
