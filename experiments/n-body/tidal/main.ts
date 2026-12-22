/// <reference path="../../../sdk/web/simlab.d.ts" />
// Torn by a Black Hole: a star of gas passes, is drawn out into a stream, and
// half of it comes back.

import { C, num, type Params, SERIES, Ui } from "../shared/kit.ts";
import { Star } from "./star.ts";

const CALM = 6; // units of time in which the star finds its balance
let star: Star;
let settled: { x: Float64Array; v: Float64Array; rho: Float64Array; h: Float64Array } | null = null;
let made = "";
let sent = "";
let look: { kept: Uint8Array; share: number; middle: [number, number, number] } | null = null;
let shares: { t: number[]; share: number[] } = { t: [], share: [] };
let ms = 0;
const camera = { yaw: -0.6, pitch: 0.95, zoom: 1, x: 0, y: 0, span: 3 };
let dragging: { x: number; y: number } | null = null;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const n = Math.round(num(params, "blobs", 1000));
  if (made !== String(n)) {
    made = String(n);
    settled = null;
    star = new Star(n, 1);
    look = null;
    Object.assign(camera, { x: 0, y: 0, span: 2.4 });
  }
  const until = performance.now() + 14;
  if (!settled) {
    // Let it ring out first, alone.
    while (star.t < CALM && performance.now() < until) star.step(star.safe(), star.t < CALM * 0.8 ? 2.5 : 0);
    if (star.t >= CALM) settled = { x: star.x.slice(), v: star.v.slice(), rho: star.rho.slice(), h: star.h.slice() };
    sent = "";
  } else {
    const key = JSON.stringify([params.deep, params.hole]);
    if (sent !== key) {
      sent = key;
      star = new Star(n, 1);
      star.x.set(settled.x);
      star.rho.set(settled.rho);
      star.h.set(settled.h);
      star.v.set(settled.v);
      star.send(10 ** num(params, "hole", 3), num(params, "deep", 1));
      shares = { t: [], share: [] };
      look = null;
    }
    if (lab.delta > 0) {
      const end = star.t + Math.min(lab.delta, 0.05) * num(params, "speed", 2);
      let steps = 0;
      while (star.t < end && performance.now() < until) {
        const from = performance.now();
        star.step(Math.min(star.safe(), Math.max(1e-4, end - star.t)));
        ms += (performance.now() - from - ms) * 0.05;
        steps++;
      }
      if (steps > 0 && lab.frame % 6 === 0) {
        look = star.core();
        shares.t.push(star.t);
        shares.share.push(100 * look.share);
      }
    }
  }
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.max(210, ui.w * 0.36);
  const w = ui.w - side;
  // The picture takes in the star, or what is left of it, and, if asked, the hole.
  const { x } = star;
  const turned = (i: number): [number, number, number] => {
    const [a, b, c] = [x[3 * i]!, x[3 * i + 1]!, x[3 * i + 2]!];
    return project(a, b, c);
  };
  const [cy, sy, cp, sp] = [Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch)];
  function project(a: number, b: number, c: number): [number, number, number] {
    const [p, q] = [a * cy - b * sy, a * sy + b * cy];
    return [p, q * sp + c * cp, q * cp - c * sp];
  }
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < n; i += 3) {
    if (star.eaten[i]) continue;
    const [a, b] = turned(i);
    px.push(a);
    py.push(b);
  }
  px.sort((a, b) => a - b);
  py.sort((a, b) => a - b);
  const cut = (l: number[], f: number): number => l[Math.min(l.length - 1, Math.floor(f * l.length))] ?? 0;
  let [x0, x1, y0, y1] = [cut(px, 0.02), cut(px, 0.98), cut(py, 0.02), cut(py, 0.98)];
  if (star.hole > 0 && params.view !== "The star") [x0, x1, y0, y1] = [Math.min(x0, 0), Math.max(x1, 0), Math.min(y0, 0), Math.max(y1, 0)];
  const span = Math.max(2.4, (x1 - x0) * 1.25, (y1 - y0) * 1.25 * (w / ui.h));
  const ease = lab.delta > 0 ? 1 - Math.exp(-lab.delta * 3) : 1;
  const first = star.t < 0.1 && star.hole > 0;
  for (const [k, to] of [["x", (x0 + x1) / 2], ["y", (y0 + y1) / 2], ["span", span]] as const) camera[k] += (to - camera[k]) * (first ? 1 : ease);
  const scale = (w / camera.span) * camera.zoom;
  const X = (a: number): number => (w / 2 + (a - camera.x) * scale) * u;
  const Y = (b: number): number => (ui.h / 2 - (b - camera.y) * scale) * u;
  if (star.hole > 0) {
    // The distance at which it loses its hold, as a ring lying in the plane of the path; and the path itself.
    const ring = (r: number, colour: string, dash: number[]): void => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = u;
      ctx.setLineDash(dash.map((d) => d * u));
      ctx.beginPath();
      for (let q = 0; q <= 90; q++) {
        const [a, b] = project(r * Math.cos((q * Math.PI) / 45), r * Math.sin((q * Math.PI) / 45), 0);
        if (q === 0) ctx.moveTo(X(a), Y(b));
        else ctx.lineTo(X(a), Y(b));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    ring(star.reach, "rgba(255, 170, 90, 0.55)", [4, 4]);
    const rp = star.reach / num(params, "deep", 1);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.beginPath();
    for (let q = -80; q <= 80; q++) {
      const f = (q / 80) * 2.75;
      const r = (2 * rp) / (1 + Math.cos(f));
      const [a, b] = project(r * Math.cos(f), r * Math.sin(f), 0);
      if (q === -80) ctx.moveTo(X(a), Y(b));
      else ctx.lineTo(X(a), Y(b));
    }
    ctx.stroke();
    ctx.fillStyle = "#000000";
    ctx.strokeStyle = "#ffb060";
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(X(0), Y(0), Math.max(5, Math.min(14, 0.5 * scale)) * u, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  // Gas, light added to light.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const byFate = star.hole > 0 && params.show !== "Density";
  for (let i = 0; i < n; i++) {
    if (star.eaten[i]) continue;
    const [a, b] = turned(i);
    const r = Math.max(1.3, Math.min(0.8 * star.h[i]! * scale, 26));
    const t = Math.min(1, Math.max(0, (Math.log10(star.rho[i]!) + 4) / 4.2));
    let c: string;
    if (byFate) c = look?.kept[i] && look.share > 0.05 ? "255, 236, 190" : star.bound(i) < 0 ? "255, 140, 60" : "80, 150, 255";
    else c = `${Math.round(120 + 135 * t)}, ${Math.round(50 + 170 * t * t)}, ${Math.round(160 - 60 * t)}`;
    ctx.fillStyle = `rgba(${c}, ${(0.05 + 0.32 / Math.sqrt(r)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(X(a), Y(b), r * u, 0, 7);
    ctx.fill();
  }
  ctx.restore();

  const at = ui.w - side - 2;
  let comes = 0;
  const energies: number[] = [];
  const times: number[] = [];
  if (star.hole > 0) for (let i = 0; i < n; i++) {
    if (star.eaten[i]) continue;
    const e = star.bound(i);
    energies.push(e);
    if (e < 0 && !(look?.kept[i] && look.share > 0.05)) {
      comes++;
      times.push((2 * Math.PI * star.hole) / (-2 * e) ** 1.5);
    }
  }
  const under = ui.panel(at, 10, side - 8, "Torn by a Black Hole", settled ? `${star.t.toFixed(1)} units of time after setting out` : "the star finds its balance", [
    ["still a star", look ? `${(100 * look.share).toFixed(0)}%` : "100%"],
    ["will come back", star.hole > 0 && look ? `${((100 * comes) / n).toFixed(0)}%` : "–"],
    ["swallowed so far", `${((100 * star.swallowed) / n).toFixed(1)}%`],
    ["work a step", `${ms.toFixed(1)} ms`],
  ]);
  const room = (ui.h - under - 48) / 2;
  if (energies.length > 0) {
    // How energies are spread: what the hole gave to one half it took from the other.
    const width = 1.6 * star.hole ** (1 / 3);
    const bins = new Array<number>(40).fill(0);
    for (const e of energies) {
      const b = Math.floor(((e + width) / (2 * width)) * 40);
      if (b >= 0 && b < 40) bins[b]!++;
    }
    const top = Math.max(...bins, 1);
    ui.box(at, under + 8, side - 8, room);
    ui.text("Energy: orange will come back", at + 9, under + 23, { size: 11, bold: true });
    bins.forEach((v, b) => {
      const h = ((room - 44) * v) / top;
      ui.box(at + 10 + ((side - 28) * b) / 40, under + room - 6 - h, (side - 28) / 40 - 1, h, b < 20 ? SERIES[1]! : SERIES[0]!, 1);
    });
    if (times.length > 20) {
      // What falls back each unit of time, by when.
      times.sort((a, b) => a - b);
      const from = Math.log10(times[Math.floor(times.length * 0.02)]!);
      const [tx, ty]: [number[], number[]] = [[], []];
      for (let k = 0; k < 14; k++) {
        const [a, b] = [10 ** (from + k * 0.12), 10 ** (from + (k + 1) * 0.12)];
        const m = times.filter((t) => t >= a && t < b).length / n;
        if (m === 0) continue;
        tx.push(from + (k + 0.5) * 0.12);
        ty.push(Math.log10(m / (b - a)));
      }
      const top2 = Math.max(...ty);
      const peak = tx[ty.indexOf(top2)]!;
      const line = [peak + 0.15, from + 1.7];
      const show = (v: number): string => (Math.abs(v - Math.round(v)) < 0.01 ? (10 ** Math.round(v)).toLocaleString("en-GB", { maximumSignificantDigits: 1 }) : "");
      ui.chart(at, under + 16 + room, side - 8, room, { title: "Falling back, by time", series: [{ name: "gas", colour: SERIES[1]!, x: tx, y: ty, width: 2, dots: true }, { name: "time to the −5/3", colour: C.dim, x: line, y: line.map((l) => top2 - 0.05 - (5 / 3) * (l - line[0]!)), width: 1.5 }], x: { min: from, max: from + 1.7, format: show }, y: { min: top2 - 2.6, max: top2 + 0.3, format: show } });
    }
  }
  ui.hint("drag to look round · scroll to go nearer · R: again");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "wheel") camera.zoom = Math.min(30, Math.max(0.2, camera.zoom * Math.exp(-(event.delta ?? 0) * 0.0012)));
  else if (event.kind === "down") dragging = { x: event.x, y: event.y };
  else if (event.kind === "up" || event.kind === "leave") dragging = null;
  else if (dragging) {
    camera.yaw += ((event.x - dragging.x) / lab.pixelRatio) * 0.008;
    camera.pitch = Math.min(1.57, Math.max(0, camera.pitch + ((event.y - dragging.y) / lab.pixelRatio) * 0.008));
    dragging = { x: event.x, y: event.y };
  }
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") sent = "";
}
