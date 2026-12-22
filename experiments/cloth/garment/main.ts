/// <reference path="../../../sdk/web/simlab.d.ts" />
// Sewn and Worn: pieces cut flat, sewn together round a body, and then the body
// moves.

import { num, type Params, Ui } from "../shared/kit.ts";
import { Fabric, SETTING, type Setting } from "../shared/fabric.ts";
import { Hand, Show } from "../shared/show.ts";
import { between, figure, type Moves, poseOf, spread, stand } from "./body.ts";
import { type Garment, pattern } from "./pattern.ts";

const SEWING = 1.5; // seconds until every seam is closed
const READY = 2.6; // and until it moves
let show: Show;
let fabric: Fabric;
const body = figure();
let gaps = new Float32Array(0);
let hand = new Hand();
let made = "";
let time = 0;
let moved = 0;
let spent = 0;

function begin(params: Params): void {
  const cut = pattern(String(params.garment) as Garment, Math.round(num(params, "fine", 30)));
  stand(body, spread());
  fabric = new Fabric(cut.places, cut.flat, cut.triangles, 1);
  fabric.capsules = body;
  fabric.sew(cut.seams);
  gaps = fabric.gap.slice();
  hand = new Hand();
  time = moved = 0;
  show.repaint();
}
export function setup(lab: Lab): void {
  show = new Show(lab, [0, 0.88, 0], 3.1, 8, 24);
  show.view.reach = 2;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.garment, params.fine]);
  if (key !== made) {
    made = key;
    begin(params);
  }
  const sewing = time < SEWING;
  const setting: Setting = {
    ...SETTING,
    steps: Math.round(num(params, "steps", 14)),
    // As long as it is being sewn it hardly weighs anything, and moves as in honey.
    gravity: time < SEWING * 0.8 ? 0 : sewing ? -1.5 : -9.81,
    drag: sewing ? 6 : 0.5,
    friction: sewing ? 0 : num(params, "friction", 0.2),
    itself: params.itself !== false,
    thickness: 0.018,
    bend: 10 ** -num(params, "stiffness", 2),
    wind: [0, 0, num(params, "wind", 0)],
  };
  if (lab.delta > 0) {
    const dt = 1 / 60;
    const from = performance.now();
    if (!sewing && fabric.gap.length > 0) fabric.join();
    for (let s = 0; s < fabric.gap.length; s++) fabric.gap[s] = gaps[s]! * Math.max(0, 1 - time / (SEWING * 0.85));
    const speed = num(params, "speed", 1);
    const moves = String(params.moves) as Moves;
    fabric.step(dt, setting, (share) => {
      const t = time + dt * share;
      // Arms down once it is sewn, and then into the first movement.
      const k = Math.min(1, Math.max(0, (t - SEWING) / (READY - SEWING)));
      stand(body, between(spread(), poseOf(moves, moved + (time > READY ? dt * share * speed : 0)), k * k * (3 - 2 * k)));
      hand.carry(fabric, share);
    });
    if (time > READY) moved += dt * speed;
    time += dt;
    spent += (performance.now() - from - spent) * 0.05;
  }
  show.cloth(fabric, String(params.pattern), params.show === "How stretched" ? 0.12 : 0);
  const { view } = show;
  view.begin(lab);
  view.floor(-0.03);
  view.draw("cloth", { gloss: 0.06 });
  if (params.show !== "The garment alone") show.bodies(body, (i) => (i === 5 || i === 4 ? [0.62, 0.55, 0.47] : [0.58, 0.51, 0.44]), 0.3);
  if (sewing) threads();
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    let open = 0;
    for (let s = 0; s < fabric.gap.length; s++) open = Math.max(open, fabric.apart(fabric.seams[2 * s]!, fabric.seams[2 * s + 1]!));
    ui.panel(10, 10, 200, "Sewn and Worn", sewing ? "sewing…" : time < READY ? "arms down" : String(params.moves).toLowerCase(), [
      ["corners", fabric.count.toLocaleString("en-GB")],
      ["stitches", gaps.length ? gaps.length.toLocaleString("en-GB") : "none: one piece"],
      ["widest gap in a seam", fabric.gap.length ? `${(1000 * open).toFixed(0)} mm` : gaps.length ? "closed" : "–"],
      ["work a frame", `${spent.toFixed(1)} ms`],
    ]);
    ui.hint("pull at the cloth · drag beside it to look round · R: sew it again");
  });
}
/** Lines from stitch to stitch. */
function threads(): void {
  const n = fabric.gap.length;
  const p = new Float32Array(6 * n);
  const c = new Float32Array(8 * n);
  for (let s = 0; s < n; s++) for (const k of [0, 1]) {
    p.set(fabric.x.subarray(3 * fabric.seams[2 * s + k]!, 3 * fabric.seams[2 * s + k]! + 3), 6 * s + 3 * k);
    c.set([1, 0.85, 0.35, 0.8], 8 * s + 4 * k);
  }
  show.view.lines(p, c, 2 * n);
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!fabric) return;
  const { from, dir } = show.view.ray(lab, event.x, event.y);
  if (event.kind === "down" && lab.keys.has("ShiftLeft") === false && hand.take(fabric, from, dir)) return;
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
