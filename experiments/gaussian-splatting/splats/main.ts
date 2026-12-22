/// <reference path="../../../sdk/web/simlab.d.ts" />
// Gaussian Splats: a few thousand soft blobs, pushed about, stretched and
// tinted until they look like the photographs from every side.

import { C, num, type Params, random, Ui } from "../shared/kit.ts";
import { gather } from "../shared/stereo.ts";
import { ASIDE, aside, budget, cameras, column, eyeOf, Judge, many, stage, Studio } from "../shared/studio.ts";
import type { View3 } from "../shared/view3.ts";
import { PER, Splats } from "./splat.ts";

const VS = `#version 300 es
layout(location = 0) in vec4 place;   // in the picture (pixels), depth, how solid
layout(location = 1) in vec4 axes;    // the ellipse's two half axes, in pixels
layout(location = 2) in vec3 colour;
uniform vec2 size;
uniform float far;
uniform float aside;
out vec2 at;
out vec4 tint;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  at = c * far;
  vec2 p = place.xy + axes.xy * at.x + axes.zw * at.y;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0 + aside, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
  tint = vec4(colour, place.w);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 at;
in vec4 tint;
uniform int solid;
out vec4 o;
void main() {
  float e = dot(at, at);
  if (solid == 1) {
    // As little stones: cut off at one half axis and shaded round.
    if (e > 1.0) discard;
    float h = sqrt(1.0 - e);
    o = vec4(tint.rgb * (0.45 + 0.55 * h) + 0.08 * pow(h, 20.0), 1.0);
    return;
  }
  if (e > 9.0) discard;
  float a = tint.a * exp(-0.5 * e);
  o = vec4(tint.rgb * a, a);
}`;
let view: View3;
let program: WebGLProgram;
let vao: WebGLVertexArrayObject;
let buffer: WebGLBuffer;
let studio: Studio;
let judge: Judge;
let splats: Splats | null = null;
let rand = random(1);
let deck: number[] = [];
let loss = 0;
let spent = 0;
let made = "";
let shot = "";
let data = new Float32Array(0);
const left = { data: new Float32Array(0) };

export function setup(lab: Lab): void {
  view = stage(lab);
  program = view.program(VS, FS);
  const { gl } = view;
  vao = gl.createVertexArray()!;
  buffer = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  [[0, 4, 0], [1, 4, 16], [2, 3, 32]].forEach(([i, n, at]) => {
    gl.enableVertexAttribArray(i!);
    gl.vertexAttribPointer(i!, n!, gl.FLOAT, false, 44, at!);
    gl.vertexAttribDivisor(i!, 1);
  });
  gl.bindVertexArray(null);
}
function begin(params: Params): void {
  const most = Math.round(num(params, "most", 5000));
  splats = new Splats(most, 1);
  splats.sided = params.sided !== false;
  const first = Math.min(Math.round(num(params, "first", 2500)), most);
  if (params.begin === "Anywhere") {
    const q = random(5);
    for (let i = 0; i < first; i++) splats.add([2.4 * (q() - 0.5), 1.6 * q() - 0.1, 2.4 * (q() - 0.5)], 0, 0.05, [0.5, 0.5, 0.5], 0.1);
  } else {
    // A thin selection of the points stereo found.
    const cloud = gather(studio.confirmed, studio.photos, 0.045);
    const every = Math.max(1, cloud.count / first);
    for (let i = 0; i < cloud.count && splats.count < first; i += every) splats.add(cloud.at.subarray(3 * Math.floor(i), 3 * Math.floor(i) + 3), 0, 0.03, cloud.rgb.subarray(3 * Math.floor(i), 3 * Math.floor(i) + 3), 0.3);
  }
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.photos, params.begin]);
  const learn = JSON.stringify([key, params.most, params.first, params.sided]);
  if (shot !== key) studio = new Studio(Math.round(num(params, "photos", 42)), params.begin === "Anywhere" ? 0 : 3);
  shot = key;
  if (made !== learn) {
    made = learn;
    splats = null;
    judge = new Judge();
    rand = random(9);
    deck = [];
    loss = 0;
    spent = 0;
  }
  const from = performance.now();
  if (lab.delta > 0 || lab.frame < 2) {
    if (studio.stage !== "ready") studio.go(from + budget(lab));
    else {
      if (!splats) begin(params);
      const s = splats!;
      const last = Math.round(num(params, "steps", 3000));
      while (s.steps < last && performance.now() < from + budget(lab)) {
        if (deck.length === 0) {
          // All photographs once, in a new order.
          deck = studio.photos.map((_, i) => i);
          for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [deck[i], deck[j]] = [deck[j]!, deck[i]!];
          }
        }
        const e = s.learn(studio.photos[deck.pop()!]!);
        loss = loss === 0 ? e : loss * 0.97 + e * 0.03;
        if (s.steps % 100 === 0 && s.steps <= last * 0.7) s.tend(num(params, "restless", 0.25));
        if (s.steps % 25 === 0) judge.look(studio, (c, rgb) => {
          if (left.data.length !== c.w * c.h) left.data = new Float32Array(c.w * c.h);
          s.render(c, rgb, left.data);
        }, s.steps);
      }
      if (s.steps < last) spent += (performance.now() - from) / 1000;
    }
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 9;
  view.begin(lab);
  aside(view);
  if (params.cameras === true || studio.stage !== "ready") cameras(view, studio);
  view.end(lab);
  if (splats && splats.count > 0) paint(lab, splats, String(params.show));
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const s = splats;
    const x = column(ui, studio, judge, "Gaussian Splats", s ? (s.steps < Math.round(num(params, "steps", 3000)) ? `learning, step ${s.steps.toLocaleString("en-GB")}` : "done") : "", [
      ["splats", s ? many(s.count) : "–"],
      ["added, taken away", s ? `${s.born}, ${s.died}` : "–"],
      ["numbers to keep", s ? many(s.count * PER) : "–"],
      ["work so far", `${(studio.spent + spent).toFixed(1)} s`],
    ], params);
    if (judge.history.x.length > 2 && ui.w - x > 260) ui.chart(ui.w - 190, 10, 180, 96, { title: "Kept-back photographs (dB)", series: [{ name: "", colour: C.aqua, x: judge.history.x, y: judge.history.y, width: 2 }], x: { min: 0, max: Math.max(500, judge.history.x[judge.history.x.length - 1]!) }, y: { min: 14, max: 34 } });
    ui.hint("drag to look round · scroll to go nearer");
  });
}
/** Sorts and draws all splats for where you stand, the furthest first. */
function paint(lab: Lab, s: Splats, show: string): void {
  const { gl } = view;
  const stones = show === "As stones";
  const n = s.ellipses(eyeOf(view, lab.width, lab.height), (data = data.length < s.most * 11 ? new Float32Array(s.most * 11) : data));
  gl.useProgram(program);
  gl.uniform2f(view.uniform(program, "size"), lab.width, lab.height);
  gl.uniform1f(view.uniform(program, "far"), stones ? 1 : 3);
  gl.uniform1f(view.uniform(program, "aside"), ASIDE);
  gl.uniform1i(view.uniform(program, "solid"), stones ? 1 : 0);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 11), gl.DYNAMIC_DRAW);
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.bindVertexArray(null);
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
