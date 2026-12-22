/// <reference path="../../../sdk/web/simlab.d.ts" />
// Cut and Torn: cloth whose mesh comes apart, where it is stretched too far or
// where the pointer goes through it.

import { num, type Params, Ui } from "../shared/kit.ts";
import { capsule, Fabric, SETTING, type Setting, sheet } from "../shared/fabric.ts";
import { Hand, Show } from "../shared/show.ts";
import type { V3 } from "../shared/view3.ts";

let show: Show;
let fabric: Fabric;
let hand = new Hand();
let made = "";
let time = 0;
let across = 0;
let cutting: { from: V3; dir: V3 } | null = null;
let stroke: [number, number][] = [];
let spent = 0;
let cuts = 0;

function begin(params: Params): void {
  const n = Math.round(num(params, "corners", 46));
  time = cuts = 0;
  hand = new Hand();
  cutting = null;
  across = n;
  const scene = String(params.scene);
  const c = show.view.camera;
  if (scene === "Pulled apart") {
    const s = sheet(n, Math.round(n * 0.7), 1.3, 0.9, (u, v) => [-0.65 + 1.3 * u, 1.35 - 0.9 * v, 0]);
    fabric = new Fabric(s.places, s.flat, s.triangles, 3);
    const m = Math.round(n * 0.7);
    for (let j = 0; j < m; j++) for (const p of [j * n, j * n + n - 1]) fabric.hold(p);
    // A nick in the upper edge: that is where it will go.
    fabric.link();
    fabric.cut([0.02, 1.2, 3], [0.02, 1.5, 0], [0.03, 1.27, 0]);
  } else {
    const s = sheet(n, n, 1.5, 1.5, (u, v) => [-0.75 + 1.5 * u, 1.75 - 1.5 * v, 0.02 * Math.sin(14 * u)]);
    fabric = new Fabric(s.places, s.flat, s.triangles, 3);
    // A curtain hangs from rings along its upper edge; a sheet in a frame is held all round.
    if (scene === "A ball through it") for (let k = 0; k < n; k++) for (const p of [k, (n - 1) * n + k, k * n, k * n + n - 1]) fabric.hold(p);
    else for (let k = 0; k <= 6; k++) fabric.hold(Math.round((k / 6) * (n - 1)));
    fabric.link();
    fabric.capsules = scene === "A ball through it" ? [capsule([0.1, 0.95, 3], [0.1, 0.95, 3], 0.16)] : [];
  }
  c.target = [0, 0.95, 0];
  c.distance = 3;
  show.repaint();
}
export function setup(lab: Lab): void {
  show = new Show(lab, [0, 0.95, 0], 3, 8, 24);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const scene = String(params.scene);
  const key = JSON.stringify([scene, params.corners]);
  if (key !== made) {
    made = key;
    begin(params);
  }
  const limit = num(params, "strength", 35) / 100;
  const g = num(params, "wind", 0);
  const setting: Setting = { ...SETTING, steps: Math.round(num(params, "steps", 12)), itself: params.itself === true, thickness: 0.022, stretch: 4e-6, wind: [0.4 * g * Math.sin(time * 0.7), 0, g * (0.6 + 0.5 * Math.sin(time * 1.3))] };
  if (lab.delta > 0) {
    const dt = 1 / 60;
    const from = performance.now();
    const speed = num(params, "speed", 1);
    fabric.step(dt, setting, (share) => {
      const t = time + dt * share;
      if (scene === "Pulled apart") {
        const pull = 0.65 + 0.11 * speed * Math.min(t, 9);
        const m = Math.round(across * 0.7);
        for (let j = 0; j < m; j++) for (const [p, side] of [[j * across, -1], [j * across + across - 1, 1]] as const) fabric.x[3 * p] = side * pull;
      } else if (scene === "A ball through it") {
        // Thrown again and again, each time at another place.
        const round = Math.floor((t * speed) / 1.6);
        const far = ((t * speed) % 1.6) / 1.6;
        const b = fabric.capsules[0]!;
        const at: V3 = [0.42 * Math.sin(round * 2.4 + 0.3), 1 + 0.4 * Math.cos(round * 1.7), 2.2 - 7 * far];
        b.a = [...at];
        b.b = [...at];
        // Between two throws it is carried back: without a sweep through the cloth.
        if (far < 0.02) b.da = b.db = [0, 0, 0];
      }
      hand.carry(fabric, share);
    });
    fabric.tear(limit);
    spent += (performance.now() - from - spent) * 0.05;
    time += dt;
  }
  show.cloth(fabric, String(params.pattern), params.show === "How stretched" ? limit : 0);
  const { view } = show;
  view.begin(lab);
  view.floor(0);
  view.draw("cloth", { gloss: 0.06 });
  show.bodies(fabric.capsules, [0.35, 0.36, 0.4], 0.6);
  if (scene === "A curtain") show.bodies([capsule([-0.85, 1.775, 0], [0.85, 1.775, 0], 0.014)], [0.5, 0.42, 0.3]);
  if (scene === "A ball through it") {
    const c: V3[] = [[-0.77, 0.23, 0], [0.77, 0.23, 0], [0.77, 1.77, 0], [-0.77, 1.77, 0]];
    show.bodies(c.map((p, i) => capsule(p, c[(i + 1) % 4]!, 0.022)), [0.5, 0.42, 0.3]);
  }
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    ui.panel(10, 10, 200, "Cut and Torn", scene, [
      ["corners given way", fabric.tears.toLocaleString("en-GB")],
      ["corners", `${fabric.count.toLocaleString("en-GB")} of ${fabric.most.toLocaleString("en-GB")}`],
      ["tears at", `${(100 * limit).toFixed(0)}% longer`],
      ["work a frame", `${spent.toFixed(1)} ms`],
    ]);
    if (cutting && stroke.length > 1) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
      ctx.lineWidth = 1.5 * ui.u;
      ctx.beginPath();
      stroke.slice(-14).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ui.hint(params.hand === "Pulls" ? "pull at the cloth · drag beside it to look round · R: again" : "drag over the cloth to cut it · with Shift, or beside it, to look round · R: again");
  }, 30);
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!fabric) return;
  const params = lab.params as Params;
  const { from, dir } = show.view.ray(lab, event.x, event.y);
  const turning = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight");
  if (params.hand === "Pulls") {
    if (event.kind === "down" && !turning && hand.take(fabric, from, dir)) return;
    if (hand.corner >= 0) {
      if (event.kind === "move") hand.move(from, dir);
      if (event.kind === "up" || event.kind === "leave") hand.drop(fabric);
      return;
    }
  } else {
    if (event.kind === "down" && !turning && Hand.under(fabric, from, dir, 0.3).corner >= 0) {
      cutting = { from, dir };
      stroke = [[event.x, event.y]];
      return;
    }
    if (cutting) {
      if (event.kind === "move") {
        const end = (r: { from: V3; dir: V3 }): V3 => [r.from[0] + r.dir[0] * 5, r.from[1] + r.dir[1] * 5, r.from[2] + r.dir[2] * 5];
        cuts += fabric.cut(from, end(cutting), end({ from, dir }));
        cutting = { from, dir };
        stroke.push([event.x, event.y]);
      }
      if (event.kind === "up" || event.kind === "leave") cutting = null;
      return;
    }
  }
  show.view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
