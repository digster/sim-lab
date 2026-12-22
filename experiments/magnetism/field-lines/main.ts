/// <reference path="../../../sdk/web/simlab.d.ts" />
// Magnets and Filings: bars, wires and iron to drag about, with the field
// drawn as iron filings would show it. Every pixel follows the field a little
// way each way through a grain of noise and averages what it meets (line
// integral convolution; Cabral and Leedom, 1993), so grains smear out along
// the field lines.

import { clamp, type Params, Ui } from "../shared/kit.ts";
import { View3 } from "../shared/view3.ts";
import { field, force, inside, soften, type Thing } from "./magnets.ts";

const MOST = 12;
const VS = `#version 300 es
layout(location = 0) in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 pane;
uniform float scale;      // pixels to a unit
uniform int count;
uniform vec4 place[${MOST}];   // x, y, cos, sin
uniform vec4 body[${MOST}];    // half length, half width, strength, kind (0 magnet, 1 wire, 2 iron)
uniform int show;
out vec4 colour;
void strip(vec2 p, vec2 a, vec2 b, float s, inout vec2 B) {
    vec2 d = b - a;
    float L = length(d);
    vec2 t = d / L;
    float u = dot(p - a, t);
    float v = dot(p - a, vec2(-t.y, t.x));
    float k = s / 6.2831853;
    float along = 0.5 * k * log((u * u + v * v + 1e-9) / ((u - L) * (u - L) + v * v + 1e-9));
    float side = abs(v) < 1e-6 ? 1e-6 : v;
    float across = k * (atan(u / side) - atan((u - L) / side));
    B += along * t + across * vec2(-t.y, t.x);
}
vec2 fieldAt(vec2 p) {
    vec2 B = vec2(0.0);
    for (int i = 0; i < count; i++) {
        vec4 w = place[i], q = body[i];
        vec2 d = p - w.xy;
        if (q.w == 1.0) {
            B += q.z * vec2(-d.y, d.x) / max(dot(d, d), q.y * q.y);
            continue;
        }
        vec2 c = w.zw, n = vec2(-c.y, c.x);
        strip(p, w.xy + q.x * c - q.y * n, w.xy + q.x * c + q.y * n, q.z, B);
        strip(p, w.xy - q.x * c + q.y * n, w.xy - q.x * c - q.y * n, -q.z, B);
        if (abs(dot(d, c)) < q.x && abs(dot(d, n)) < q.y) B += q.z * c;
    }
    return B;
}
float hash(ivec2 p) {
    uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u;
    h = (h ^ (h >> 13u)) * 1274126177u;
    return float((h ^ (h >> 16u)) & 0xffffu) / 65535.0;
}
vec2 toWorld(vec2 pixel) { return (pixel - 0.5 * pane) / scale; }
void main() {
    vec2 pixel = gl_FragCoord.xy;
    vec2 B0 = fieldAt(toWorld(pixel));
    float strong = length(B0);
    vec3 c = vec3(0.078, 0.09, 0.122);
    float grain = 1.6;
    if (show == 1) {
        // Direction as hue, strength as brightness.
        float a = atan(B0.y, B0.x);
        vec3 hue = 0.5 + 0.5 * cos(a + vec3(0.0, -2.094, 2.094));
        c = mix(c, hue, 1.0 - exp(-strong * 5.0));
    } else {
        float sum = 0.0, weight = 0.0;
        for (int way = -1; way <= 1; way += 2) {
            vec2 p = pixel;
            vec2 last = normalize(B0 + 1e-9) * float(way);
            for (int i = 0; i < 16; i++) {
                float w = 1.0 - float(i) / 17.0;
                sum += w * step(0.62, hash(ivec2(floor(p / grain))));
                weight += w;
                vec2 B = fieldAt(toWorld(p));
                last = normalize(B + 1e-9) * float(way);
                p += last * grain * 1.05;
            }
        }
        float g = sum / weight;
        // More filings gather where the field is strong.
        float many = 1.0 - exp(-strong * 7.0);
        g = smoothstep(0.30, 0.52, g);
        c = mix(c, mix(vec3(0.30, 0.34, 0.42), vec3(0.93, 0.95, 1.0), many), g * (0.16 + 0.84 * many));
    }
    vec2 p = toWorld(pixel);
    for (int i = 0; i < count; i++) {
        vec4 w = place[i], q = body[i];
        vec2 d = p - w.xy;
        float px = 1.0 / scale;
        if (q.w == 1.0) {
            float r = length(d);
            float a = smoothstep(q.y + px, q.y - px, r);
            vec3 k = vec3(0.82, 0.5, 0.22) * (0.7 + 0.5 * (1.0 - r / q.y));
            // A point for current coming out of the page, a cross for going in.
            float mark = q.z > 0.0 ? smoothstep(q.y * 0.32, q.y * 0.22, r) : smoothstep(0.02, 0.0, min(abs(d.x - d.y), abs(d.x + d.y)) - q.y * 0.1) * step(r, q.y * 0.7);
            c = mix(c, mix(k, vec3(0.1), mark), a);
            continue;
        }
        vec2 l = vec2(dot(d, w.zw), dot(d, vec2(-w.w, w.z)));
        vec2 e = abs(l) - q.xy;
        float a = smoothstep(px, -px, max(e.x, e.y));
        float shade = 0.82 + 0.25 * l.y / q.y;
        vec3 k = q.w == 2.0 ? vec3(0.45, 0.47, 0.52) : l.x > 0.0 ? vec3(0.86, 0.24, 0.22) : vec3(0.25, 0.42, 0.86);
        c = mix(c, k * shade, a);
    }
    colour = vec4(c, 1.0);
}`;

const N = (x: number, y: number, turn = 0, long = 0.9, wide = 0.25, strength = 1.2): Thing => ({ kind: "magnet", x, y, turn: (turn * Math.PI) / 180, long, wide, strength });
const wire = (x: number, y: number, strength: number): Thing => ({ kind: "wire", x, y, turn: 0, long: 0.13, wide: 0.13, strength });
const iron = (x: number, y: number, turn = 0, long = 0.8, wide = 0.3): Thing => ({ kind: "iron", x, y, turn: (turn * Math.PI) / 180, long, wide, strength: 0 });
const SCENES: Record<string, () => Thing[]> = {
  "Two magnets": () => [N(-1.9, 0.3, 12), N(1.9, -0.3, 168)],
  "One magnet": () => [N(0, 0, 20, 1.2, 0.32)],
  "Two wires": () => [wire(-1, 0, 0.16), wire(1, 0, -0.16)],
  // A coil cut through its axis: currents out along the top, in along the bottom.
  "A coil": () => Array.from({ length: 6 }, (_, i) => [wire(-1.5 + i * 0.6, 0.8, -0.1), wire(-1.5 + i * 0.6, -0.8, 0.1)]).flat(),
  "Iron in the field": () => [N(-2, 0, 0, 0.8, 0.45), iron(1.1, 0.5, 25), iron(1.9, -1.1, -50, 0.5, 0.2)],
  // Magnets turned a quarter each along the row: nearly all the field comes out on one side.
  "Halbach row": () => [0, 90, 180, 270, 360].map((a, i) => N(-2 + i, 0, 90 - a, 0.48, 0.48)),
};

let view: View3;
let gl: WebGL2RenderingContext;
let program: WebGLProgram;
let full: WebGLVertexArrayObject;
let things: Thing[] = [];
let speeds: { x: number; y: number; turn: number }[] = [];
let scene = "";
let held = -1;
let grip: [number, number] = [0, 0];
let turning = false;
let scale = 100;
/** The filings are drawn once into a picture, a pixel to a CSS pixel, and again only when something has moved. */
let target: { w: number; h: number; texture: WebGLTexture; buffer: WebGLFramebuffer } | null = null;
let drawn = "";
let copy: WebGLProgram;
const COPY = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 pane;
out vec4 colour;
void main() { colour = texture(picture, gl_FragCoord.xy / pane); }`;
function canvas(w: number, h: number): WebGLFramebuffer {
  if (target && target.w === w && target.h === h) return target.buffer;
  if (target) {
    gl.deleteTexture(target.texture);
    gl.deleteFramebuffer(target.buffer);
  }
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const buffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  target = { w, h, texture, buffer };
  drawn = "";
  return buffer;
}

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 0, 0], distance: 1, yaw: 0, pitch: 0 });
  gl = view.gl;
  program = view.program(VS, FS);
  copy = view.program(VS, COPY);
  full = gl.createVertexArray()!;
  gl.bindVertexArray(full);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
}
const at = (lab: Lab, x: number, y: number): [number, number] => [(x - lab.width / 2) / scale, (lab.height / 2 - y) / scale];

/** Magnets let go of drift and turn under each other's pull, through something as thick as honey. */
function drift(dt: number): void {
  things.forEach((t, i) => {
    const v = speeds[i]!;
    if (i === held || t.kind === "wire") {
      v.x = v.y = v.turn = 0;
      return;
    }
    const f = force(things, i);
    const m = 4 * t.long * t.wide;
    const slow = Math.exp(-3.5 * dt);
    v.x = clamp((v.x + (f.fx / m) * 9 * dt) * slow, -6, 6);
    v.y = clamp((v.y + (f.fy / m) * 9 * dt) * slow, -6, 6);
    v.turn = clamp((v.turn + (f.torque / (m * (t.long ** 2 + t.wide ** 2))) * 27 * dt) * slow, -12, 12);
    t.x = clamp(t.x + v.x * dt, -5, 5);
    t.y = clamp(t.y + v.y * dt, -3, 3);
    t.turn += v.turn * dt;
  });
  // Bars are solid: corners of one inside another push them apart.
  for (let i = 0; i < things.length; i++) {
    for (let k = 0; k < things.length; k++) {
      const a = things[i]!;
      const b = things[k]!;
      if (i === k || a.kind === "wire" || b.kind === "wire") continue;
      const c = Math.cos(b.turn);
      const s = Math.sin(b.turn);
      for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ca = Math.cos(a.turn);
        const sa = Math.sin(a.turn);
        const rx = p * a.long * ca - q * a.wide * sa;
        const ry = p * a.long * sa + q * a.wide * ca;
        const dx = a.x + rx - b.x;
        const dy = a.y + ry - b.y;
        const u = dx * c + dy * s;
        const w = -dx * s + dy * c;
        const du = b.long - Math.abs(u);
        const dw = b.wide - Math.abs(w);
        if (du <= 0 || dw <= 0) continue;
        const [nx, ny, deep] = du < dw ? [Math.sign(u) * c, Math.sign(u) * s, du] : [-Math.sign(w) * s, Math.sign(w) * c, dw];
        const share = i === held ? 0 : k === held ? 1 : 0.5;
        a.x += nx * deep * share;
        a.y += ny * deep * share;
        b.x -= nx * deep * (1 - share);
        b.y -= ny * deep * (1 - share);
        // Losing the speed at which they met, and turning so that faces lie flat.
        for (const [o, sign] of [[speeds[i]!, 1], [speeds[k]!, -1]] as const) {
          const into = (o.x * nx + o.y * ny) * sign;
          if (into < 0) {
            o.x -= into * nx * sign;
            o.y -= into * ny * sign;
          }
        }
        speeds[i]!.turn += clamp((rx * ny - ry * nx) * deep * 60, -2, 2) * share;
      }
    }
  }
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (String(params.scene) !== scene) {
    scene = String(params.scene);
    things = (SCENES[scene] ?? SCENES["Two magnets"]!)();
    speeds = things.map(() => ({ x: 0, y: 0, turn: 0 }));
    held = -1;
  }
  scale = Math.min(lab.width / 8.6, lab.height / 5.2);
  soften(things);
  if (params.loose !== false) {
    const dt = Math.min(lab.delta, 0.034) / 6;
    for (let i = 0; i < 6; i++) drift(dt);
  }
  const w = Math.max(1, Math.round((lab.width / lab.pixelRatio) * 1.25));
  const h = Math.max(1, Math.round((lab.height / lab.pixelRatio) * 1.25));
  const buffer = canvas(w, h);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(full);
  const show = String(params.show) === "Direction as colour" ? 1 : 0;
  const key = JSON.stringify([things, show]);
  if (key !== drawn) {
    drawn = key;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    const U = (n: string): WebGLUniformLocation | null => view.uniform(program, n);
    const place = new Float32Array(MOST * 4);
    const body = new Float32Array(MOST * 4);
    things.forEach((t, i) => {
      place.set([t.x, t.y, Math.cos(t.turn), Math.sin(t.turn)], i * 4);
      body.set([t.long, t.wide, t.strength, ["magnet", "wire", "iron"].indexOf(t.kind)], i * 4);
    });
    gl.uniform2f(U("pane"), w, h);
    gl.uniform1f(U("scale"), (scale * w) / lab.width);
    gl.uniform1i(U("count"), things.length);
    gl.uniform4fv(U("place"), place);
    gl.uniform4fv(U("body"), body);
    gl.uniform1i(U("show"), show);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, lab.width, lab.height);
  gl.useProgram(copy);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, target!.texture);
  gl.uniform1i(view.uniform(copy, "picture"), 0);
  gl.uniform2f(view.uniform(copy, "pane"), lab.width, lab.height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const u = ui.u;
    // Letters on the poles, the pull on each magnet, and field lines if asked.
    if (params.lines === true) {
      ctx.strokeStyle = "rgba(251, 179, 21, 0.75)";
      ctx.lineWidth = 1.3 * u;
      for (const t of things) {
        const starts = t.kind === "wire" ? Array.from({ length: 4 }, (_, i) => [t.x + t.wide + 0.12 * (i + 1) ** 1.5, t.y]) : Array.from({ length: 9 }, (_, i) => { const w = ((i + 0.5) / 9) * 2 - 1; return [t.x + (t.long + 0.01) * Math.cos(t.turn) * Math.sign(t.strength || 1) - w * t.wide * Math.sin(t.turn), t.y + (t.long + 0.01) * Math.sin(t.turn) * Math.sign(t.strength || 1) + w * t.wide * Math.cos(t.turn)]; });
        for (const [sx, sy] of starts as [number, number][]) {
          let [x, y] = [sx, sy];
          ctx.beginPath();
          ctx.moveTo(x * scale + lab.width / 2, lab.height / 2 - y * scale);
          for (let i = 0; i < 500; i++) {
            const a = field(things, x, y);
            const l = Math.hypot(...a) || 1;
            const h = 0.035;
            const b = field(things, x + (a[0] / l) * h * 0.5, y + (a[1] / l) * h * 0.5);
            const m = Math.hypot(...b) || 1;
            x += (b[0] / m) * h;
            y += (b[1] / m) * h;
            ctx.lineTo(x * scale + lab.width / 2, lab.height / 2 - y * scale);
            if (Math.abs(x) > 7 || Math.abs(y) > 5 || (t.kind !== "wire" && things.some((o) => o.kind !== "wire" && inside(o, x, y))) || (t.kind === "wire" && i > 30 && Math.hypot(x - sx, y - sy) < h)) break;
          }
          ctx.stroke();
        }
      }
    }
    for (const t of things) {
      if (t.kind !== "magnet") continue;
      for (const [s, end] of [["N", 1], ["S", -1]] as const) ui.text(s, ((t.x + end * t.long * 0.6 * Math.cos(t.turn)) * scale + lab.width / 2) / u, (lab.height / 2 - (t.y + end * t.long * 0.6 * Math.sin(t.turn)) * scale) / u + 5, { size: 14, bold: true, align: "center" });
    }
    const [x, y] = at(lab, lab.pointer.x, lab.pointer.y);
    const b = field(things, x, y);
    ui.panel(10, 10, 184, "Magnets and Filings", scene.toLowerCase(), lab.pointer.inside ? [["field under the pointer", `${(Math.hypot(...b) * 1000).toFixed(0)} mT`]] : []);
    ui.hint("drag to move · scroll or drag with Shift to turn · R puts them back");
  }, 30);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  const [x, y] = at(lab, event.x, event.y);
  if (event.kind === "down") {
    held = things.findIndex((t) => inside({ ...t, long: t.long + 0.06, wide: t.wide + 0.06 }, x, y));
    if (held >= 0) grip = [things[held]!.x - x, things[held]!.y - y];
    turning = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight");
  } else if (event.kind === "up" || event.kind === "leave") held = -1;
  else if (event.kind === "move" && held >= 0) {
    const t = things[held]!;
    if (turning) t.turn = Math.atan2(y - t.y, x - t.x);
    else {
      t.x = x + grip[0];
      t.y = y + grip[1];
    }
  } else if (event.kind === "wheel") {
    const i = held >= 0 ? held : things.findIndex((t) => inside(t, x, y));
    if (i >= 0) things[i]!.turn += (event.delta ?? 0) * 0.004;
  }
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") scene = "";
}
