/// <reference path="../../../sdk/web/simlab.d.ts" />
// Radiance Field: learned on the processor, a few hundred rays at a time, and
// drawn on the graphics card, which walks a ray for every pixel through the
// same grid and asks the same small network.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { BACKGROUND } from "../shared/scene.ts";
import { aside, budget, cameras, column, Judge, many, stage, Studio } from "../shared/studio.ts";
import type { View3 } from "../shared/view3.ts";
import { CHANNELS, Field, HIDDEN, HIGH, INPUTS, LOW, type Rays, raysOf } from "./field.ts";

const VS = `#version 300 es
out vec2 clip;
void main() {
  clip = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(clip, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 clip;
uniform sampler3D first;    // density, features 0 to 2
uniform sampler3D second;   // features 3 to 6
uniform mat4 fromClip;
uniform vec3 eye, low, high, grid, backdrop;
uniform float cell, shift;
uniform int show;
uniform mat4 W[24];         // four hidden numbers from four inputs each
uniform vec4 B[6];
uniform vec4 V[18];         // three colours from four hidden numbers each
uniform vec3 D;
out vec4 o;
void main() {
  vec4 far4 = fromClip * vec4(clip, 1.0, 1.0);
  vec3 d = normalize(far4.xyz / far4.w - eye);
  vec3 a = (low - eye) / d, b = (high - eye) / d;
  vec3 lo = min(a, b), hi = max(a, b);
  float near = max(max(lo.x, lo.y), max(lo.z, 0.0)), far = min(hi.x, min(hi.y, hi.z));
  vec3 sum = vec3(0.0);
  float left = 1.0;
  if (far > near) {
    vec3 s = show == 2 ? normalize(vec3(0.3, -0.45, -1.0)) : d;
    // What the direction adds to the hidden numbers is the same all along the ray.
    vec4 i1 = vec4(0.0, 0.0, 0.0, s.x);
    vec4 i2 = vec4(s.y, s.z, 2.0 * s.x * s.y, 2.0 * s.y * s.z);
    vec4 i3 = vec4(2.0 * s.z * s.x, s.x * s.x - s.z * s.z, 1.5 * s.y * s.y - 0.5, 4.0 * s.y * s.y * s.y - 3.0 * s.y);
    vec4 lean[6];
    for (int g = 0; g < 6; g++) lean[g] = B[g] + W[4 * g + 1] * i1 + W[4 * g + 2] * i2 + W[4 * g + 3] * i3;
    float h = cell * 0.9;
    // Begin somewhere in the first step, another place for every pixel: grain instead of bands.
    float t = near + h * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 220 && t < far; i++, t += h) {
      vec3 p = ((eye + d * t - low) / cell + 0.5) / grid;
      vec4 q = texture(first, p);
      float raw = q.x + shift;
      float e = 1.0 - exp(-(raw > 20.0 ? raw : log(1.0 + exp(raw))) * h);
      float w = left * e;
      if (w > 0.002) {
        vec4 r = texture(second, p);
        vec4 i0 = vec4(q.yzw, r.x);
        vec4 k1 = vec4(r.yzw, 0.0);
        vec3 c = D;
        for (int g = 0; g < 6; g++) {
          vec4 v = lean[g] + W[4 * g] * i0 + W[4 * g + 1] * k1;
          v = mix(0.02 * v, v, step(0.0, v));
          c += vec3(dot(V[g], v), dot(V[6 + g], v), dot(V[12 + g], v));
        }
        c = 1.0 / (1.0 + exp(-c));
        sum += w * (show == 1 ? vec3(0.85, 0.88, 0.95) * (0.4 + 0.6 * smoothstep(3.0, -1.0, t - near)) : c);
      }
      left *= 1.0 - e;
      if (left < 0.01) break;
    }
  }
  o = vec4(sum + left * backdrop, 1.0);
}`;
let view: View3;
let program: WebGLProgram;
let empty: WebGLVertexArrayObject;
let textures: WebGLTexture[] = [];
let studio: Studio;
let judge: Judge;
let field: Field | null = null;
let rays: Rays | null = null;
let loss = 0;
let spent = 0;
let made = "";
let sent = -1;

export function setup(lab: Lab): void {
  view = stage(lab);
  program = view.program(VS, FS);
  const { gl } = view;
  empty = gl.createVertexArray()!;
  textures = [0, 1].map(() => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    return t;
  });
}
/** The grid as two pictures in three dimensions of four numbers each. */
function send(f: Field): void {
  const { gl } = view;
  const n = f.nx * f.ny * f.nz;
  const parts = [new Float32Array(4 * n), new Float32Array(4 * n)];
  for (let i = 0; i < n; i++) for (let q = 0; q < CHANNELS; q++) parts[q >> 2]![4 * i + (q & 3)] = f.grid[i * CHANNELS + q]!;
  textures.forEach((t, k) => {
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, f.nx, f.ny, f.nz, 0, gl.RGBA, gl.FLOAT, parts[k]!);
  });
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const photos = Math.round(num(params, "photos", 42));
  const key = JSON.stringify([photos, params.grid, params.batch, params.thrift]);
  if (key !== made) {
    if (!studio || studio.photos.length !== photos) studio = new Studio(photos, 0);
    made = key;
    field = null;
    judge = new Judge();
    loss = spent = 0;
    sent = -1;
  }
  const from = performance.now();
  const last = Math.round(num(params, "steps", 3000));
  const fine = Math.round(num(params, "grid", 72));
  if (lab.delta > 0 || lab.frame < 2) {
    if (studio.stage !== "ready") studio.go(from + budget(lab));
    else {
      if (!field) {
        rays = raysOf(studio.photos);
        field = new Field(Math.min(28, fine), 1);
        field.thrift = num(params, "thrift", 5) * 1e-4;
      }
      const f = field;
      while (f.steps < last && performance.now() < from + budget(lab)) {
        const e = f.learn(rays!, Math.round(num(params, "batch", 384)), from + budget(lab));
        if (Number.isNaN(e)) break;
        loss = loss === 0 ? e : loss * 0.98 + e * 0.02;
        // Coarse first, then finer: a coarse grid settles where things are, a fine one what they look like.
        if (f.steps === 200 && fine > 28) f.resize(Math.min(48, fine));
        if (f.steps === 500 && fine > 48) f.resize(fine);
        if (f.steps > 200 && f.steps % 100 === 0) f.clearOut();
        if (f.steps % 60 === 0) judge.look(studio, (c, rgb) => f.render(c, rgb), f.steps);
      }
      if (f.steps < last) spent += (performance.now() - from) / 1000;
      if (Math.floor(f.steps / 12) !== sent) {
        sent = Math.floor(f.steps / 12);
        send(f);
      }
    }
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 9;
  view.begin(lab);
  aside(view);
  if (params.cameras === true || studio.stage !== "ready") cameras(view, studio);
  view.end(lab);
  if (field && sent >= 0) paint(field, String(params.show));
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const f = field;
    const x = column(ui, studio, judge, "Radiance Field", f ? (f.steps < last ? `learning, step ${f.steps.toLocaleString("en-GB")}` : "done") : "", [
      ["grid", f ? `${f.nx} × ${f.ny} × ${f.nz}` : "–"],
      ["not empty", f ? `${(100 * f.filled).toFixed(0)}%` : "–"],
      ["numbers to keep", f ? many(f.numbers) : "–"],
      ["work so far", `${(studio.spent + spent).toFixed(1)} s`],
    ], params);
    if (judge.history.x.length > 2 && ui.w - x > 260) ui.chart(ui.w - 190, 10, 180, 96, { title: "Kept-back photographs (dB)", series: [{ name: "", colour: C.aqua, x: judge.history.x, y: judge.history.y, width: 2 }], x: { min: 0, max: Math.max(500, judge.history.x[judge.history.x.length - 1]!) }, y: { min: 14, max: 34 } });
    ui.hint("drag to look round · scroll to go nearer");
  });
}
function paint(f: Field, show: string): void {
  const { gl } = view;
  const at = (name: string): WebGLUniformLocation | null => view.uniform(program, name);
  gl.useProgram(program);
  textures.forEach((t, k) => {
    gl.activeTexture(gl.TEXTURE0 + k);
    gl.bindTexture(gl.TEXTURE_3D, t);
  });
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(at("first"), 0);
  gl.uniform1i(at("second"), 1);
  gl.uniformMatrix4fv(at("fromClip"), false, view.fromClip());
  gl.uniform3fv(at("eye"), view.eye);
  gl.uniform3fv(at("low"), LOW);
  gl.uniform3fv(at("high"), HIGH);
  gl.uniform3f(at("grid"), f.nx, f.ny, f.nz);
  gl.uniform3fv(at("backdrop"), BACKGROUND);
  gl.uniform1f(at("cell"), f.cell);
  gl.uniform1f(at("shift"), f.shift);
  gl.uniform1i(at("show"), show === "Density alone" ? 1 : show === "Colours from one side" ? 2 : 0);
  // The network, cut into blocks of four by four, columns first.
  const w = new Float32Array(24 * 16);
  for (let g = 0; g < HIDDEN / 4; g++) for (let k = 0; k < INPUTS / 4; k++) for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) w[(4 * g + k) * 16 + 4 * c + r] = f.net[(4 * g + r) * INPUTS + 4 * k + c]!;
  gl.uniformMatrix4fv(at("W"), false, w);
  gl.uniform4fv(at("B"), f.net.subarray(Field.B1, Field.B1 + HIDDEN));
  gl.uniform4fv(at("V"), f.net.subarray(Field.W2, Field.B2));
  gl.uniform3fv(at("D"), f.net.subarray(Field.B2, Field.B2 + 3));
  gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.bindVertexArray(null);
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
