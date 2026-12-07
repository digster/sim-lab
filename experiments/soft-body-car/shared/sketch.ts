/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Soft-Body Car sketch shares: the car (model.ts) stepped at
// the chosen physics rate (2000 a second by default, BeamNG's), fed by real
// time and slowed if asked; driven through its run by the scripted driver
// until W A S D take over (Space the handbrake); after a scripted crash it
// waits a moment and starts the run again, and R rebuilds the car at any
// time. Drawn in 3D (view.ts) from a chase camera as its skin, its beams,
// or its beams coloured by the force in them.

import { frameOf } from "./body.ts";
import type { SoftCar, WheelDraw } from "./car.ts";
import { type Controls, Driver, IDLE, keyControls } from "./controls.ts";
import { KERB, POLE, RAMP, RUNS, WALL } from "./course.ts";
import type { V3 } from "./nodebeam.ts";
import type { Params } from "./params.ts";
import { box, cylinder, empty, frame, type Geometry, IDENTITY, quad, View } from "./view.ts";

const DRIVING = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
const PANEL = [300, 150];
/** How long a finished scripted run waits before it starts again (s of simulated time), and a blown-up one (s of real time). */
const AFTER_CRASH = 3;
const AFTER_BLOW_UP = 2.5;
/** The most physics steps in one frame (so a slow frame cannot snowball). */
const MOST_STEPS = 240;

const COLOURS: Record<string, V3> = {
  glass: [0.1, 0.13, 0.17],
  under: [0.07, 0.07, 0.08],
  tread: [0.05, 0.05, 0.055],
  rim: [0.5, 0.52, 0.56],
};

/** The physics rate from its parameter's text ("2000 Hz"). */
function rateOf(value: unknown): number {
  const hz = Number.parseInt(String(value ?? "2000"), 10);
  return Number.isFinite(hz) && hz > 0 ? hz : 2000;
}

/** A beam's colour for the force in it against its bending force: grey at rest, blue squeezed, red stretched; yellow once bent for good. */
function stress(force: number, limit: number, bent: boolean): V3 {
  if (bent) return [1, 0.85, 0.2];
  const s = Math.max(-1, Math.min(1, force / limit));
  const to: V3 = s < 0 ? [0.25, 0.55, 1] : [1, 0.3, 0.2];
  const u = Math.abs(s);
  return [0.45 + (to[0] - 0.45) * u, 0.48 + (to[1] - 0.48) * u, 0.52 + (to[2] - 0.52) * u];
}

/** The fixed scene: the kerb, the ramp, the wall and the pole. */
function course(): Geometry {
  const g = empty();
  box(g, KERB.x, 0, -KERB.halfWidth, KERB.x + KERB.depth, KERB.height, KERB.halfWidth, [0.62, 0.62, 0.6]);
  box(g, WALL.x, 0, -WALL.halfWidth, WALL.x + WALL.thickness, WALL.height, WALL.halfWidth, [0.4, 0.39, 0.37]);
  const [x0, x1, h, w] = [RAMP.x, RAMP.x + RAMP.length, RAMP.height, RAMP.halfWidth];
  const wood: V3 = [0.5, 0.36, 0.22];
  quad(g, [[x0, 0, -w], [x0, 0, w], [x1, h, w], [x1, h, -w]], wood);
  quad(g, [[x1, 0, -w], [x1, h, -w], [x1, h, w], [x1, 0, w]], wood);
  for (const z of [-w, w]) quad(g, [[x0, 0, z], [x1, 0, z], [x1, h, z], [x1, h, z]], wood);
  const pole = cylinder(POLE.radius, POLE.height, [0.85, 0.7, 0.12], [0.85, 0.7, 0.12], 16);
  // Stand the pole up (its axis along y) where it is.
  for (let i = 0; i < pole.positions.length; i += 3) {
    const [x, y, z] = [pole.positions[i]!, pole.positions[i + 1]!, pole.positions[i + 2]!];
    pole.positions[i] = POLE.x + x;
    pole.positions[i + 1] = z + POLE.height / 2;
    pole.positions[i + 2] = POLE.z + y;
    const [nx, ny, nz] = [pole.normals[i]!, pole.normals[i + 1]!, pole.normals[i + 2]!];
    pole.normals[i] = nx;
    pole.normals[i + 1] = nz;
    pole.normals[i + 2] = ny;
  }
  const base = g.positions.length / 3;
  g.positions.push(...pole.positions);
  g.normals.push(...pole.normals);
  g.colours.push(...pole.colours);
  g.indices.push(...pole.indices.map((i) => i + base));
  return g;
}

/** Growable arrays for a stream of vertices. */
class Stream {
  positions: Float32Array<ArrayBuffer> = new Float32Array(3 * 4096);
  normals: Float32Array<ArrayBuffer> = new Float32Array(3 * 4096);
  colours: Float32Array<ArrayBuffer> = new Float32Array(3 * 4096);
  count = 0;

  private room(extra: number): void {
    if (3 * (this.count + extra) <= this.positions.length) return;
    const grow = (a: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
      const b = new Float32Array(a.length * 2);
      b.set(a);
      return b;
    };
    this.positions = grow(this.positions);
    this.normals = grow(this.normals);
    this.colours = grow(this.colours);
  }

  vertex(p: V3, n: V3, c: V3): void {
    this.room(1);
    const k = 3 * this.count++;
    this.positions.set(p, k);
    this.normals.set(n, k);
    this.colours.set(c, k);
  }

  /** A triangle, its normal turned away from `inside`. */
  triangle(a: V3, b: V3, c: V3, colour: V3, inside: V3): void {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const out = (a[0] + b[0] + c[0]) / 3 - inside[0];
    const up = (a[1] + b[1] + c[1]) / 3 - inside[1];
    const side = (a[2] + b[2] + c[2]) / 3 - inside[2];
    if (n[0] * out + n[1] * up + n[2] * side < 0) n = [-n[0], -n[1], -n[2]];
    this.vertex(a, n, colour);
    this.vertex(b, n, colour);
    this.vertex(c, n, colour);
  }
}

export function sketch(make: (params: Params) => SoftCar, label: string, tint: V3) {
  let view: View;
  let car: SoftCar;
  let driver: Driver;
  let manual = false;
  let controls: Controls = IDLE;
  let built = "";
  let eye: V3 | null = null;
  let frames = 0;
  let crashedAt = Number.NaN;
  let blownFor = 0;
  let hz = 2000;
  let slow = 1;
  let mode = "Skin";
  const skin = new Stream();
  const lines = new Stream();

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    car = make(lab.params);
    driver = new Driver(RUNS[String(lab.params.run)] ?? RUNS["Kerb, ramp and wall"]!);
    manual = false;
    controls = IDLE;
    eye = null;
    crashedAt = Number.NaN;
    blownFor = 0;
    hz = rateOf(lab.params.rate);
    slow = typeof lab.params.slow === "number" ? lab.params.slow : 1;
    mode = String(lab.params.view ?? "Skin");
  }

  const at = (i: number): V3 => [car.nb.x[3 * i]!, car.nb.x[3 * i + 1]!, car.nb.x[3 * i + 2]!];

  /** The skin's triangles: the body's faces and the node wheels' treads and sides. */
  function skinOf(centre: V3): void {
    skin.count = 0;
    for (const f of car.body.faces) {
      const [a, b, c, d] = f.q.map(at) as [V3, V3, V3, V3];
      const colour = f.part === "body" ? tint : COLOURS[f.part]!;
      skin.triangle(a, b, c, colour, centre);
      skin.triangle(a, c, d, colour, centre);
    }
    for (const w of car.wheels()) {
      if (w.kind !== "node") continue;
      const wheel = w.wheel;
      const n = wheel.spec.rays;
      const hubs = [at(wheel.hubIn), at(wheel.hubOut)];
      const middle: V3 = [0, 1, 2].map((k) => (hubs[0]![k]! + hubs[1]![k]!) / 2) as V3;
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        const [a, b, c, d] = [wheel.tread[k]!, wheel.tread[j]!, wheel.tread[n + j]!, wheel.tread[n + k]!].map(at) as [V3, V3, V3, V3];
        skin.triangle(a, b, c, COLOURS.tread!, middle);
        skin.triangle(a, c, d, COLOURS.tread!, middle);
        // The sidewalls as fans from each hub node; every fourth darker, so the turning shows.
        const rim: V3 = k % 4 === 0 ? [0.2, 0.21, 0.23] : COLOURS.rim!;
        skin.triangle(hubs[0]!, a, b, rim, middle);
        skin.triangle(hubs[1]!, d, c, rim, middle);
      }
    }
  }

  /** The beams as lines, grey or coloured by the force in them. */
  function linesOf(coloured: boolean): void {
    lines.count = 0;
    const nb = car.nb;
    const zero: V3 = [0, 1, 0];
    for (let i = 0; i < nb.beams; i++) {
      if (nb.broken[i]) continue;
      const limit = Number.isFinite(nb.deform[i]!) ? nb.deform[i]! : 20000;
      const colour: V3 = coloured ? stress(nb.force[i]!, limit, nb.bent(i) > 0.005) : [0.9, 0.92, 0.95];
      lines.vertex(at(nb.a[i]!), zero, colour);
      lines.vertex(at(nb.b[i]!), zero, colour);
    }
  }

  function panel(lab: Lab): void {
    const ctx = view.panelCtx;
    const pr = lab.pixelRatio;
    const W = view.panel.width;
    const H = view.panel.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(16, 19, 26, 0.88)";
    ctx.fillRect(0, 0, W, H);
    const font = (size: number, weight = ""): string => `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
    ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
    ctx.font = font(12, "600");
    ctx.fillText(label, 10 * pr, 18 * pr);
    ctx.font = font(10);
    ctx.fillStyle = "rgba(160, 168, 184, 0.85)";
    const who = manual ? "you drive: W A S D, Space handbrake, R rebuilds" : "scripted run (W A S D to drive, R rebuilds)";
    ctx.fillText(who, 10 * pr, 34 * pr, W - 20 * pr);
    ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
    ctx.font = font(11);
    const state = car.blown ? `it blew up at ${hz} Hz: the step is too long for its stiffest beams` : `${Math.round(car.speed() * 3.6)} km/h, ${hz} steps a second${slow > 1 ? `, 1/${slow} speed` : ""}`;
    ctx.fillText(state, 10 * pr, 54 * pr, W - 20 * pr);
    ctx.font = font(10);
    const lines = [...car.info(), `plastic work ${(car.nb.energy.plastic / 1000).toFixed(1)} kJ, ${car.nb.broken.reduce((s, b) => s + b, 0)} beams broken`];
    lines.forEach((line, i) => ctx.fillText(line, 10 * pr, (72 + i * 15) * pr, W - 20 * pr));
  }

  function drawWheel(w: WheelDraw): void {
    if (w.kind !== "ray") return;
    const z = w.axle;
    const y = w.up;
    const x: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
    // Turn the cylinder about its axle by the wheel's angle.
    const c = Math.cos(-w.angle);
    const s = Math.sin(-w.angle);
    const xr: V3 = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s];
    const yr: V3 = [y[0] * c - x[0] * s, y[1] * c - x[1] * s, y[2] * c - x[2] * s];
    view.draw("wheel", frame(xr, yr, z, w.centre), 0);
  }

  return {
    setup(lab: Lab): void {
      view = new View(lab, Math.round(PANEL[0]! * lab.pixelRatio), Math.round(PANEL[1]! * lab.pixelRatio));
      const ground = empty();
      quad(ground, [[-80, 0, -140], [-80, 0, 100], [280, 0, 100], [280, 0, -140]], [1, 1, 1]);
      view.mesh("ground", ground);
      view.mesh("course", course());
      view.mesh("wheel", cylinder(0.31, 0.2, COLOURS.tread!, COLOURS.rim!));
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      const delta = Math.min(lab.delta, 0.05);
      const dt = 1 / hz;
      if (car.blown) {
        blownFor += delta;
        if (blownFor > AFTER_BLOW_UP) build(lab);
      } else {
        const steps = Math.min(MOST_STEPS, Math.max(1, Math.round(delta / slow / dt)));
        for (let i = 0; i < steps && !car.blown; i++) {
          const f = frameOf(car.nb, car.body);
          const speed = car.speed();
          controls = manual ? keyControls(lab.keys, controls, dt, speed) : driver.controls(dt, f.centre, f.forward, speed, car.crashed(), car.grounded() === 0);
          car.step(dt, controls);
          if (!manual && car.crashed() && Number.isNaN(crashedAt)) crashedAt = car.time;
        }
        if (!manual && !Number.isNaN(crashedAt) && car.time - crashedAt > AFTER_CRASH) {
          build(lab);
          return;
        }
      }
      // The camera: out to the car's left and a little behind, following it
      // smoothly (so a crash's crumpled front shows as well as the drive).
      const f = frameOf(car.nb, car.body);
      const centre = car.blown ? (eye ?? f.centre) : f.centre;
      const flat = Math.hypot(f.forward[0], f.forward[2]) || 1;
      const fx = f.forward[0] / flat;
      const fz = f.forward[2] / flat;
      const want: V3 = [centre[0] - 3.5 * fx + 7 * fz, centre[1] + 2.2, centre[2] - 3.5 * fz - 7 * fx];
      if (Number.isFinite(want[0]) && Number.isFinite(want[1]) && Number.isFinite(want[2])) eye = eye ? [eye[0] + (want[0] - eye[0]) * 0.1, eye[1] + (want[1] - eye[1]) * 0.1, eye[2] + (want[2] - eye[2]) * 0.1] : want;
      const look: V3 = Number.isFinite(centre[0]) ? [centre[0] + 0.8 * fx, centre[1] + 0.1, centre[2] + 0.8 * fz] : [0, 0, 0];
      view.begin(lab, eye ?? [0, 3, -8], look);
      view.draw("ground", IDENTITY, 2);
      view.draw("course", IDENTITY, 0);
      if (!car.blown) {
        if (mode === "Skin") {
          skinOf(f.centre);
          view.stream("stream:skin", skin.positions, skin.normals, skin.colours, skin.count);
          view.draw("stream:skin", IDENTITY, 0);
        } else {
          linesOf(mode === "Stress");
          view.stream("stream:lines", lines.positions, lines.normals, lines.colours, lines.count);
          view.draw("stream:lines", IDENTITY, 1);
        }
        for (const w of car.wheels()) drawWheel(w);
      }
      frames++;
      const fresh = frames % 4 === 1;
      if (fresh) panel(lab);
      view.showPanel(lab, 12 * lab.pixelRatio, 12 * lab.pixelRatio, fresh);
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else if (DRIVING.has(event.code)) manual = true;
    },
  };
}
