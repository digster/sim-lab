/// <reference path="../../../sdk/web/simlab.d.ts" />
// Breaking Waves: swell coming in over a beach, a sandbar, a reef or rocks,
// solved with the shallow-water equations (shallow.ts) and drawn in 3D. The
// waves slow down, bunch up, steepen, break into white water and run up the
// sand. Drag to look, click the water to throw some up.

import { clamp, num, type Params, random, Ui, C } from "../shared/kit.ts";
import { SKY } from "../shared/sky.ts";
import { type V3, View3 } from "../shared/view3.ts";
import { Shallow } from "./shallow.ts";
import { DX, LINE, NX, NY, SHORE, SHORES } from "./shore.ts";

const COMMON = `#version 300 es
precision highp float;
uniform vec3 eye;
uniform mat4 viewProjection;
${SKY}
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 hazy(vec3 c, vec3 to) { return mix(sky(normalize(vec3(to.x, 0.02, to.z))), c, exp(-length(to) / 420.0)); }`;

const GRID_VS = `${COMMON}
layout(location = 0) in vec3 place;   // x, height, z
layout(location = 1) in vec4 state;   // depth of water, foam, slope along x and z
uniform float shift;                  // which copy of the shore this is
out vec3 vWorld;
out vec4 vState;
void main() {
    vWorld = place + vec3(0.0, 0.0, shift);
    vState = state;
    gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const SAND_FS = `${COMMON}
in vec3 vWorld;
in vec4 vState; // wetness, rock, slopes
out vec4 colour;
void main() {
    vec3 n = normalize(vec3(-vState.z, 1.0, -vState.w));
    n = normalize(n + 0.12 * vec3(noise(vWorld.xz * 6.0) - 0.5, 0.0, noise(vWorld.zx * 6.0 + 9.0) - 0.5));
    vec3 v = normalize(eye - vWorld);
    vec3 dry = vec3(0.62, 0.5, 0.34) * (0.88 + 0.2 * noise(vWorld.xz * 1.5) + 0.1 * noise(vWorld.xz * 9.0));
    vec3 rock = vec3(0.16, 0.15, 0.14) * (0.7 + 0.7 * noise(vWorld.xz * 2.6 + vWorld.y));
    vec3 base = mix(dry * dry, rock, vState.y);
    float wet = clamp(vState.x, 0.0, 1.0);
    base *= mix(1.0, 0.42, wet);
    vec3 c = base * (0.55 * sky(vec3(0.0, 1.0, 0.0)) + 0.2 + 0.4 * SUNLIGHT() * max(dot(n, sun), 0.0));
    // Wet sand is a dull mirror.
    float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    c += wet * f * 0.6 * sky(reflect(-v, n));
    colour = vec4(display(hazy(c, vWorld - eye)), 1.0);
}`;

const WATER_FS = `${COMMON}
in vec3 vWorld;
in vec4 vState; // depth, foam, slopes
uniform float time;
out vec4 colour;
void main() {
    float depth = vState.x;
    if (depth < 0.006) discard;
    vec3 to = vWorld - eye;
    vec3 v = normalize(-to);
    // Ripples too small for the grid.
    float far = exp(-length(to) / 70.0);
    vec2 r = vec2(noise(vWorld.xz * 1.7 + vec2(-time * 1.3, 0.0)) + 0.5 * noise(vWorld.xz * 4.3 + vec2(-time * 2.0, time)), noise(vWorld.zx * 1.6 + vec2(time, -time * 0.9)) + 0.5 * noise(vWorld.zx * 4.1 - time)) - 0.75;
    vec3 n = normalize(vec3(-vState.z - 0.16 * r.x * far, 1.0, -vState.w - 0.16 * r.y * far));
    if (dot(n, v) < 0.03) n = normalize(n + v * (0.03 - dot(n, v)));
    float nv = dot(n, v);
    float fresnel = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * 0.72;
    vec3 m = reflect(-v, n);
    m.y = abs(m.y);
    // The bed through the water: sunlight goes down, comes back, and loses its red on the way.
    float path = depth * (1.0 + 1.0 / max(refract(-v, n, 0.75).y * -1.0, 0.3));
    vec3 lost = exp(-vec3(0.55, 0.13, 0.11) * path);
    vec3 bed = vec3(0.3, 0.2, 0.09) * (0.55 * sky(vec3(0.0, 1.0, 0.0)) + 0.2 + 0.4 * SUNLIGHT() * sun.y);
    vec3 water = vec3(0.012, 0.115, 0.125) * (0.7 + 0.12 * SUNLIGHT().g);
    // A wave's thin top glows green with the light behind it.
    float behind = pow(max(dot(sun, -v), 0.0), 2.0);
    water += vec3(0.02, 0.2, 0.15) * max(vWorld.y, 0.0) * (0.25 + 1.3 * behind);
    vec3 c = mix(water, bed, lost) * (1.0 - fresnel) + sky(m) * fresnel;
    vec3 h = normalize(sun + v);
    c += SUNLIGHT() * 0.9 * pow(max(dot(n, h), 0.0), 360.0);
    // White water: solid where it is breaking, lace where it is old.
    float lace = 0.5 * noise(vWorld.xz * 1.9 + vec2(-time * 0.25, 0.0)) + 0.32 * noise(vWorld.xz * 5.2) + 0.18 * noise(vWorld.xz * 13.0);
    float foam = smoothstep(lace * 0.9, lace * 0.9 + 0.3, vState.y + 0.12 * smoothstep(0.12, 0.0, depth));
    vec3 white = vec3(0.9, 0.93, 0.94) * (0.5 * sky(vec3(0.0, 1.0, 0.0)) + 0.28 + 0.11 * SUNLIGHT() * max(dot(n, sun), 0.0));
    c = mix(c, white, foam * 0.94);
    float thin = smoothstep(0.006, 0.05, depth);
    colour = vec4(display(hazy(c, to)), 1.0) * mix(0.25, 1.0, max(thin, foam));
}`;

const BACK_VS = `#version 300 es
layout(location = 0) in vec3 position;
out vec2 uv;
void main() { uv = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const BACK_FS = `${COMMON}
in vec2 uv;
uniform mat4 fromClip;
out vec4 colour;
void main() {
    vec4 far = fromClip * vec4(uv, 0.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - eye);
    colour = vec4(display(sky(d) + disc(d)), 1.0);
}`;

const SPRAY_VS = `${COMMON}
layout(location = 0) in vec3 place;
layout(location = 1) in vec4 state; // size, age
uniform float pixels;
out float vAge;
void main() {
    gl_Position = viewProjection * vec4(place, 1.0);
    gl_PointSize = clamp(state.x * pixels / gl_Position.w, 1.0, 40.0);
    vAge = state.y;
}`;
const SPRAY_FS = `${COMMON}
in float vAge;
out vec4 colour;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.2, r) * 0.75 * (1.0 - vAge);
    colour = vec4(display(vec3(0.85, 0.9, 0.93) * (0.5 * sky(vec3(0.0, 1.0, 0.0)) + 0.35 + 0.05 * SUNLIGHT())) * a, a);
}`;

const DROPS = 2600;
let view: View3;
let gl: WebGL2RenderingContext;
let programs: Record<"sand" | "water" | "back" | "spray", WebGLProgram>;
let sea: Shallow;
let built = "";
let before = new Float64Array(0);
let rising = new Float64Array(0);
let owed = 0;
let press: { x: number; y: number } | null = null;
const rand = random(4);
/** Spray: position, velocity, and how much of its second or so is left. */
const drops = { x: new Float32Array(DROPS * 3), v: new Float32Array(DROPS * 3), life: new Float32Array(DROPS), next: 0 };
interface Grid {
  vao: WebGLVertexArrayObject;
  place: WebGLBuffer;
  state: WebGLBuffer;
}
let water: Grid;
let sand: Grid;
let spray: Grid;
let back: WebGLVertexArrayObject;
let indices = 0;
// One more row than the sea has, to join each copy of the shore to the next.
const ROWS = NY + 1;
const waterPlace = new Float32Array(NX * ROWS * 3);
const waterState = new Float32Array(NX * ROWS * 4);
const sandPlace = new Float32Array(NX * ROWS * 3);
const sandState = new Float32Array(NX * ROWS * 4);
const sprayState = new Float32Array(DROPS * 4);
const X = (i: number): number => (i + 0.5) * DX - LINE + 22;
const Z = (j: number): number => (j + 0.5) * DX - SHORE / 2;

function grid(index: WebGLBuffer | null): Grid {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const place = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, place);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const state = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, state);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bindVertexArray(null);
  return { vao, place, state };
}

function start(params: Params): void {
  built = String(params.shore);
  const bed = SHORES[built] ?? SHORES.Beach!;
  sea = new Shallow(NX, NY, DX, bed, () => 0);
  underway(params);
  before = new Float64Array(sea.h);
  rising = new Float64Array(sea.h.length);
  drops.life.fill(0);
  owed = 0;
}

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [-9, 0, 0], distance: 42, yaw: 62, pitch: 13, fov: 46 });
  gl = view.gl;
  programs = { sand: view.program(GRID_VS, SAND_FS), water: view.program(GRID_VS, WATER_FS), back: view.program(BACK_VS, BACK_FS), spray: view.program(SPRAY_VS, SPRAY_FS) };
  const index = gl.createBuffer()!;
  const list: number[] = [];
  for (let j = 0; j + 1 < ROWS; j++) for (let i = 0; i + 1 < NX; i++) list.push(j * NX + i, j * NX + i + 1, (j + 1) * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(list), gl.STATIC_DRAW);
  indices = list.length;
  water = grid(index);
  sand = grid(index);
  spray = grid(null);
  back = gl.createVertexArray()!;
  gl.bindVertexArray(back);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  start(lab.params as Params);
}

/** The waves of the swell: size (m), turns a second, whole turns along the repeated shore, and phase. */
function trains(params: Params): [number, number, number, number][] {
  const a = num(params, "height", 1.2) / 2;
  const f = 1 / num(params, "period", 8);
  const k = f / Math.sqrt(9.81 * 5.5);
  // Along the shore a wave must fit a whole number of times into the repeat.
  const turns = Math.round(k * Math.sin((num(params, "angle", 10) * Math.PI) / 180) * SHORE);
  // The main wave, one a little longer that beats with it to make sets, and a ripple of detail.
  return [[0.8 * a, f, turns, 0], [0.28 * a, 0.86 * f, 1, 1], [0.1 * a, 2 * f, 2 * turns, -0.6]];
}
const height = (list: [number, number, number, number][], y: number, t: number, along: number): number => list.reduce((s, [a, f, m, p]) => s + a * Math.sin(2 * Math.PI * (f * (t - along) - (m * y) / SHORE) + p), 0);

/** Fills the sea with the swell already on its way: each place has the wave that left the edge a while ago, grown as the water shoaled. */
function underway(params: Params): void {
  const list = trains(params);
  for (let j = 0; j < NY; j++) {
    let late = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      const deep = -sea.z[k]!;
      if (deep < 0.35) break;
      const c = Math.sqrt(9.81 * deep);
      late += DX / c;
      const most = 0.32 * deep;
      const e = clamp(height(list, (j + 0.5) * DX, 0, late) * Math.min(1.5, (5.5 / deep) ** 0.25), -most, most);
      sea.h[k] = deep + e;
      sea.p[k] = e * c;
    }
  }
}

function advance(params: Params, dt: number): void {
  const list = trains(params);
  sea.inflow = (y, t) => height(list, y, t, 0);
  owed += dt;
  const began = performance.now();
  while (owed > 0) {
    const step = Math.min(sea.limit(), 0.035);
    if (step > owed && owed < 0.008) break;
    before.set(sea.h);
    sea.step(step);
    for (let k = 0; k < rising.length; k++) rising[k] = Math.max(0, (sea.h[k]! - before[k]!) / step);
    sea.froth(step, rising);
    emit(step);
    owed -= step;
    if (performance.now() - began > 14) {
      owed = 0;
      break;
    }
  }
  for (let i = 0; i < DROPS; i++) {
    if (drops.life[i]! <= 0) continue;
    const k = i * 3;
    drops.life[i] = drops.life[i]! - dt / 1.1;
    drops.v[k + 1] = drops.v[k + 1]! - 9.81 * dt;
    for (let a = 0; a < 3; a++) drops.x[k + a] = drops.x[k + a]! + drops.v[k + a]! * dt;
    if (drops.x[k + 1]! < -0.4) drops.life[i] = 0;
  }
}

/** Spray torn off fronts that rise fast: a few drops each, thrown up and ahead. */
function emit(dt: number): void {
  const { h, z, p, q } = sea;
  for (let n = 0; n < 900; n++) {
    const k = Math.floor(rand() * h.length);
    const d = h[k]!;
    if (d < 0.25) continue;
    const force = rising[k]! / Math.sqrt(9.81 * d) - 0.3;
    if (force <= 0 || rand() > force * dt * 300) continue;
    throwUp(X(k % NX), d + z[k]!, Z(Math.floor(k / NX)), p[k]! / d, q[k]! / d, 1.2 + 2.4 * force);
  }
}
function throwUp(x: number, y: number, z: number, u: number, w: number, speed: number): void {
  const i = drops.next;
  drops.next = (i + 1) % DROPS;
  drops.x.set([x + (rand() - 0.5) * DX, y, z + (rand() - 0.5) * DX], i * 3);
  drops.v.set([u * 1.2 + (rand() - 0.3) * speed, speed * (0.4 + 0.9 * rand()), w + (rand() - 0.5) * speed * 0.8], i * 3);
  drops.life[i] = 0.6 + 0.4 * rand();
}

function fill(): void {
  const { h, z, foam, wet } = sea;
  for (let j = 0; j < ROWS; j++) {
    const row = (j % NY) * NX;
    const up = ((j + 1) % NY) * NX;
    const down = ((j + NY - 1) % NY) * NX;
    for (let i = 0; i < NX; i++) {
      const k = row + i;
      const at = j * NX + i;
      const l = Math.max(i - 1, 0);
      const r = Math.min(i + 1, NX - 1);
      const top = (q: number): number => (h[q]! > 0.004 ? h[q]! + z[q]! : Math.min(z[q]!, h[k]! + z[k]!));
      const s = top(k);
      const sx = (top(row + r) - top(row + l)) / (2 * DX);
      const sz = (top(up + i) - top(down + i)) / (2 * DX);
      // A crest with a steep face just ahead leans over it: the equations have no overhang, the picture hints at one.
      let steep = 0;
      for (let a = 1; a < 4; a++) steep = Math.max(steep, (top(row + Math.min(i + a - 1, NX - 1)) - top(row + Math.min(i + a, NX - 1))) / DX);
      const lean = Math.max(0, s) * clamp((steep - 0.28) * 2.2, 0, 1) * (sx < 0.1 ? 1 : 0.5);
      waterPlace[at * 3] = X(i) + lean;
      waterPlace[at * 3 + 1] = s;
      waterPlace[at * 3 + 2] = Z(j);
      waterState.set([h[k]!, foam[k]!, sx, sz], at * 4);
      sandPlace[at * 3] = X(i);
      sandPlace[at * 3 + 1] = z[k]!;
      sandPlace[at * 3 + 2] = Z(j);
      const bx = (z[row + r]! - z[row + l]!) / (2 * DX);
      const bz = (z[up + i]! - z[down + i]!) / (2 * DX);
      const rocky = built === "Rocks" || built === "Reef" ? clamp((Math.hypot(bx, bz) - 0.25) * 4 + (built === "Reef" && i * DX < 88 && z[k]! > -1.6 ? 0.8 : 0), 0, 1) : 0;
      sandState.set([wet[k]!, rocky, bx, bz], at * 4);
    }
  }
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (String(params.shore) !== built) start(params);
  advance(params, Math.min(lab.delta, 0.05) * num(params, "speed", 1));
  fill();
  view.begin(lab);
  const up = (num(params, "sun", 32) * Math.PI) / 180;
  const sun: V3 = [-Math.cos(up) * 0.5, Math.sin(up), Math.cos(up) * 0.866];
  gl.viewport(0, 0, lab.width, lab.height);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  const use = (p: WebGLProgram): void => {
    gl.useProgram(p);
    gl.uniform3fv(view.uniform(p, "eye"), view.eye);
    gl.uniform3fv(view.uniform(p, "sun"), sun);
    gl.uniform1f(view.uniform(p, "exposure"), 0.62);
    gl.uniform1f(view.uniform(p, "time"), sea.time % 500);
    gl.uniformMatrix4fv(view.uniform(p, "viewProjection"), false, view.viewProjection);
  };
  gl.disable(gl.DEPTH_TEST);
  use(programs.back);
  gl.uniformMatrix4fv(view.uniform(programs.back, "fromClip"), false, view.fromClip());
  gl.bindVertexArray(back);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const [p, g, place, state] of [[programs.sand, sand, sandPlace, sandState], [programs.water, water, waterPlace, waterState]] as const) {
    use(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.place);
    gl.bufferData(gl.ARRAY_BUFFER, place, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.state);
    gl.bufferData(gl.ARRAY_BUFFER, state, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(g.vao);
    // The shore repeats, so it can be drawn as long as anyone cares to look.
    for (const copy of [-2, -1, 0, 1, 2]) {
      gl.uniform1f(view.uniform(p, "shift"), copy * SHORE);
      gl.drawElements(gl.TRIANGLES, indices, gl.UNSIGNED_INT, 0);
    }
  }
  use(programs.spray);
  for (let i = 0; i < DROPS; i++) sprayState.set(drops.life[i]! > 0 ? [0.09 + 0.1 * (1 - drops.life[i]!), 1 - drops.life[i]!, 0, 0] : [0, 1, 0, 0], i * 4);
  gl.uniform1f(view.uniform(programs.spray, "pixels"), lab.height / (2 * Math.tan((46 * Math.PI) / 360)));
  gl.bindBuffer(gl.ARRAY_BUFFER, spray.place);
  gl.bufferData(gl.ARRAY_BUFFER, drops.x, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, spray.state);
  gl.bufferData(gl.ARRAY_BUFFER, sprayState, gl.DYNAMIC_DRAW);
  gl.bindVertexArray(spray.vao);
  gl.depthMask(false);
  gl.drawArrays(gl.POINTS, 0, DROPS);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);

  if (params.slice !== false) view.overlay(lab, (ctx) => slice(new Ui(ctx, lab)), 15);
}

/** A cut through the middle of the shore, twice as tall as it is wide in scale: the bed, the water and its foam. */
function slice(ui: Ui): void {
  const { ctx, u } = ui;
  const w = Math.min(ui.w - 20, 620);
  const x0 = 10;
  const y0 = 10;
  const h = 84;
  ui.box(x0, y0, w, h);
  ui.text("Breaking Waves: a cut through the middle of the shore", x0 + 9, y0 + 15, { size: 11, bold: true });
  const row = Math.floor(NY / 2) * NX;
  const px = (i: number): number => (x0 + 8 + (i / (NX - 1)) * (w - 16)) * u;
  const py = (z: number): number => (y0 + 46 - z * 5.6) * u;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 * u, (y0 + 18) * u, w * u, (h - 20) * u);
  ctx.clip();
  ctx.fillStyle = "rgba(51, 140, 237, 0.55)";
  ctx.beginPath();
  ctx.moveTo(px(0), py(-8));
  for (let i = 0; i < NX; i++) ctx.lineTo(px(i), py(sea.h[row + i]! + sea.z[row + i]!));
  ctx.lineTo(px(NX - 1), py(-8));
  ctx.fill();
  ctx.fillStyle = "#8d7550";
  ctx.beginPath();
  ctx.moveTo(px(0), py(-8));
  for (let i = 0; i < NX; i++) ctx.lineTo(px(i), py(sea.z[row + i]!));
  ctx.lineTo(px(NX - 1), py(-8));
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  for (let i = 1; i < NX; i++) {
    if (sea.foam[row + i]! < 0.35 || sea.h[row + i]! < 0.02) continue;
    ctx.moveTo(px(i - 1), py(sea.h[row + i - 1]! + sea.z[row + i - 1]!));
    ctx.lineTo(px(i), py(sea.h[row + i]! + sea.z[row + i]!));
  }
  ctx.stroke();
  ctx.restore();
  ui.text(`sea ${NX * DX} m wide, 5.5 m deep at its edge`, x0 + w - 9, y0 + 15, { size: 9.5, colour: C.dim, align: "right" });
  ui.hint("drag to look · scroll · click the water to throw some up · R stills it");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "down") press = { x: event.x, y: event.y };
  if (event.kind === "up" && press && Math.hypot(event.x - press.x, event.y - press.y) < 5 * lab.pixelRatio) {
    const { from, dir } = view.ray(lab, event.x, event.y);
    const t = -from[1] / dir[1];
    const i = (from[0] + dir[0] * t + LINE - 22) / DX;
    const j = ((((from[2] + dir[2] * t + SHORE / 2) / DX) % NY) + NY) % NY;
    if (t > 0 && i > 2 && i < NX - 2) {
      for (let b = -7; b <= 7; b++) {
        for (let a = -7; a <= 7; a++) {
          const k = ((Math.floor(j) + b + NY) % NY) * NX + clamp(Math.floor(i) + a, 0, NX - 1);
          if (sea.h[k]! > 0.05) sea.h[k] = sea.h[k]! + 1.3 * Math.exp(-(a * a + b * b) / 10);
          if (a * a + b * b < 12) sea.foam[k] = 1;
        }
      }
      for (let n = 0; n < 160; n++) throwUp(X(i) + (rand() - 0.5) * 3, 0.6, from[2] + dir[2] * t + (rand() - 0.5) * 3, 0, 0, 5 * rand() + 1);
    }
  }
  if (event.kind === "up" || event.kind === "leave") press = null;
  view.pointer(event);
}

export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") built = "";
}
