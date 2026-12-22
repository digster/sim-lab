/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Destruction sketch shares: a panel in its frame, a ball
// fired at it, time slowed while the ball goes through, and what it cost.
// Click the panel to fire another ball there; drag to orbit; R starts over.

import { C, num, type Params, Ui } from "./kit.ts";
import { BAR, HEIGHT, MIDDLE, setup, WIDTH } from "./materials.ts";
import { fire, type Model } from "./model.ts";
import { Soup } from "./paint.ts";
import { ends } from "./steel.ts";
import { box, cylinder, dotAt, rod, sphere, type V3, View3 } from "./view3.ts";

/** The clock runs at 1/slow until this long after firing (s), then eases to at most 1/4 of real time; the show starts again after REPLAY s of real time. */
const CLOSE_UP = 0.06;
const REPLAY = 14;

export function sketch(title: string, make: (params: Params, aim: [number, number]) => Model): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent) => void;
} {
  let view: View3;
  let model: Model;
  let built = "";
  let aim: [number, number] = [0.15, 1.1];
  let clock = 0; // simulated seconds since the ball was fired
  let real = 0;
  let before = 0;
  let touched = false;
  let owed = 0;
  let press: { x: number; y: number } | null = null;
  const soup = new Soup();
  const rods = new Float32Array(16 * 400);
  const one = new Float32Array(16);

  function build(params: Params): void {
    built = JSON.stringify(params);
    model = make(params, aim);
    shoot(params);
  }
  function shoot(params: Params): void {
    fire(model.ball, setup(params).speed, [aim[0], aim[1], setup(params).material.thickness / 2], 0.45);
    before = model.ball.energy();
    clock = 0;
    real = 0;
    owed = 0;
  }

  return {
    setup(lab) {
      view = new View3(lab, { target: [0, 0.8, -0.2], distance: 4.6, yaw: 38, pitch: 14 });
      view.reach = 3.2;
      const w = WIDTH / 2;
      const t = 0.07;
      const lo = MIDDLE - HEIGHT / 2;
      const hi = MIDDLE + HEIGHT / 2;
      view.mesh("level", box([-w - t, 0, -0.08], [w + t, t, 0.08]));
      view.mesh("upright", box([-t / 2, 0, -0.08], [t / 2, hi + t, 0.08]));
      view.mesh("ball", sphere(28));
      view.mesh("rod", cylinder(1, 1, 8));
      view.mesh("plinth", box([-w - t, 0, -0.08], [w + t, lo - t, 0.08]));
      build({ ...lab.params });
    },
    draw(lab) {
      const params = lab.params as Params;
      const { slow: _slow, show: _show, ...rest } = params;
      const { slow: _s, show: _h, ...was } = JSON.parse(built) as Params;
      if (JSON.stringify(rest) !== JSON.stringify(was)) build({ ...params });
      const slow = Math.max(1, num(params, "slow", 15));
      real += lab.delta;
      if (!touched && real > REPLAY) build({ ...params });
      const ease = Math.min(1, Math.max(0, (clock - CLOSE_UP) / 0.12));
      const rate = 1 / (slow + (Math.min(slow, 4) - slow) * ease);
      owed += Math.min(lab.delta, 1 / 30) * rate;
      const started = performance.now();
      while (owed >= model.dt) {
        model.step();
        owed -= model.dt;
        clock += model.dt;
        if (performance.now() - started > 14) {
          owed = 0; // a slow machine shows slower motion, not a stall
          break;
        }
      }

      const s = setup(params);
      const m = s.material;
      view.begin(lab);
      view.floor(0);
      const w = WIDTH / 2;
      const held = !String(params.held).startsWith("Foot");
      const frame = { tint: [0.24, 0.26, 0.31], gloss: 0.3 };
      const lo = MIDDLE - HEIGHT / 2;
      const at = (x: number, y: number): Float32Array => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, 0, 1]);
      view.draw("level", frame, at(0, lo - 0.07));
      view.draw("plinth", { tint: [0.17, 0.18, 0.22] });
      if (held) {
        view.draw("level", frame, at(0, MIDDLE + HEIGHT / 2));
        view.draw("upright", frame, at(-w - 0.035, 0));
        view.draw("upright", frame, at(w + 0.035, 0));
      }
      soup.clear();
      const strain = String(params.show) === "Stress";
      model.paint(soup, strain);
      view.mesh("panel", soup, soup.count);
      view.draw("panel", { alpha: strain ? 1 : m.alpha, gloss: m.gloss, shadow: m.alpha >= 1 });
      dotAt(one, 0, model.ball.x, model.ball.radius, [0.32, 0.33, 0.37]);
      view.instances("ball", one, 1, { gloss: 1 });
      if (model.steel?.length) {
        // Bars show where they cross an open crack: drawn between the two sides, a little into each.
        let n = 0;
        for (const tie of model.steel) {
          if (tie.snapped || n >= 400) continue;
          const [a, b] = ends(tie) as [V3, V3];
          const gap = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          if (gap > 0.004) rod(rods, n++, a, b, BAR.radius, [0.55, 0.33, 0.2]);
        }
        view.instances("rod", rods, n, { gloss: 0.8 });
      }
      view.end(lab);
      const energy = model.ball.energy();
      const speed = Math.hypot(...(model.ball.v as V3));
      view.overlay(lab, (ctx) => {
        const ui = new Ui(ctx, lab);
        ui.panel(10, 10, 236, title, `${m.name.toLowerCase()}, ${s.mass} kg ball at ${s.speed} m/s`, [
          ["ball now", `${speed.toFixed(1)} m/s`],
          ["energy the panel took", `${Math.round(Math.max(0, before - energy))} of ${Math.round(before)} J`],
          ["loose pieces", String(model.loose())],
          ["new crack", `${model.cracked().toFixed(2)} m²`],
          ...model.notes(),
        ]);
        ui.text(`1/${Math.round(1 / rate)} speed · ${(clock * 1000).toFixed(0)} ms`, ui.w - 12, 22, { size: 11, align: "right", colour: C.dim });
        ui.hint("click the panel to fire there · drag to orbit · R starts over");
      });
    },
    pointer(event, lab) {
      if (event.kind === "down") press = { x: event.x, y: event.y };
      if (event.kind === "up" && press && Math.hypot(event.x - press.x, event.y - press.y) < 5 * lab.pixelRatio) {
        // A click: where its ray meets the panel's plane.
        const { from, dir } = view.ray(lab, event.x, event.y);
        const t = -from[2] / dir[2];
        const x = from[0] + dir[0] * t;
        const y = from[1] + dir[1] * t;
        if (Math.abs(x) < WIDTH / 2 && Math.abs(y - MIDDLE) < HEIGHT / 2) {
          aim = [x, y];
          touched = true;
          if (model.loose() === 0) build({ ...lab.params });
          else shoot(lab.params as Params);
        }
      }
      if (event.kind === "up" || event.kind === "leave") press = null;
      view.pointer(event);
    },
    key(event) {
      if (event.kind === "down" && event.code === "KeyR") {
        touched = false;
        real = REPLAY + 1;
      }
    },
  };
}
