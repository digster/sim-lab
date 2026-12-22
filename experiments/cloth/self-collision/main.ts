/// <reference path="../../../sdk/web/simlab.d.ts" />
// Cloth on Cloth: folds that lie on each other instead of passing through, and
// things that move beneath.

import { num, type Params, Ui } from "../shared/kit.ts";
import { capsule, Fabric, SETTING, type Setting, sheet } from "../shared/fabric.ts";
import { Hand, Show } from "../shared/show.ts";
import { crossings } from "./crossings.ts";

let show: Show;
let fabric: Fabric;
let hand = new Hand();
let made = "";
let time = 0;
let turned = 0;
let wide = 0;
let through = 0;
let spent = 0;

function begin(params: Params): void {
  const n = Math.round(num(params, "corners", 46));
  time = turned = through = 0;
  hand = new Hand();
  const scene = String(params.scene);
  const c = show.view.camera;
  if (scene === "A towel, wrung") {
    const m = Math.round(n * 1.7);
    wide = Math.round(n * 0.62);
    const s = sheet(wide, m, 0.55, 1.5, (u, v) => [-0.75 + 1.5 * v, 1, -0.275 + 0.55 * u]);
    fabric = new Fabric(s.places, s.flat, s.triangles, 1);
    for (let i = 0; i < wide; i++) for (const p of [i, (m - 1) * wide + i]) fabric.hold(p);
    fabric.link();
    c.target = [0, 0.95, 0];
    c.distance = 2.4;
  } else if (scene === "A ribbon, let down") {
    const m = Math.round(n * 2.6);
    wide = Math.max(8, Math.round(n * 0.3));
    // Hanging straight, but for a hint of a wave that says which way to fold first.
    const s = sheet(wide, m, 0.26, 2.3, (u, v) => [-0.13 + 0.26 * u, 0.05 + 2.3 * (1 - v), 0.012 * Math.sin(9 * v)]);
    fabric = new Fabric(s.places, s.flat, s.triangles, 1);
    for (let i = 0; i < wide; i++) fabric.hold(i);
    fabric.link();
    c.target = [0, 0.45, 0];
    c.distance = 2.6;
  } else {
    const s = sheet(n, n, 1.5, 1.5, (u, v) => [-0.75 + 1.5 * u, 1.18, -0.75 + 1.5 * v]);
    fabric = new Fabric(s.places, s.flat, s.triangles, 1);
    fabric.capsules = [capsule([0, 0.62, 0], [0, 0.62, 0], 0.36), capsule([0, 0, 0], [0, 0.3, 0], 0.05)];
    c.target = [0, 0.5, 0];
    c.distance = 3;
  }
  show.repaint();
}
export function setup(lab: Lab): void {
  show = new Show(lab, [0, 0.5, 0], 3);
}
/** What moves the held corners and the ball, `t` seconds after the start. */
function pose(scene: string, t: number, from: number, share: number, dt: number, speed: number): void {
  const x = fabric.x;
  if (scene === "A towel, wrung") {
    // The hands turn against each other, bunch the ends, and come together as the cloth gets shorter.
    const a = (turned + speed * dt * share) * 0.5;
    const near = 0.75 - 0.2 * Math.min(1, a / 14);
    const bunch = 1 - 0.72 * Math.min(1, t / 1.5);
    const m = fabric.count / wide;
    for (let i = 0; i < wide; i++) {
      const r = (-0.275 + (0.55 * i) / (wide - 1)) * bunch;
      for (const [p, side] of [[i, -1], [(m - 1) * wide + i, 1]] as const) x.set([side * near, 1 + r * Math.sin(a * side), r * Math.cos(a * side)], 3 * p);
    }
  } else if (scene === "A ribbon, let down") {
    for (let i = 0; i < wide; i++) x[3 * i + 1] = Math.max(0.35, 2.35 - 0.45 * speed * (from + dt * share));
  }
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const scene = String(params.scene);
  const key = JSON.stringify([scene, params.corners]);
  if (key !== made) {
    made = key;
    begin(params);
  }
  const thickness = num(params, "thickness", 2.4) / 100;
  const setting: Setting = { ...SETTING, steps: Math.round(num(params, "steps", 14)), itself: params.itself !== false, thickness, friction: num(params, "friction", 0.35), bend: 10 ** -num(params, "stiffness", 2) };
  if (lab.delta > 0) {
    const dt = 1 / 60;
    const speed = num(params, "speed", 1) * (scene === "A towel, wrung" ? 2 : 1);
    const from = performance.now();
    if (scene === "On a spinning ball") fabric.capsules[0]!.spin = [0, time > 2.2 ? (1.6 * speed * dt) / setting.steps : 0, 0];
    fabric.step(dt, setting, (share) => {
      pose(scene, time, time, share, dt, scene === "A towel, wrung" && turned > 20 ? 0 : speed);
      hand.carry(fabric, share);
    });
    spent += (performance.now() - from - spent) * 0.05;
    if (scene !== "A towel, wrung" || turned <= 20) turned += speed * dt;
    time += dt;
    // Counting where cloth pierces cloth takes a while: now and then is enough.
    if (lab.frame % 30 === 0) through = crossings(fabric);
  }
  show.cloth(fabric, String(params.pattern));
  const { view } = show;
  view.begin(lab);
  view.floor(0);
  view.draw("cloth", { gloss: 0.06 });
  show.bodies(fabric.capsules, [0.55, 0.5, 0.42]);
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    ui.panel(10, 10, 200, "Cloth on Cloth", scene, [
      ["corners", fabric.count.toLocaleString("en-GB")],
      ["pairs touching", fabric.touching.toLocaleString("en-GB")],
      ["edges through cloth", through.toLocaleString("en-GB")],
      ["work a frame", `${spent.toFixed(1)} ms`],
    ]);
    ui.hint("pull at the cloth · drag beside it to look round · R: again");
  });
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!fabric) return;
  const { from, dir } = show.view.ray(lab, event.x, event.y);
  if (event.kind === "down" && hand.take(fabric, from, dir)) return;
  if (hand.corner >= 0) {
    if (event.kind === "move") hand.move(from, dir);
    if (event.kind === "up" || event.kind === "leave") hand.drop(fabric);
    return;
  }
  show.view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
