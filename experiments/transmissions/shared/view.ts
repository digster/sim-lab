/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing a transmissions run. Top: the car on a straight road (the road's
// marks move past), its speed and 0–100 km/h time; under it, the drivetrain
// as a chain of devices from the engine to the wheels, each with its speed
// and the torque it passes on, joined by lines that show how (locked,
// slipping, through oil, open). Bottom: a tachometer with the gear; the force
// at the driven wheels over the last 12 s (gaps where the drive is broken,
// steps where gears change); and the tractive-force diagram: the full-throttle
// force at the wheels against speed for every gear, the grip limit, the
// resistance to motion, and where the car is now.

import { axleLoads, CAR, G } from "./car.ts";
import { RPM } from "./powertrain.ts";
import type { Run } from "./run.ts";
import { TYRE } from "./tyre.ts";
import type { Device } from "./vehicle.ts";

const C = {
  background: "#0f1117",
  panel: "#151922",
  grid: "#232936",
  road: "#2a2f38",
  line: "rgba(235, 238, 245, 0.6)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  locked: "#5bd6a0",
  slipping: "#ff8c42",
  fluid: "#5b8def",
  open: "#3a4254",
  point: "#ffd166",
  curve: ["#5b8def", "#7aa2f7", "#c77dff", "#f2a65a", "#e8ecf4", "#5bd6a0"],
  limit: "#ff5d73",
};

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

export class View {
  readonly tint: string;
  private roadOffset = 0;
  /** [speed (m/s), force (N)] of the car's recent path, for the diagram. */
  private trail: [number, number][] = [];

  constructor(tint: string) {
    this.tint = tint;
  }

  reset(): void {
    this.trail = [];
  }

  draw(lab: Lab, run: Run, label: string): void {
    const ctx = lab.ctx;
    const W = lab.width;
    const H = lab.height;
    const pr = lab.pixelRatio;
    const m = 12 * pr;
    ctx.fillStyle = C.background;
    ctx.fillRect(0, 0, W, H);
    const car = run.car;
    // --- The road ---
    const roadH = H * 0.2;
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, m, W - 2 * m, roadH);
    const ground = m + roadH * 0.8;
    const scale = (W - 2 * m) / 24;
    this.roadOffset = (this.roadOffset + car.v * Math.min(lab.delta, 0.1) * scale) % (4 * scale);
    ctx.fillStyle = C.road;
    ctx.fillRect(m, ground, W - 2 * m, roadH * 0.2);
    ctx.fillStyle = C.line;
    for (let x = m - this.roadOffset; x < W - m; x += 4 * scale) if (x > m) ctx.fillRect(x, ground + roadH * 0.09, 1.6 * scale, 2 * pr);
    // The car, its rear wheels turning at the driven speed.
    const cx = W * 0.5;
    const wheelR = TYRE.radius * scale;
    ctx.fillStyle = this.tint;
    ctx.beginPath();
    ctx.roundRect(cx - 2.3 * scale, ground - wheelR - 0.75 * scale, 4.6 * scale, 0.75 * scale, 0.2 * scale);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(cx - 1.2 * scale, ground - wheelR - 1.3 * scale, 2.3 * scale, 0.6 * scale, 0.25 * scale);
    ctx.fill();
    for (const [x, spin] of [
      [cx - 1.35 * scale, run.train.wheels],
      [cx + 1.25 * scale, car.v / TYRE.radius],
    ] as const) {
      ctx.fillStyle = "#0b0d11";
      ctx.beginPath();
      ctx.arc(x, ground - wheelR, wheelR, 0, 2 * Math.PI);
      ctx.fill();
      const a = (run.time * spin) / 6;
      ctx.strokeStyle = "#8792a8";
      ctx.lineWidth = 2 * pr;
      ctx.beginPath();
      ctx.moveTo(x, ground - wheelR);
      ctx.lineTo(x + Math.cos(a) * wheelR * 0.8, ground - wheelR + Math.sin(a) * wheelR * 0.8);
      ctx.stroke();
    }
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 13, "600");
    ctx.fillText(label, m + 10 * pr, m + 20 * pr);
    ctx.font = font(pr, 11);
    ctx.fillStyle = C.dim;
    ctx.fillText(run.manual ? "you drive (W, S" + (run.train.keys ? ", C clutch, 1–6, N, K start" : "") + "); R: script" : "scripted launch to 140 km/h", m + 10 * pr, m + 36 * pr);
    ctx.textAlign = "right";
    ctx.font = font(pr, 22, "600");
    ctx.fillStyle = C.text;
    ctx.fillText(`${(car.v * 3.6).toFixed(0)} km/h`, W - m - 12 * pr, m + 30 * pr);
    ctx.font = font(pr, 12);
    ctx.fillStyle = C.point;
    const z = run.zeroTo100 ?? run.lastZeroTo100;
    ctx.fillText(z !== null ? `0–100 km/h: ${z.toFixed(2)} s` : "0–100 km/h: timing…", W - m - 12 * pr, m + 50 * pr);
    ctx.textAlign = "left";
    ctx.fillStyle = C.dim;
    ctx.fillText(run.train.status(), m + 10 * pr, m + 54 * pr, W * 0.3);

    // --- The chain of devices ---
    const devices: Device[] = [...run.train.devices(), { name: "Wheels", speed: run.train.wheels, torque: car.drive * TYRE.radius, state: "rigid", note: `slip ${Math.round(((run.train.wheels * TYRE.radius - car.v) / Math.max(car.v, 1)) * 100)}%` }];
    const chainY = m + roadH + 10 * pr;
    const chainH = 62 * pr;
    const gap = 26 * pr;
    const boxW = (W - 2 * m - gap * (devices.length - 1)) / devices.length;
    devices.forEach((d, i) => {
      const x = m + i * (boxW + gap);
      ctx.fillStyle = C.panel;
      ctx.fillRect(x, chainY, boxW, chainH);
      ctx.fillStyle = C.text;
      ctx.font = font(pr, 11, "600");
      ctx.fillText(d.name, x + 8 * pr, chainY + 16 * pr, boxW - 16 * pr);
      ctx.font = font(pr, 10);
      ctx.fillStyle = C.dim;
      ctx.fillText(`${Math.round(d.speed * RPM)} rpm`, x + 8 * pr, chainY + 31 * pr);
      ctx.fillText(`${Math.round(d.torque)} N m`, x + 8 * pr, chainY + 44 * pr);
      if (d.note) ctx.fillText(d.note, x + 8 * pr, chainY + 57 * pr, boxW - 16 * pr);
      if (i > 0) {
        // The joint between this device and the one before it.
        const colour = d.state === "locked" ? C.locked : d.state === "slipping" ? C.slipping : d.state === "fluid" ? C.fluid : d.state === "open" ? C.open : C.dim;
        ctx.strokeStyle = colour;
        ctx.lineWidth = (d.state === "open" ? 2 : 4) * pr;
        ctx.setLineDash(d.state === "slipping" ? [4 * pr, 3 * pr] : d.state === "fluid" ? [2 * pr, 2 * pr] : []);
        ctx.beginPath();
        ctx.moveTo(x - gap + 3 * pr, chainY + chainH / 2);
        ctx.lineTo(x - 3 * pr, chainY + chainH / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    ctx.font = font(pr, 9);
    let lx = m;
    for (const [text, colour] of [
      ["locked", C.locked],
      ["slipping", C.slipping],
      ["through oil", C.fluid],
      ["open", C.open],
    ] as const) {
      ctx.fillStyle = colour;
      ctx.fillText(`— ${text}`, lx, chainY + chainH + 12 * pr);
      lx += ctx.measureText(`— ${text}`).width + 12 * pr;
    }

    // --- Bottom row ---
    const by = chainY + chainH + 22 * pr;
    const bh = H - by - m;
    // Tachometer.
    const tw = Math.min(bh, W * 0.22);
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, by, tw, bh);
    const tcx = m + tw / 2;
    const tcy = by + bh * 0.58;
    const tr = Math.min(tw, bh) * 0.38;
    const electric = run.train.gear() === "–";
    const maxRpm = electric ? 16000 : 8000;
    const start = Math.PI * 0.8;
    const sweep = Math.PI * 1.4;
    ctx.lineWidth = 6 * pr;
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    ctx.arc(tcx, tcy, tr, start, start + sweep);
    ctx.stroke();
    if (!electric) {
      ctx.strokeStyle = C.limit;
      ctx.beginPath();
      ctx.arc(tcx, tcy, tr, start + (sweep * 6800) / maxRpm, start + sweep);
      ctx.stroke();
    }
    const rpm = Math.abs(run.train.engineSpeed()) * RPM;
    const a = start + sweep * Math.min(1, rpm / maxRpm);
    ctx.strokeStyle = C.point;
    ctx.lineWidth = 3 * pr;
    ctx.beginPath();
    ctx.moveTo(tcx, tcy);
    ctx.lineTo(tcx + Math.cos(a) * tr * 0.92, tcy + Math.sin(a) * tr * 0.92);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 20, "600");
    ctx.fillText(run.train.gear(), tcx, tcy + tr * 0.55);
    ctx.font = font(pr, 11);
    ctx.fillStyle = C.dim;
    ctx.fillText(`${Math.round(rpm)} rpm`, tcx, tcy + tr * 0.55 + 18 * pr);
    ctx.fillText(electric ? "motor" : "engine", tcx, by + 18 * pr);
    ctx.textAlign = "left";

    // Force at the wheels over time.
    const hx = m + tw + 12 * pr;
    const hw = (W - hx - m - 12 * pr) * 0.48;
    ctx.fillStyle = C.panel;
    ctx.fillRect(hx, by, hw, bh);
    const fmax = 12000;
    const t1 = run.time;
    const toX = (t: number): number => hx + 8 * pr + ((t - (t1 - 12)) / 12) * (hw - 16 * pr);
    const top = by + 30 * pr;
    const height = bh - 46 * pr;
    const toY = (f: number): number => top + height - (Math.max(-3000, f) / fmax) * height * 0.8 - height * 0.2;
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    for (let f = 0; f <= fmax; f += 4000) {
      ctx.moveTo(hx + 8 * pr, toY(f));
      ctx.lineTo(hx + hw - 8 * pr, toY(f));
    }
    ctx.stroke();
    ctx.strokeStyle = C.point;
    ctx.lineWidth = 1.8 * pr;
    ctx.beginPath();
    let lastGear = "";
    const changes: number[] = [];
    run.history.forEach(([t, f, , g], i) => {
      if (i === 0) ctx.moveTo(toX(t), toY(f));
      else ctx.lineTo(toX(t), toY(f));
      if (i > 0 && g !== lastGear && !g.startsWith("×")) changes.push(t);
      lastGear = g;
    });
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    for (const t of changes) {
      ctx.moveTo(toX(t), top);
      ctx.lineTo(toX(t), top + height);
    }
    ctx.stroke();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText("Force at the driven wheels, last 12 s", hx + 10 * pr, by + 18 * pr);
    ctx.font = font(pr, 9);
    ctx.fillStyle = C.dim;
    ctx.fillText("lines every 4 kN; faint lines: gear changes", hx + 10 * pr, by + bh - 8 * pr);

    // Tractive force against speed.
    const dx = hx + hw + 12 * pr;
    const dw = W - dx - m;
    ctx.fillStyle = C.panel;
    ctx.fillRect(dx, by, dw, bh);
    const vmax = 70;
    const px = (v: number): number => dx + 8 * pr + (v / vmax) * (dw - 16 * pr);
    const py = (f: number): number => by + bh - 14 * pr - (Math.max(0, f) / 16000) * (bh - 44 * pr);
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    for (let v = 0; v <= vmax; v += 50 / 3.6) {
      ctx.moveTo(px(v), by + 26 * pr);
      ctx.lineTo(px(v), by + bh - 14 * pr);
    }
    ctx.stroke();
    run.train.curves().forEach((curve, i) => {
      ctx.strokeStyle = C.curve[i % C.curve.length]!;
      ctx.lineWidth = 1.8 * pr;
      ctx.beginPath();
      curve.points.forEach(([v, f], j) => (j === 0 ? ctx.moveTo(px(v), py(f)) : ctx.lineTo(px(v), py(f))));
      ctx.stroke();
      const last = curve.points[Math.floor(curve.points.length * 0.15)];
      if (last && curve.points.length > 1) {
        ctx.fillStyle = C.curve[i % C.curve.length]!;
        ctx.font = font(pr, 9);
        ctx.fillText(curve.label, px(last[0]) + 3 * pr, py(last[1]) - 3 * pr);
      }
    });
    // Grip limit of the rear tyres (with the load moved back at that force), and resistance.
    const [, staticR] = axleLoads();
    const grip = (CAR.rearGrip * run.surface.mu * staticR) / (1 - (CAR.rearGrip * run.surface.mu * CAR.cgHeight) / CAR.wheelbase);
    ctx.strokeStyle = C.limit;
    ctx.setLineDash([5 * pr, 4 * pr]);
    ctx.beginPath();
    ctx.moveTo(px(0), py(grip));
    ctx.lineTo(px(vmax), py(grip));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = C.dim;
    ctx.beginPath();
    for (let v = 0; v <= vmax; v += 1) {
      const f = CAR.drag * v * v + CAR.rolling * CAR.mass * G;
      if (v === 0) ctx.moveTo(px(v), py(f));
      else ctx.lineTo(px(v), py(f));
    }
    ctx.stroke();
    this.trail.push([car.v, car.drive]);
    if (this.trail.length > 400) this.trail.shift();
    ctx.strokeStyle = C.point;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    this.trail.forEach(([v, f], i) => (i === 0 ? ctx.moveTo(px(v), py(f)) : ctx.lineTo(px(v), py(f))));
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.point;
    ctx.beginPath();
    ctx.arc(px(car.v), py(car.drive), 4 * pr, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText("Full-throttle force against speed", dx + 10 * pr, by + 18 * pr);
    ctx.font = font(pr, 9);
    ctx.fillStyle = C.dim;
    ctx.fillText("grip limit (red), drag and rolling (grey), 50 km/h lines", dx + 10 * pr, by + bh - 4 * pr, dw - 20 * pr);
  }
}
