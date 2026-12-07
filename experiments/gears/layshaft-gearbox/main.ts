/// <reference path="../../../sdk/web/simlab.d.ts" />
// A five-speed manual gearbox cut open (model.ts), worked by a script or by
// you (driver.ts). Top: the box in section, input shaft from the left,
// output to the right, layshaft below; gears drawn at their pitch diameters
// with stripes that turn at their speed (in slow motion), each free gear's
// speed above it, the synchroniser sleeves sliding, and the power path lit.
// Bottom: the H-gate (click a gear), the engine and shaft speeds, the
// pedals, and what the box is doing.

import { type Gear, Gearbox, GEARS, freeGearSpeed, layshaftSpeed, ratio, RPM, TEETH } from "./model.ts";
import { Shifter } from "./driver.ts";

const STEP = 0.001;
/** Gears on screen turn this many times slower than in the box. */
const SLOW = 40;
const MODULE = 0.003;

const C = {
  background: "#0f1117",
  panel: "#151922",
  shaft: "#56607a",
  gear: "#2b3446",
  gearEdge: "#5b6b8c",
  lit: "#f2a65a",
  litFill: "#5a3d22",
  sleeve: "#8fa3c7",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  warn: "#ff5d73",
  ok: "#5bd6a0",
  stripe: "rgba(255, 255, 255, 0.16)",
};

/** Where things sit along the box (m from its front face). */
const X = { constant: 0.03, sleeveA: 0.068, 3: 0.106, 2: 0.152, sleeveB: 0.193, 1: 0.234, R: 0.288, sleeveC: 0.327, 5: 0.366, end: 0.4 } as const;
const FACE = 0.022;
const CENTRES = (MODULE * (TEETH.constant[0] + TEETH.constant[1])) / 2;

let box = new Gearbox();
let shifter = new Shifter();
let built = "";
/** Each part's turned angle (rad, already slowed), for the stripes. */
const angles: Record<string, number> = {};
/** The sleeves' drawn offsets (m), easing towards where they are. */
const sleeves = { A: 0, B: 0, C: 0 };
let knob: [number, number] = [0, 0];
let message = "";
let messageTime = 0;

/** Starts the drive again (rolling in first, the script driving). */
function build(synchromesh: boolean): void {
  built = String(synchromesh);
  box = new Gearbox();
  box.synchromesh = synchromesh;
  box.start(1, 4);
  shifter = new Shifter();
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

/** The H-gate: each gear's position (columns 1–2, 3–4, 5–R; up for odd). */
function gatePosition(g: Gear): [number, number] {
  if (g === "N") return [0, 0];
  if (g === "R") return [1, 1];
  const column = Math.floor((g - 1) / 2) - 1;
  return [column, g % 2 === 1 ? -1 : 1];
}

/** A gear seen from the side: a block of the pitch diameter, striped as it turns. */
function gearBlock(
  ctx: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  width: number,
  angle: number,
  lit: boolean,
  pr: number,
): void {
  ctx.fillStyle = lit ? C.litFill : C.gear;
  ctx.strokeStyle = lit ? C.lit : C.gearEdge;
  ctx.lineWidth = (lit ? 2 : 1) * pr;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - radius, width, 2 * radius, 2 * pr);
  ctx.fill();
  ctx.stroke();
  // Stripes on the visible half of a turning cylinder.
  ctx.strokeStyle = C.stripe;
  ctx.lineWidth = pr;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = angle + (k * Math.PI) / 4;
    if (Math.cos(a) < 0) continue;
    const sy = y - Math.sin(a) * radius;
    ctx.moveTo(x - width / 2 + pr, sy);
    ctx.lineTo(x + width / 2 - pr, sy);
  }
  ctx.stroke();
}

export function setup(lab: Lab): void {
  build(lab.params.synchromesh !== false);
}

export function draw(lab: Lab): void {
  if (String(lab.params.synchromesh !== false) !== built) build(lab.params.synchromesh !== false);
  const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
  let controls = shifter.controls(STEP, box, lab.keys);
  const wasGrinding = box.grinding;
  for (let i = 0; i < steps; i++) {
    controls = shifter.controls(STEP, box, lab.keys);
    box.step(STEP, controls);
  }
  for (const e of box.events) console.log(`gearbox: ${e}`);
  if (box.events.length > 0) {
    message = box.events[box.events.length - 1]!;
    messageTime = 2;
  }
  box.events = [];
  if (box.grinding && !wasGrinding) console.log(`gearbox: grind! ${box.pending === "R" ? "reverse has no synchroniser: wait for the input shaft to stop" : "the speeds do not match"}`);
  messageTime -= lab.delta;
  const dt = Math.min(lab.delta, 0.05) / SLOW;
  const turn = (name: string, speed: number): number => (angles[name] = (angles[name] ?? 0) + speed * dt);

  const ctx = lab.ctx;
  const W = lab.width;
  const H = lab.height;
  const pr = lab.pixelRatio;
  ctx.fillStyle = C.background;
  ctx.fillRect(0, 0, W, H);

  // --- The box in section ---
  const topH = H * 0.58;
  // Tall enough for the biggest gears above (60 mm) and below (52.5 mm) the
  // shafts, with room for labels.
  const scale = Math.min((W - 60 * pr) / (X.end + 0.03), (topH - 76 * pr) / (CENTRES + 0.115));
  const left = (W - (X.end + 0.03) * scale) / 2 + 0.015 * scale;
  const mainY = 44 * pr + 0.06 * scale;
  const layY = mainY + CENTRES * scale;
  const sx = (x: number): number => left + x * scale;
  const engaged = box.engaged;
  const driving = engaged !== "N" && !(box.clutchTorque === 0);
  // Shafts: input (to the sleeve A dogs), output (on to the flange), layshaft.
  ctx.lineCap = "round";
  const shaft = (x0: number, x1: number, y: number, lit: boolean): void => {
    ctx.strokeStyle = lit ? C.lit : C.shaft;
    ctx.lineWidth = (lit ? 7 : 6) * pr;
    ctx.beginPath();
    ctx.moveTo(sx(x0), y);
    ctx.lineTo(sx(x1), y);
    ctx.stroke();
  };
  const viaLay = driving && engaged !== 4;
  shaft(-0.015, X.constant + FACE / 2, mainY, driving);
  shaft(X.constant + FACE / 2 + 0.004, X.end + 0.01, mainY, false);
  if (driving) {
    // The output shaft carries torque from the engaged gear to the flange.
    const from = engaged === 4 ? X.sleeveA : X[engaged as 1 | 2 | 3 | 5 | "R"];
    shaft(from, X.end + 0.01, mainY, true);
  }
  shaft(X.constant - 0.012, X[5] + 0.014, layY, viaLay);
  // The constant-mesh pair.
  const r = (z: number): number => (MODULE * z * scale) / 2;
  const input = box.input;
  const lay = layshaftSpeed(input);
  gearBlock(ctx, sx(X.constant), mainY, r(TEETH.constant[0]), FACE * scale, turn("in", input), driving, pr);
  gearBlock(ctx, sx(X.constant), layY, r(TEETH.constant[1]), FACE * scale, turn("lay0", lay), viaLay, pr);
  // Each speed's pair: the layshaft gear below, the free gear above.
  ctx.font = font(pr, 9);
  ctx.textAlign = "center";
  for (const g of [3, 2, 1, 5] as const) {
    const [zl, zo] = TEETH.pairs[g]!;
    const lit = driving && engaged === g;
    const free = freeGearSpeed(g, input);
    gearBlock(ctx, sx(X[g]), layY, r(zl), FACE * scale, turn(`lay${g}`, lay), lit, pr);
    gearBlock(ctx, sx(X[g]), mainY, r(zo), FACE * scale, turn(`out${g}`, free), lit, pr);
    ctx.fillStyle = lit ? C.lit : C.dim;
    ctx.fillText(`${g}`, sx(X[g]), mainY - r(zo) - 18 * pr);
    ctx.fillText(`${Math.round(free * RPM)}`, sx(X[g]), mainY - r(zo) - 6 * pr);
  }
  // Reverse: layshaft gear, idler (drawn between, a little apart) and output gear.
  {
    const lit = driving && engaged === "R";
    const free = freeGearSpeed("R", input);
    gearBlock(ctx, sx(X.R) - 0.006 * scale, layY, r(TEETH.reverse.lay), FACE * 0.6 * scale, turn("layR", lay), lit, pr);
    gearBlock(ctx, sx(X.R) + 0.006 * scale, (mainY + layY) / 2 + 0.02 * scale, r(TEETH.reverse.idler), FACE * 0.6 * scale, turn("idler", -lay), lit, pr);
    gearBlock(ctx, sx(X.R), mainY, r(TEETH.reverse.output), FACE * scale, turn("outR", free), lit, pr);
    ctx.fillStyle = lit ? C.lit : C.dim;
    ctx.fillText("R", sx(X.R), mainY - r(TEETH.reverse.output) - 18 * pr);
    ctx.fillText(`${Math.round(free * RPM)}`, sx(X.R), mainY - r(TEETH.reverse.output) - 6 * pr);
  }
  // Synchroniser sleeves: slide towards the gear they lock (or the one they
  // are synchronising), drawn on the output shaft.
  const target = box.pending ?? engaged;
  const offset = (left: Gear, right: Gear): number => (target === left ? -1 : target === right ? 1 : 0);
  const ease = (from: number, to: number): number => from + (to - from) * Math.min(1, lab.delta * 12);
  sleeves.A = ease(sleeves.A, offset(4, 3));
  sleeves.B = ease(sleeves.B, offset(2, 1));
  sleeves.C = ease(sleeves.C, offset("R", 5));
  for (const [name, x, pos] of [
    ["4 · 3", X.sleeveA, sleeves.A],
    ["2 · 1", X.sleeveB, sleeves.B],
    ["R · 5", X.sleeveC, sleeves.C],
  ] as const) {
    const cx = sx(x + pos * 0.007);
    const busy = box.pending !== null && Math.abs(pos) > 0.3;
    ctx.fillStyle = busy && box.grinding ? C.warn : C.sleeve;
    ctx.fillRect(cx - 0.006 * scale, mainY - 0.022 * scale, 0.012 * scale, 0.044 * scale);
    ctx.fillStyle = C.dim;
    ctx.fillText(name, sx(x), mainY + 0.034 * scale);
  }
  ctx.fillStyle = C.dim;
  ctx.fillText(`input ${Math.round(input * RPM)}`, sx(-0.01), mainY - 0.045 * scale);
  ctx.fillText(`output ${Math.round(box.output * RPM)}`, sx(X.end + 0.014) + 6 * pr, mainY + 4 * pr);
  ctx.fillText(
    `layshaft ${Math.round(Math.abs(lay) * RPM)}, the other way round  ·  speeds in rpm; free gears' above them`,
    sx(X.constant - 0.012),
    layY + 0.058 * scale + 10 * pr,
  );

  // --- Below: gate, gauges, words ---
  const by = topH + 8 * pr;
  const bh = H - by - 14 * pr;
  // The H-gate.
  const gw = Math.min(200 * pr, W * 0.24);
  const gx = 14 * pr;
  ctx.fillStyle = C.panel;
  ctx.fillRect(gx, by, gw, bh);
  const gcx = gx + gw / 2;
  const gcy = by + bh / 2 + 8 * pr;
  const cell = Math.min(gw / 3.6, bh / 3.2);
  const gate = (g: Gear): [number, number] => {
    const [c, row] = gatePosition(g);
    return [gcx + c * cell, gcy + row * cell];
  };
  ctx.strokeStyle = "#3a4254";
  ctx.lineWidth = 8 * pr;
  ctx.beginPath();
  ctx.moveTo(gcx - cell, gcy);
  ctx.lineTo(gcx + cell, gcy);
  for (const c of [-1, 0, 1]) {
    ctx.moveTo(gcx + c * cell, gcy - cell);
    ctx.lineTo(gcx + c * cell, gcy + cell);
  }
  ctx.stroke();
  ctx.font = font(pr, 12, "600");
  ctx.textAlign = "center";
  for (const g of GEARS) {
    const [x, y] = gate(g);
    ctx.fillStyle = g === engaged ? C.lit : C.dim;
    ctx.fillText(String(g), x, y + (gatePosition(g)[1] < 0 ? -12 : 20) * pr);
  }
  // The knob follows the lever as a hand moves it: out of its slot to the
  // neutral line, across, then into the new slot.
  const [tx, ty] = gate(shifter.lever);
  const k = Math.min(1, lab.delta * 14);
  const across = tx - gcx - knob[0];
  if (Math.abs(across) > 1) {
    if (Math.abs(knob[1]) > 1) knob = [knob[0], knob[1] * (1 - k)];
    else knob = [knob[0] + across * k, 0];
  } else knob = [tx - gcx, knob[1] + (ty - gcy - knob[1]) * k];
  ctx.fillStyle = box.grinding ? C.warn : C.text;
  ctx.beginPath();
  ctx.arc(gcx + knob[0], gcy + knob[1], 8 * pr, 0, 2 * Math.PI);
  ctx.fill();
  ctx.textAlign = "left";
  ctx.font = font(pr, 10);
  ctx.fillStyle = C.dim;
  ctx.fillText(shifter.manual ? "1–5, R, N; C clutch" : "scripted: press 1–5 to drive", gx + 8 * pr, by + 16 * pr);

  // Speeds and pedals.
  const mx = gx + gw + 14 * pr;
  const mw = W * 0.36;
  ctx.fillStyle = C.panel;
  ctx.fillRect(mx, by, mw, bh);
  const rowH = (bh - 16 * pr) / 6;
  const bar = (row: number, label: string, value: number, max: number, text: string, colour: string): void => {
    const y = by + 20 * pr + row * rowH;
    ctx.fillStyle = C.dim;
    ctx.fillText(label, mx + 10 * pr, y);
    const bx = mx + 90 * pr;
    const bw = mw - 160 * pr;
    ctx.fillStyle = "#232936";
    ctx.fillRect(bx, y - 9 * pr, bw, 10 * pr);
    ctx.fillStyle = colour;
    ctx.fillRect(bx, y - 9 * pr, bw * Math.max(0, Math.min(1, value / max)), 10 * pr);
    ctx.fillStyle = C.text;
    ctx.fillText(text, bx + bw + 8 * pr, y);
  };
  ctx.font = font(pr, 11);
  bar(0, "engine", box.engine * RPM, 7000, `${Math.round(box.engine * RPM)} rpm`, box.engine * RPM > 6500 ? C.warn : C.lit);
  bar(1, "input shaft", Math.abs(input) * RPM, 7000, `${Math.round(input * RPM)} rpm`, C.sleeve);
  bar(2, "road speed", Math.abs(box.speed()) * 3.6, 200, `${(box.speed() * 3.6).toFixed(0)} km/h`, C.ok);
  bar(3, "clutch pedal", controls.clutch, 1, controls.clutch > 0.5 ? "down" : "up", "#8fa3c7");
  bar(4, "throttle", controls.throttle, 1, `${Math.round(controls.throttle * 100)}%`, C.lit);
  bar(5, "brake", controls.brake, 1, `${Math.round(controls.brake * 100)}%`, C.warn);

  // What is happening.
  const wx = mx + mw + 14 * pr;
  const ww = W - wx - 14 * pr;
  ctx.fillStyle = C.panel;
  ctx.fillRect(wx, by, ww, bh);
  const gearName = engaged === "N" ? "neutral" : engaged === "R" ? "reverse" : `gear ${engaged}`;
  const lines: [string, string][] = [
    ["engaged", gearName],
    ["box ratio", engaged === "N" ? "–" : ratio(engaged).toFixed(3)],
    ["with final drive", engaged === "N" ? "–" : (ratio(engaged) * 3.9).toFixed(2)],
    ["clutch", controls.clutch > 0.95 ? "released" : box.locked ? "locked" : "slipping"],
    ["torque at the wheels", driving ? `${Math.round(box.clutchTorque * ratio(engaged) * 3.9)} N m` : "–"],
  ];
  ctx.font = font(pr, 11);
  lines.forEach(([kk, v], i) => {
    const y = by + (22 + i * 18) * pr;
    ctx.fillStyle = C.dim;
    ctx.fillText(kk, wx + 10 * pr, y);
    ctx.fillStyle = C.text;
    ctx.fillText(v, wx + 130 * pr, y);
  });
  let status = "";
  let colour = C.ok;
  if (box.pending !== null) {
    const wanted = box.output * ratio(box.pending);
    const gap = Math.abs(wanted - input) * RPM;
    if (box.grinding) {
      if (box.pending === "R") status = `grinding: reverse needs the input shaft stopped (${Math.round(gap)} rpm)`;
      else if (input > wanted) status = `grinding: ${Math.round(gap)} rpm too fast; wait for the input shaft to slow`;
      else status = `grinding: ${Math.round(gap)} rpm too slow; clutch up in neutral, blip, clutch down`;
      colour = C.warn;
    } else if (controls.clutch < 0.5) {
      status = "press the clutch (C): the cone cannot slow the engine";
      colour = C.warn;
    } else status = `synchronising ${box.pending}: ${Math.round(gap)} rpm to go`;
  } else if (messageTime > 0) status = message;
  ctx.fillStyle = colour;
  ctx.font = font(pr, 11, "600");
  ctx.fillText(status, wx + 10 * pr, by + (22 + lines.length * 18 + 8) * pr, ww - 20 * pr);
  if (lab.params.synchromesh === false) {
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.dim;
    ctx.fillText("no synchromesh: double-declutch", wx + 10 * pr, by + bh - 10 * pr);
  }
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind !== "down") return;
  // A click on the gate picks the nearest gear position.
  const pr = lab.pixelRatio;
  const H = lab.height;
  const W = lab.width;
  const topH = H * 0.58;
  const by = topH + 8 * pr;
  const bh = H - by - 14 * pr;
  const gw = Math.min(200 * pr, W * 0.24);
  const gx = 14 * pr;
  if (event.x < gx || event.x > gx + gw || event.y < by) return;
  const gcx = gx + gw / 2;
  const gcy = by + bh / 2 + 8 * pr;
  const cell = Math.min(gw / 3.6, bh / 3.2);
  let best: Gear = "N";
  let bestD = Math.hypot(event.x - gcx, event.y - gcy);
  for (const g of GEARS) {
    const [c, row] = gatePosition(g);
    const d = Math.hypot(event.x - (gcx + c * cell), event.y - (gcy + row * cell));
    if (d < bestD) [best, bestD] = [g, d];
  }
  shifter.select(best);
}

export function key(event: LabKeyEvent): void {
  if (event.kind !== "down") return;
  if (event.code === "Backspace") {
    build(box.synchromesh);
    return;
  }
  shifter.key(event.code);
}
