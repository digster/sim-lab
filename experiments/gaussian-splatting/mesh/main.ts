/// <reference path="../../../sdk/web/simlab.d.ts" />
// Mesh: the depths of all photographs averaged in a grid, and the surface where
// the average changes sign.

import { num, type Params, Ui } from "../shared/kit.ts";
import { Raster } from "../shared/raster.ts";
import { aside, cameras, column, Judge, many, stage, Studio } from "../shared/studio.ts";
import type { View3 } from "../shared/view3.ts";
import { type Mesh, Volume } from "./fuse.ts";

const VS = `#version 300 es
layout(location = 0) in vec3 place;
layout(location = 1) in vec3 colour;
uniform mat4 viewProjection;
out vec3 tint;
out vec3 at;
void main() {
  gl_Position = viewProjection * vec4(place, 1.0);
  tint = colour;
  at = place;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 tint;
in vec3 at;
uniform int bare;
uniform vec3 eye;
out vec4 o;
void main() {
  // Each triangle's own side, from how its place changes over the picture.
  vec3 n = normalize(cross(dFdx(at), dFdy(at)));
  float lit = 0.35 + 0.65 * abs(dot(n, normalize(vec3(0.4, 0.8, 0.45))));
  o = vec4(bare == 1 ? vec3(0.72, 0.75, 0.8) * lit : tint, 1.0);
}`;
let view: View3;
let program: WebGLProgram;
let vao: WebGLVertexArrayObject;
let buffers: WebGLBuffer[] = [];
let studio: Studio;
let judge: Judge;
let volume: Volume | null = null;
let mesh: Mesh | null = null;
let fused = 0;
let spent = 0;
let made = "";
let how = "";

export function setup(lab: Lab): void {
  view = stage(lab);
  program = view.program(VS, FS);
  const { gl } = view;
  vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  buffers = [0, 1].map((i) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
    return b;
  });
  const index = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  buffers.push(index);
  gl.bindVertexArray(null);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.photos]);
  if (key !== made) {
    made = key;
    studio = new Studio(Math.round(num(params, "photos", 42)), 1);
    how = "";
  }
  if (lab.delta > 0 || lab.frame < 2) studio.go(performance.now() + 13);
  const now = JSON.stringify([key, params.grid, params.band]);
  if (now !== how) {
    how = now;
    volume = new Volume(Math.round(num(params, "grid", 88)), num(params, "band", 0.09));
    judge = new Judge();
    mesh = null;
    fused = 0;
    spent = 0;
  }
  if (studio.stage === "ready" && fused < studio.photos.length) {
    // One more photograph's depths into the grid, and the surface anew: see it settle.
    const from = performance.now();
    volume!.add(studio.confirmed[fused]!, studio.photos[fused]!);
    fused++;
    mesh = volume!.surface(num(params, "least", 0.6));
    spent += (performance.now() - from) / 1000;
    const { gl } = view;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]!);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.at, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]!);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.rgb, gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.corners, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    const m = mesh;
    judge.look(studio, (c, rgb) => {
      const r = new Raster(c);
      r.triangles(m.at, m.rgb, m.corners);
      r.shrink(rgb);
    }, fused);
    if (fused === studio.photos.length) for (let i = 0; i < 4; i++) judge.look(studio, (c, rgb) => {
      const r = new Raster(c);
      r.triangles(m.at, m.rgb, m.corners);
      r.shrink(rgb);
    }, fused);
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 9;
  view.begin(lab);
  aside(view);
  if (params.cameras === true || studio.stage !== "ready") cameras(view, studio);
  view.end(lab);
  if (mesh) {
    const { gl } = view;
    gl.useProgram(program);
    gl.uniformMatrix4fv(view.uniform(program, "viewProjection"), false, view.viewProjection);
    gl.uniform1i(view.uniform(program, "bare"), params.show === "Shape alone" ? 1 : 0);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, mesh.corners.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    column(ui, studio, judge, "Mesh", fused < studio.photos.length ? `depths of ${fused} photographs joined` : "done", [
      ["triangles", mesh ? many(mesh.corners.length / 3) : "–"],
      ["numbers to keep", mesh ? many(mesh.at.length * 2 + mesh.corners.length) : "–"],
      ["work so far", `${(studio.spent + spent).toFixed(1)} s`],
      ["grid", `${volume!.nx} × ${volume!.ny} × ${volume!.nz}`],
    ], params);
    ui.hint("drag to look round · scroll to go nearer");
  });
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
