/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Crash sketch shares: the car (model.ts) driven into the
// wall, stepped at 0.05 ms and shown in slow motion from the side, its
// beams coloured by the force in them (blue squeezed, red stretched,
// thicker where they have bent for good); beside it the cabin's
// deceleration over time and where the car's energy has gone. The run is
// also played through once ahead, at build, so the trace's scale and the
// moment of contact are known from the start. R runs it again.

import type { Params } from "./params.ts";
import { type Energy, type Point, type Truss, TYRE, WALL } from "./truss.ts";

/** The physics step (s), how long a run lasts (s), and the window the deceleration is averaged over (s). */
const STEP = 5e-5;
const RUN = 0.35;
const WINDOW = 0.003;
/** How often the trace is sampled (s), and how long the finished run holds before it starts again (s, real time). */
const SAMPLE = 1e-4;
const HOLD = 2.5;
/** The force that colours a beam fully (N). */
const FULL = 150000;

const C = {
  bg: "#14171f",
  ground: "#3a4150",
  wall: "#5b6172",
  panel: "rgba(16, 19, 26, 0.88)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.85)",
  grid: "rgba(255, 255, 255, 0.08)",
  trace: "#ffd166",
};

/** The energy's rows: what each is called, its colour, and how it is read from the model's account. */
const ROWS: [string, string, (e: Energy) => number][] = [
  ["moving", "#7aa2ff", (e) => e.kinetic],
  ["in springs", "#6fd3c1", (e) => e.elastic + e.contact],
  ["height gained", "#a0a8b8", (e) => -e.gravity],
  ["damping", "#c792ea", (e) => e.damped],
  ["bent for good", "#ff9e64", (e) => e.plastic],
  ["broken beams", "#f7768e", (e) => e.broken],
  ["the impact", "#e0af68", (e) => e.impact],
  ["scraping", "#9ece6a", (e) => e.friction],
];

/** A beam's colour for its force: grey at rest, blue squeezed, red stretched. */
function stressColour(force: number): string {
  const s = Math.max(-1, Math.min(1, force / FULL));
  const to: [number, number, number] = s < 0 ? [90, 160, 255] : [255, 110, 80];
  const u = Math.abs(s);
  const c = [150 + (to[0] - 150) * u, 158 + (to[1] - 158) * u, 172 + (to[2] - 172) * u].map(Math.round);
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** The cabin's deceleration (g) over the run, sampled every SAMPLE s, and when the nose first touches the wall (s). */
interface Trace {
  decel: number[];
  contact: number;
  peak: number;
  max: number;
}

/** Plays a run through, recording the cabin's deceleration averaged over WINDOW. */
function record(car: Truss): Trace {
  const speeds: number[] = [];
  const decel: number[] = [];
  const back = Math.round(WINDOW / SAMPLE);
  const every = Math.round(SAMPLE / STEP);
  for (let i = 0; i * STEP < RUN; i++) {
    car.step(STEP);
    if ((i + 1) % every === 0) {
      speeds.push(car.cabinVelocity()[0]);
      const k = speeds.length - 1;
      decel.push(k >= back ? (speeds[k - back]! - speeds[k]!) / WINDOW / 9.81 : 0);
    }
  }
  const peak = Math.max(0, ...decel);
  return { decel, contact: car.touched, peak, max: Math.max(40, peak * 1.12) };
}

export function sketch(make: (params: Params) => Truss, label: string) {
  let car: Truss;
  let trace: Trace;
  let built = "";
  let arrived = 0;
  let speed = 0;
  let slow = 40;
  let held = 0;
  let mostCrush = 0;

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    trace = record(make(lab.params));
    car = make(lab.params);
    arrived = car.total();
    speed = typeof lab.params.speed === "number" ? lab.params.speed : 56;
    slow = typeof lab.params.slow === "number" ? lab.params.slow : 40;
    held = 0;
    mostCrush = 0;
  }

  return {
    setup(lab: Lab): void {
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      const delta = Math.min(lab.delta, 0.05);
      if (car.time < RUN) {
        const steps = Math.max(1, Math.round(delta / slow / STEP));
        for (let i = 0; i < steps && car.time < RUN; i++) car.step(STEP);
        mostCrush = Math.max(mostCrush, car.crush());
      } else if ((held += delta) > HOLD) {
        build(lab);
      }
      const ctx = lab.ctx;
      const pr = lab.pixelRatio;
      const W = lab.width;
      const H = lab.height;
      const m = 12 * pr;
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      const font = (size: number, weight = ""): string => `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();

      // The side view, right of the panel and above the trace: 0 to 6.9 m along, 0 to 2.1 m up
      // (a car that bounces well back leaves it to the left).
      const pw = 250 * pr;
      const vx0 = pw + 2 * m;
      const vw = W - vx0 - m;
      const vh = H * 0.58 - m;
      const [x0, x1, y1] = [0, 6.9, 2.1];
      const scale = Math.min(vw / (x1 - x0), vh / y1);
      const ox = vx0 + (vw - (x1 - x0) * scale) / 2 - x0 * scale;
      const oy = m + vh;
      const toS = (p: Point): Point => [ox + p[0] * scale, oy - p[1] * scale];
      ctx.save();
      ctx.beginPath();
      ctx.rect(vx0, 0, vw, H);
      ctx.clip();
      ctx.fillStyle = C.ground;
      ctx.fillRect(vx0, oy, vw, 2 * pr);
      // The wall, hatched.
      const [wx] = toS([WALL, 0]);
      const wallTop = oy - 1.9 * scale;
      ctx.fillStyle = C.wall;
      ctx.fillRect(wx, wallTop, 0.5 * scale, oy - wallTop);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
      ctx.lineWidth = 1 * pr;
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wallTop, 0.5 * scale, oy - wallTop);
      ctx.clip();
      for (let y = wallTop - 0.5 * scale; y < oy; y += 0.18 * scale) {
        ctx.beginPath();
        ctx.moveTo(wx, y + 0.5 * scale);
        ctx.lineTo(wx + 0.5 * scale, y);
        ctx.stroke();
      }
      ctx.restore();
      // The wheels, then the beams (coloured by force, thicker where bent for good), then the nodes.
      ctx.strokeStyle = "rgba(220, 225, 235, 0.35)";
      ctx.fillStyle = "rgba(40, 44, 54, 0.9)";
      ctx.lineWidth = 2 * pr;
      for (const i of car.wheels) {
        const [cx, cy] = toS(car.x[i]!);
        ctx.beginPath();
        ctx.arc(cx, cy, TYRE.radius * scale * 0.92, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      }
      ctx.lineCap = "round";
      for (const b of car.beams) {
        if (b.broken) continue;
        const bent = Math.abs(b.rest / b.first - 1) > 0.01;
        ctx.strokeStyle = stressColour(b.force);
        ctx.lineWidth = (bent ? 3.2 : 1.6) * pr;
        ctx.beginPath();
        ctx.moveTo(...toS(car.x[b.a]!));
        ctx.lineTo(...toS(car.x[b.b]!));
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(235, 238, 245, 0.9)";
      for (const p of car.x) {
        const [x, y] = toS(p);
        ctx.beginPath();
        ctx.arc(x, y, 2 * pr, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      // The colour key, under the view.
      ctx.font = font(10);
      ctx.fillStyle = C.dim;
      const keyY = oy + 18 * pr;
      const legend: [string, string][] = [
        [stressColour(-FULL), "squeezed"],
        [stressColour(FULL), "stretched"],
        [stressColour(0), "no force"],
      ];
      let kx = vx0;
      for (const [colour, text] of legend) {
        ctx.fillStyle = colour;
        ctx.fillRect(kx, keyY - 7 * pr, 14 * pr, 4 * pr);
        ctx.fillStyle = C.dim;
        ctx.fillText(text, kx + 20 * pr, keyY);
        kx += 20 * pr + ctx.measureText(text).width + 14 * pr;
      }
      ctx.fillText(`thick: bent for good; full colour at ${FULL / 1000} kN`, vx0, keyY + 15 * pr);

      // The cabin's deceleration over the run, drawn up to now.
      const gx = vx0;
      const gy = keyY + 27 * pr;
      const gw = vw;
      const gh = H - gy - m;
      ctx.fillStyle = C.panel;
      ctx.fillRect(gx, gy, gw, gh);
      ctx.fillStyle = C.text;
      ctx.font = font(11, "600");
      ctx.fillText(`The cabin's deceleration (g, averaged over ${WINDOW * 1000} ms)`, gx + 10 * pr, gy + 17 * pr);
      const px = (t: number): number => gx + 34 * pr + (t / RUN) * (gw - 64 * pr);
      const py = (g: number): number => gy + gh - 14 * pr - (g / trace.max) * (gh - 40 * pr);
      ctx.font = font(9);
      const tick = trace.max > 400 ? 200 : trace.max > 150 ? 50 : trace.max > 60 ? 20 : 10;
      for (let g = 0; g <= trace.max; g += tick) {
        ctx.strokeStyle = C.grid;
        ctx.lineWidth = 1 * pr;
        ctx.beginPath();
        ctx.moveTo(px(0), py(g));
        ctx.lineTo(px(RUN), py(g));
        ctx.stroke();
        ctx.fillStyle = C.dim;
        ctx.fillText(`${g}`, gx + 8 * pr, py(g) + 3 * pr);
      }
      ctx.textAlign = "center";
      for (let t = 0; t <= RUN + 1e-9; t += 0.05) ctx.fillText(`${Math.round(t * 1000)} ms`, px(t), gy + gh - 2 * pr);
      ctx.textAlign = "left";
      if (!Number.isNaN(trace.contact)) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.setLineDash([3 * pr, 4 * pr]);
        ctx.beginPath();
        ctx.moveTo(px(trace.contact), py(0));
        ctx.lineTo(px(trace.contact), py(trace.max));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const shown = Math.min(trace.decel.length, Math.round(car.time / SAMPLE));
      ctx.strokeStyle = C.trace;
      ctx.lineWidth = 1.6 * pr;
      ctx.beginPath();
      let peakNow = 0;
      for (let k = 0; k < shown; k++) {
        const g = trace.decel[k]!;
        peakNow = Math.max(peakNow, g);
        const x = px((k + 1) * SAMPLE);
        const y = py(Math.max(-trace.max * 0.05, g));
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // The panel: what happened, and where the energy went.
      ctx.fillStyle = C.panel;
      ctx.fillRect(m, m, pw, H - 2 * m);
      let y = m + 20 * pr;
      const line = (text: string, size = 10, colour = C.dim, weight = ""): void => {
        ctx.font = font(size, weight);
        ctx.fillStyle = colour;
        ctx.fillText(text, m + 12 * pr, y, pw - 24 * pr);
        y += (size + 6) * pr;
      };
      line(label, 13, C.text, "600");
      line(`${speed} km/h into a wall, 1/${slow} speed (R again)`);
      const since = car.time - (Number.isNaN(trace.contact) ? RUN : trace.contact);
      line(since < 0 ? `${(-since * 1000).toFixed(1)} ms before the nose touches` : `${(since * 1000).toFixed(1)} ms since the nose touched`);
      y += 6 * pr;
      const rebound = -car.cabinVelocity()[0] * 3.6;
      const forward = car.cabinVelocity()[0] * 3.6;
      line(rebound > 0.3 && since > 0 ? `bouncing back at ${rebound.toFixed(1)} km/h` : `cabin's speed: ${Math.max(0, forward).toFixed(1)} km/h`, 11, C.text);
      line(`crushed: ${(car.crush() * 100).toFixed(0)} cm (at most ${(mostCrush * 100).toFixed(0)} cm)`, 11, C.text);
      line(`peak deceleration: ${peakNow.toFixed(0)} g`, 11, C.text);
      if (car.note) line(car.note);
      y += 8 * pr;
      line(`Where its ${(arrived / 1000).toFixed(0)} kJ went`, 11, C.text, "600");
      const total = Math.max(arrived, 1);
      const left = m + 12 * pr;
      const barW = pw - 24 * pr;
      for (const [name, colour, read] of ROWS) {
        const value = Math.max(0, read(car.energy));
        ctx.font = font(10);
        ctx.fillStyle = C.dim;
        ctx.textAlign = "left";
        ctx.fillText(name, left, y);
        ctx.textAlign = "right";
        ctx.fillText(`${(value / 1000).toFixed(1)} kJ`, left + barW, y);
        ctx.textAlign = "left";
        ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
        ctx.fillRect(left, y + 4 * pr, barW, 5 * pr);
        ctx.fillStyle = colour;
        ctx.fillRect(left, y + 4 * pr, Math.min(1, value / total) * barW, 5 * pr);
        y += 26 * pr;
      }
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind === "down" && event.code === "KeyR") build(lab);
    },
  };
}
