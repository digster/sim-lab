// Magnetism: fields and fluxes against closed forms, forces that obey
// Newton's third law and the conservation of energy, motors against their
// textbook curves, and levitation against Routh's test.
import { field, force, pull } from "../field-lines/magnets.ts";
import { Coil, elliptic, flux, massOf, mutual, pipeDrag } from "../induction/ring.ts";
import { MU0 } from "../shared/units.ts";
import { N, PATCH, Sheet } from "../eddy-currents/sheet.ts";
import { Motor, steady } from "../motors/motor.ts";
import { hover, least, Levitator } from "../levitation/float.ts";
import { random } from "../shared/kit.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

const bar = (x, y, turn, long = 0.9, wide = 0.25, strength = 1.2) => ({ kind: "magnet", x, y, turn, long, wide, strength });
// Far away, a bar is a line dipole: in two dimensions the field falls as m / 2π r².
{
  const b = [0, 0];
  pull(bar(0, 0, 0), 60, 0, b);
  near(b[0], (1.2 * 4 * 0.9 * 0.25) / (2 * Math.PI * 3600), 1e-7, "a bar's field far along its axis");
  // Magnetic field lines never end: what enters any box leaves it, magnet inside or half inside or not.
  for (const [cx, cy, s] of [[0, 0, 2], [0.9, 0.1, 0.5], [2, 1, 0.7]]) {
    let out = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const w = ((i + 0.5) / n) * 2 * s - s;
      const all = [bar(0, 0, 0.3)];
      out += (field(all, cx + s, cy + w)[0] - field(all, cx - s, cy + w)[0] + field(all, cx + w, cy + s)[1] - field(all, cx + w, cy - s)[1]) * ((2 * s) / n);
    }
    near(out, 0, 2e-3, `flux out of a box at ${cx}, ${cy}`);
  }
}
// Round a wire the field sums to μ₀ I (here 2π × strength), whatever the path.
{
  const w = [{ kind: "wire", x: 0.2, y: 0.1, turn: 0, long: 0.1, wide: 0.1, strength: 0.3 }];
  let sum = 0;
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const b = field(w, 1.5 * Math.cos(a), Math.sin(a));
    sum += (b[0] * -1.5 * Math.sin(a) + b[1] * Math.cos(a)) * ((2 * Math.PI) / n);
  }
  near(sum, 2 * Math.PI * 0.3, 1e-9, "Ampère's law");
}
// Action and reaction, and turning about a common point.
{
  const all = [bar(-1.5, 0.2, 0.4), bar(1.3, -0.4, 2.5)];
  const [a, b] = [force(all, 0), force(all, 1)];
  near(a.fx + b.fx, 0, 4e-3 * Math.abs(a.fx), "forces along x");
  near(a.fy + b.fy, 0, 4e-3 * Math.abs(a.fx), "forces along y");
  near(a.torque + b.torque + (all[0].x * a.fy - all[0].y * a.fx) + (all[1].x * b.fy - all[1].y * b.fx), 0, 5e-3, "torques");
  check(force([bar(-1.2, 0, 0), bar(1.2, 0, 0)], 0).fx > 0 && force([bar(-1.2, 0, 0), bar(1.2, 0, Math.PI)], 0).fx < 0, "unlike poles attract, like repel");
}

// Elliptic integrals and Maxwell's loops.
near(elliptic(0.5)[0], 1.8540746773, 1e-9, "K(1/2)");
near(elliptic(0.5)[1], 1.3506438810, 1e-9, "E(1/2)");
// A tiny loop on the axis of a big one: μ₀ π a² b² / 2 (b² + z²)^(3/2).
near(mutual(0.001, 0.1, 0.05) / ((MU0 * Math.PI * 1e-6 * 0.01) / (2 * (0.01 + 0.0025) ** 1.5)), 1, 2e-4, "a small loop in a large one");
const neo = { radius: 0.01, length: 0.02, strength: 1.2, density: 7500 };
// Inside a long magnet all its flux goes through a loop round its middle.
near(flux({ ...neo, length: 0.4 }, 0.013, 0) / (1.2 * Math.PI * 1e-4), 1, 0.02, "flux through a loop round a long magnet");
// Energy: what the magnet loses to the coil's push is what the resistance burns (less what the current still stores).
{
  const c = new Coil(neo, 0.014, 0.03, 400, 6);
  const dt = 1e-5;
  let work = 0;
  let heat = 0;
  for (let z = -0.15; z < 0.15; z += 2 * dt) {
    const was = c.current;
    const { force: f } = c.step(z + dt, 2, dt);
    work -= f * 2 * dt;
    heat += c.resistance * dt * ((was * was + was * c.current + c.current * c.current) / 3);
  }
  near(heat / work, 1, 0.01, "heat in the coil over work done on the magnet");
  check(work > 0, "the coil should resist (Lenz)");
}
// A magnet in a copper pipe: terminal speed is weight over drag, a few cm/s, as in the classroom.
{
  const c = pipeDrag({ radius: 0.0063, length: 0.0127, strength: 1.2, density: 7500 }, 0.0072, 0.0016, 5.96e7);
  const v = (massOf({ radius: 0.0063, length: 0.0127, strength: 1.2, density: 7500 }) * 9.81) / c;
  check(v > 0.03 && v < 0.2, `terminal speed in a copper pipe: ${v} m/s`);
}

// The sliding sheet.
{
  const s = new Sheet();
  s.place([{ x: 0, y: 0, a: 0.04, b: 0.04, field: 0.6 }], 0.01);
  const S = 3.5e7 * 0.002;
  const w = 2 / (MU0 * S);
  const slow = s.run(0.01 * w, S);
  near(s.run(0.02 * w, S).drag / slow.drag, 2, 0.01, "drag grows with speed at first");
  near(s.run(0.02 * w, S).lift / slow.lift, 4, 0.02, "and lift with its square");
  // For every ripple lift over drag is v / w times k_x/|k_x|: for the whole, a little less than v / w (Reitz, 1970).
  const at = s.run(w, S);
  check(at.lift / at.drag > 0.7 && at.lift / at.drag <= 1.0001, `lift over drag at the speed w: ${at.lift / at.drag}`);
  // The drag, times speed, is exactly the heat the currents make: ∫ J² / S.
  s.run(0.7 * w, S);
  let heat = 0;
  const h = PATCH / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = (a, b) => s.psi[((b + N) % N) * N + ((a + N) % N)];
    heat += (((p(i + 1, j) - p(i, j)) / h) ** 2 + ((p(i, j + 1) - p(i, j)) / h) ** 2) * h * h;
  }
  near(heat / S / s.run(0.7 * w, S).power, 1, 0.02, "heat in the sheet over drag × speed");
  // At great speed the currents cancel the field in the sheet: a mirror.
  s.run(300 * w, S);
  const mid = (N / 2) * N + N / 2;
  // (What does not change along the way it slides makes no current, and stays.)
  near((s.b0[mid] + s.own[mid]) / s.b0[mid], 0, 0.2, "field left in a fast sheet");
}

// Motors: run them to a steady speed and compare torque with the curves.
for (const [kind, drive, seconds] of [["Brushed", { volts: 12, strength: 0, hertz: 0, load: 0.1 }, 3], ["Induction", { volts: 0, strength: 1, hertz: 50, load: 0.08 }, 4], ["Synchronous", { volts: 0, strength: 0.8, hertz: 4, load: 0.05 }, 6]]) {
  const m = new Motor(kind);
  if (kind === "Synchronous") m.speed = 2 * Math.PI * 4;
  for (let t = 0; t < seconds; t += 1e-4) m.step(drive, 1e-4);
  let speed = 0;
  let torque = 0;
  const n = 5000;
  for (let i = 0; i < n; i++) {
    m.step(drive, 1e-4);
    speed += m.speed / n;
    torque += m.torque / n;
  }
  if (kind === "Synchronous") near(speed, 2 * Math.PI * 4, 0.3, "a synchronous motor keeps the field's speed");
  else near(torque / steady(kind, drive, speed), 1, 0.05, `${kind}: torque at ${speed.toFixed(0)} rad/s over the curve's`);
}
{
  const m = new Motor("Synchronous");
  m.speed = 2 * Math.PI * 4;
  for (let t = 0; t < 5; t += 1e-4) m.step({ volts: 0, strength: 0.8, hertz: 4, load: 0.5 }, 1e-4);
  check(Math.abs(m.speed) < 10, `overloaded, a synchronous motor falls out of step: ${m.speed}`);
}

// Levitation: just inside Routh's limits it holds, just outside it does not.
{
  const rig = { mass: 0.05, gap: 0.012, constant: 6e-5, lag: 0.002, sample: 1e-4, noise: 0, most: 30 };
  const p0 = least(rig, 0).p;
  const holds = (p, d) => {
    const l = new Levitator(rig, random(1));
    l.gap = rig.gap * 1.02;
    for (let t = 0; t < 6; t += 5e-5) l.step({ p, d, i: 0 }, true, 0, 0, 5e-5);
    return l.state === "up" && Math.abs(l.gap - rig.gap) < 0.002 && Math.abs(l.speed) < 0.02;
  };
  check(holds(2 * p0, 4 * rig.lag * 2 * p0), "well inside the limits it should hold");
  check(!holds(0.9 * p0, 4 * rig.lag * p0), "too little P: it should fall or stick");
  check(!holds(2 * p0, 0.8 * rig.lag * 2 * p0), "too little D: it should shake itself loose");
  near(rig.constant * (hover(rig) / rig.gap) ** 2, rig.mass * 9.81, 1e-12, "pull at the balance point");
}

console.log(`magnetism: ${failures} failures`);
if (failures > 0) process.exit(1);
