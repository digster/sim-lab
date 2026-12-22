/// <reference path="../../../sdk/web/simlab.d.ts" />
// Six-Axis Arm: a factory arm that is told only where its hand should be and
// which way it should point, sixty times a second, and works out its joints
// itself. It stacks boxes, draws on a leaning board, or follows your pointer.

import { C, num, type Params, SERIES, Ui } from "../shared/kit.ts";
import { box, cylinder, frame, rod, sphere, View3 } from "../shared/view3.ts";
import { between, type Goal, Robot, type Turn, type V3 } from "./chain.ts";
import { BOARD, type Box, BOX, carry, down, flower, type Move, onBoard, part, yard } from "./jobs.ts";

let view: View3;
let robot = new Robot();
let made = "";
/** The job there was last. */
let before = "";
let boxes: Box[] = [];
let queue: Move[] = [];
let holding = -1;
let fingers = 0.15;
/** The move being made: from where, how far along (0…1), and how long it takes. */
let from: Goal;
let fromOpen = 0.15;
let along = 0;
let round = 0;
let goal: Goal;
let drag = false;
const ink: number[] = [];
const speeds = { t: [] as number[], v: [] as number[][] };
let worst = 0;
let clock = 0;

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0.35, 0.42, 0], distance: 2.9, yaw: 52, pitch: 24, fov: 36 });
  view.reach = 2.2;
  view.mesh("rod", cylinder(1, 1, 22));
  view.mesh("ball", sphere(20));
  view.mesh("box", box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]));
}
const rest = (): Goal => ({ at: [...robot.hand] as V3, turn: robot.turn });

function plan(params: Params): void {
  const job = String(params.job);
  queue = [];
  if (job === "Stack boxes") {
    const { boxes: about, stack } = yard(3 + round);
    if (round % 2 === 0) {
      boxes = about;
      boxes.forEach((b, k) => queue.push(...carry(k, b, stack[k]!)));
    } else {
      // And back again, from the top.
      const places = yard(2 + round).boxes;
      for (let k = boxes.length - 1; k >= 0; k--) queue.push(...carry(k, boxes[k]!, places[k] ?? boxes[k]!));
    }
  } else if (job === "Draw on a board") {
    ink.length = 0;
    const petals = 3 + (round % 5);
    const line = flower(petals);
    queue.push({ to: onBoard(...line[0]!, 0.09), open: 0.02, care: 1 });
    queue.push({ to: onBoard(...line[0]!, 0), open: 0.02, care: 1 });
    for (const p of line.slice(1)) queue.push({ to: onBoard(...p, 0), open: 0.02, ink: true, care: 0 });
    queue.push({ to: onBoard(...line[0]!, 0.14), open: 0.02, care: 1 });
    queue.push({ to: onBoard(...line[0]!, 0.14), open: 0.02, care: 6 });
  }
  round++;
  from = rest();
  fromOpen = fingers;
  along = 0;
}
const ease = (t: number): number => t * t * t * (10 - 15 * t + 6 * t * t);

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const job = String(params.job);
  const key = JSON.stringify([job, params.seven, params.lean]);
  if (key !== made) {
    if (job !== before) {
      // The board is best seen from the arm's side of it.
      Object.assign(view.camera, job === "Draw on a board" ? { yaw: 128, pitch: 34 } : { yaw: 52, pitch: 24 });
      before = job;
    }
    BOARD.lean = num(params, "lean", 69) * (Math.PI / 180);
    made = key;
    robot = new Robot(params.seven === true);
    if (job === "Draw on a board") robot.angle[1] = 0.1;
    robot.place();
    goal = rest();
    boxes = [];
    holding = -1;
    round = 0;
    plan(params);
    speeds.t.length = 0;
    speeds.v = robot.joints.map(() => []);
  }
  const dt = Math.min(lab.delta, 0.05);
  if (dt > 0) {
    clock += dt;
    // Where the hand should be now.
    let left = dt * num(params, "speed", 1);
    while (left > 0 && queue.length > 0 && !drag) {
      const m = queue[0]!;
      const far = Math.hypot(m.to.at[0] - from.at[0], m.to.at[1] - from.at[1], m.to.at[2] - from.at[2]);
      const turning = Math.hypot(...between(from.turn, m.to.turn));
      const time = m.ink ? far / 0.35 + 1e-3 : Math.max(0.28, far / 0.75 + 0.12, turning / 2.4) * Math.max(0.3, m.care);
      const go = Math.min(left, (1 - along) * time);
      along += go / time;
      left -= go;
      const s = m.ink ? along : ease(along);
      goal = { at: [0, 1, 2].map((k) => from.at[k]! + (m.to.at[k]! - from.at[k]!) * s) as V3, turn: part(from.turn, between(from.turn, m.to.turn), s) };
      fingers = fromOpen + (m.open - fromOpen) * s;
      if (along >= 1 - 1e-9) {
        if (m.take !== undefined) holding = m.take;
        if (m.put !== undefined) {
          const b = boxes[m.put]!;
          b.at = [m.to.at[0], m.to.at[1] - 0.016, m.to.at[2]];
          holding = -1;
        }
        from = m.to;
        fromOpen = m.open;
        along = 0;
        queue.shift();
        if (queue.length === 0) plan(params);
      }
    }
    if (job === "Follow the pointer" && !drag && queue.length === 0) {
      // Left alone, it goes round a loop, always pointing down and a little outwards.
      const t = clock * 0.6;
      goal = { at: [0.62 + 0.24 * Math.cos(t), 0.42 + 0.2 * Math.sin(2 * t), 0.5 * Math.sin(t)], turn: down(0.5 * Math.sin(t)) };
    }
    // The joints: a few rounds of damped least squares from where they are.
    const was = robot.angle.slice();
    const damping = params.damped === false ? 0 : num(params, "damping", 0.06);
    for (let i = 0; i < Math.round(num(params, "rounds", 4)); i++) robot.reach(goal, damping, num(params, "ease", 0.05));
    if (holding >= 0) {
      const b = boxes[holding]!;
      b.at = [robot.hand[0], robot.hand[1] - 0.016, robot.hand[2]];
      b.yaw = Math.atan2(-robot.turn[0][2], robot.turn[0][0]);
    }
    if (queue[0]?.ink) ink.push(...robot.hand);
    speeds.t.push(clock);
    worst *= 0.98;
    robot.angle.forEach((a, i) => {
      const v = ((a - was[i]!) / dt) * (180 / Math.PI);
      worst = Math.max(worst, Math.abs(v));
      speeds.v[i]!.push(v);
    });
    while (speeds.t.length > 2 && speeds.t[0]! < clock - 7) {
      speeds.t.shift();
      speeds.v.forEach((v) => v.shift());
    }
  }
  scene(lab, job);

  const [off, askew] = robot.off(goal);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const free = robot.freedom();
    ui.panel(10, 10, 224, `${robot.n === 7 ? "Seven" : "Six"}-Axis Arm`, job.toLowerCase(), [
      ["hand is off by", `${(off * 1000).toFixed(1)} mm`],
      ["and askew by", `${((askew * 180) / Math.PI).toFixed(1)}°`],
      ["freedom of the hand (0: stuck)", free < 0.0002 ? "almost none" : `${(free * 1000).toFixed(1)}`],
      worst > 500 ? ["fastest joint", `${worst.toFixed(0)}°/s`, C.red] : ["fastest joint", `${worst.toFixed(0)}°/s`],
    ]);
    const w = Math.min(280, ui.w * 0.42);
    const top = Math.min(1500, Math.max(120, ...speeds.v.flatMap((v) => v.map(Math.abs))));
    ui.chart(ui.w - w - 10, 10, w, 132, {
      title: "Speed of each joint (° a second)",
      series: speeds.v.map((v, i) => ({ name: `${i + 1}`, colour: SERIES[i % SERIES.length]!, x: speeds.t, y: v, width: 1.3 })),
      x: { min: clock - 7, max: clock },
      y: { min: -top, max: top },
      unit: "s",
    });
    ui.hint(job === "Follow the pointer" ? "Shift-drag: lead the hand · drag: look round · scroll: nearer" : "drag to look round · scroll to go nearer · R: start again");
  });
}

const PALE = [0.86, 0.87, 0.9];
const DARK = [0.2, 0.22, 0.27];
const ORANGE = [0.93, 0.45, 0.14];
function scene(lab: Lab, job: string): void {
  view.begin(lab);
  view.floor(0);
  const data = new Float32Array(16 * 60);
  let n = 0;
  const bar = (a: V3, b: V3, r: number, colour: readonly number[]): void => rod(data, n++, a, b, r, colour);
  const { at, axes, hand, turn } = robot;
  const plus = (p: V3, d: V3, s: number): V3 => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
  // Pedestal and turntable.
  bar([0, 0, 0], [0, 0.1, 0], 0.15, DARK);
  bar([0, 0.1, 0], at[0]!, 0.11, DARK);
  bar(at[0]!, [at[0]![0], at[1]![1] - 0.02, at[0]![2]], 0.1, ORANGE);
  // Links, and a drum at every joint, along its axis.
  for (let i = 0; i + 1 < robot.n; i++) {
    const thick = 0.075 - 0.007 * i;
    bar(i === 0 ? [at[0]![0], at[1]![1], at[0]![2]] : at[i]!, at[i + 1]!, thick * 0.86, i < 4 ? ORANGE : PALE);
  }
  axes.forEach((d, i) => {
    if (i === 0) return;
    const r = 0.085 - 0.0085 * i;
    const l = Math.abs(robot.joints[i]!.axis[1]) > 0.5 ? 0.02 : 0.085 - 0.007 * i;
    bar(plus(at[i]!, d, -l), plus(at[i]!, d, l), r, i % 2 ? DARK : PALE);
  });
  // The hand: a palm and two fingers, or a pen.
  const last = at[robot.n - 1]!;
  const [hx, hy] = turn;
  if (job === "Draw on a board") {
    bar(last, plus(hand, hy, -0.05), 0.018, PALE);
    bar(plus(hand, hy, -0.05), hand, 0.006, [0.2, 0.5, 0.95]);
  } else {
    const palm = plus(last, hy, 0.055);
    bar(last, palm, 0.032, PALE);
    bar(plus(palm, hx, -0.095), plus(palm, hx, 0.095), 0.02, DARK);
    for (const s of [-1, 1]) {
      const side = plus(palm, hx, (s * (fingers + 0.022)) / 2);
      bar(side, plus(side, hy, 0.15), 0.011, PALE);
    }
  }
  view.instances("rod", data, n, { gloss: 0.35 });
  const balls = new Float32Array(16 * 8);
  let m = 0;
  for (let i = 1; i < robot.n - 1 && m < 8; i++) {
    const r = (0.075 - 0.007 * i) * 0.86;
    balls.set([r, 0, 0, at[i]![0], 0, r, 0, at[i]![1], 0, 0, r, at[i]![2], ...(i < 4 ? ORANGE : PALE), 1], 16 * m++);
  }
  view.instances("ball", balls, m, { gloss: 0.35 });
  for (const b of boxes) {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    view.draw("box", { tint: b.colour, gloss: 0.2 }, frame([c * BOX, 0, -s * BOX], [0, BOX, 0], [s * BOX, 0, c * BOX], b.at));
  }
  if (job === "Draw on a board") {
    const g = onBoard(0, 0, -0.016);
    const t: Turn = g.turn;
    const up: V3 = [Math.sin(BOARD.lean), Math.cos(BOARD.lean), 0];
    const sized = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
    view.draw("box", { tint: [0.9, 0.9, 0.86], gloss: 0.05 }, frame(sized(t[0], BOARD.wide), sized(up, BOARD.tall), sized(t[1], 0.02), g.at));
    if (ink.length > 6) {
      const line = new Float32Array((ink.length / 3 - 1) * 6);
      const colour = new Float32Array((ink.length / 3 - 1) * 8);
      for (let i = 0; i + 1 < ink.length / 3; i++) {
        line.set(ink.slice(i * 3, i * 3 + 6), i * 6);
        for (const k of [0, 4]) colour.set([0.1, 0.35, 0.85, 1], i * 8 + k);
      }
      view.lines(line, colour, line.length / 3);
    }
  } else if (job === "Follow the pointer") view.draw("ball", { tint: [1, 0.75, 0.2], glow: 0.5, alpha: 0.6 }, frame([0.022, 0, 0], [0, 0.022, 0], [0, 0, 0.022], goal.at));
  view.end(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!view) return;
  const leads = String(lab.params.job) === "Follow the pointer" && (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight"));
  if (event.kind === "down" && leads) drag = true;
  if (event.kind === "up" || event.kind === "leave") drag = false;
  if (!drag) {
    view.pointer(event);
    return;
  }
  // Where the pointer's ray meets the upright plane through the goal that faces the eye.
  const { from: eye, dir } = view.ray(lab, event.x, event.y);
  const n: V3 = [goal.at[0] - eye[0], 0, goal.at[2] - eye[2]];
  const t = (n[0] * n[0] + n[2] * n[2]) / (n[0] * dir[0] + n[2] * dir[2]);
  if (t > 0) goal = { at: [eye[0] + dir[0] * t, Math.max(0.05, eye[1] + dir[1] * t), eye[2] + dir[2] * t], turn: goal.turn };
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
