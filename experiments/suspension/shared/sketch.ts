/// <reference path="../../../sdk/web/simlab.d.ts" />
// The quarter-car sketches (Quarter Car, Skyhook): each car of the
// algorithm (one, or a passive car beside the skyhook one) driven over the
// scene's road at the set speed, drawn from the side with its movements
// magnified, beside two frequency responses (comfort: the body's
// acceleration; road holding: the tyre's load), the passive car's exact
// curves and the points measured on the frequency sweep, and a table of the
// measures. A run starts again when its road ends (its measures logged); R
// starts it again.

import { G, type Params, STEP } from "./constants.ts";
import { type Corner, type Damper, modes, QuarterCar, response, Rms } from "./quarter.ts";
import { type Road, roadFor, sweepFrequency } from "./road.ts";

/** One car of an algorithm. `linear`: a passive damper, whose exact response can be drawn. */
export interface Entry {
  name: string;
  colour: string;
  corner: Corner;
  damper: Damper;
  linear: boolean;
}

/** How much the drawing magnifies movements. */
const MAGNIFY = 3;
const RADIUS = 0.31;
const C = {
  bg: "#11141a",
  panel: "rgba(16, 19, 26, 0.9)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  road: "#3a3f4a",
  grid: "rgba(255,255,255,0.07)",
  mark: "#ffd166",
};

class Car {
  readonly entry: Entry;
  readonly car: QuarterCar;
  readonly comfort = new Rms();
  readonly holding = new Rms();
  readonly travel = new Rms();
  /** The last 4 s: [time, body acceleration (g), tyre load (share of static)]. */
  readonly history: [number, number, number][] = [];
  /** Points measured on the sweep: [frequency, body acceleration gain, tyre load gain]. */
  readonly measured: [number, number, number][] = [];
  private window = { start: 0, accel: 0, load: 0 };

  constructor(entry: Entry) {
    this.entry = entry;
    this.car = new QuarterCar(entry.corner);
  }

  record(time: number): void {
    const p = this.entry.corner;
    this.history.push([time, this.car.accel / G, this.car.load / ((p.ms + p.mu) * G)]);
    while (this.history.length > 0 && this.history[0]![0] < time - 4) this.history.shift();
  }

  step(dt: number, zr: number, time: number, sweepTime: number | null): void {
    this.car.step(dt, zr, this.entry.damper);
    const p = this.entry.corner;
    const dynamic = this.car.load - (p.ms + p.mu) * G;
    this.comfort.add(this.car.accel, dt);
    this.holding.add(dynamic / ((p.ms + p.mu) * G), dt);
    this.travel.add(this.car.s.zs - this.car.s.zu, dt);
    // On the sweep, the largest response over each half second, per metre
    // of road (1 cm high), at the frequency then.
    if (sweepTime !== null && sweepTime > 1 && sweepTime < 39) {
      this.window.accel = Math.max(this.window.accel, Math.abs(this.car.accel));
      this.window.load = Math.max(this.window.load, Math.abs(dynamic));
      if (time - this.window.start > 0.5) {
        this.measured.push([sweepFrequency(sweepTime - 0.25), this.window.accel / 0.01, this.window.load / 0.01]);
        this.window = { start: time, accel: 0, load: 0 };
      }
    } else this.window = { start: time, accel: 0, load: 0 };
  }
}

export function sketch(make: (params: Params) => Entry[], label: string) {
  let cars: Car[] = [];
  let road: Road;
  let speed = 14;
  let time = 0;
  let built = "";
  let scene = "";

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    scene = String(lab.params.scene ?? "Bump");
    speed = (typeof lab.params.speed === "number" ? lab.params.speed : 50) / 3.6;
    road = roadFor(scene, speed);
    cars = make(lab.params).map((e) => new Car(e));
    time = 0;
  }

  /** Where the car is along the road (m). */
  const position = (): number => speed * time;

  function sideView(lab: Lab, car: Car, x0: number, y0: number, w: number, h: number): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    // About 4 m of road across, the car (1.1 m tall) filling the strip's height.
    const scale = Math.min(w / 4, (h - 60 * lab.pixelRatio) / 1.6);
    const carX = x0 + w * 0.45;
    const base = y0 + h - 0.3 * scale;
    const at = position();
    const toX = (x: number): number => carX + (x - at) * scale;
    // The road, its heights magnified like the movements.
    ctx.fillStyle = C.road;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + h);
    for (let px = 0; px <= w; px += 3 * pr) {
      const x = at + (px - (carX - x0)) / scale;
      ctx.lineTo(x0 + px, base - MAGNIFY * road.height(x) * scale);
    }
    ctx.lineTo(x0 + w, y0 + h);
    ctx.closePath();
    ctx.fill();
    // Distance marks.
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    for (let x = Math.floor(at - 4); x < at + 5; x++) {
      ctx.moveTo(toX(x), base + 6 * pr);
      ctx.lineTo(toX(x), y0 + h);
    }
    ctx.stroke();
    const s = car.car.s;
    const hub = base - (RADIUS + MAGNIFY * s.zu) * scale;
    const bodyBottom = base - (RADIUS + 0.45 + MAGNIFY * s.zs) * scale;
    const bodyTop = bodyBottom - 0.35 * scale;
    // The tyre.
    ctx.fillStyle = "#0d0f13";
    ctx.strokeStyle = "#5a6070";
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    ctx.arc(carX, hub, RADIUS * scale, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#8a90a0";
    ctx.beginPath();
    ctx.arc(carX, hub, 0.1 * scale, 0, 2 * Math.PI);
    ctx.fill();
    // The spring (a zigzag) and the damper (a cylinder and rod).
    const sx = carX - 0.12 * scale;
    ctx.strokeStyle = "#c8ccd6";
    ctx.lineWidth = 1.5 * pr;
    ctx.beginPath();
    const turns = 7;
    for (let i = 0; i <= turns * 2; i++) {
      const y = hub + ((bodyBottom - hub) * i) / (turns * 2);
      const x = i === 0 || i === turns * 2 ? sx : sx + (i % 2 ? -1 : 1) * 0.06 * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const dx = carX + 0.12 * scale;
    const middle = (hub + bodyBottom) / 2;
    ctx.fillStyle = "#3d4250";
    ctx.fillRect(dx - 0.04 * scale, middle, 0.08 * scale, hub - middle);
    ctx.strokeStyle = "#c8ccd6";
    ctx.beginPath();
    ctx.moveTo(dx, bodyBottom);
    ctx.lineTo(dx, middle + 0.05 * scale);
    ctx.stroke();
    // The body.
    ctx.fillStyle = car.entry.colour;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.roundRect(carX - 0.5 * scale, bodyTop, scale, bodyBottom - bodyTop, 0.06 * scale);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#0d0f13";
    ctx.font = `600 ${Math.round(11 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillText(`${Math.round(car.entry.corner.ms)} kg`, carX - 0.2 * scale, (bodyTop + bodyBottom) / 2 + 4 * pr);
    // The last 4 s, where the strip has room above the car: body
    // acceleration (±1 g) and tyre load (0 to 200% of static).
    const top = y0 + 66 * pr;
    const bottom = bodyTop - 0.5 * scale;
    if (bottom - top > 80 * pr && car.history.length > 1) {
      const t1 = car.history[car.history.length - 1]![0];
      const tx = (t: number): number => x0 + 14 * pr + ((t - (t1 - 4)) / 4) * (w - 28 * pr);
      const mid = (top + bottom) / 2;
      const half = (bottom - top) / 2;
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = pr;
      ctx.beginPath();
      ctx.moveTo(x0 + 14 * pr, mid);
      ctx.lineTo(x0 + w - 14 * pr, mid);
      ctx.stroke();
      const trace = (k: 1 | 2, colour: string, at: (v: number) => number): void => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.5 * pr;
        ctx.beginPath();
        car.history.forEach((row, i) => (i === 0 ? ctx.moveTo(tx(row[0]), at(row[k])) : ctx.lineTo(tx(row[0]), at(row[k]))));
        ctx.stroke();
      };
      trace(2, "rgba(255, 209, 102, 0.8)", (v) => mid - Math.max(-1, Math.min(1, v - 1)) * half);
      trace(1, car.entry.colour, (v) => mid - Math.max(-1, Math.min(1, v)) * half);
      ctx.font = `${Math.round(9 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillStyle = car.entry.colour;
      ctx.fillText("body acceleration (±1 g)", x0 + 14 * pr, top - 4 * pr);
      ctx.fillStyle = "rgba(255, 209, 102, 0.8)";
      ctx.fillText("tyre load (0 to 200%)", x0 + 150 * pr, top - 4 * pr);
    }
    // Label.
    ctx.fillStyle = C.text;
    ctx.font = `600 ${Math.round(12 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillText(car.entry.name, x0 + 14 * pr, y0 + 22 * pr);
    ctx.font = `${Math.round(10 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillStyle = C.dim;
    ctx.fillText(
      `body ${(car.car.accel / G).toFixed(2)} g, tyre load ${Math.round((car.car.load / ((car.entry.corner.ms + car.entry.corner.mu) * G)) * 100)}%`,
      x0 + 14 * pr,
      y0 + 38 * pr,
    );
  }

  /** A log-log plot of a gain against frequency (0.5 to 25 Hz). */
  function plot(lab: Lab, x0: number, y0: number, w: number, h: number, title: string, unit: string, pick: (r: ReturnType<typeof response>) => number, column: 1 | 2, range: [number, number]): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    ctx.fillStyle = C.panel;
    ctx.fillRect(x0, y0, w, h);
    const px = x0 + 44 * pr;
    const pw = w - 56 * pr;
    const py = y0 + 30 * pr;
    const ph = h - 52 * pr;
    const toX = (f: number): number => px + (Math.log(f / 0.5) / Math.log(50)) * pw;
    const toY = (g: number): number => py + ph - (Math.log(Math.max(g, range[0]) / range[0]) / Math.log(range[1] / range[0])) * ph;
    ctx.fillStyle = C.text;
    ctx.font = `600 ${Math.round(11 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillText(title, x0 + 10 * pr, y0 + 17 * pr);
    ctx.font = `${Math.round(9 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillStyle = C.dim;
    ctx.fillText(unit, x0 + w - ctx.measureText(unit).width - 10 * pr, y0 + 17 * pr);
    // Grid: decades of gain, 1-2-5 frequencies.
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    for (const f of [0.5, 1, 2, 5, 10, 20]) {
      ctx.moveTo(toX(f), py);
      ctx.lineTo(toX(f), py + ph);
    }
    for (let g = range[0]; g <= range[1] * 1.001; g *= 10) {
      ctx.moveTo(px, toY(g));
      ctx.lineTo(px + pw, toY(g));
    }
    ctx.stroke();
    for (const f of [0.5, 1, 2, 5, 10, 20]) ctx.fillText(`${f}`, toX(f) - 6 * pr, py + ph + 12 * pr);
    ctx.fillText("Hz", px + pw - 10 * pr, py + ph + 12 * pr);
    for (let g = range[0]; g <= range[1] * 1.001; g *= 10) ctx.fillText(g >= 1000 ? `${g / 1000}k` : `${g}`, x0 + 8 * pr, toY(g) + 3 * pr);
    // The modes of the first car.
    const [body, wheel] = modes(cars[0]!.entry.corner);
    ctx.strokeStyle = "rgba(255, 209, 102, 0.35)";
    ctx.setLineDash([4 * pr, 4 * pr]);
    ctx.beginPath();
    for (const f of [body, wheel]) {
      ctx.moveTo(toX(f), py);
      ctx.lineTo(toX(f), py + ph);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255, 209, 102, 0.8)";
    ctx.fillText(`body ${body.toFixed(2)} Hz`, toX(body) + 3 * pr, py + 10 * pr);
    ctx.fillText(`wheel ${wheel.toFixed(1)} Hz`, toX(wheel) - 62 * pr, py + 10 * pr);
    // Exact curves for passive dampers, measured points for every car.
    for (const car of cars) {
      if (car.entry.linear) {
        ctx.strokeStyle = car.entry.colour;
        ctx.lineWidth = 1.6 * pr;
        ctx.beginPath();
        for (let i = 0; i <= 200; i++) {
          const f = 0.5 * 50 ** (i / 200);
          const y = toY(pick(response(car.entry.corner, f)));
          if (i === 0) ctx.moveTo(toX(f), y);
          else ctx.lineTo(toX(f), y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = car.entry.colour;
      for (const m of car.measured) {
        ctx.beginPath();
        ctx.arc(toX(m[0]), toY(m[column]), 2.6 * pr, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    // Where the sweep is now.
    if (scene === "Frequency sweep") {
      const t = time - road.start / speed;
      if (t > 0 && t < 40) {
        ctx.strokeStyle = C.mark;
        ctx.beginPath();
        ctx.moveTo(toX(sweepFrequency(t)), py);
        ctx.lineTo(toX(sweepFrequency(t)), py + ph);
        ctx.stroke();
      }
    }
  }

  function table(lab: Lab, x0: number, y0: number, w: number, h: number): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    ctx.fillStyle = C.panel;
    ctx.fillRect(x0, y0, w, h);
    ctx.font = `600 ${Math.round(11 * pr)}px -apple-system, system-ui, sans-serif`;
    ctx.fillStyle = C.text;
    ctx.fillText(`${label}: ${road.name.toLowerCase()} at ${Math.round(speed * 3.6)} km/h`, x0 + 10 * pr, y0 + 17 * pr);
    ctx.font = `${Math.round(10 * pr)}px -apple-system, system-ui, sans-serif`;
    const cols = [x0 + 10 * pr, x0 + w * 0.44, x0 + w * 0.64, x0 + w * 0.82];
    ctx.fillStyle = C.dim;
    ["RMS so far", "body", "tyre load", "travel"].forEach((t, i) => ctx.fillText(t, cols[i]!, y0 + 34 * pr));
    cars.forEach((car, k) => {
      const y = y0 + (50 + k * 16) * pr;
      ctx.fillStyle = car.entry.colour;
      ctx.fillText(car.entry.name, cols[0]!, y, w * 0.4);
      ctx.fillStyle = C.text;
      ctx.fillText(`${car.comfort.value.toFixed(2)} m/s²`, cols[1]!, y);
      ctx.fillText(`±${(car.holding.value * 100).toFixed(1)}%`, cols[2]!, y);
      ctx.fillText(`${(car.travel.value * 1000).toFixed(1)} mm`, cols[3]!, y);
    });
    ctx.fillStyle = C.dim;
    ctx.fillText(`movements drawn ×${MAGNIFY}; ${time.toFixed(1)} s`, x0 + 10 * pr, y0 + h - 8 * pr);
  }

  return {
    setup(lab: Lab): void {
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      if (time > road.duration(speed)) {
        console.log(`${label}, ${road.name.toLowerCase()} at ${Math.round(speed * 3.6)} km/h: ${cars.map((c) => `${c.entry.name}: body ${c.comfort.value.toFixed(2)} m/s², tyre load ±${(c.holding.value * 100).toFixed(1)}%, travel ${(c.travel.value * 1000).toFixed(1)} mm`).join("; ")}`);
        build(lab);
      }
      const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
      for (let i = 0; i < steps; i++) {
        time += STEP;
        const zr = road.height(position());
        const sweepTime = scene === "Frequency sweep" ? time - road.start / speed : null;
        for (const car of cars) car.step(STEP, zr, time, sweepTime);
      }
      for (const car of cars) car.record(time);
      const ctx = lab.ctx;
      const pr = lab.pixelRatio;
      const W = lab.width;
      const H = lab.height;
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      const left = W * 0.55;
      cars.forEach((car, k) => sideView(lab, car, 0, (H * k) / cars.length, left, H / cars.length));
      const m = 12 * pr;
      const rw = W - left - 2 * m;
      const th = (62 + cars.length * 16) * pr;
      const ph = (H - th - 4 * m) / 2;
      plot(lab, left + m, m, rw, ph, "Comfort: body acceleration", "m/s² per m of road", (r) => r.accel, 1, [1, 10000]);
      plot(lab, left + m, 2 * m + ph, rw, ph, "Road holding: tyre load", "N per m of road", (r) => r.load, 2, [100, 1000000]);
      table(lab, left + m, 3 * m + 2 * ph, rw, th);
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind === "down" && event.code === "KeyR") build(lab);
    },
  };
}


