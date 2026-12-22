/// <reference path="../../../sdk/web/simlab.d.ts" />
// The show every Evolving Creatures sketch shares: above, the best creature
// so far doing its trial in real time, with fainter earlier champions
// alongside; below, the scores by generation and the algorithm's own picture
// of its search, which can be clicked to watch any creature in it. Evolution
// goes on in the time left over in each frame.

import { Body, type Genome, ground, SETTLE, STEP, type Task, TASKS, TRIAL } from "./body.ts";
import type { Evolver, MakeEvolver } from "./evolver.ts";
import { drawBody } from "./figure.ts";
import { C, lerp, num, type Params, Ui } from "./kit.ts";

export function sketch(title: string, make: MakeEvolver): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent) => void;
} {
  let evolver: Evolver;
  let built = "";
  let runner: Body;
  let shown: Genome | null = null;
  /** A creature picked by hand, or null to follow the best. */
  let picked: { genome: Genome; name: string } | null = null;
  let ghosts: Body[] = [];
  /** Champions as they were found, thinned to a handful from the first to the latest. */
  let past: { genome: Genome; generation: number }[] = [];
  let owed = 0;
  let camera = 0;
  let box: [number, number, number, number] = [0, 0, 1, 1];
  let perSecond = 0;

  // Changing anything but the time spent evolving starts over.
  const keyOf = (p: Params): string => JSON.stringify({ ...p, time: 0 });

  function start(params: Params): void {
    built = keyOf(params);
    const task = (TASKS as string[]).includes(String(params.task)) ? (params.task as Task) : "Walk";
    evolver = make(task, params);
    shown = null;
    picked = null;
    past = [];
    ghosts = [];
  }

  function replay(): void {
    const genome = picked?.genome ?? evolver.best;
    if (!picked && genome !== shown) {
      if (shown) past.push({ genome: shown, generation: evolver.generation });
      // Keep the first, the latest and two between.
      while (past.length > 4) past.splice(1 + Math.floor((past.length - 2) / 2), 1);
      shown = genome;
    }
    runner = new Body(genome, evolver.task);
    ghosts = picked ? [] : past.slice(-3).map((p) => new Body(p.genome, evolver.task));
    owed = 0;
  }

  return {
    setup(lab) {
      start(lab.params as Params);
      // A first few trials, so there is something to watch.
      for (let i = 0; i < 12; i++) evolver.work();
      replay();
    },
    draw(lab) {
      const params = lab.params as Params;
      if (keyOf(params) !== built) {
        start(params);
        for (let i = 0; i < 12; i++) evolver.work();
        replay();
      }
      // Evolve for a few milliseconds.
      const budget = num(params, "time", 9);
      const from = performance.now();
      let done = 0;
      while (performance.now() - from < budget) {
        evolver.work();
        done++;
      }
      if (lab.delta > 0) perSecond = lerp(perSecond, done / lab.delta, 0.05);

      owed += Math.min(lab.delta, 0.05);
      while (owed >= STEP) {
        runner.step();
        for (const g of ghosts) g.step();
        owed -= STEP;
      }
      if (runner.time > SETTLE + TRIAL[evolver.task] + 1) replay();

      const ui = Ui.begin(lab);
      const { ctx, u } = ui;
      const low = Math.max(120, Math.min(210, ui.h * 0.4));
      const high = ui.h - low - 8;
      const swim = evolver.task === "Swim";
      const [mx, my] = runner.middle();
      camera = Math.abs(mx - camera) > 6 ? mx : lerp(camera, mx, 0.12);
      const scale = (high * u) / (evolver.task === "Jump" ? 4.2 : 3.1);
      const base = ground(evolver.task, camera);
      const floorY = (high - 16) * u;
      const eyeY = swim ? 0 : evolver.task === "Climb" ? Math.max(0, my - 1.6, base - 0.8) : 0;
      const X = (x: number): number => (x - camera) * scale + (ui.w * u) / 2;
      const Y = (y: number): number => (swim ? (high * u) / 2 - (y - 0.8) * scale : floorY - (y - eyeY) * scale);

      // The world: water, or ground with a mark every metre.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, ui.w * u, high * u);
      ctx.clip();
      const half = (ui.w * u) / 2 / scale;
      if (swim) {
        const water = ctx.createLinearGradient(0, 0, 0, high * u);
        water.addColorStop(0, "#1b3a52");
        water.addColorStop(1, "#10202f");
        ctx.fillStyle = water;
        ctx.fillRect(0, 0, ui.w * u, high * u);
      } else {
        ctx.fillStyle = "#2a3040";
        ctx.beginPath();
        ctx.moveTo(0, high * u);
        for (let px = 0; px <= ui.w * u; px += 2) ctx.lineTo(px, Y(ground(evolver.task, (px - (ui.w * u) / 2) / scale + camera)));
        ctx.lineTo(ui.w * u, high * u);
        ctx.fill();
      }
      for (let m = Math.ceil(camera - half); m <= camera + half; m++) {
        const g = swim ? 0 : ground(evolver.task, m);
        ctx.fillStyle = m === 0 ? C.warning : "rgba(255,255,255,0.16)";
        const y = swim ? (high - 14) * u : Y(g);
        ctx.fillRect(X(m) - u / 2, y, u, 5 * u);
        if (m % 5 === 0) ui.text(`${m} m`, X(m) / u, Math.min(high - 2, y / u + 14), { size: 9, colour: C.dim, align: "center" });
      }
      if (evolver.task === "Jump") {
        // How high the best has been.
        const y = Y(Math.max(0, evolver.bestScore));
        ctx.strokeStyle = C.dim;
        ctx.lineWidth = u;
        ctx.setLineDash([6 * u, 4 * u]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(ui.w * u, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ui.text(`${Math.max(0, evolver.bestScore).toFixed(2)} m`, ui.w - 10, y / u - 4, { size: 10, colour: C.dim, align: "right" });
      }
      ghosts.forEach((g, i) => drawBody(ui, g, X, Y, scale, 0.13 + 0.06 * i));
      drawBody(ui, runner, X, Y, scale);
      ctx.restore();

      const t = Math.max(0, Math.min(runner.time - SETTLE, TRIAL[evolver.task]));
      ui.panel(10, 10, 206, title, picked ? `watching ${picked.name}` : `watching the best so far`, [
        ["this run", `${runner.score().toFixed(2)} m after ${t.toFixed(0)} s`],
        ["best score", `${Math.max(0, evolver.bestScore).toFixed(2)} m`],
        ["generation", String(evolver.generation)],
        ["trials", `${evolver.trials.toLocaleString("en-GB")} (${Math.round(perSecond)} a second)`],
      ]);

      const top = ui.h - low - 2;
      const left = Math.round((ui.w - 28) * 0.42);
      const h = evolver.history;
      const all = [...h.best, ...h.middle];
      ui.chart(10, top, left, low - 20, {
        title: evolver.task === "Jump" ? "Height (m), by generation" : evolver.task === "Climb" ? "Score (m), by generation" : "Distance (m), by generation",
        series: [
          { name: "best", colour: C.blue, x: h.at, y: h.best },
          { name: evolver.second, colour: C.orange, x: h.at, y: h.middle },
        ],
        x: { min: 0, max: Math.max(5, evolver.generation) },
        y: { min: Math.min(0, ...all), max: Math.max(0.5, ...all) * 1.08 },
      });
      box = [left + 18, top, ui.w - left - 28, low - 20];
      evolver.paint(ui, ...box);
      ui.hint(evolver.pick ? "click a creature to watch it, elsewhere for the best · R starts evolution over" : "R starts evolution over");
    },
    pointer(event, lab) {
      if (event.kind !== "down") return;
      const x = event.x / lab.pixelRatio - box[0];
      const y = event.y / lab.pixelRatio - box[1];
      const inside = x >= 0 && y >= 0 && x <= box[2] && y <= box[3];
      const was = picked;
      picked = inside ? (evolver.pick?.(x, y, box[2], box[3]) ?? null) : null;
      if (picked !== was) replay();
    },
    key(event) {
      if (event.kind === "down" && event.code === "KeyR") built = "";
    },
  };
}
