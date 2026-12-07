/// <reference path="../../../sdk/web/simlab.d.ts" />
// Two involute spur gears turning in mesh (model.ts), drawn true to shape:
// pitch circles (dashed), base circles (dotted), the line of action and its
// path of contact (red), and the contact points carrying the tooth force.
// An inset magnifies the mesh. The gears turn in slow motion; the numbers
// are for the input speed and torque set. Drag across the view to turn the
// pinion by hand.

import { outline, type Point, trace } from "../shared/involute.ts";
import { contactPoint, contacts, EFFICIENCY, follower, lineOfAction, type Pair, pair } from "./model.ts";

const DEG = Math.PI / 180;
/** The pinion's turn rate on screen (rad/s): slow motion, whatever the speed set. */
const SHOWN = 0.12 * 2 * Math.PI;

const C = {
  background: "#0f1117",
  panel: "rgba(21, 25, 34, 0.92)",
  gear1: "#2b4a86",
  gear1Edge: "#7aa2f7",
  gear2: "#7a4b22",
  gear2Edge: "#f2a65a",
  pitch: "rgba(230, 235, 245, 0.5)",
  base: "rgba(230, 235, 245, 0.3)",
  action: "#ff5d73",
  contact: "#ffd166",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
};

let theta = 0;
let built = "";
let geo: Pair;
let shapes: [Point[], Point[]] = [[], []];
let drag: { x: number; theta: number } | null = null;

function num(lab: Lab, name: string, fallback: number): number {
  const v = lab.params[name];
  return typeof v === "number" ? v : fallback;
}

function build(lab: Lab): void {
  const pressure = Number.parseFloat(String(lab.params.pressure ?? "20")) * DEG;
  const z1 = Math.round(num(lab, "pinion", 17));
  const z2 = Math.round(num(lab, "gear", 40));
  geo = pair(z1, z2, 0.004, pressure);
  shapes = [outline(geo.g1, 14), outline(geo.g2, 14)];
  built = JSON.stringify([z1, z2, pressure]);
  console.log(
    `gears: ${z1} and ${z2} teeth, ratio ${geo.ratio.toFixed(3)}, contact ratio ${geo.contactRatio.toFixed(2)}, centre distance ${(geo.centre * 1000).toFixed(0)} mm (module 4 mm)`,
  );
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

function arrow(ctx: OffscreenCanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const head = Math.min(len * 0.4, width * 4);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - ux * head * 0.7, y1 - uy * head * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - ux * head - uy * head * 0.5, y1 - uy * head + ux * head * 0.5);
  ctx.lineTo(x1 - ux * head + uy * head * 0.5, y1 - uy * head - ux * head * 0.5);
  ctx.closePath();
  ctx.fill();
}

/** Draws the pair with gear 1's centre at (ox, oy), `scale` px per metre. */
function scene(ctx: OffscreenCanvasRenderingContext2D, ox: number, oy: number, scale: number, pr: number, detail: boolean): void {
  const angle2 = follower(geo, theta);
  const ax = ox + geo.centre * scale;
  ctx.lineWidth = 1.2 * pr;
  ctx.fillStyle = C.gear1;
  ctx.strokeStyle = C.gear1Edge;
  ctx.beginPath();
  trace(ctx, shapes[0], ox, oy, theta, scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.gear2;
  ctx.strokeStyle = C.gear2Edge;
  ctx.beginPath();
  trace(ctx, shapes[1], ax, oy, angle2, scale);
  ctx.fill();
  ctx.stroke();
  // Hubs and a mark on each, so the turning shows.
  for (const [x, a, r] of [
    [ox, theta, geo.r1.root],
    [ax, angle2, geo.r2.root],
  ] as const) {
    ctx.fillStyle = C.background;
    ctx.beginPath();
    ctx.arc(x, oy, Math.min(r * 0.25, 0.012) * scale, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.35 * scale, oy - Math.sin(a) * r * 0.35 * scale);
    ctx.lineTo(x + Math.cos(a) * r * 0.75 * scale, oy - Math.sin(a) * r * 0.75 * scale);
    ctx.stroke();
  }
  // Pitch circles (dashed) and base circles (dotted).
  ctx.lineWidth = pr;
  for (const [x, r, style, dash] of [
    [ox, geo.r1.pitch, C.pitch, [6, 5]],
    [ax, geo.r2.pitch, C.pitch, [6, 5]],
    [ox, geo.r1.base, C.base, [2, 4]],
    [ax, geo.r2.base, C.base, [2, 4]],
  ] as const) {
    ctx.strokeStyle = style;
    ctx.setLineDash(dash.map((d) => d * pr));
    ctx.beginPath();
    ctx.arc(x, oy, r * scale, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // The line of action, tangent to both base circles, and the path of contact on it.
  const [dx, dy] = lineOfAction(geo);
  const toS = ([x, y]: [number, number]): [number, number] => [ox + x * scale, oy - y * scale];
  const t1 = contactPoint(geo, -geo.r1.pitch * Math.sin(geo.g1.pressure));
  const t2 = contactPoint(geo, geo.r2.pitch * Math.sin(geo.g1.pressure));
  ctx.strokeStyle = C.action;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = pr;
  ctx.beginPath();
  ctx.moveTo(...toS(t1));
  ctx.lineTo(...toS(t2));
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = (detail ? 4 : 3) * pr;
  ctx.beginPath();
  ctx.moveTo(...toS(contactPoint(geo, -geo.approach)));
  ctx.lineTo(...toS(contactPoint(geo, geo.recess)));
  ctx.stroke();
  // Contacts, each with its share of the tooth force along the line.
  const now = contacts(geo, theta);
  ctx.fillStyle = C.contact;
  ctx.strokeStyle = C.contact;
  for (const s of now) {
    const [cx, cy] = toS(contactPoint(geo, s));
    ctx.beginPath();
    ctx.arc(cx, cy, (detail ? 5 : 3.5) * pr, 0, 2 * Math.PI);
    ctx.fill();
    if (detail) {
      const len = (40 * pr) / now.length;
      arrow(ctx, cx, cy, cx + dx * len, cy - dy * len, 2 * pr);
    }
  }
}

export function setup(lab: Lab): void {
  build(lab);
}

export function draw(lab: Lab): void {
  const key = JSON.stringify([lab.params.pinion, lab.params.gear, lab.params.pressure]);
  if (key !== built) build(lab);
  if (!drag) theta += SHOWN * Math.min(lab.delta, 0.1);
  const ctx = lab.ctx;
  const W = lab.width;
  const H = lab.height;
  const pr = lab.pixelRatio;
  ctx.fillStyle = C.background;
  ctx.fillRect(0, 0, W, H);
  // Main view: both gears fit in the left 64%.
  const viewW = W * 0.64;
  const span = geo.r1.tip + geo.centre + geo.r2.tip;
  const scale = Math.min((viewW - 40 * pr) / span, (H - 60 * pr) / (2 * Math.max(geo.r1.tip, geo.r2.tip)));
  const ox = 20 * pr + (viewW - 40 * pr - span * scale) / 2 + geo.r1.tip * scale;
  const oy = H / 2 + 10 * pr;
  scene(ctx, ox, oy, scale, pr, false);

  // Right: the numbers, then the mesh magnified.
  const px = viewW;
  const pw = W - viewW - 14 * pr;
  ctx.fillStyle = C.panel;
  ctx.fillRect(px, 14 * pr, pw, H - 28 * pr);
  const rpm = num(lab, "rpm", 1500);
  const torque = num(lab, "torque", 200);
  const force = torque / geo.r1.base;
  const now = contacts(geo, theta);
  const sliding = Math.max(...now.map(Math.abs)) * ((rpm * 2 * Math.PI) / 60) * (1 + 1 / geo.ratio);
  const rows: [string, string][] = [
    ["teeth", `${geo.g1.teeth} → ${geo.g2.teeth}`],
    ["ratio z2 / z1", geo.ratio.toFixed(3)],
    ["speed", `${rpm.toFixed(0)} → ${(rpm / geo.ratio).toFixed(0)} rpm`],
    ["torque", `${torque.toFixed(0)} → ${(torque * geo.ratio * EFFICIENCY).toFixed(0)} N m`],
    ["power", `${((torque * rpm * 2 * Math.PI) / 60 / 1000).toFixed(1)} kW, 1% lost`],
    ["tooth force", `${(force / 1000).toFixed(2)} kN`],
    ["contact ratio", geo.contactRatio.toFixed(2)],
    ["teeth in mesh now", `${now.length} pair${now.length === 1 ? "" : "s"}`],
    ["fastest sliding", `${sliding.toFixed(2)} m/s`],
  ];
  ctx.font = font(pr, 12, "600");
  ctx.fillStyle = C.text;
  ctx.fillText("Spur gears in mesh", px + 12 * pr, 36 * pr);
  ctx.font = font(pr, 11);
  rows.forEach(([k, v], i) => {
    const y = (60 + i * 18) * pr;
    ctx.fillStyle = C.dim;
    ctx.fillText(k, px + 12 * pr, y);
    ctx.fillStyle = C.text;
    ctx.fillText(v, px + 118 * pr, y);
  });
  const undercut = 2 / Math.sin(geo.g1.pressure) ** 2;
  ctx.font = font(pr, 10);
  ctx.fillStyle = C.dim;
  const notes = [
    "slow motion; drag to turn by hand",
    geo.g1.teeth < undercut ? `under ${Math.ceil(undercut)} teeth: roots undercut when cut` : "",
    "inset: the mesh, magnified; the tooth force",
    "acts along the red line of action",
  ].filter(Boolean);
  notes.forEach((n, i) => ctx.fillText(n, px + 12 * pr, (60 + rows.length * 18 + 4 + i * 14) * pr));
  // The inset: the mesh around the pitch point, magnified.
  const iy = (60 + rows.length * 18 + 14 + notes.length * 14) * pr;
  const ih = H - iy - 26 * pr;
  if (ih > 60 * pr) {
    const icx = px + pw / 2;
    const icy = iy + ih / 2;
    const iscale = Math.min(pw, ih) / (geo.g1.module * 9);
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + 10 * pr, iy, pw - 20 * pr, ih);
    ctx.clip();
    ctx.fillStyle = C.background;
    ctx.fillRect(px + 10 * pr, iy, pw - 20 * pr, ih);
    scene(ctx, icx - geo.r1.pitch * iscale, icy, iscale, pr, true);
    ctx.restore();
  }
}

export function pointer(event: LabPointerEvent): void {
  if (event.kind === "down") drag = { x: event.x, theta };
  else if (event.kind === "move" && drag) theta = drag.theta + (event.x - drag.x) * 0.004;
  else if (event.kind === "up" || event.kind === "leave") drag = null;
}
