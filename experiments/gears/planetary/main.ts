/// <reference path="../../../sdk/web/simlab.d.ts" />
// A planetary gear set face on (model.ts), turning in slow motion: the sun
// (blue), three planets (orange) on their carrier (grey), and the ring with
// its internal teeth (violet). The held member is marked, the input and
// output outlined. Right: the lever analogy (each member's speed as an
// arrow; the tips lie on a straight line) and each member's speed, torque
// and power.

import { internalOutline, meshExternal, outline, type Point, radii, trace } from "../shared/involute.ts";
import { ARRANGEMENTS, type Arrangement, type Member, PLANETS, planetTeeth, RING_TEETH, solve, type State } from "./model.ts";

const DEG = Math.PI / 180;
const MODULE = 0.002;
/** Members on screen turn this many times slower than in the set. */
const SLOW = 50;
const RPM_TO_RAD = (2 * Math.PI) / 60;

const C = {
  background: "#0f1117",
  panel: "#151922",
  sun: ["#24467f", "#7aa2f7"],
  planet: ["#7a4b22", "#f2a65a"],
  carrier: ["#3a4254", "#8792a8"],
  ring: ["#4b2f6b", "#c77dff"],
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  input: "#5bd6a0",
  output: "#ffd166",
  held: "#ff5d73",
};

let built = "";
let zs = 30;
let shapes: { sun: Point[]; planet: Point[]; ring: Point[] } = { sun: [], planet: [], ring: [] };
let sunAngle = 0;
let carrierAngle = 0;
let arrangement: Arrangement = ARRANGEMENTS[0];
let state: State;

function num(lab: Lab, name: string, fallback: number): number {
  const v = lab.params[name];
  return typeof v === "number" ? v : fallback;
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

function build(lab: Lab): void {
  zs = Number.parseInt(String(lab.params.sun ?? "30"), 10);
  arrangement = ARRANGEMENTS.find((a) => a.name === lab.params.arrangement) ?? ARRANGEMENTS[0];
  const pressure = 20 * DEG;
  shapes = {
    sun: outline({ teeth: zs, module: MODULE, pressure }, 8),
    planet: outline({ teeth: planetTeeth(zs), module: MODULE, pressure }, 8),
    ring: internalOutline({ teeth: RING_TEETH, module: MODULE, pressure }, 8),
  };
  built = JSON.stringify([lab.params.sun, lab.params.arrangement]);
  const s = solve(arrangement, num(lab, "rpm", 1500), num(lab, "torque", 150), zs, num(lab, "generator", 2000));
  const out = arrangement.output;
  console.log(
    `planetary: ${arrangement.name.toLowerCase()}, sun ${zs}, planets ${planetTeeth(zs)}, ring ${RING_TEETH}: ${out} at ${s.speed[out].toFixed(0)} rpm, ratio ${s.ratio.toFixed(3)}`,
  );
}

export function setup(lab: Lab): void {
  build(lab);
}

export function draw(lab: Lab): void {
  if (JSON.stringify([lab.params.sun, lab.params.arrangement]) !== built) build(lab);
  state = solve(arrangement, num(lab, "rpm", 1500), num(lab, "torque", 150), zs, num(lab, "generator", 2000));
  const dt = Math.min(lab.delta, 0.1) / SLOW;
  sunAngle += state.speed.sun * RPM_TO_RAD * dt;
  carrierAngle += state.speed.carrier * RPM_TO_RAD * dt;
  const zp = planetTeeth(zs);
  // The ring's angle follows from Willis (integrated), with the constant
  // that meshes it with the planets at the start.
  const ringAngle = ((zs + RING_TEETH) * carrierAngle - zs * sunAngle + (zp - 1) * Math.PI) / RING_TEETH;

  const ctx = lab.ctx;
  const W = lab.width;
  const H = lab.height;
  const pr = lab.pixelRatio;
  ctx.fillStyle = C.background;
  ctx.fillRect(0, 0, W, H);
  // --- The set, face on ---
  const ringPitch = (MODULE * RING_TEETH) / 2;
  const outer = ringPitch + 5 * MODULE;
  const size = Math.min(W * 0.52, H - 40 * pr);
  const scale = (size / 2 - 10 * pr) / outer;
  const cx = 20 * pr + size / 2;
  const cy = H / 2;
  const role = (m: Member): string | null =>
    m === arrangement.held ? C.held : m === arrangement.input || (arrangement.name.startsWith("Sun and ring") && m === "ring") ? C.input : m === arrangement.output ? C.output : null;
  const edge = (m: Member, base: string): string => role(m) ?? base;
  // Ring: a disc with the internal outline cut out.
  ctx.fillStyle = C.ring[0]!;
  ctx.strokeStyle = edge("ring", C.ring[1]!);
  ctx.lineWidth = (role("ring") ? 2.5 : 1.2) * pr;
  ctx.beginPath();
  ctx.arc(cx, cy, outer * scale, 0, 2 * Math.PI);
  trace(ctx, shapes.ring, cx, cy, ringAngle, scale);
  ctx.fill("evenodd");
  ctx.stroke();
  // Carrier: a plate joining the planets' axles, under them.
  const arm = ((zs + zp) * MODULE) / 2;
  ctx.fillStyle = C.carrier[0]!;
  ctx.strokeStyle = edge("carrier", C.carrier[1]!);
  ctx.lineWidth = (role("carrier") ? 2.5 : 1.2) * pr;
  ctx.beginPath();
  for (let k = 0; k < PLANETS; k++) {
    const b = carrierAngle + (2 * Math.PI * k) / PLANETS;
    const px = cx + Math.cos(b) * arm * scale;
    const py = cy - Math.sin(b) * arm * scale;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.fill();
  ctx.stroke();
  // Planets, each meshed with the sun where it stands.
  for (let k = 0; k < PLANETS; k++) {
    const b = carrierAngle + (2 * Math.PI * k) / PLANETS;
    const px = cx + Math.cos(b) * arm * scale;
    const py = cy - Math.sin(b) * arm * scale;
    const a = meshExternal(zs, sunAngle, zp, b);
    ctx.fillStyle = C.planet[0]!;
    ctx.strokeStyle = C.planet[1]!;
    ctx.lineWidth = 1.2 * pr;
    ctx.beginPath();
    trace(ctx, shapes.planet, px, py, a, scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.carrier[1]!;
    ctx.beginPath();
    ctx.arc(px, py, 3 * pr, 0, 2 * Math.PI);
    ctx.fill();
  }
  // Sun.
  ctx.fillStyle = C.sun[0]!;
  ctx.strokeStyle = edge("sun", C.sun[1]!);
  ctx.lineWidth = (role("sun") ? 2.5 : 1.2) * pr;
  ctx.beginPath();
  trace(ctx, shapes.sun, cx, cy, sunAngle, scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.background;
  ctx.beginPath();
  ctx.arc(cx, cy, radii({ teeth: zs, module: MODULE, pressure: 0.35 }).root * 0.3 * scale, 0, 2 * Math.PI);
  ctx.fill();
  // A mark on each member so its turning shows.
  ctx.strokeStyle = C.text;
  ctx.lineWidth = 2 * pr;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(sunAngle) * 0.008 * scale, cy - Math.sin(sunAngle) * 0.008 * scale);
  ctx.lineTo(cx + Math.cos(sunAngle) * 0.02 * scale, cy - Math.sin(sunAngle) * 0.02 * scale);
  ctx.moveTo(cx + Math.cos(ringAngle) * (outer - 0.004) * scale, cy - Math.sin(ringAngle) * (outer - 0.004) * scale);
  ctx.lineTo(cx + Math.cos(ringAngle) * (ringPitch + 2 * MODULE) * scale, cy - Math.sin(ringAngle) * (ringPitch + 2 * MODULE) * scale);
  ctx.stroke();

  // --- Right: the lever, and the numbers ---
  const rx = cx + size / 2 + 20 * pr;
  const rw = W - rx - 14 * pr;
  ctx.fillStyle = C.panel;
  ctx.fillRect(rx, 14 * pr, rw, H - 28 * pr);
  ctx.fillStyle = C.text;
  ctx.font = font(pr, 12, "600");
  ctx.fillText(arrangement.name, rx + 10 * pr, 34 * pr, rw - 20 * pr);
  ctx.font = font(pr, 11);
  ctx.fillStyle = C.dim;
  ctx.fillText(`sun ${zs}, planets ${zp}, ring ${RING_TEETH} teeth · ratio ${Number.isFinite(state.ratio) ? state.ratio.toFixed(3) : "∞"}`, rx + 10 * pr, 52 * pr, rw - 20 * pr);
  // The lever: S at the top, C at zr, R at zs + zr below it.
  const ly0 = 80 * pr;
  const lh = Math.min(H * 0.42, H - 260 * pr);
  const lx = rx + rw * 0.45;
  const u = lh / (zs + RING_TEETH);
  const nodes: [Member, string, number][] = [
    ["sun", "S", ly0],
    ["carrier", "C", ly0 + RING_TEETH * u],
    ["ring", "R", ly0 + (zs + RING_TEETH) * u],
  ];
  const vmax = Math.max(1, ...nodes.map(([m]) => Math.abs(state.speed[m])));
  const reach = rw * 0.38;
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 3 * pr;
  ctx.beginPath();
  ctx.moveTo(lx, ly0);
  ctx.lineTo(lx, ly0 + lh);
  ctx.stroke();
  // The line through the tips.
  ctx.setLineDash([5 * pr, 4 * pr]);
  ctx.lineWidth = pr;
  ctx.beginPath();
  nodes.forEach(([m, , y], i) => {
    const x = lx + (state.speed[m] / vmax) * reach;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [m, label, y] of nodes) {
    const x = lx + (state.speed[m] / vmax) * reach;
    const colour = role(m) ?? C.text;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = 2.5 * pr;
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 4 * pr, 0, 2 * Math.PI);
    ctx.fill();
    ctx.font = font(pr, 12, "600");
    ctx.fillText(label, lx - 22 * pr, y + 4 * pr);
    if (m === arrangement.held) {
      // Held: a ground symbol.
      ctx.lineWidth = 1.5 * pr;
      ctx.beginPath();
      for (let k = -2; k <= 2; k++) {
        ctx.moveTo(lx - 10 * pr + k * 5 * pr, y + 10 * pr);
        ctx.lineTo(lx - 14 * pr + k * 5 * pr, y + 16 * pr);
      }
      ctx.moveTo(lx - 22 * pr, y + 10 * pr);
      ctx.lineTo(lx + 8 * pr, y + 10 * pr);
      ctx.stroke();
    }
  }
  ctx.font = font(pr, 10);
  ctx.fillStyle = C.dim;
  ctx.fillText("lever: speeds as arrows, tips in line", rx + 10 * pr, ly0 + lh + 26 * pr);
  // The table.
  const ty = ly0 + lh + 48 * pr;
  const cols = [rx + 10 * pr, rx + rw * 0.3, rx + rw * 0.55, rx + rw * 0.8];
  ctx.fillStyle = C.dim;
  ["member", "rpm", "torque N m", "power kW"].forEach((h, i) => ctx.fillText(h, cols[i]!, ty));
  ctx.font = font(pr, 11);
  (["sun", "carrier", "ring"] as Member[]).forEach((m, i) => {
    const y = ty + (18 + i * 18) * pr;
    const power = (state.torque[m] * state.speed[m] * RPM_TO_RAD) / 1000;
    const split = arrangement.name.startsWith("Power split");
    const tag =
      m === arrangement.held ? " (held)" : m === arrangement.output ? " (out)" : m === arrangement.input ? " (in)" : split && m === "sun" ? " (generator)" : "";
    ctx.fillStyle = role(m) ?? C.text;
    ctx.fillText(`${m}${tag}`, cols[0]!, y);
    ctx.fillStyle = C.text;
    ctx.fillText(state.speed[m].toFixed(0), cols[1]!, y);
    ctx.fillText(state.torque[m].toFixed(0), cols[2]!, y);
    ctx.fillText(Math.abs(power) < 0.05 ? "0" : power.toFixed(1), cols[3]!, y);
  });
  ctx.font = font(pr, 10);
  ctx.fillStyle = C.dim;
  ctx.fillText("torque applied from outside: in +, out −; powers add to zero", rx + 10 * pr, ty + 76 * pr, rw - 20 * pr);
}
