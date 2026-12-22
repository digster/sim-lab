/// <reference path="../../../sdk/web/simlab.d.ts" />
// Point Cloud: depth found by comparing photographs, and every pixel that two
// others confirm put where it belongs.

import { num, type Params, Ui } from "../shared/kit.ts";
import { Raster } from "../shared/raster.ts";
import { type Cloud, confirm, gather } from "../shared/stereo.ts";
import { aside, cameras, column, eyeOf, HIGH, Judge, many, stage, Studio, WIDE } from "../shared/studio.ts";
import type { View3 } from "../shared/view3.ts";

const VS = `#version 300 es
layout(location = 0) in vec3 place;
layout(location = 1) in vec3 colour;
layout(location = 2) in float size;
uniform mat4 viewProjection;
uniform float focal;
out vec3 tint;
void main() {
  gl_Position = viewProjection * vec4(place, 1.0);
  gl_PointSize = max(1.0, 2.0 * size * focal / gl_Position.w);
  tint = colour;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 tint;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  o = vec4(tint, 1.0);
}`;
let view: View3;
let program: WebGLProgram;
let vao: WebGLVertexArrayObject;
let buffers: WebGLBuffer[] = [];
let studio: Studio;
let judge: Judge;
let cloud: Cloud | null = null;
let shown = 0;
let made = "";
let judged = "";

export function setup(lab: Lab): void {
  view = stage(lab);
  program = view.program(VS, FS);
  const { gl } = view;
  vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  buffers = [3, 3, 1].map((n, i) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
    return b;
  });
  gl.bindVertexArray(null);
}
function upload(c: Cloud): void {
  const { gl } = view;
  [c.at, c.rgb, c.size].forEach((d, i) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]!);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  });
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.photos]);
  if (key !== made) {
    made = key;
    studio = new Studio(Math.round(num(params, "photos", 42)), 1);
    judge = new Judge();
    cloud = null;
    judged = "";
  }
  const until = performance.now() + 13;
  if (lab.delta > 0 || lab.frame < 2) studio.go(until);
  const size = num(params, "size", 0.8);
  if (studio.stage === "ready") {
    // Votes and grain can be changed at once: the depths stay what they are.
    const how = JSON.stringify([params.votes, params.sure, params.cell]);
    if (how !== judged) {
      judged = how;
      const all = studio.depths.map((d) => d!);
      const kept = all.map((_, i) => confirm(all, studio.photos, i, Math.round(num(params, "votes", 2)), num(params, "sure", 0.75)));
      cloud = gather(kept, studio.photos, num(params, "cell", 0.012));
      upload(cloud);
      shown = 0;
      judge = new Judge();
      for (let i = 0; i < studio.kept.length; i++) judge.look(studio, (c, rgb) => {
        const r = new Raster(c);
        r.points(cloud!.at, cloud!.rgb, cloud!.size, cloud!.count, size);
        r.shrink(rgb);
      }, 0);
    }
    shown = Math.min(cloud!.count, shown + lab.delta * 60000);
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 9;
  view.begin(lab);
  aside(view);
  if (params.cameras === true || studio.stage !== "ready") cameras(view, studio);
  view.end(lab);
  if (cloud) {
    const { gl } = view;
    gl.useProgram(program);
    gl.uniformMatrix4fv(view.uniform(program, "viewProjection"), false, view.viewProjection);
    gl.uniform1f(view.uniform(program, "focal"), eyeOf(view, lab.width, lab.height).focal * size);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, Math.floor(shown));
    gl.bindVertexArray(null);
  }
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    column(ui, studio, judge, "Point Cloud", "done", [
      ["points", cloud ? many(cloud.count) : "–"],
      ["numbers to keep", cloud ? many(cloud.count * 6) : "–"],
      ["work so far", `${studio.spent.toFixed(1)} s`],
      ["photographs", `${studio.photos.length}, ${WIDE} × ${HIGH}`],
    ], params);
    ui.hint("drag to look round · scroll to go nearer");
  });
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
