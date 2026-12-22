/// <reference path="../../../sdk/web/simlab.d.ts" />
// Car in the Tunnel: air round a car in three dimensions, by lattice
// Boltzmann on the graphics card, with the car weighed on every frame: how
// hard the air drags it back and lifts it. Change the rear wing, the gap
// under the car or the car in front, and watch the numbers follow.

import { C, clamp, num, type Params, Ui } from "../shared/kit.ts";
import { type V3, View3 } from "../shared/view3.ts";
import { SIZES, WIND } from "./lattice.ts";
import { BODY_FS, BODY_VS, DOT_FS, DOT_VS, DRIFT_FS, FORCE_FS, FULL_VS, SLICE_FS, SLICE_VS, STEP_FS, SUM_FS } from "./shaders.ts";
import { distance, type Model, surface } from "./shapes.ts";

/** The car's length, as a share of the tunnel's. */
const SHARE = 0.36;
/** With a car in front the tunnel is this much longer, so that the wakes have room before the outlet. */
const LONGER = 4 / 3;
const DOTS = 160;
const RAKE: [number, number] = [8, 11];

interface Target {
  buffer: WebGLFramebuffer;
  textures: WebGLTexture[];
  w: number;
  h: number;
}
let view: View3;
let gl: WebGL2RenderingContext;
let programs: Record<"step" | "force" | "sum" | "drift" | "dot" | "body" | "slice", WebGLProgram>;
let full: WebGLVertexArrayObject;
let pane: WebGLVertexArrayObject;
let empty: WebGLVertexArrayObject;
let body: { vao: WebGLVertexArrayObject; count: number } | null = null;
let air: [Target, Target] | null = null;
let latest = 0;
let dots: [Target, Target];
let sums: Target[] = [];
let solid: WebGLTexture | null = null;
let cells: [number, number, number] = [1, 1, 1];
let tiles: [number, number] = [1, 1];
let size = "";
let shaped = "";
let flow = "";
let steps = 0;
let fresh = true;
/** Shadow of the car on a wall across the wind (cells): what its coefficients are measured against. */
let area = 1;
let scale = 1;
let origin: V3 = [0, 0, 0];
let ahead = 0;
const history = { t: [] as number[], drag: [] as number[], lift: [] as number[] };
let settled = { drag: 0, lift: 0 };
let logged = 0;
let reading: { sync: WebGLSync; buffer: WebGLBuffer; count: number; at: number } | null = null;

function target(w: number, h: number, count: number): Target {
  const textures = Array.from({ length: count }, () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  });
  const buffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  return { buffer, textures, w, h };
}
function drop(t: Target): void {
  t.textures.forEach((q) => gl.deleteTexture(q));
  gl.deleteFramebuffer(t.buffer);
}
function flat(data: number[]): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return vao;
}

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0.62, 0.2, 0], distance: 2.25, yaw: 28, pitch: 16, fov: 40 });
  view.reach = 3;
  gl = view.gl;
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This GPU cannot draw into 32-bit float textures");
  programs = {
    step: view.program(FULL_VS, STEP_FS),
    force: view.program(FULL_VS, FORCE_FS),
    sum: view.program(FULL_VS, SUM_FS),
    drift: view.program(FULL_VS, DRIFT_FS),
    dot: view.program(DOT_VS, DOT_FS),
    body: view.program(BODY_VS, BODY_FS),
    slice: view.program(SLICE_VS, SLICE_FS),
  };
  full = flat([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  pane = flat([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  empty = gl.createVertexArray()!;
  dots = [target(DOTS, DOTS, 1), target(DOTS, DOTS, 1)];
}

/** Makes the air's textures for a fineness. */
function tunnel(name: string, two: boolean): void {
  size = `${name} ${two}`;
  const s = SIZES[name] ?? SIZES.Medium!;
  cells = [Math.round(s.n[0] * (two ? LONGER : 1)), s.n[1], s.n[2]];
  tiles = s.tiles;
  const w = cells[0] * tiles[0];
  const h = cells[1] * tiles[1];
  air?.forEach(drop);
  sums.forEach(drop);
  air = [target(w, h, 3), target(w, h, 3)];
  // The force on every cell, then its sums over blocks until a handful are left.
  sums = [target(w, h, 1)];
  let [a, b] = [w, h];
  while (a > 8 || b > 8) {
    a = Math.ceil(a / 8);
    b = Math.ceil(b / 8);
    sums.push(target(a, b, 1));
  }
  scale = s.n[0] * SHARE;
  shaped = "";
  latest = 0;
}

/** Puts the car (and the one in front) into the cells, and makes the mesh that is drawn. */
function place(params: Params): void {
  const m: Model = { shape: String(params.shape), ride: num(params, "ride", 0.055), wing: num(params, "wing", 12), lift: params.spoiler === false ? 0 : num(params, "lift", 0.07), attack: num(params, "attack", 8) };
  const gap = num(params, "gap", 0);
  ahead = gap > 0 ? 1 + gap : 0;
  origin = [scale * (gap > 0 ? 0.2 + ahead : 0.2 / SHARE), 0, cells[2] / 2];
  const w = cells[0] * tiles[0];
  const data = new Uint8Array(w * cells[1] * tiles[1]);
  const shadow = new Uint8Array(cells[1] * cells[2]);
  for (let k = 0; k < cells[2]; k++) {
    const z = (k + 0.5 - origin[2]) / scale;
    if (Math.abs(z) > 0.6) continue;
    const at = Math.floor(k / tiles[0]) * cells[1] * w + (k % tiles[0]) * cells[0];
    for (let j = 0; j < cells[1]; j++) {
      const y = (j + 0.5) / scale;
      if (y > 0.75) break;
      for (let i = 0; i < cells[0]; i++) {
        const x = (i + 0.5 - origin[0]) / scale;
        if (x > -0.1 && x < 1.1 && distance(m, x, y, z) < 0) {
          data[at + j * w + i] = 1;
          shadow[j * cells[2] + k] = 1;
        } else if (ahead && x + ahead > -0.1 && x + ahead < 1.1 && distance(m, x + ahead, y, z) < 0) data[at + j * w + i] = 2;
      }
    }
  }
  area = Math.max(1, shadow.reduce((a, b) => a + b, 0));
  if (m.shape === "Wing") area = 0.5 * 0.84 * scale * scale; // a wing's coefficients go by its plan
  if (solid) gl.deleteTexture(solid);
  solid = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, solid);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, w, cells[1] * tiles[1], 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

  const mesh = surface((x, y, z) => distance(m, x, y, z), [-0.05, -0.02, -0.5], [1.08, 0.62, 0.5], 0.0125);
  if (body) gl.deleteVertexArray(body.vao);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  [mesh.positions, mesh.normals].forEach((d, i) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  body = { vao, count: mesh.indices.length };
}

function bind(p: WebGLProgram): void {
  gl.useProgram(p);
  const U = (n: string): WebGLUniformLocation | null => view.uniform(p, n);
  air![latest]!.textures.forEach((t, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(U(`s${i}`), i);
  });
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, solid);
  gl.uniform1i(U("solid"), 3);
  gl.uniform3iv(U("cells"), cells);
  gl.uniform2iv(U("tiles"), tiles);
  gl.uniform1f(U("wind"), WIND);
  gl.uniform1f(U("scale"), scale);
  gl.uniform3fv(U("origin"), origin);
}
const triangle = (): void => {
  gl.bindVertexArray(full);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
};

function stepAir(params: Params, count: number): void {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  // The car's length times the wind over the air's thickness is the Reynolds number.
  const nu = (WIND * scale) / num(params, "reynolds", 8000);
  for (let i = 0; i < count; i++) {
    bind(programs.step);
    const to = air![1 - latest]!;
    gl.uniform1f(view.uniform(programs.step, "tau"), 0.5 + 3 * nu);
    gl.uniform1f(view.uniform(programs.step, "belt"), params.belt === false ? 0 : WIND);
    gl.uniform1i(view.uniform(programs.step, "start"), fresh ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.buffer);
    gl.viewport(0, 0, to.w, to.h);
    triangle();
    latest = 1 - latest;
    fresh = false;
    steps++;
  }
}

/** Adds up the push on the car on the GPU, and fetches the total without waiting for it. */
function weigh(): void {
  if (reading) {
    const state = gl.clientWaitSync(reading.sync, 0, 0);
    if (state !== gl.ALREADY_SIGNALED && state !== gl.CONDITION_SATISFIED) return;
    const data = new Float32Array(reading.count * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, reading.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(reading.buffer);
    gl.deleteSync(reading.sync);
    const f = [0, 0, 0];
    for (let i = 0; i < data.length; i++) if (i % 4 < 3) f[i % 4] = f[i % 4]! + data[i]!;
    const q = 0.5 * WIND * WIND * area;
    const at = reading.at;
    reading = null;
    // Time in the lengths of the car that the wind has gone.
    const t = (at * WIND) / scale;
    if (at > 20 && Number.isFinite(f[0]!)) {
      history.t.push(t);
      history.drag.push(f[0]! / q);
      history.lift.push(f[1]! / q);
      const n = Math.max(1, Math.round(history.t.length * 0.4));
      const mean = (a: number[]): number => a.slice(-n).reduce((x, y) => x + y, 0) / n;
      settled = { drag: mean(history.drag), lift: mean(history.lift) };
      if (Math.floor(t / 2) > Math.floor(logged / 2)) {
        logged = t;
        console.log(`tunnel: after ${t.toFixed(1)} car lengths of wind, drag ${settled.drag.toFixed(3)}, lift ${settled.lift.toFixed(3)}`);
      }
      if (history.t.length > 1200) for (const k of ["t", "drag", "lift"] as const) history[k] = history[k].filter((_, i) => i % 2 === 1);
    }
    return;
  }
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  bind(programs.force);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sums[0]!.buffer);
  gl.viewport(0, 0, sums[0]!.w, sums[0]!.h);
  triangle();
  gl.useProgram(programs.sum);
  for (let i = 1; i < sums.length; i++) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sums[i - 1]!.textures[0]!);
    gl.uniform1i(view.uniform(programs.sum, "source"), 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sums[i]!.buffer);
    gl.viewport(0, 0, sums[i]!.w, sums[i]!.h);
    triangle();
  }
  const last = sums[sums.length - 1]!;
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, last.w * last.h * 16, gl.STREAM_READ);
  gl.readPixels(0, 0, last.w, last.h, gl.RGBA, gl.FLOAT, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  reading = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!, buffer, count: last.w * last.h, at: steps };
  gl.flush();
}

function drift(count: number, start: boolean): void {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  bind(programs.drift);
  const U = (n: string): WebGLUniformLocation | null => view.uniform(programs.drift, n);
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, dots[0].textures[0]!);
  gl.uniform1i(U("dots"), 4);
  gl.uniform2iv(U("nozzles"), RAKE);
  // A rake of nozzles across the car's front, from the road to above its roof.
  const high = 0.44 * scale;
  const wide = 0.46 * scale;
  gl.uniform4f(U("rake"), 0.018 * scale, cells[2] / 2 - wide / 2 + 0.3, high / (RAKE[0] - 1), wide / (RAKE[1] - 1));
  gl.uniform1f(U("steps"), count);
  gl.uniform1f(U("life"), (cells[0] / WIND) * 1.15);
  gl.uniform1i(U("start"), start ? 1 : 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dots[1].buffer);
  gl.viewport(0, 0, DOTS, DOTS);
  triangle();
  dots = [dots[1], dots[0]];
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const two = num(params, "gap", 0) > 0;
  if (size !== `${String(params.cells)} ${two}`) tunnel(String(params.cells), two);
  const shape = JSON.stringify([size, params.shape, params.ride, params.wing, params.spoiler, params.lift, params.attack, params.gap]);
  if (shape !== shaped) {
    // A new shape goes into the air that is there; only a new tunnel starts it afresh.
    const first = shaped === "";
    shaped = shape;
    place(params);
    if (first) {
      fresh = true;
      steps = 0;
      logged = 0;
      stepAir(params, 1);
      drift(1, true);
    }
    history.t.length = history.drag.length = history.lift.length = 0;
  }
  const f = JSON.stringify([params.reynolds, params.belt]);
  if (f !== flow) {
    flow = f;
    history.t.length = history.drag.length = history.lift.length = 0;
  }
  const count = Math.round(num(params, "speed", 6));
  if (count > 0 && lab.delta > 0) {
    stepAir(params, count);
    drift(count, false);
    weigh();
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  view.begin(lab);
  view.floor(0);
  view.end(lab);
  gl.viewport(0, 0, lab.width, lab.height);
  gl.enable(gl.DEPTH_TEST);
  const look = (p: WebGLProgram): void => {
    bind(p);
    gl.uniformMatrix4fv(view.uniform(p, "viewProjection"), false, view.viewProjection);
    gl.uniform3fv(view.uniform(p, "eye"), view.eye);
  };
  look(programs.body);
  gl.bindVertexArray(body!.vao);
  for (const [offset, painted] of [[0, 1], [-ahead, 0]] as const) {
    if (!painted && !ahead) continue;
    gl.uniform3f(view.uniform(programs.body, "offset"), offset, 0, 0);
    gl.uniform1i(view.uniform(programs.body, "painted"), painted);
    gl.drawElements(gl.TRIANGLES, body!.count, gl.UNSIGNED_INT, 0);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  const show = ["Smoke", "Speed", "Pressure", "Spin"].indexOf(String(params.show));
  if (show > 0) {
    look(programs.slice);
    gl.uniform1i(view.uniform(programs.slice, "show"), show);
    gl.bindVertexArray(pane);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } else {
    look(programs.dot);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, dots[0].textures[0]!);
    gl.uniform1i(view.uniform(programs.dot, "dots"), 4);
    gl.uniform1f(view.uniform(programs.dot, "pixels"), lab.height / (2 * Math.tan((20 * Math.PI) / 180)));
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.POINTS, 0, DOTS * DOTS);
  }
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const down = settled.lift < 0;
    const time = history.t.length ? history.t[history.t.length - 1]! - history.t[0]! : 0;
    const ready = time > 4;
    ui.panel(10, 10, 212, "Car in the Tunnel", `${String(params.shape).toLowerCase()}, ${(cells[0] * cells[1] * cells[2]).toLocaleString("en-GB")} cells`, [
      ["drag coefficient", history.t.length ? settled.drag.toFixed(2) : "–"],
      [down ? "downforce coefficient" : "lift coefficient", history.t.length ? Math.abs(settled.lift).toFixed(2) : "–"],
      ["wind has gone", `${((steps * WIND) / scale).toFixed(1)} car lengths`],
      [ready ? "steady enough to read" : "settling…", ready ? "" : `${clamp((time / 4) * 100, 0, 99).toFixed(0)}%`],
    ]);
    const w = 214;
    const all = [...history.drag.slice(8), ...history.lift.slice(8), 0];
    const lo = Math.max(-3, Math.min(...all));
    const hi = Math.min(4, Math.max(0.5, ...all));
    ui.chart(ui.w - w - 10, 10, w, 132, {
      title: "Push of the air (coefficients)",
      series: [
        { name: "drag", colour: C.orange, x: history.t, y: history.drag },
        { name: "lift", colour: C.blue, x: history.t, y: history.lift },
      ],
      x: { min: history.t[0] ?? 0, max: Math.max((history.t[0] ?? 0) + 3, history.t[history.t.length - 1] ?? 0) },
      y: { min: lo * 1.1, max: hi * 1.1 },
      unit: "lengths",
    });
    if (show === 0 || show === 1) ui.legend(12, ui.h - 24, [["slow", "#29388c"], ["as the wind", "#d9cf55"], ["faster", "#f25c33"]]);
    else ui.legend(12, ui.h - 24, show === 2 ? [["sucked", "#2973ff"], ["pushed", "#ff5438"]] : [["spins one way", "#2973ff"], ["the other", "#ff5438"]]);
    ui.hint("drag to look · scroll to go nearer · the car is coloured by pressure: red pushed, blue sucked");
  }, 8);
}

export function pointer(event: LabPointerEvent): void {
  view.pointer(event);
}

export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") size = "";
}
