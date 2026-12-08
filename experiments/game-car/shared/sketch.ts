/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Game Car Physics sketch shares: the car (model.ts) stepped
// at 1 ms on the circuit (terrain.ts), driven round it by the scripted
// driver until W A S D take over (Space the handbrake), R putting it back
// at the start; the world drawn in 3D (view.ts) from a chase camera, with a
// panel of what the car is doing.

import { CAR, type Car3D, type Controls, Driver, keyControls, SHELL } from "./car.ts";
import { rotate, type V3 } from "./math.ts";
import type { Params } from "./params.ts";
import { along, CIRCUIT, DETAIL, height, KERB, LAP, locate, RAMP, STRAIGHT } from "./terrain.ts";
import { box, frame, type Geometry, View, wheel } from "./view.ts";

const STEP = 0.001;
const DRIVING = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
const PANEL = [270, 128];

/** Where each start puts the car (m along the lap). */
const STARTS: Record<string, number> = {
  Lap: 0,
  "The ramp": RAMP.start - 60,
  "The kerb": KERB.start - 40 + LAP,
  "Banked end": STRAIGHT / 2 - 15,
};

/** The detailed ground as a grid every metre, sunk under the circuit so the finer ribbon shows there. */
function groundMesh(): Geometry {
  const g: Geometry = { positions: [], normals: [], road: [], indices: [] };
  const [x0, x1, z0, z1] = [-DETAIL.x, DETAIL.x, -DETAIL.z, DETAIL.z];
  const nx = x1 - x0 + 1;
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const { d } = locate(x, z);
      g.positions.push(x, height(x, z) - (Math.abs(d) < 8.5 ? 0.3 : 0), z);
      g.normals.push(0, 1, 0);
      g.road!.push(0, 99);
    }
  }
  for (let j = 0; j < z1 - z0; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      g.indices.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  return g;
}

/**
 * The plain round the detailed ground, out to 5 km: four flat rectangles at
 * height 0 meeting the grid's edge (where the hills have faded to nothing),
 * so a car driven off into the distance stays on drawn ground.
 */
function plainMesh(): Geometry {
  const g: Geometry = { positions: [], normals: [], road: [], indices: [] };
  const far = 5000;
  const { x, z } = DETAIL;
  for (const [ax, az, bx, bz] of [
    [-far, -far, far, -z],
    [-far, z, far, far],
    [-far, -z, -x, z],
    [x, -z, far, z],
  ] as const) {
    const base = g.positions.length / 3;
    g.positions.push(ax, 0, az, bx, 0, az, ax, 0, bz, bx, 0, bz);
    for (let k = 0; k < 4; k++) {
      g.normals.push(0, 1, 0);
      g.road!.push(0, 99);
    }
    g.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return g;
}

/** The circuit as a ribbon every 0.25 m along it, across to 8 m either side. */
function roadMesh(): Geometry {
  const across = [-8, -6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6, 8];
  const g: Geometry = { positions: [], normals: [], road: [], indices: [] };
  const rows = Math.ceil(LAP / 0.25) + 1;
  for (let k = 0; k < rows; k++) {
    const s = Math.min(LAP, k * 0.25);
    const c = along(s);
    const rx = Math.sin(c.heading);
    const rz = Math.cos(c.heading);
    for (const d of across) {
      const x = c.x + rx * d;
      const z = c.z + rz * d;
      g.positions.push(x, height(x, z) + 0.005, z);
      g.normals.push(0, 1, 0);
      g.road!.push(s, d);
    }
    if (k > 0) {
      const a = (k - 1) * across.length;
      const b = k * across.length;
      for (let i = 0; i < across.length - 1; i++) g.indices.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1);
    }
  }
  return g;
}

/** Shades the ground's normals from its heights (one pass over a mesh). */
function shade(g: Geometry): Geometry {
  for (let i = 0; i < g.positions.length; i += 3) {
    const x = g.positions[i]!;
    const z = g.positions[i + 2]!;
    const e = 0.5;
    const hx = (height(x + e, z) - height(x - e, z)) / (2 * e);
    const hz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    const l = Math.hypot(hx, 1, hz);
    g.normals[i] = -hx / l;
    g.normals[i + 1] = 1 / l;
    g.normals[i + 2] = -hz / l;
  }
  return g;
}

export function sketch(make: (params: Params) => Car3D, label: string, tint: [number, number, number]) {
  let view: View;
  let car: Car3D;
  let driver = new Driver();
  let manual = false;
  let controls: Controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  let built = "";
  let eye: V3 | null = null;
  let frames = 0;
  let time = 0;
  let laps = 0;
  let lapStart = 0;
  let lastAlong = 0;
  let lapTime: number | null = null;

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    car = make(lab.params);
    const s = STARTS[String(lab.params.start)] ?? 0;
    const p = along(s);
    car.reset(p.x, p.z, p.heading, 14, CIRCUIT);
    driver = new Driver();
    manual = false;
    controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    eye = null;
    time = 0;
    laps = 0;
    lapStart = 0;
    lastAlong = s;
    lapTime = null;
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
    ctx.fillText(manual ? "you drive: W A S D, Space handbrake, R resets" : "scripted lap (W A S D to drive)", 10 * pr, 34 * pr, W - 20 * pr);
    ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
    ctx.font = font(11);
    ctx.fillText(`${Math.round(car.speed() * 3.6)} km/h${lapTime !== null ? `, last lap ${lapTime.toFixed(1)} s` : ""}`, 10 * pr, 54 * pr);
    ctx.font = font(10);
    car.info().forEach((line, i) => ctx.fillText(line, 10 * pr, (72 + i * 15) * pr, W - 20 * pr));
  }

  return {
    setup(lab: Lab): void {
      view = new View(lab, Math.round(PANEL[0]! * lab.pixelRatio), Math.round(PANEL[1]! * lab.pixelRatio));
      view.mesh("ground", shade(groundMesh()));
      view.mesh("plain", plainMesh());
      view.mesh("road", shade(roadMesh()));
      view.mesh("body", box(...SHELL.cabin, box(...SHELL.body)));
      view.mesh("wheel", wheel(CAR.radius, CAR.width));
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
      for (let i = 0; i < steps; i++) {
        const { x } = car.pose();
        controls = manual ? keyControls(lab.keys, controls, STEP) : driver.controls(STEP, x[0], x[2], car.heading(), car.speed());
        car.step(STEP, controls, CIRCUIT);
        time += STEP;
        // Laps: crossing the start line forwards.
        const s = locate(car.pose().x[0], car.pose().x[2]).s;
        if (lastAlong > LAP - 20 && s < 20) {
          laps++;
          if (laps > 1) lapTime = time - lapStart;
          lapStart = time;
        }
        lastAlong = s;
      }
      const { x, q } = car.pose();
      if (!x.every(Number.isFinite)) {
        build(lab);
        return;
      }
      const f = rotate(q, [1, 0, 0]);
      const flat = Math.hypot(f[0], f[2]) || 1;
      const want: V3 = [x[0] - (9 * f[0]) / flat, x[1] + 3.4, x[2] - (9 * f[2]) / flat];
      eye = eye ? [eye[0] + (want[0] - eye[0]) * 0.1, eye[1] + (want[1] - eye[1]) * 0.1, eye[2] + (want[2] - eye[2]) * 0.1] : want;
      view.begin(lab, eye, [x[0] + (3 * f[0]) / flat, x[1] + 0.4, x[2] + (3 * f[2]) / flat]);
      view.draw("ground", frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]), 2, [0, 0, 0]);
      view.draw("plain", frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]), 2, [0, 0, 0]);
      view.draw("road", frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]), 1, [0, 0, 0]);
      view.draw("body", frame(rotate(q, [1, 0, 0]), rotate(q, [0, 1, 0]), rotate(q, [0, 0, 1]), x), 0, tint);
      for (const w of car.wheels()) {
        const shade = Math.min(1, w.slip);
        view.draw("wheel", frame(rotate(w.q, [1, 0, 0]), rotate(w.q, [0, 1, 0]), rotate(w.q, [0, 0, 1]), w.x), 0, [0.06 + 0.5 * shade, 0.06, 0.07]);
      }
      frames++;
      const fresh = frames % 4 === 1;
      if (fresh) panel(lab);
      view.showPanel(lab, 12 * lab.pixelRatio, 12 * lab.pixelRatio, 1, fresh);
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else if (DRIVING.has(event.code)) manual = true;
    },
  };
}
