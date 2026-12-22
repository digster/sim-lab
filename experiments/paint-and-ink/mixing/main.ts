/// <reference path="../../../sdk/web/simlab.d.ts" />
// Why Blue and Yellow Make Green: two paints mixed four ways, with the light
// they reflect; or every pair at once.

import { C, clamp, num, type Params, Ui } from "../shared/kit.ts";
import { asGlass, asLight, asPaint, asPaintOfThree, BANDS, hue, onScreen, PIGMENTS, type Rgb, seen, wave } from "./spectra.ts";

const css = (v: Rgb): string => `rgb(${v.map((c) => Math.round(onScreen(c))).join(", ")})`;
const NAMES = ["As light: averaged", "As glass, one before the other", "As paint, three numbers", "As paint, whole spectrum"];
const WAYS = [asLight, (...a: Parameters<typeof asGlass>): Rgb => seen(asGlass(...a)), asPaintOfThree, (...a: Parameters<typeof asPaint>): Rgb => seen(asPaint(...a))] as const;
let share = -1;
let taken = -1;
let strips = { x: 0, y: 0, w: 1, h: 1 };
let cells = { x: 0, y: 0, s: 1 };
let picked: [number, number] | null = null;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const at = (name: string, fallback: number): number => {
    const i = PIGMENTS.findIndex((p) => p.name === String(params[name]));
    return i < 0 ? fallback : i;
  };
  const wanted = num(params, "share", 0.5);
  if (wanted !== taken) share = taken = wanted;
  const ui = Ui.begin(lab);
  const every = params.show === "Every pair";
  if (every && !picked) pairs(ui);
  else if (every) two(ui, picked![0], picked![1], "click the chart: back to every pair");
  else two(ui, at("first", 1), at("second", 5), "drag over the strips");
}
function two(ui: Ui, i: number, j: number, hint: string): void {
  const { ctx, u } = ui;
  const [a, b] = [PIGMENTS[i]!, PIGMENTS[j]!];
  const mix = asPaint(a, b, share);
  // The light each reflects, over a band showing which light it is.
  const top = Math.max(150, ui.h * 0.46);
  ui.chart(10, 10, ui.w - 20, top, {
    title: "Light reflected, by wavelength (nm)",
    series: [
      { name: a.name, colour: lift(seen(a.reflects)), x: Array.from({ length: BANDS }, (_, k) => wave(k)), y: a.reflects, width: 2 },
      { name: b.name, colour: lift(seen(b.reflects)), x: Array.from({ length: BANDS }, (_, k) => wave(k)), y: b.reflects, width: 2 },
      { name: "mixed as paint", colour: "#ffffff", x: Array.from({ length: BANDS }, (_, k) => wave(k)), y: mix, width: 3 },
    ],
    x: { min: 400, max: 700 },
    y: { min: 0, max: 1 },
  });
  const left = 214;
  strips = { x: left, y: top + 30, w: ui.w - left - 14, h: ui.h - top - 62 };
  const row = strips.h / 4;
  ui.text(a.name, left, top + 24, { size: 10, colour: C.dim });
  ui.text(b.name, left + strips.w, top + 24, { size: 10, colour: C.dim, align: "right" });
  WAYS.forEach((way, k) => {
    const y = strips.y + k * row;
    const n = Math.min(240, Math.ceil(strips.w));
    for (let q = 0; q < n; q++) {
      ctx.fillStyle = css(way(a, b, q / (n - 1)));
      ctx.fillRect((strips.x + (q * strips.w) / n) * u, y * u, (strips.w / n) * u + 1, (row - 5) * u);
    }
    const c = way(a, b, share);
    ctx.fillStyle = css(c);
    ctx.fillRect(12 * u, y * u, 26 * u, (row - 5) * u);
    ui.text(NAMES[k]!, 46, y + row / 2 - 3, { size: 10.5, colour: k === 3 ? C.text : C.dim, bold: k === 3 });
    const h = hue(c);
    ui.text(h.strong < 0.12 ? "grey" : named(h.hue, c), 46, y + row / 2 + 10, { size: 9.5, colour: C.dim });
  });
  const x = strips.x + share * strips.w;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5 * u;
  ctx.beginPath();
  ctx.moveTo(x * u, (strips.y - 4) * u);
  ctx.lineTo(x * u, (strips.y + strips.h) * u);
  ctx.stroke();
  ui.hint(`${Math.round((1 - share) * 100)} parts ${a.name.toLowerCase()} to ${Math.round(share * 100)} parts ${b.name.toLowerCase()} · ${hint}`);
}
/** A pigment's colour, light enough to be seen as a line on a dark ground. */
function lift(v: Rgb): string {
  const most = Math.max(...v, 1e-3);
  const k = Math.min(0.75 / most, 40);
  return css(v.map((c) => clamp(c * k * 0.85 + 0.08, 0, 1)) as Rgb);
}
function named(h: number, v: Rgb): string {
  const dark = Math.max(...v) < 0.03 ? "very dark " : Math.max(...v) < 0.12 ? "dark " : "";
  if (h > 14 && h < 60 && Math.max(...v) < 0.2) return `${dark}brown`;
  const names: [number, string][] = [[14, "red"], [40, "orange"], [66, "yellow"], [90, "yellow-green"], [160, "green"], [195, "blue-green"], [255, "blue"], [290, "violet"], [345, "magenta"], [361, "red"]];
  return dark + names.find(([to]) => h < to)![1];
}
function pairs(ui: Ui): void {
  const { ctx, u } = ui;
  const n = PIGMENTS.length;
  const s = Math.min((ui.h - 58) / n, (ui.w - 300) / n);
  cells = { x: ui.w - n * s - 14, y: 30, s };
  PIGMENTS.forEach((a, i) => {
    PIGMENTS.forEach((b, j) => {
      // Below the diagonal as paint, above it as light; on it the paints themselves.
      const c = i === j ? seen(a.reflects) : i > j ? seen(asPaint(b, a, 0.5)) : asLight(a, b, 0.5);
      ctx.fillStyle = css(c);
      ctx.fillRect((cells.x + j * s + 1) * u, (cells.y + i * s + 1) * u, (s - 2) * u, (s - 2) * u);
      if (i === j) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5 * u;
        ctx.strokeRect((cells.x + j * s + 2) * u, (cells.y + i * s + 2) * u, (s - 4) * u, (s - 4) * u);
      }
    });
    ui.text(a.name, cells.x - 8, cells.y + i * s + s / 2 + 4, { size: 10.5, align: "right" });
  });
  ui.text("mixed as light", cells.x + n * s, 22, { size: 10.5, colour: C.dim, align: "right" });
  ui.text("mixed as paint", cells.x, cells.y + n * s + 14, { size: 10.5, colour: C.dim });
  const under = ui.panel(10, 10, Math.max(130, cells.x - 150), "Every pair", "half and half", []);
  ["Above the framed squares", "light is averaged; below them", "paint is mixed. Yellow with", "either blue: grey above,", "green below."].forEach((t, i) => ui.text(t, 14, under + 20 + i * 14, { size: 10, colour: C.dim }));
  ui.hint("click a square to see how it comes about");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  const u = lab.pixelRatio;
  const [x, y] = [event.x / u, event.y / u];
  const every = (lab.params as Params).show === "Every pair";
  const down = event.kind === "down" || (event.kind === "move" && (event.buttons & 1) === 1);
  if (!every) picked = null;
  else if (event.kind === "down" && !picked) {
    const [j, i] = [Math.floor((x - cells.x) / cells.s), Math.floor((y - cells.y) / cells.s)];
    if (i >= 0 && j >= 0 && i < PIGMENTS.length && j < PIGMENTS.length) picked = [Math.min(i, j), Math.max(i, j)];
    return;
  } else if (event.kind === "down" && y < strips.y - 10) {
    picked = null;
    return;
  }
  if (down && y > strips.y - 10) share = clamp((x - strips.x) / strips.w, 0, 1);
}
