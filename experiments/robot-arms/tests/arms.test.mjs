// Robot arms: every solver gets the hand there, Jacobians match small turns,
// a movement keeps clear between its poses and not only at them, planned
// ways are open, and the six-axis arm reaches everything its jobs ask for.
import { Arm, BALLS, nearest, places, poses, room } from "../shared/arm.ts";
import { random } from "../shared/kit.ts";
import { sweep, turn } from "../cyclic/ccd.ts";
import { reachOut, round } from "../fabrik/fabrik.ts";
import { answer, ellipse, iterate, jacobian, spare } from "../jacobian/jacobian.ts";
import { fear, Ideas } from "../optimisation/chomp.ts";
import { Planner } from "../planning/rrt.ts";
import { about, between, compose, Robot } from "../six-axis/chain.ts";
import { BOARD, carry, down, flower, onBoard, part, yard } from "../six-axis/jobs.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- The arm
{
  const arm = new Arm(5);
  near(arm.reach, 1.6, 1e-12, "links add up to the reach");
  arm.angle.fill(0);
  arm.place();
  near(arm.x[5], 1.6, 1e-12, "straight out");
  check(nearest(0, 0, 1, 0, 0.5, 0.3)[0] === 0.3 && nearest(0, 0, 1, 0, 2, 0)[1] === 1, "nearest place on a link");
}
// ---- Solvers, on the same targets
const ways = {
  "cyclic, hand first": (a, x, y) => sweep(a, x, y, Math.PI, false),
  "cyclic, base first": (a, x, y) => sweep(a, x, y, Math.PI, true),
  FABRIK: (a, x, y) => round(a, x, y),
  transpose: (a, x, y) => iterate(a, x, y, "Transpose", 0.15, 0.3, 0),
  pseudoinverse: (a, x, y) => iterate(a, x, y, "Pseudoinverse", 0.15, 0.3, 0),
  damped: (a, x, y) => iterate(a, x, y, "Damped least squares", 0.15, 0.3, 0),
};
for (const [name, step] of Object.entries(ways)) {
  const next = places(7, 1.6);
  let missed = 0;
  for (let k = 0; k < 60; k++) {
    const arm = new Arm(5);
    const [x, y] = next();
    for (let i = 0; i < 600 && arm.off(x, y) > 0.001; i++) step(arm, x, y);
    if (arm.off(x, y) > 0.001) missed++;
  }
  check(missed === 0, `${name} missed ${missed} of 60 targets`);
  // Out of reach: it stretches towards it and does not fly apart.
  const arm = new Arm(5);
  for (let i = 0; i < 300; i++) step(arm, 3, 1);
  check(arm.angle.every(Number.isFinite) && (name === "pseudoinverse" || arm.off(3, 1) < Math.hypot(3, 1) - 1.6 + 0.1), `${name}, target out of reach: off by ${arm.off(3, 1)}`);
}
{
  // Turning one joint does the best that joint can.
  const arm = new Arm(4);
  turn(arm, 1, 0.8, -0.5);
  const best = arm.off(0.8, -0.5);
  for (const d of [-0.02, 0.02]) {
    const other = arm.copy();
    other.angle[1] += d;
    other.place();
    check(other.off(0.8, -0.5) > best, "no other turn of the joint is better");
  }
  // FABRIK keeps links their length.
  const x = Array.from(arm.x);
  const y = Array.from(arm.y);
  reachOut(x, y, arm.lengths, 0.3, 0.4);
  for (let i = 0; i < 4; i++) near(Math.hypot(x[i + 1] - x[i], y[i + 1] - y[i]), arm.lengths[i], 1e-12, "link length");
}
{
  const arm = new Arm(6);
  const J = jacobian(arm);
  for (let i = 0; i < 6; i++) {
    const other = arm.copy();
    other.angle[i] += 1e-6;
    other.place();
    near((other.x[6] - arm.x[6]) / 1e-6, J.jx[i], 1e-5, "Jacobian, x");
    near((other.y[6] - arm.y[6]) / 1e-6, J.jy[i], 1e-5, "Jacobian, y");
  }
  const t = answer(J, 0.01, -0.02, "Pseudoinverse", 0);
  near(t.reduce((s, v, i) => s + v * J.jx[i], 0), 0.01, 1e-9, "the pseudoinverse answers exactly");
  const s = spare(J, Float64Array.of(1, -1, 0.5, 0, 2, -1));
  near(s.reduce((q, v, i) => q + v * J.jx[i], 0), 0, 2e-3, "spare motion leaves the hand");
  arm.angle.fill(0);
  arm.place();
  near(ellipse(jacobian(arm)).short, 0, 1e-9, "stretched out, the ellipse is flat");
}
// ---- Whole movements
{
  near(fear(0.1, 0.1)[0], 0, 1e-12, "no fear at the margin");
  near(fear(1e-9, 0.1)[0], fear(-1e-9, 0.1)[0], 1e-8, "fear is continuous at touching");
  const rand = random(4);
  const next = places(9, 1.6, BALLS);
  const w = { margin: 0.12, avoid: 300, smooth: 1 };
  const between2 = (arm, a, b, u) => {
    arm.angle.set(a.map((v, i) => v + (b[i] - v) * u));
    arm.place();
    return room(arm, BALLS);
  };
  let done = 0;
  let planned = 0;
  for (let k = 0; k < 6; k++) {
    const arm = new Arm(4);
    arm.bend = 2.6;
    arm.angle.fill(-0.5);
    arm.angle[0] = -1.2;
    arm.place();
    const [x, y] = next();
    const goals = poses(arm, x, y, BALLS, rand, 4, 0.02);
    check(goals.length > 0, "there are poses for the target");
    const ideas = new Ideas(arm, goals, 6, rand);
    for (let i = 0; i < 1500 && !(ideas.list[ideas.best].clear && i > 150); i++) ideas.improve(BALLS, x, y, w);
    const m = ideas.list[ideas.best];
    if (m.clear) {
      done++;
      const probe = arm.copy();
      let least = Infinity;
      for (let q = 1; q < m.q.length; q++) for (let u = 0; u < 1; u += 0.1) least = Math.min(least, between2(probe, m.q[q - 1], m.q[q], u));
      check(least > -0.01, `a clear movement is clear between its poses: ${least}`);
      check(m.q[0].every((v, i) => v === arm.angle[i]) && m.miss < 0.01, "it begins here and ends there");
    }
    const p = new Planner(arm, BALLS, arm.angle, goals, rand);
    for (let i = 0; i < 4000 && !p.step(); i++);
    if (p.path) {
      planned++;
      const long = p.length();
      for (let i = 0; i < 200; i++) p.shorten();
      check(p.length() <= long + 1e-9, "cutting corners never lengthens");
      const probe = arm.copy();
      let least = Infinity;
      for (let q = 1; q < p.path.length; q++) for (let u = 0; u < 1; u += 0.05) least = Math.min(least, between2(probe, p.path[q - 1], p.path[q], u));
      check(least > 0, `the way found is open: ${least}`);
    }
  }
  check(planned === 6, `trees met for ${planned} of 6`);
  check(done >= 4, `optimisation found ${done} of 6`);
}
// ---- Six axes
{
  const t = compose(about([0, 1, 0], 0.7), about([1, 0, 0], -0.4));
  const w = between(down(0), compose(t, down(0)));
  const back = part(down(0), w, 1);
  near(Math.hypot(...between(back, compose(t, down(0)))), 0, 1e-9, "a turn found and made");
  for (const seven of [false, true]) {
    const r = new Robot(seven);
    const J = r.columns(1);
    for (let i = 0; i < r.n; i++) {
      const s = new Robot(seven);
      s.angle[i] += 1e-6;
      s.place();
      for (let k = 0; k < 3; k++) near((s.hand[k] - r.hand[k]) / 1e-6, J[i][k], 1e-5, "how the hand moves");
      const d = between(r.turn, s.turn);
      for (let k = 0; k < 3; k++) near(d[k] / 1e-6, J[i][3 + k], 1e-4, "how the hand turns");
    }
    const { boxes, stack } = yard(3);
    check(boxes.length === 10 && stack.length === 10, "ten boxes, ten places");
    let far = 0;
    boxes.forEach((b, k) => {
      for (const m of carry(k, b, stack[k])) {
        for (let i = 0; i < 80; i++) r.reach(m.to, 0.06);
        far = Math.max(far, r.off(m.to)[0]);
      }
    });
    check(far < 0.002, `${r.n} joints reach every box and place, to ${far} m`);
  }
  // Round the flower on the board, a few millimetres a frame.
  const r = new Robot();
  const line = flower(5);
  for (let i = 0; i < 200; i++) r.reach(onBoard(...line[0], 0), 0.06);
  let off = 0;
  for (const p of line) {
    for (let i = 0; i < 6; i++) r.reach(onBoard(...p, 0), 0.06);
    off = Math.max(off, r.off(onBoard(...p, 0))[0]);
  }
  check(off < 0.004, `the pen stays on the line: ${off} m, board leaning ${BOARD.lean}`);
}

console.log(`robot-arms: ${failures} failures`);
if (failures > 0) process.exit(1);
