/// <reference path="../../../sdk/web/simlab.d.ts" />
// The Lorenz attractor (lorenz.ts), as a cloud of points released together
// in a tiny ball. Each point has its own hue, so the cloud starts as one
// white dot, then stretches into a rainbow ribbon that wraps around both
// wings, and in time spreads over the whole attractor. One point leaves a
// white trail: a single trajectory, looping round one wing, then the
// other. Drag to orbit, scroll to zoom, click to release the cloud again.

import { Cloud, type Coefficients } from "./lorenz.ts";

const VS = `#version 300 es
in vec3 position;
in vec3 colour;
uniform mat4 viewProjection;
uniform float pointSize;
out vec3 vColour;
void main() {
    vColour = colour;
    gl_Position = viewProjection * vec4(position, 1.0);
    gl_PointSize = pointSize;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vColour;
out vec4 fragColour;
void main() {
    fragColour = vec4(vColour, 1.0);
}`;

const STEP = 0.002;

let gl: WebGL2RenderingContext;
let program: WebGLProgram;
let cloudVao: WebGLVertexArrayObject;
let positionBuffer: WebGLBuffer;
let colourBuffer: WebGLBuffer;
let trailVao: WebGLVertexArrayObject;
let trailBuffer: WebGLBuffer;
let cloud: Cloud;
let built = "";
let restarts = 0;
let positions = new Float32Array(0);
/** Trail points kept: every step for the last ~12 s at speed 1. */
const TRAIL = 6000;
let trail = new Float32Array(TRAIL * 3);
let trailCount = 0;
let time = 0;
const camera = { yaw: 0, pitch: 12, distance: 4.2 };
let press: { x: number; y: number; moved: boolean } | null = null;

function hue(t: number): [number, number, number] {
  return [
    0.5 + 0.5 * Math.cos(2 * Math.PI * t),
    0.5 + 0.5 * Math.cos(2 * Math.PI * (t + 0.67)),
    0.5 + 0.5 * Math.cos(2 * Math.PI * (t + 0.33)),
  ];
}

function coefficients(lab: Lab): Coefficients {
  return {
    sigma: Number(lab.params.sigma ?? 10),
    rho: Number(lab.params.rho ?? 28),
    beta: Number(lab.params.beta ?? 8 / 3),
  };
}

function build(lab: Lab): void {
  const n = Math.round(Number(lab.params.points ?? 20000));
  const radius = 10 ** Number(lab.params.spread ?? -2);
  cloud = new Cloud(n, [1, 1, 20], radius, 1 + restarts);
  positions = new Float32Array(n * 3);
  // Light per point: dimmer the more there are, so the full attractor does
  // not burn out to white.
  const k = Math.min(1, 35 / Math.sqrt(n));
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = hue(i / n);
    colours[i * 3] = r * k;
    colours[i * 3 + 1] = g * k;
    colours[i * 3 + 2] = b * k;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, colourBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, colours, gl.STATIC_DRAW);
  trailCount = 0;
  time = 0;
}

/** World coordinates: x across, z up (around the attractor's middle,
 * ρ − 1), y in depth; one unit is 20 of Lorenz's. */
function toWorld(s: Float64Array, i: number, rho: number, out: Float32Array, o: number): void {
  out[o] = s[i * 3]! / 20;
  out[o + 1] = (s[i * 3 + 2]! - (rho - 1)) / 20;
  out[o + 2] = s[i * 3 + 1]! / 20;
}

export function setup(lab: Lab): void {
  const context = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true });
  if (!context) throw new Error("WebGL2 is not available here");
  gl = context;
  const shader = (type: number, source: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
    return s;
  };
  program = gl.createProgram()!;
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(program, 0, "position");
  gl.bindAttribLocation(program, 1, "colour");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link error");

  cloudVao = gl.createVertexArray()!;
  gl.bindVertexArray(cloudVao);
  positionBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  colourBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, colourBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  trailVao = gl.createVertexArray()!;
  gl.bindVertexArray(trailVao);
  trailBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, trailBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttrib3f(1, 0.55, 0.55, 0.6);
  gl.bindVertexArray(null);
}

export function draw(lab: Lab): void {
  const key = JSON.stringify([lab.params.points, lab.params.spread, restarts]);
  if (key !== built) {
    build(lab);
    built = key;
  }
  const c = coefficients(lab);
  // Speed 1: 0.02 of Lorenz's time units a frame (a loop round a wing in
  // about half a second).
  const steps = Math.round((Number(lab.params.speed ?? 1) * 0.02) / STEP);
  // Make room for this frame's trail points (point 0's path, oldest
  // first), then step, recording point 0 after every step.
  const drop = Math.max(0, trailCount + steps - TRAIL);
  if (drop > 0) {
    trail.copyWithin(0, drop * 3, trailCount * 3);
    trailCount -= drop;
  }
  for (let s = 0; s < steps; s++) {
    cloud.step(STEP, c);
    toWorld(cloud.state, 0, c.rho, trail, trailCount * 3);
    trailCount++;
  }
  time += steps * STEP;
  for (let i = 0; i < cloud.n; i++) toWorld(cloud.state, i, c.rho, positions, i * 3);

  gl.viewport(0, 0, lab.width, lab.height);
  gl.clearColor(0.055, 0.06, 0.075, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  // Orbit camera.
  const yaw = (camera.yaw * Math.PI) / 180;
  const pitch = (camera.pitch * Math.PI) / 180;
  const eye = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)].map((v) => v * camera.distance) as [number, number, number];
  const len = Math.hypot(...eye);
  const f = eye.map((v) => -v / len) as [number, number, number];
  const rl = Math.hypot(f[2], f[0]) || 1;
  const r: [number, number, number] = [-f[2] / rl, 0, f[0] / rl];
  const u: [number, number, number] = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1];
  const fov = 1 / Math.tan((40 * Math.PI) / 360);
  const aspect = lab.width / Math.max(lab.height, 1);
  const near = 0.05, far = 100;
  const proj = [fov / aspect, 0, 0, 0, 0, fov, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const vp = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += proj[k * 4 + row]! * view[col * 4 + k]!;
      vp[col * 4 + row] = sum;
    }
  }
  gl.uniformMatrix4fv(gl.getUniformLocation(program, "viewProjection"), false, vp);
  gl.uniform1f(gl.getUniformLocation(program, "pointSize"), 1.5 * lab.pixelRatio);
  // Light adds up: dense regions glow.
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  if (lab.params.trail) {
    gl.bindVertexArray(trailVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, trailBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, trail.subarray(0, trailCount * 3), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINE_STRIP, 0, trailCount);
  }
  gl.bindVertexArray(cloudVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.POINTS, 0, cloud.n);
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
}

export function pointer(event: LabPointerEvent): void {
  if (event.kind === "down") press = { x: event.x, y: event.y, moved: false };
  else if (event.kind === "move" && press) {
    if (Math.hypot(event.x - press.x, event.y - press.y) > 4) press.moved = true;
    if (press.moved) {
      camera.yaw -= (event.x - press.x) * 0.3;
      camera.pitch = Math.max(-89, Math.min(89, camera.pitch + (event.y - press.y) * 0.3));
      press.x = event.x;
      press.y = event.y;
    }
  } else if (event.kind === "up") {
    // A click (no drag) releases the cloud again.
    if (press && !press.moved) restarts++;
    press = null;
  } else if (event.kind === "leave") press = null;
  else if (event.kind === "wheel") camera.distance = Math.max(1.5, Math.min(20, camera.distance * (1 + (event.delta ?? 0) * 0.001)));
}
