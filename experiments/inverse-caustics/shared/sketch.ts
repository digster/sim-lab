/// <reference path="../../../sdk/web/simlab.d.ts" />
// The bench every Inverse Caustics sketch shares: the sun overhead, the
// glass level above a table, and the picture its light makes there, traced
// by Snell's law from the glass as it is now, not from what the solver
// hoped for. The small square is the picture wanted: draw on it (Shift
// rubs out, C clears it) and the glass is sculpted again. R starts over.

import { C, num, type Params, Ui } from "./kit.ts";
import { EDGE, M, N, slopes, sunBlur, WALL } from "./optics.ts";
import { type MakeSolver, px, py, render, score, type Solver } from "./solver.ts";
import { demand, picture } from "./target.ts";
import { box, translate, View3 } from "./view3.ts";

/** Stop after this many rounds without a better picture. */
const PATIENCE = 60;
const LIMIT = 600;
/** The drawing square's side (CSS pixels). */
const PAD = 116;

export function sketch(title: string, make: MakeSolver): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent, lab: Lab) => void;
} {
  let view: View3;
  let solver: Solver;
  let image: Float32Array = new Float32Array(N * N);
  let g: Float32Array;
  let named = "";
  let built = "";
  let best = 1;
  let bestAt = 0;
  let took = 0;
  let painting = false;
  const wall = new Float32Array(WALL * WALL);
  const rounds: number[] = [];
  const errors: number[] = [];
  let latest = { error: 1, match: 0 };
  const shade = new Float32Array(3);
  const pad = new OffscreenCanvas(N, N);
  const padPixels = new ImageData(N, N);
  // The glass's lower face, and the lit patch of table, as grids.
  const glass = grid(M);
  const patch = grid(WALL);
  const sx = new Float64Array(M * M);
  const sy = new Float64Array(M * M);
  const RAYS = 9;
  const rayAt = new Float32Array(RAYS * RAYS * 4 * 3);
  const rayColour = new Float32Array(RAYS * RAYS * 4 * 4);

  function start(params: Params): void {
    g = demand(image, num(params, "dark", 0.12));
    solver = make(g, num(params, "distance", 1), params);
    rounds.length = 0;
    errors.length = 0;
    best = Infinity;
    bestAt = 0;
    built = key(params);
    for (let k = 0; k < N * N; k++) {
      const j = N - 1 - Math.floor(k / N);
      const v = Math.pow(0.02 + 0.98 * image[j * N + (k % N)]!, 1 / 2.2) * 255;
      padPixels.data.set([v, v * 0.98, v * 0.9, 255], k * 4);
    }
    pad.getContext("2d")!.putImageData(padPixels, 0, 0);
  }
  const key = (p: Params): string => [p.distance, p.dark, p.pace].join();
  /** Where the drawing square is (CSS pixels). */
  const padAt = (lab: Lab): [number, number] => [12, lab.height / lab.pixelRatio - PAD - 30];

  /** Colours that come out of the view's tone curve as sunlight of strength `b` on the shaded table: 1 is what flat glass would let through. */
  const lightColour = (b: number, out: Float32Array, k: number): void => {
    const L = 0.012 + 0.2 * b;
    const base = L / Math.max(1.6 - 0.448 * L, 0.3);
    const v = Math.min(1.6, Math.pow(base, 1 / 2.2));
    out[k] = v;
    out[k + 1] = v * (0.98 - 0.02 * Math.min(b, 1));
    out[k + 2] = v * (1.02 - 0.16 * Math.min(b, 1));
  };

  return {
    setup(lab) {
      view = new View3(lab, { target: [0, 0.32, 0], distance: 3.5, yaw: 22, pitch: 38, fov: 38 });
      view.reach = 2.5;
      view.sun = [0.0001, 1, 0.0001];
      view.mesh("table", { positions: [-9, 0, -9, -9, 0, 9, 9, 0, 9, 9, 0, -9], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] });
      view.mesh("sheet", box([-0.5, 0, -0.5], [0.5, 0.02, 0.5]));
      view.mesh("post", box([-0.008, 0, -0.008], [0.008, 1, 0.008]));
      named = String(lab.params.picture);
      image = picture(named);
      start(lab.params as Params);
    },
    draw(lab) {
      const params = lab.params as Params;
      if (String(params.picture) !== named) {
        named = String(params.picture);
        image = picture(named);
        start(params);
      } else if (key(params) !== built) start(params);
      const D = num(params, "distance", 1);
      const busy = !painting && solver.rounds < LIMIT && solver.rounds - bestAt < PATIENCE;
      if (busy) {
        const t = performance.now();
        solver.iterate();
        took = performance.now() - t;
      }
      render(solver.h, D, sunBlur(num(params, "sun", 0.53), D), wall);
      latest = score(wall, g);
      if (busy) {
        rounds.push(solver.rounds);
        errors.push(latest.error * 100);
        if (latest.error < best * 0.999) {
          best = latest.error;
          bestAt = solver.rounds;
        }
      }

      // The table is in the shade (a board round the glass keeps the sun off);
      // the only light on it is what comes through.
      for (let j = 0; j < WALL; j++) {
        for (let i = 0; i < WALL; i++) {
          const k = j * WALL + i;
          const x = (i + 0.5 - EDGE) / N - 0.5;
          const z = 0.5 - (j + 0.5 - EDGE) / N;
          patch.positions.set([x, 0.002, z], k * 3);
          patch.normals[k * 3 + 1] = 1;
          lightColour(wall[k]!, patch.colours, k * 3);
        }
      }
      view.mesh("patch", patch);
      slopes(solver.h, sx, sy);
      let low = Infinity;
      let high = -Infinity;
      for (const h of solver.h) {
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
      const top = D - low + 0.012;
      for (let j = 0; j < M; j++) {
        for (let i = 0; i < M; i++) {
          const k = j * M + i;
          glass.positions[k * 3] = i / N - 0.5;
          glass.positions[k * 3 + 1] = D - solver.h[k]!;
          glass.positions[k * 3 + 2] = 0.5 - j / N;
          const l = 1 / Math.hypot(sx[k]!, sy[k]!, 1);
          glass.normals[k * 3] = -sx[k]! * l;
          glass.normals[k * 3 + 1] = -l;
          glass.normals[k * 3 + 2] = sy[k]! * l;
          // Lit from the side so the relief shows, brighter where the glass is thick.
          const shade = 0.42 + 1.1 * (sx[k]! - sy[k]!) + 0.35 * ((solver.h[k]! - low) / (high - low || 1));
          glass.colours[k * 3] = 0.5 * shade;
          glass.colours[k * 3 + 1] = 0.82 * shade;
          glass.colours[k * 3 + 2] = shade;
        }
      }
      view.mesh("glass", glass);
      // A few rays: down from the sun, through the glass, to where they land.
      for (let j = 0; j < RAYS; j++) {
        for (let i = 0; i < RAYS; i++) {
          const k = Math.round(((j + 0.5) / RAYS) * N) * M + Math.round(((i + 0.5) / RAYS) * N);
          const x = glass.positions[k * 3]!;
          const z = glass.positions[k * 3 + 2]!;
          const y = glass.positions[k * 3 + 1]!;
          const at = (j * RAYS + i) * 12;
          rayAt.set([x, D + 0.55, z, x, y, z, x, y, z, px[k]! - 0.5, 0.004, 0.5 - py[k]!], at);
          rayColour.set([1, 0.85, 0.5, 0, 1, 0.85, 0.5, 0.36, 1, 0.85, 0.5, 0.36, 1, 0.85, 0.5, 0.18], (at / 3) * 4);
        }
      }

      view.camera.target = [-0.1, 0.4 * D, 0];
      view.begin(lab);
      lightColour(0, shade, 0);
      view.draw("table", { tint: [shade[0]!, shade[1]!, shade[2]!], glow: 1, shadow: false });
      view.draw("patch", { glow: 1, shadow: false }, translate([0, 0.001, 0]));
      if (params.rays !== false) view.lines(rayAt, rayColour, RAYS * RAYS * 4);
      for (const [x, z] of [[-0.51, -0.51], [0.51, -0.51], [0.51, 0.51], [-0.51, 0.51]] as const) view.draw("post", { tint: [0.35, 0.37, 0.42], shadow: false }, translate([x, 0, z], [1, top, 1]));
      view.draw("glass", { alpha: 0.86, gloss: 0.5, glow: 0.75 });
      view.draw("sheet", { tint: [0.7, 0.9, 1], alpha: 0.1, gloss: 1 }, translate([0, top, 0]));
      view.end(lab);
      view.overlay(lab, (ctx) => {
        const ui = new Ui(ctx, lab);
        ui.panel(10, 10, 208, title, busy ? "sculpting…" : painting ? "drawing…" : "settled", [
          ["round", String(solver.rounds)],
          ["light in the wrong place", `${(latest.error * 50).toFixed(1)}%`],
          ["match with the picture", latest.match.toFixed(3)],
          ["relief, of a 20 cm sheet", `${((high - low) * 200).toFixed(1)} mm`],
          ["a round takes", `${took.toFixed(0)} ms`],
        ]);
        ui.chart(ui.w - 200, 10, 190, 118, {
          title: "Light in the wrong place (%)",
          series: [{ name: "", colour: C.blue, x: rounds, y: errors.map((e) => e / 2) }],
          x: { min: 0, max: Math.max(40, solver.rounds) },
          y: { min: 0, max: 50 },
          unit: "rounds",
        });
        const [ax, ay] = padAt(lab);
        ui.box(ax - 4, ay - 18, PAD + 8, PAD + 22);
        ui.text("wanted: draw here", ax, ay - 5, { size: 10, colour: C.dim });
        ctx.drawImage(pad, ax * ui.u, ay * ui.u, PAD * ui.u, PAD * ui.u);
        ui.hint("draw on the square · Shift rubs out · C clears · drag elsewhere to orbit");
      }, painting ? 30 : 10);
    },
    pointer(event, lab) {
      const [ax, ay] = padAt(lab);
      const u = lab.pixelRatio;
      const x = (event.x / u - ax) / PAD;
      const y = 1 - (event.y / u - ay) / PAD;
      const over = x >= 0 && y >= 0 && x <= 1 && y <= 1;
      if (event.kind === "down" && over) painting = true;
      if (!painting) {
        view.pointer(event);
        return;
      }
      if (event.kind === "up" || event.kind === "leave") {
        painting = false;
        start(lab.params as Params);
        return;
      }
      if (!over) return;
      const rub = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight");
      const r = rub ? 6 : 3.6;
      for (let j = Math.max(0, Math.floor(y * N - r - 1)); j <= Math.min(N - 1, y * N + r + 1); j++) {
        for (let i = Math.max(0, Math.floor(x * N - r - 1)); i <= Math.min(N - 1, x * N + r + 1); i++) {
          const a = Math.max(0, Math.min(1, r - Math.hypot(i + 0.5 - x * N, j + 0.5 - y * N) + 0.5));
          const k = j * N + i;
          image[k] = rub ? Math.min(image[k]!, 1 - a) : Math.max(image[k]!, a);
          const v = Math.pow(0.02 + 0.98 * image[k]!, 1 / 2.2) * 255;
          padPixels.data.set([v, v * 0.98, v * 0.9, 255], ((N - 1 - j) * N + i) * 4);
        }
      }
      pad.getContext("2d")!.putImageData(padPixels, 0, 0);
    },
    key(event, lab) {
      if (event.kind !== "down") return;
      if (event.code === "KeyC") {
        image = new Float32Array(N * N);
        start(lab.params as Params);
      }
      if (event.code === "KeyR") {
        image = picture(named);
        start(lab.params as Params);
      }
    },
  };
}

/** A square grid of vertices with room for normals and colours. */
function grid(n: number): { positions: Float32Array; normals: Float32Array; colours: Float32Array; indices: Uint32Array } {
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j + 1 < n; j++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i;
      indices.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], k);
      k += 6;
    }
  }
  return { positions: new Float32Array(n * n * 3), normals: new Float32Array(n * n * 3), colours: new Float32Array(n * n * 3).fill(1), indices };
}
