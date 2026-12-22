/// <reference path="../../../sdk/web/simlab.d.ts" />
// The Forge: a block of metal, hot or cold, under a hammer, between rolls, in
// dies, through a hole, or over a torch. A grid is printed on it, so that
// where the metal went can be read from what became of the grid.

import { C, clamp, css, heat, num, type Params, Plane, ramp, type Rgb, Ui } from "../shared/kit.ts";
import { glow, metal } from "../shared/metal.ts";
import { CELL, COLD, NX } from "./flow.ts";
import { extent, type Scene, SCENES, type Shape } from "./scenes.ts";

let scene: Scene;
let made = "";
const plane = new Plane(2, 2, 110, 52);
let torch: { x: number; y: number } | null = null;
let seen = 0;
let time = 0;
const push = { x: [] as number[], y: [] as number[] };
/** Metres of metal behind the picture, for forces in tonnes. */
const DEEP = 0.06;

const LEVELS = 72;
const table = (f: (t: number) => Rgb): string[] => Array.from({ length: LEVELS * 2 }, (_, i) => {
  const c = f((i % LEVELS) / (LEVELS - 1));
  return css(i < LEVELS ? c : c.map((v) => v * 0.62));
});
const HOT = table((t) => glow(20 + t * 1480));
const FLOWED = table(ramp);
const LOADED = table(heat);

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const name = String(params.scene);
  const key = JSON.stringify([name, params.metal, params.heat, params.rub, params.gap]);
  if (key !== made || scene.over()) {
    made = key;
    const m = metal(String(params.metal));
    scene = (SCENES[name] ?? SCENES["Hammer and anvil"]!)({ metal: m, heat: Math.min(num(params, "heat", 1100), m.melts - 40), rub: num(params, "rub", 0.35), gap: num(params, "gap", 0.6) });
    push.x.length = push.y.length = 0;
    time = seen = 0;
  }
  const { work } = scene;
  const steps = Math.round(num(params, "speed", 20));
  const dt = Math.min(lab.delta, 0.05);
  if (dt > 0 && steps > 0) {
    work.run(steps, scene.move);
    const warm = dt * num(params, "quick", 1);
    // In the torch's own scene it wanders under the bar until it is taken hold of.
    const auto = name === "Torch" && !torch ? { x: 48 + 10 * Math.sin(lab.time * 0.35), y: 28 } : null;
    const flame = torch ?? auto;
    work.heat(warm, flame && { ...flame, rate: 900 });
    time += dt;
    const tonnes = (Math.hypot(...scene.main.push) * (work.metal.yield / COLD) * CELL * DEEP) / 9810;
    seen += (tonnes - seen) * 0.35;
    push.x.push(time);
    push.y.push(seen);
    if (push.x.length > 900) {
      push.x.shift();
      push.y.shift();
    }
  }

  const ui = Ui.begin(lab);
  const { ctx } = ui;
  const u = lab.pixelRatio;
  const strip = 104;
  plane.fit(lab, [4, 30, 4, strip + 24]);
  const s = plane.scale;

  const trace = (shape: Shape): void => {
    ctx.beginPath();
    if ("circle" in shape) {
      const [x, y, r, a] = shape.circle;
      ctx.arc(plane.x(x), plane.y(y), r * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6d7687";
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const q = a + (i * Math.PI) / 3;
        ctx.moveTo(plane.x(x + r * 0.35 * Math.cos(q)), plane.y(y + r * 0.35 * Math.sin(q)));
        ctx.lineTo(plane.x(x + r * 0.92 * Math.cos(q)), plane.y(y + r * 0.92 * Math.sin(q)));
      }
      ctx.stroke();
    } else {
      shape.points.forEach(([x, y], i) => (i ? ctx.lineTo(plane.x(x), plane.y(y)) : ctx.moveTo(plane.x(x), plane.y(y))));
      ctx.fill();
    }
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, lab.width, (ui.h - strip - 20) * u);
  ctx.clip();

  // The metal: each point a square, a shade darker on the printed lines.
  const show = String(params.show);
  const colours = show === "Lasting stretch" ? FLOWED : show === "Stress" ? LOADED : HOT;
  const big = 0.62 * s;
  let hottest = 0;
  let coldest = Infinity;
  const printed = params.grid !== false;
  // The bare metal's light falls on what is round it.
  const e = extent(work);
  const middle = work.hot[Math.floor(work.count / 2)]!;
  if (show === "Heat" && middle > 600) {
    const [gx, gy] = [plane.x((e[0] + e[2]) / 2), plane.y((e[1] + e[3]) / 2)];
    const r = ((e[2] - e[0]) / 2 + 26) * s;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    const c = glow(middle);
    g.addColorStop(0, css(c, 0.35));
    g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, 2 * r, 2 * r);
  }
  for (let p = 0; p < work.count; p++) {
    const t = work.hot[p]!;
    hottest = Math.max(hottest, t);
    coldest = Math.min(coldest, t);
    let v: number;
    if (show === "Lasting stretch") v = work.worked[p]! / 2.5;
    else if (show === "Stress") {
      const [a, b, c] = [work.sxx[p]!, work.syy[p]!, work.sxy[p]!];
      v = Math.sqrt(1.5 * (a * a + b * b + (a + b) ** 2 + 2 * c * c)) / COLD;
    } else v = (t - 20) / 1480;
    const line = printed && (((work.x0[p]! % 4) + 4) % 4 < 0.5 || ((work.y0[p]! % 4) + 4) % 4 < 0.5);
    ctx.fillStyle = colours[Math.round(clamp(v, 0, 1) * (LEVELS - 1)) + (line ? LEVELS : 0)]!;
    ctx.fillRect(plane.x(work.x[p]!) - big / 2, plane.y(work.y[p]!) - big / 2, big, big);
  }
  ctx.fillStyle = "#3f4655";
  for (const shape of scene.shapes()) {
    ctx.fillStyle = "#3f4655";
    trace(shape);
  }
  const flame = torch ?? (name === "Torch" ? { x: 48 + 10 * Math.sin(lab.time * 0.35), y: 28 } : null);
  if (flame) {
    const [fx, fy] = [plane.x(flame.x), plane.y(flame.y)];
    const r = 6 * s;
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
    g.addColorStop(0, "rgba(170, 210, 255, 0.95)");
    g.addColorStop(0.35, "rgba(255, 180, 80, 0.5)");
    g.addColorStop(1, "rgba(255, 90, 20, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(fx - r, fy - r, 2 * r, 2 * r);
  }
  ctx.restore();

  const y = ui.h - strip - 14;
  const wide = Math.min(250, ui.w * 0.38);
  ui.panel(10, y, wide, name, scene.says(), [
    ["hottest", `${hottest.toFixed(0)} °C`],
    ["coldest", `${coldest.toFixed(0)} °C`],
    ["push of the tool", `${seen.toFixed(seen < 10 ? 1 : 0)} t`],
  ]);
  const last = push.x[push.x.length - 1] ?? 0;
  ui.chart(wide + 20, y, ui.w - wide - 30, strip, {
    title: `Push on the tool (tonnes, for ${DEEP * 1000} mm of width)`,
    series: [{ name: "", colour: C.orange, x: push.x, y: push.y }],
    x: { min: push.x[0] ?? 0, max: Math.max((push.x[0] ?? 0) + 8, last) },
    y: { min: 0, max: Math.max(4, ...push.y) * 1.1 },
    unit: "s",
  });
  ui.hint(scene.steer ? "drag to aim the hammer and press · Shift-drag: torch · R: fresh metal · T: turn it over" : "Shift-drag: torch · R: fresh metal");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!scene || event.kind === "wheel") return;
  const [x, y] = plane.at(event.x, event.y);
  const flaming = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight") || !scene.steer;
  if (event.kind === "up" || event.kind === "leave") {
    if (torch) torch = null;
    else scene.steer?.(x, false);
  } else if (event.kind === "down") {
    if (flaming) torch = { x: clamp(x, 0, NX), y };
    else scene.steer?.(x, true);
  } else if (torch) torch = { x, y };
  else if (event.buttons) scene.steer?.(x, true);
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyT") scene?.work.turnOver();
}
