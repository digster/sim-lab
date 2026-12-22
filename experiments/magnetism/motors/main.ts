/// <reference path="../../../sdk/web/simlab.d.ts" />
// Motors: the same push of a field on a current, arranged three ways round so
// that it never stops pushing (motor.ts). Coils are coloured by their
// current, the big arrow is the field they add up to.

import { C, clamp, css, diverging, num, type Params, Ui } from "../shared/kit.ts";
import { type Drive, type Kind, MOST, Motor, steady } from "./motor.ts";

const KINDS: Record<string, Kind> = { "Brushed (battery and commutator)": "Brushed", "Synchronous (follows the mains)": "Synchronous", "Brushless (follows its own rotor)": "Brushless", "Induction (no magnets, no brushes)": "Induction" };
const STEP = 1e-4;
let motor: Motor;
let kind: Kind = "Brushed";
let shown = 0;
let field = 0;
let spun = { t: [] as number[], rpm: [] as number[] };
let mean = { torque: 0, amps: 0 };

function drive(p: Params): Drive {
  return { volts: num(p, "volts", 12), strength: num(p, "strength", 0.8), hertz: num(p, "hertz", 20), load: num(p, "load", 0.05) };
}
export function setup(): void {
  motor = new Motor(kind);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const want = KINDS[String(params.motor)] ?? "Brushed";
  if (want !== kind) {
    kind = want;
    motor = new Motor(kind);
    spun = { t: [], rpm: [] };
  }
  const d = drive(params);
  const slow = num(params, "slow", 30);
  const dt = Math.min(lab.delta, 0.034);
  const from = [motor.angle, motor.field] as const;
  let n = 0;
  let torque = 0;
  for (let t = 0; t < dt; t += STEP) {
    motor.step(d, STEP);
    torque += motor.torque;
    n++;
  }
  if (n) mean.torque += (torque / n - mean.torque) * 0.12;
  // The picture turns `slow` times slower than the motor, or the eye would see only a blur; both turn by the same rule, so their angle apart is true.
  shown += (motor.angle - from[0]) / slow;
  field += (motor.field - from[1]) / slow;
  const lead = motor.field - motor.angle;
  const rpm = (motor.speed * 60) / (2 * Math.PI);
  if (dt > 0) {
    spun.t.push(motor.time);
    spun.rpm.push(rpm);
    while (spun.t[0]! < motor.time - 6) {
      spun.t.shift();
      spun.rpm.shift();
    }
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const r = Math.min(ui.h - 74, ui.w * 0.5) / 2;
  const cx = r + 16;
  const cy = 46 + r;
  const at = (a: number, d_: number): [number, number] => [(cx + d_ * r * Math.cos(a)) * u, (cy - d_ * r * Math.sin(a)) * u];
  const ring = (d0: number, d1: number, colour: string, a0 = 0, a1 = 2 * Math.PI): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(cx * u, cy * u, d1 * r * u, -a1, -a0);
    ctx.arc(cx * u, cy * u, d0 * r * u, -a0, -a1, true);
    ctx.fill();
  };
  const wire = (a: number, d_: number, size: number, amps: number): void => {
    const [x, y] = at(a, d_);
    ctx.fillStyle = css(diverging(clamp(amps / MOST, -1, 1)));
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(x, y, size * r * u, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = "rgba(255,255,255,0.9)";
    const s = size * r * u * 0.45;
    ctx.beginPath();
    if (amps > 0) ctx.arc(x, y, s * 0.6, 0, 7);
    else {
      ctx.moveTo(x - s, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.moveTo(x + s, y - s);
      ctx.lineTo(x - s, y + s);
    }
    if (amps > 0) ctx.fill();
    else ctx.stroke();
  };
  const arrow = (a: number, length: number, colour: string, width: number): void => {
    const [x0, y0] = at(a + Math.PI, length * 0.5);
    const [x1, y1] = at(a, length * 0.5);
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.lineWidth = width * u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    const h = 9 * u;
    ctx.beginPath();
    ctx.moveTo(x1 + Math.cos(a) * h, y1 - Math.sin(a) * h);
    ctx.lineTo(x1 + Math.cos(a + 2.4) * h, y1 - Math.sin(a + 2.4) * h);
    ctx.lineTo(x1 + Math.cos(a - 2.4) * h, y1 - Math.sin(a - 2.4) * h);
    ctx.fill();
  };
  if (kind === "Brushed") {
    ring(0.86, 1, "#333a49");
    ring(0.68, 0.86, "#b9433f", Math.PI * 0.62, Math.PI * 1.38);
    ring(0.68, 0.86, "#3b62ba", -Math.PI * 0.38, Math.PI * 0.38);
    ui.text("N", at(Math.PI, 0.77)[0] / u, cy + 5, { size: 14, bold: true, align: "center" });
    ui.text("S", at(0, 0.77)[0] / u, cy + 5, { size: 14, bold: true, align: "center" });
    ring(0, 0.62, "#4a5162");
    // Three coils, each a pair of wires on opposite sides; and the commutator's three pieces with their brushes.
    for (let i = 0; i < 3; i++) {
      const a = shown + (i * 2 * Math.PI) / 3 + Math.PI / 2;
      const amps = motor.coils[i]! * (Math.sign(Math.sin(motor.angle + (i * 2 * Math.PI) / 3)) || 1);
      const now = Math.sign(Math.sin(shown + (i * 2 * Math.PI) / 3)) * Math.abs(amps) * Math.sign(amps || 1);
      wire(a, 0.5, 0.085, now);
      wire(a + Math.PI, 0.5, 0.085, -now);
      ring(0.12, 0.2, "#d8a25a", a + 0.12, a + (2 * Math.PI) / 3 - 0.12);
    }
    ctx.fillStyle = "#1c1f28";
    for (const s of [-1, 1]) ctx.fillRect((cx - 0.05 * r) * u, (cy + s * 0.25 * r - 0.05 * r) * u, 0.1 * r * u, 0.1 * r * u);
  } else {
    ring(0.7, 1, "#333a49");
    for (let i = 0; i < 3; i++) {
      // A phase's field points along i × 120°; its wires run a quarter turn either side.
      const a = (i * 2 * Math.PI) / 3;
      const v = MOST * d.strength * (kind === "Brushless" ? 1 : 1) * Math.cos((kind === "Brushless" ? shown + lead : field) - a);
      for (const o of [-0.2, 0.2]) {
        wire(a + Math.PI / 2 + o, 0.83, 0.08, -v);
        wire(a - Math.PI / 2 + o, 0.83, 0.08, v);
      }
    }
    if (kind === "Induction") {
      ring(0, 0.64, "#4a5162");
      for (let i = 0; i < 14; i++) {
        const a = shown + (i * 2 * Math.PI) / 14;
        // Bars carry what the slipping field drives in them: most where it is changing fastest.
        const slip = 2 * Math.PI * d.hertz - motor.speed;
        wire(a, 0.55, 0.05, clamp(slip * 0.12, -1, 1) * MOST * 0.8 * Math.sin(a - field));
      }
    } else {
      ring(0, 0.64, "#b9433f", shown - Math.PI / 2, shown + Math.PI / 2);
      ring(0, 0.64, "#3b62ba", shown + Math.PI / 2, shown + 1.5 * Math.PI);
      ui.text("N", at(shown, 0.4)[0] / u, at(shown, 0.4)[1] / u + 5, { size: 14, bold: true, align: "center" });
      ui.text("S", at(shown + Math.PI, 0.4)[0] / u, at(shown + Math.PI, 0.4)[1] / u + 5, { size: 14, bold: true, align: "center" });
    }
    arrow(kind === "Brushless" ? shown + lead : field, 0.95 * (0.35 + 0.65 * d.strength), "rgba(251, 179, 21, 0.9)", 4);
  }
  ring(0, 0.05, "#c9cfdb");

  const stuck = Math.abs(rpm) < 20 && spun.t.length > 60;
  const lost = kind === "Synchronous" && Math.abs(motor.speed - 2 * Math.PI * d.hertz) > 0.25 * Math.abs(2 * Math.PI * d.hertz) + 1;
  ui.text("Motors", 12, 20, { size: 13, bold: true });
  ui.text(kind === "Brushed" ? "the commutator turns each coil's current round as it passes the brushes" : kind === "Synchronous" ? (lost ? "out of step: the field sweeps past before the rotor can catch it" : "the rotor chases the turning field, a little behind it") : kind === "Brushless" ? "a sensor keeps the field a quarter turn ahead of the rotor" : "the field sweeps past the rotor's bars, drives currents in them, and drags them round", 12, 35, { size: 11, colour: lost ? C.warning : C.dim });
  const x0 = cx + r + 14;
  const w = ui.w - x0 - 10;
  const full = 2 * Math.PI * Math.abs(d.hertz);
  const bottom = ui.panel(x0, 44, w, "At the shaft", `drawn ${slow} times slower`, [
    ["speed", `${Math.round(rpm).toLocaleString("en-GB")} rpm`],
    ["torque", `${(mean.torque * 1000).toFixed(0)} mN m`],
    ["power out", `${Math.max(0, d.load * motor.speed).toFixed(1)} W`],
    kind === "Induction" ? ["slip behind the field", `${full ? (100 * (1 - motor.speed / full)).toFixed(1) : 0}%`] : kind === "Synchronous" ? ["behind the field by", lost ? "–" : `${(((((lead * 180) / Math.PI) % 360) + 360) % 360).toFixed(0)}°`] : [stuck ? "stalled" : "running", ""],
  ]);
  const top = kind === "Brushed" ? (d.volts / 0.05) * 1.15 : full * 1.12 + 1;
  const curve = { x: [] as number[], y: [] as number[] };
  for (let i = 0; i <= 80; i++) {
    const s = (i / 80) * top;
    curve.x.push((s * 60) / (2 * Math.PI));
    curve.y.push(steady(kind, d, s) * 1000);
  }
  const h = (cy + r - bottom - 16) / 2;
  ui.chart(x0, bottom + 8, w, h, {
    title: "Torque (mN m) against speed",
    series: [{ name: "", colour: C.blue, x: curve.x, y: curve.y }, { name: "", colour: C.warning, x: [Math.max(0, rpm)], y: [mean.torque * 1000], dots: true, width: 4 }],
    x: { min: 0, max: (top * 60) / (2 * Math.PI) },
    y: { min: 0, max: Math.max(d.load * 1200, ...curve.y, 10) * 1.12 },
    unit: "rpm",
    limits: [{ y: d.load * 1000, name: "the brake" }],
  });
  ui.chart(x0, bottom + 16 + h, w, h, {
    title: "Speed (rpm)",
    series: [{ name: "", colour: C.violet, x: spun.t, y: spun.rpm }],
    x: { min: Math.max(0, motor.time - 6), max: Math.max(6, motor.time) },
    y: { min: Math.min(0, ...spun.rpm), max: Math.max(100, ...spun.rpm) * 1.15 },
    unit: "s",
  });
  ui.legend(16, ui.h - 22, [["current out of the page", css(diverging(0.9))], ["into it", css(diverging(-0.9))]]);
  ui.hint("R stops the rotor and starts again");
}

export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") {
    motor = new Motor(kind);
    spun = { t: [], rpm: [] };
  }
}
