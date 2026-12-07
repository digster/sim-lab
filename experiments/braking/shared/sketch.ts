/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Braking sketch shares: the scene's run (world.ts) stepped
// at 1 ms, drawn once a frame, with the brakes' view (each wheel's brake
// torque, all four wheels' speeds) and two panels of its own: where each
// tyre is on its grip-against-slip curve, and the discs' temperatures. A
// scripted run starts again when it is over (its results logged), R starts
// it again, W A S D take over (S brakes), the wheel zooms.

import type { BrakeSystem } from "./brakes.ts";
import { padGrip } from "./brakes.ts";
import type { Params } from "./fourwheel.ts";
import { sceneFor } from "./scenes.ts";
import { CAR } from "./car.ts";
import { magicFormula, peakMu, TYRE } from "./tyre.ts";
import { Run, View } from "./world.ts";

const STEP = 0.001;
const DOTS = ["#7aa2f7", "#5bd6a0", "#f2a65a", "#ff5d73"];

export function sketch(make: (params: Params) => BrakeSystem, label: string, tint: string) {
  let run: Run;
  let brakes: BrakeSystem;
  let view: View;
  let built = "";

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    brakes = make(lab.params);
    run = new Run(brakes, sceneFor(lab.params, brakes));
    view.reset(run.scene);
  }

  /**
   * Braking grip against slip: each road's curve under the car, as a share
   * of its peak (so tyres on different roads and loads share one scale),
   * and each wheel's working point on it.
   */
  function curve(lab: Lab): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    const w = Math.min(300 * pr, lab.width * 0.3);
    const h = 160 * pr;
    const x0 = lab.width - 12 * pr - w;
    const y0 = 12 * pr;
    const font = (size: number, weight = ""): string => `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
    ctx.fillStyle = "rgba(16, 19, 26, 0.88)";
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
    ctx.font = font(11, "600");
    ctx.fillText("Braking grip against slip", x0 + 10 * pr, y0 + 17 * pr);
    ctx.font = font(9);
    ctx.fillStyle = "rgba(160, 168, 184, 0.8)";
    ctx.fillText("as a share of each tyre's peak", x0 + 10 * pr, y0 + 30 * pr);
    const px = x0 + 30 * pr;
    const pw = w - 42 * pr;
    const py = y0 + 42 * pr;
    const ph = h - 64 * pr;
    const toX = (slip: number): number => px + Math.min(1, slip) * pw;
    const toY = (share: number): number => py + ph - (Math.min(share, 1.2) / 1.2) * ph;
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + ph);
    ctx.lineTo(px + pw, py + ph);
    ctx.moveTo(px, toY(1));
    ctx.lineTo(px + pw, toY(1));
    ctx.stroke();
    ctx.fillText("0", px - 10 * pr, py + ph + 3 * pr);
    ctx.fillText("peak", px - 26 * pr, toY(1) + 3 * pr);
    ctx.fillText("rolling", px, py + ph + 12 * pr);
    ctx.fillText("locked", px + pw - 28 * pr, py + ph + 12 * pr);
    // One curve per road under the car (two on the split-μ stop).
    const roads = [...new Set(run.car.wheels.map((wh) => wh.surface))];
    roads.forEach((road, k) => {
      ctx.strokeStyle = road.name === "Dry" ? "rgba(255, 209, 102, 0.75)" : "rgba(159, 211, 255, 0.8)";
      ctx.lineWidth = 1.5 * pr;
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const slip = i / 100;
        const m = magicFormula(slip, road.b, road.c, 1, road.e);
        if (i === 0) ctx.moveTo(toX(slip), toY(m));
        else ctx.lineTo(toX(slip), toY(m));
      }
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(`${road.name.toLowerCase()} road`, px + pw - 50 * pr, py + ph - (8 + 12 * k) * pr);
    });
    run.car.wheels.forEach((wh, i) => {
      if (wh.load <= 0 || wh.ground < 1) return;
      const slip = Math.max(0, (wh.ground - wh.omega * TYRE.radius) / wh.ground);
      const peak = peakMu(wh.surface, wh.load) * (i < 2 ? 1 : CAR.rearGrip) * wh.load;
      ctx.fillStyle = DOTS[i]!;
      ctx.beginPath();
      ctx.arc(toX(slip), toY(Math.max(0, -wh.fx) / peak), 3.5 * pr, 0, 2 * Math.PI);
      ctx.fill();
    });
  }

  return {
    setup(lab: Lab): void {
      view = new View(tint, "brakes");
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      if (run.finished()) {
        const notes = run.scene.notes();
        if (notes.length > 0) console.log(`${label}, ${run.scene.name.toLowerCase()}: ${notes.join("; ")}`);
        build(lab);
      }
      // The repeated stops last two minutes: shown at four times speed.
      const warp = run.scene.name === "Repeated stops" ? 4 : 1;
      const steps = Math.max(1, Math.round((Math.min(lab.delta, 0.05) * warp) / STEP));
      for (let i = 0; i < steps; i++) run.step(STEP, lab.keys);
      run.record();
      view.mark(run.car);
      const t = brakes.temperature;
      const front = (t[0]! + t[1]!) / 2;
      const rear = (t[2]! + t[3]!) / 2;
      const discs = `discs ${Math.round(front)} / ${Math.round(rear)} °C, pads at ${Math.round(padGrip(Math.max(...t)) * 100)}%${run.scene.name === "Repeated stops" ? " (4× speed)" : ""}`;
      view.draw(lab, run, label, [discs]);
      curve(lab);
    },
    pointer(event: LabPointerEvent): void {
      if (event.kind === "wheel") view.zoom = Math.max(0.3, Math.min(4, view.zoom * Math.exp(-(event.delta ?? 0) * 0.001)));
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else run.key(event.code);
    },
  };
}
