/// <reference path="../../../sdk/web/simlab.d.ts" />
// GPU Ocean: a sea in the wind, on the graphics card. Every frame the waves
// of two tiles are turned to their phase, transformed into heights, slopes
// and sideways motion (16 passes each), and drawn as rings of triangles
// round the camera, which can go under. Crates, buoys and a boat float on
// the same waves. Drag to look, scroll to move away, drag a floating thing
// to pull it about, click the water to drop a crate.

import { num, type Params, Ui } from "../shared/kit.ts";
import { box, cylinder, type Geometry, sphere, type V3, View3 } from "../shared/view3.ts";
import { Float, jostle, type Kind } from "./floats.ts";
import { ASSEMBLE_FS, BACK_FS, BACK_VS, EVOLVE_FS, FFT_FS, FULL_VS, THING_FS, THING_VS, WATER_FS, WATER_VS } from "./shaders.ts";
import { amplitudes, type Sea, significant, SIZE, Swell, TILES } from "./spectrum.ts";

const RINGS = 230;
const SPOKES = 300;
const STEP = 1 / 90;
/** Which way the sun stands: ahead of the first view and to its right. */
const BEARING = -1.75;

interface Target {
  buffer: WebGLFramebuffer;
  textures: WebGLTexture[];
}
interface Tile {
  start: WebGLTexture;
  work: [Target, Target];
  done: [Target, Target];
  /** Which of `done` is the latest. */
  latest: number;
}

let view: View3;
let gl: WebGL2RenderingContext;
let programs: Record<"evolve" | "fft" | "assemble" | "back" | "water" | "thing", WebGLProgram>;
let tiles: Tile[] = [];
let full: WebGLVertexArrayObject;
let rings: { vao: WebGLVertexArrayObject; count: number };
const meshes = new Map<Kind, { vao: WebGLVertexArrayObject; count: number }>();
let swell: Swell;
let sea: Sea = { wind: 0, heading: 0, fetch: 0, seed: 0 };
let floats: Float[] = [];
let clock = 20;
let owed = 0;
let held: { body: Float; far: number } | null = null;
let press: { x: number; y: number } | null = null;
let diving: boolean | null = null;

function texture(kind: "wave" | "field", data: Float32Array | null = null): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (kind === "wave") {
    const rgba = data && new Float32Array(SIZE * SIZE * 4);
    if (rgba) for (let i = 0; i < SIZE * SIZE; i++) rgba.set([data![i * 2]!, data![i * 2 + 1]!], i * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIZE, SIZE, 0, gl.RGBA, gl.FLOAT, rgba);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  } else {
    gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA16F, SIZE, SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  return t;
}
function pair(kind: "wave" | "field"): Target {
  const textures = [texture(kind), texture(kind)];
  const buffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { buffer, textures };
}
function geometry(position: Float32Array, normal: Float32Array | null, tint: Float32Array | null, indices: Uint32Array): { vao: WebGLVertexArrayObject; count: number } {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  [position, normal, tint].forEach((data, at) => {
    if (!data) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: indices.length };
}

/** Joins coloured parts into one mesh. */
function build(parts: { g: Geometry; at?: V3; scale?: V3; tint: V3 }[]): { vao: WebGLVertexArrayObject; count: number } {
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const k: number[] = [];
  for (const { g, at = [0, 0, 0], scale = [1, 1, 1], tint } of parts) {
    const base = p.length / 3;
    for (let i = 0; i < g.positions.length; i += 3) {
      for (let a = 0; a < 3; a++) p.push(g.positions[i + a]! * scale[a]! + at[a]!);
      const m = [0, 1, 2].map((a) => g.normals[i + a]! / scale[a]!);
      const l = Math.hypot(...m) || 1;
      n.push(...m.map((v) => v / l));
      c.push(...tint);
    }
    for (const i of g.indices!) k.push(i + base);
  }
  return geometry(new Float32Array(p), new Float32Array(n), new Float32Array(c), new Uint32Array(k));
}

/** A boat's hull: ribs from stern to bow, each a V that narrows to the keel, joined up. */
function hull(): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const ribs = 14;
  const rib = (t: number): V3[] => {
    const z = (t - 0.5) * 7.6;
    const w = 1.3 * (1 - Math.max(0, (t - 0.45) / 0.55) ** 2.2);
    const lift = 0.35 * t ** 3;
    const top = 0.95 + lift;
    return [[-w, top, z], [-w * 0.86, 0.1 + lift, z], [-w * 0.3, -0.5 + lift, z], [0, -0.62 + lift, z], [w * 0.3, -0.5 + lift, z], [w * 0.86, 0.1 + lift, z], [w, top, z]];
  };
  const quad = (a: V3, b: V3, c: V3, d: V3): void => {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const m: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...m) || 1;
    const at = positions.length / 3;
    for (const q of [a, b, c, d]) {
      positions.push(...q);
      normals.push(m[0] / l, m[1] / l, m[2] / l);
    }
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let i = 0; i < ribs; i++) {
    const a = rib(i / ribs);
    const b = rib((i + 1) / ribs);
    for (let k = 0; k < 6; k++) quad(a[k]!, a[k + 1]!, b[k + 1]!, b[k]!);
    // The deck.
    const deck = (r: V3[]): [V3, V3] => [[r[0]![0], r[0]![1] - 0.16, r[0]![2]], [r[6]![0], r[6]![1] - 0.16, r[6]![2]]];
    const [a0, a1] = deck(a);
    const [b0, b1] = deck(b);
    quad(a0, b0, b1, a1);
  }
  const s = rib(0);
  for (let k = 0; k < 3; k++) quad(s[k]!, s[k + 1]!, s[5 - k]!, s[6 - k]!);
  return { positions, normals, indices };
}

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 1, 0], distance: 26, yaw: 32, pitch: 9, fov: 52 });
  gl = view.gl;
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This GPU cannot draw into 32-bit float textures");
  programs = {
    evolve: view.program(FULL_VS, EVOLVE_FS),
    fft: view.program(FULL_VS, FFT_FS),
    assemble: view.program(FULL_VS, ASSEMBLE_FS),
    back: view.program(BACK_VS, BACK_FS),
    water: view.program(WATER_VS, WATER_FS),
    thing: view.program(THING_VS, THING_FS),
  };
  full = geometry(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), null, null, new Uint32Array([0, 1, 2])).vao;
  const at = new Float32Array((RINGS + 1) * (SPOKES + 1) * 3);
  const idx: number[] = [];
  for (let j = 0; j <= RINGS; j++) {
    for (let i = 0; i <= SPOKES; i++) {
      const a = (2 * Math.PI * i) / SPOKES;
      const k = j * (SPOKES + 1) + i;
      at.set(j === 0 ? [0, 0, 0] : [Math.cos(a), Math.sin(a), j / RINGS], k * 3);
      if (i < SPOKES && j < RINGS) idx.push(k, k + 1, k + SPOKES + 1, k + 1, k + SPOKES + 2, k + SPOKES + 1);
    }
  }
  rings = geometry(at, null, null, new Uint32Array(idx));
  const wood: V3 = [0.62, 0.44, 0.26];
  const dark: V3 = [0.42, 0.28, 0.16];
  const h = 0.85;
  const slats: { g: Geometry; tint: V3 }[] = [{ g: box([-h + 0.05, -h + 0.05, -h + 0.05], [h - 0.05, h - 0.05, h - 0.05]), tint: wood }];
  for (const s of [-1, 1]) for (const t of [-1, 1]) slats.push({ g: box([-h, s * h - 0.09, t * h - 0.09], [h, s * h + 0.09, t * h + 0.09]), tint: dark }, { g: box([s * h - 0.09, -h, t * h - 0.09], [s * h + 0.09, h, t * h + 0.09]), tint: dark }, { g: box([s * h - 0.09, t * h - 0.09, -h], [s * h + 0.09, t * h + 0.09, h]), tint: dark });
  meshes.set("crate", build(slats));
  meshes.set("buoy", build([
    { g: cylinder(0.75, 0.75, 24), at: [0, 0.15, 0], scale: [1, 0.95, 1], tint: [0.86, 0.16, 0.1] },
    { g: cylinder(0.45, 0.12, 14), at: [0, 1.1, 0], scale: [1, 1.9, 1], tint: [0.9, 0.88, 0.84] },
    { g: sphere(14), at: [0, 3.1, 0], scale: [0.2, 0.2, 0.2], tint: [1, 0.85, 0.3] },
  ]));
  meshes.set("boat", build([
    { g: hull(), at: [0, 0.1, 0], tint: [0.88, 0.88, 0.86] },
    { g: box([-1.32, 0.62, -3.8], [1.32, 0.78, 0.4]), at: [0, 0.18, 0], tint: [0.12, 0.3, 0.5] },
    { g: box([-0.8, 0.9, -1.5], [0.8, 2.1, 0.7]), tint: [0.93, 0.93, 0.9] },
    { g: box([-0.82, 1.45, -1.3], [0.82, 1.9, 0.72]), tint: [0.1, 0.16, 0.22] },
    { g: box([-0.95, 2.1, -1.7], [0.95, 2.2, 0.95]), tint: [0.85, 0.3, 0.12] },
    { g: cylinder(0.05, 0.03, 8), at: [0, 2.2, -0.6], scale: [1, 1.9, 1], tint: [0.7, 0.7, 0.72] },
  ]));
  floats = [new Float("boat", [0, 1.5, 0], 0.5), new Float("buoy", [9, 1.5, 5]), new Float("crate", [-5, 2, 7], 0.7), new Float("crate", [-8, 2, 3], 0.2)];
}

/** New amplitudes when the weather changes. */
function weather(params: Params): void {
  const next: Sea = { wind: num(params, "wind", 11), heading: 0.6, fetch: num(params, "fetch", 80) * 1000, seed: num(params, "seed", 1) };
  if (JSON.stringify(next) === JSON.stringify(sea)) return;
  sea = next;
  const h0 = TILES.map((_, i) => amplitudes(i, sea));
  swell = new Swell(h0[0]!);
  if (tiles.length === 0) tiles = h0.map((h) => ({ start: texture("wave", h), work: [pair("wave"), pair("wave")], done: [pair("field"), pair("field")], latest: 0 }));
  else {
    tiles.forEach((t, i) => {
      gl.deleteTexture(t.start);
      t.start = texture("wave", h0[i]!);
    });
  }
}

function transformTiles(params: Params, dt: number): void {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.viewport(0, 0, SIZE, SIZE);
  gl.bindVertexArray(full);
  const quad = (): void => gl.drawArrays(gl.TRIANGLES, 0, 3);
  const bind = (p: WebGLProgram, name: string, unit: number, t: WebGLTexture): void => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(view.uniform(p, name), unit);
  };
  tiles.forEach((t, i) => {
    gl.useProgram(programs.evolve);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.work[0].buffer);
    bind(programs.evolve, "start", 0, t.start);
    gl.uniform1f(view.uniform(programs.evolve, "tile"), TILES[i]!);
    gl.uniform1f(view.uniform(programs.evolve, "time"), clock);
    quad();
    gl.useProgram(programs.fft);
    let from = 0;
    for (const across of [1, 0]) {
      for (let span = 2; span <= SIZE; span *= 2) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.work[1 - from]!.buffer);
        bind(programs.fft, "inA", 0, t.work[from]!.textures[0]!);
        bind(programs.fft, "inB", 1, t.work[from]!.textures[1]!);
        gl.uniform1i(view.uniform(programs.fft, "span"), span);
        gl.uniform1i(view.uniform(programs.fft, "across"), across);
        quad();
        from = 1 - from;
      }
    }
    gl.useProgram(programs.assemble);
    const next = 1 - t.latest;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.done[next]!.buffer);
    bind(programs.assemble, "inA", 0, t.work[from]!.textures[0]!);
    bind(programs.assemble, "inB", 1, t.work[from]!.textures[1]!);
    bind(programs.assemble, "before", 2, t.done[t.latest]!.textures[1]!);
    gl.uniform1f(view.uniform(programs.assemble, "choppy"), num(params, "choppy", 1.1));
    gl.uniform1f(view.uniform(programs.assemble, "breaking"), num(params, "breaking", 0.76));
    gl.uniform1f(view.uniform(programs.assemble, "fade"), Math.exp(-dt / (i === 0 ? 3.2 : 1.2)));
    quad();
    t.latest = next;
    for (const q of t.done[next]!.textures) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, q);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  weather(params);
  const dt = Math.min(lab.delta, 0.05) * num(params, "speed", 1);
  clock += dt;
  const choppy = num(params, "choppy", 1.1);
  swell.update(clock, choppy);
  owed += dt;
  while (owed >= STEP) {
    for (const f of floats) f.step(STEP, swell);
    jostle(floats, STEP);
    owed -= STEP;
  }
  transformTiles(params, dt);

  if (diving !== (params.dive === true)) {
    diving = params.dive === true;
    Object.assign(view.camera, diving ? { pitch: -20, distance: 13, yaw: 100 } : { pitch: 9, distance: 26, yaw: 32 });
  }
  // The camera: round the boat, or anywhere; it may sink but not into the bed.
  const bed = num(params, "bed", 14);
  const follow = floats[0]!;
  if (!held) view.camera.target = view.camera.target.map((v, i) => v + ((i === 1 ? 1 + 0.4 * follow.x[1] : follow.x[i]!) - v) * 0.04) as V3;
  view.begin(lab);
  const eye = view.eye;
  if (eye[1] < -bed + 0.8) view.eye = [eye[0], -bed + 0.8, eye[2]];
  const height = (num(params, "sun", 24) * Math.PI) / 180;
  const sun: V3 = [Math.cos(height) * Math.sin(BEARING), Math.sin(height), Math.cos(height) * Math.cos(BEARING)];
  gl.viewport(0, 0, lab.width, lab.height);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  // Clear tropical water lets blue go furthest; murky water stops all of it sooner.
  const murk = num(params, "murk", 1);
  const use = (p: WebGLProgram): void => {
    gl.useProgram(p);
    const U = (n: string): WebGLUniformLocation | null => view.uniform(p, n);
    gl.uniform3fv(U("eye"), view.eye);
    gl.uniform3fv(U("sun"), sun);
    gl.uniformMatrix4fv(U("viewProjection"), false, view.viewProjection);
    gl.uniformMatrix4fv(U("fromClip"), false, view.fromClip());
    gl.uniform2f(U("tiles"), TILES[0], TILES[1]);
    gl.uniform1f(U("bed"), bed);
    gl.uniform3f(U("clarity"), 0.15 * murk, 0.042 * murk, 0.034 * murk);
    gl.uniform2f(U("pane"), lab.width, lab.height);
    gl.uniform1f(U("exposure"), 0.62 * 2 ** num(params, "exposure", 0));
    gl.uniform1f(U("whiteness"), num(params, "foam", 1));
    tiles.forEach((t, i) => {
      t.done[t.latest]!.textures.forEach((q, k) => {
        gl.activeTexture(gl.TEXTURE0 + i * 2 + k);
        gl.bindTexture(gl.TEXTURE_2D, q);
        gl.uniform1i(U(`${k === 0 ? "moved" : "slopes"}${i}`), i * 2 + k);
      });
    });
  };
  gl.disable(gl.DEPTH_TEST);
  use(programs.back);
  gl.bindVertexArray(full);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  use(programs.water);
  gl.bindVertexArray(rings.vao);
  gl.drawElements(gl.TRIANGLES, rings.count, gl.UNSIGNED_INT, 0);
  use(programs.thing);
  for (const f of floats) {
    const mesh = meshes.get(f.kind)!;
    const [X, Y, Z] = f.axes();
    // The mesh sits about the box's middle; its weight hangs lower, at the body's origin.
    const o = [0, 1, 2].map((i) => f.x[i]! + Y[i]! * f.shape.keel) as V3;
    gl.uniformMatrix4fv(view.uniform(programs.thing, "model"), false, new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...o, 1]));
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  }
  gl.bindVertexArray(null);

  if (params.panel !== false) {
    const deep = swell.height(view.eye[0], view.eye[2]) - view.eye[1];
    view.overlay(lab, (ctx) => {
      const ui = new Ui(ctx, lab);
      ui.panel(10, 10, 204, "GPU Ocean", `wind ${sea.wind.toFixed(0)} m/s over ${(sea.fetch / 1000).toFixed(0)} km of sea`, [
        ["significant wave height", `${significant(sea).toFixed(1)} m`],
        ["the camera is", deep > 0 ? `${deep.toFixed(1)} m under` : `${(-deep).toFixed(1)} m above`],
        ["afloat", `${floats.length}; the boat ${Math.round(follow.under * 100)}% under`],
      ]);
      ui.hint("drag to look, below the horizon to dive · scroll · drag a floating thing · click the water to drop a crate");
    }, 6);
  }
}

/** Where a pixel's ray comes nearest each floating thing: the first it passes close to. */
function pick(lab: Lab, x: number, y: number): { body: Float; far: number } | null {
  const { from, dir } = view.ray(lab, x, y);
  let best: { body: Float; far: number } | null = null;
  for (const f of floats) {
    const d = f.x.map((v, i) => v - from[i]!) as V3;
    const far = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
    const miss = Math.hypot(d[0] - dir[0] * far, d[1] - dir[1] * far, d[2] - dir[2] * far);
    if (far > 0 && miss < (f.kind === "boat" ? 2.4 : 1.4) && (!best || far < best.far)) best = { body: f, far };
  }
  return best;
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "down") {
    press = { x: event.x, y: event.y };
    held = pick(lab, event.x, event.y);
  }
  if (held && event.kind === "move") {
    // Carried in the plane at its distance from the eye.
    const { from, dir } = view.ray(lab, event.x, event.y);
    held.body.hold = [from[0] + dir[0] * held.far, from[1] + dir[1] * held.far, from[2] + dir[2] * held.far];
    return;
  }
  if (event.kind === "up" || event.kind === "leave") {
    const click = press && event.kind === "up" && Math.hypot(event.x - press.x, event.y - press.y) < 5 * lab.pixelRatio;
    if (held) held.body.hold = null;
    else if (click) {
      const { from, dir } = view.ray(lab, event.x, event.y);
      const t = -from[1] / dir[1];
      if (t > 0 && t < 200) {
        floats.push(new Float("crate", [from[0] + dir[0] * t, swell.height(from[0] + dir[0] * t, from[2] + dir[2] * t) + 4, from[2] + dir[2] * t], floats.length));
        if (floats.length > 14) floats.splice(4, 1);
      }
    }
    held = null;
    press = null;
  }
  view.pointer(event);
}
